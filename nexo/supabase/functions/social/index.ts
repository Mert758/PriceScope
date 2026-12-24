import { Refusal, serveUser, service } from "../_shared/http.ts";
import { NEEDS_IMAGE, NetworkError, bufferChannels, bufferPost, telegramChannel, telegramPost, type Channel } from "../_shared/networks.ts";

/* The social media department. Nothing is published unless a person has pressed the button for exactly this post. */
const UUID = /^[0-9a-f-]{36}$/i;
const db = async <T>(name: string, args: object): Promise<T> => {
  const { data, error } = await service.rpc(name, args);
  if (error) { const c = ["not_allowed", "subscription_required", "rate_limited"].find((x) => error.message.includes(x)); throw c ? new Refusal(c, c === "rate_limited" ? 429 : 403) : error; }
  return data as T;
};
const outside = async <T>(run: () => Promise<T>): Promise<T> => { try { return await run(); } catch (e) { throw e instanceof NetworkError ? new Refusal(e.code, 422) : e; } };

serveUser("social", async (body, user) => {
  const business = String(body.business_id ?? "");
  if (!UUID.test(business)) throw new Refusal("bad_request");

  if (body.action === "connect") {
    const key = String(body.key ?? "").trim();
    if (key.length < 10 || key.length > 400 || !/^[\x21-\x7e]+$/.test(key)) throw new Refusal("social_key", 422);
    await db("connection_check_allowed", { p_user: user.id, p_business: business });
    if (body.provider === "buffer") {
      const { name, channels } = await outside(() => bufferChannels(key));
      if (!channels.length) throw new Refusal("social_empty", 422);
      await db("social_save", { p_user: user.id, p_business: business, p_provider: "buffer", p_name: name, p_channels: channels, p_secret: key });
      return { channels: channels.length };
    }
    if (body.provider === "telegram") {
      // The token is part of the address at Telegram, so its form is checked strictly.
      if (!/^\d{5,15}:[\w-]{20,80}$/.test(key)) throw new Refusal("social_key", 422);
      let chat = String(body.channel ?? "").trim().replace(/^https?:\/\/t\.me\//i, "@").replace(/^(?=[a-z])/i, "@");
      if (!/^(@\w{4,40}|-\d{5,20})$/.test(chat)) throw new Refusal("social_channel", 422);
      const c = await outside(() => telegramChannel(key, chat));
      await db("social_save", { p_user: user.id, p_business: business, p_provider: "telegram", p_name: c.name, p_channels: [c], p_secret: key });
      return { channels: 1 };
    }
    throw new Refusal("bad_request");
  }

  if (body.action === "refresh") {
    const id = String(body.id ?? "");
    if (!UUID.test(id)) throw new Refusal("bad_request");
    const [c] = await db<{ provider: string; secret: string }[]>("social_use", { p_user: user.id, p_business: business, p_id: id });
    if (!c) throw new Refusal("not_found", 404);
    if (c.provider === "buffer") {
      const { channels } = await outside(() => bufferChannels(c.secret));
      const { error } = await service.from("social_connections").update({ channels, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    }
    return { refreshed: true };
  }

  if (body.action === "publish") {
    const text = String(body.text ?? "").trim(), image = body.image ? String(body.image) : null, targets = Array.isArray(body.targets) ? body.targets as { connection?: string; channel?: string }[] : [];
    if (!text || text.length > 5000 || !targets.length || targets.length > 20 || targets.some((t) => !UUID.test(String(t.connection)) || !t.channel)) throw new Refusal("bad_request");
    if (image && !(image.startsWith(`${business}/`) && /^[\w-]+\/[\w-]+\.(jpg|png)$/.test(image))) throw new Refusal("bad_request");
    let due: string | null = null;
    if (body.due_at) {
      const at = Date.parse(String(body.due_at)), now = Date.now();
      if (!(at > now + 60_000 && at < now + 90 * 86_400_000)) throw new Refusal("social_when", 422);
      due = new Date(at).toISOString();
    }
    const kept = new Map<string, { provider: string; channels: Channel[]; secret: string }>();
    for (const id of new Set(targets.map((t) => String(t.connection)))) {
      const [c] = await db<{ provider: string; channels: Channel[]; secret: string }[]>("social_use", { p_user: user.id, p_business: business, p_id: id });
      if (!c) throw new Refusal("not_found", 404);
      kept.set(id, c);
    }
    let link: string | null = null;
    if (image) {
      // Long enough for the network to fetch it, also when the post is scheduled.
      const { data, error } = await service.storage.from("social").createSignedUrl(image, Math.round(((due ? Date.parse(due) : Date.now()) - Date.now()) / 1000) + 3 * 86_400);
      if (error) throw new Refusal("bad_request");
      link = data.signedUrl;
    }
    // One network's refusal must not hide that another one has published.
    const results = await Promise.all(targets.map(async (t) => {
      const c = kept.get(String(t.connection))!, ch = c.channels.find((x) => x.id === String(t.channel));
      if (!ch) return null;
      const row = { business_id: business, network: ch.network, channel: ch.name, body: text, image_path: image, due_at: due, created_by: user.id };
      let out: { status: string; link?: string | null; error?: string };
      try {
        if (!ch.ready) throw new NetworkError("social_channel");
        if (!link && NEEDS_IMAGE.includes(ch.network)) throw new NetworkError("social_image");
        if (due && c.provider === "telegram") throw new NetworkError("social_later");
        out = c.provider === "buffer" ? await bufferPost(c.secret, ch, text, link, due) : await telegramPost(c.secret, ch, text, link);
      } catch (e) {
        if (!(e instanceof NetworkError)) throw e;
        out = { status: "failed", error: `${e.code}${e.detail ? `: ${e.detail}` : ""}`.slice(0, 300) };
      }
      const { error } = await service.from("social_posts").insert({ ...row, status: out.status, link: out.link ?? null, error: out.error ?? null });
      if (error) throw error;
      return { network: ch.network, channel: ch.name, ...out };
    }));
    return { results: results.filter((r) => r !== null) };
  }
  throw new Refusal("bad_request");
});
