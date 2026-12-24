/* Social networks through accounts of the business itself. SOCIAL_MOCK_URL points everything at a local stand-in for tests. */
const mock = Deno.env.get("SOCIAL_MOCK_URL");
const BUFFER = mock ? `${mock}/graphql` : "https://api.buffer.com/graphql", TELEGRAM = mock ?? "https://api.telegram.org";

export interface Channel { id: string; network: string; name: string; kind: string; ready: boolean }
export interface Result { status: "accepted" | "scheduled" | "sent"; link: string | null }
/** Codes the browser can explain: social_key, social_channel, social_down, social_refused (with the network's own words). */
export class NetworkError extends Error { constructor(readonly code: string, readonly detail = "") { super(`${code} ${detail}`); } }

async function post(url: string, body: unknown, headers: Record<string, string> = {}): Promise<{ status: number; data: Record<string, unknown> }> {
  let r: Response;
  try { r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) }); } catch { throw new NetworkError("social_down"); }
  if (r.status >= 500) throw new NetworkError("social_down");
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

// Buffer ------------------------------------------------------------------------------------------
async function graphql<T>(key: string, query: string, variables?: unknown): Promise<T> {
  const { status, data } = await post(BUFFER, variables ? { query, variables } : { query }, { authorization: `Bearer ${key}` });
  if (status === 401 || status === 403) throw new NetworkError("social_key");
  const e = (data.errors as { message?: string; extensions?: { code?: string } }[] | undefined)?.[0];
  if (e) throw new NetworkError(/unauth|forbidden/i.test(`${e.extensions?.code} ${e.message}`) ? "social_key" : "social_refused", e.message ?? "");
  if (status >= 400 || !data.data) throw new NetworkError("social_refused", `HTTP ${status}`);
  return data.data as T;
}
/** Where a post with text and one picture is enough. YouTube, Pinterest and Google need details that are entered in Buffer. */
const EASY = ["facebook", "instagram", "linkedin", "twitter", "threads", "bluesky", "mastodon", "tiktok"];
export const NEEDS_IMAGE = ["instagram", "tiktok"];

export async function bufferChannels(key: string): Promise<{ name: string; channels: Channel[] }> {
  const { account } = await graphql<{ account: { organizations: { id: string; name: string }[] } }>(key, "query { account { organizations { id name } } }");
  const lists = await Promise.all((account?.organizations ?? []).map((o) => graphql<{ channels: { id: string; name: string; service: string; type: string; isDisconnected: boolean }[] }>(key, "query GetChannels($input: ChannelsInput!) { channels(input: $input) { id name service type isLocked isDisconnected } }", { input: { organizationId: o.id, filter: { isLocked: false } } })));
  return { name: account?.organizations?.[0]?.name || "Buffer", channels: lists.flatMap((l) => l.channels ?? []).slice(0, 100).map((c) => ({ id: c.id, network: String(c.service).toLowerCase(), name: String(c.name).slice(0, 120), kind: String(c.type ?? "").toLowerCase(), ready: !c.isDisconnected && EASY.includes(String(c.service).toLowerCase()) })) };
}
const CREATE = `mutation CreatePost($input: CreatePostInput!) { createPost(input: $input) {
  ... on PostActionSuccess { post { id status externalLink } }
  ... on InvalidInputError { message } ... on UnauthorizedError { message } ... on UnexpectedError { message } ... on NotFoundError { message } ... on LimitReachedError { message } ... on RestProxyError { message } } }`;
export async function bufferPost(key: string, c: Channel, text: string, image: string | null, due: string | null): Promise<Result> {
  // Personal Instagram profiles and Facebook groups cannot be posted to by software: Buffer reminds the person on the phone instead.
  const remind = (c.network === "instagram" && c.kind === "profile") || (c.network === "facebook" && c.kind === "group");
  const input = {
    channelId: c.id, text, mode: due ? "customScheduled" : "shareNow", schedulingType: remind ? "notification" : "automatic", assets: image ? [{ image: { url: image } }] : [], ...(due ? { dueAt: due } : {}),
    ...(c.network === "instagram" ? { metadata: { instagram: { type: "post", shouldShareToFeed: true } } } : c.network === "facebook" ? { metadata: { facebook: { type: "post" } } } : {}),
  };
  const { createPost: r } = await graphql<{ createPost: { message?: string; post?: { status?: string; externalLink?: string } } | null }>(key, CREATE, { input });
  if (!r?.post) throw new NetworkError("social_refused", r?.message ?? "");
  return { status: due ? "scheduled" : r.post.status === "sent" ? "sent" : "accepted", link: /^https:\/\//.test(r.post.externalLink ?? "") ? r.post.externalLink! : null };
}

// Telegram ----------------------------------------------------------------------------------------
async function bot<T>(token: string, method: string, body: unknown): Promise<T> {
  const { status, data } = await post(`${TELEGRAM}/bot${token}/${method}`, body);
  if (status === 401 || status === 404) throw new NetworkError("social_key");
  if (!data.ok) throw new NetworkError(/chat not found|not a member|not enough rights|kicked|need administrator/i.test(String(data.description)) ? "social_channel" : "social_refused", String(data.description ?? ""));
  return data.result as T;
}
export async function telegramChannel(token: string, chat: string): Promise<Channel> {
  const me = await bot<{ id: number }>(token, "getMe", {}), c = await bot<{ id: number; title?: string; username?: string; type: string }>(token, "getChat", { chat_id: chat });
  if (c.type === "private") throw new NetworkError("social_channel");
  const m = await bot<{ status: string; can_post_messages?: boolean }>(token, "getChatMember", { chat_id: c.id, user_id: me.id });
  if (c.type === "channel" ? !(m.status === "administrator" && m.can_post_messages) : !["administrator", "member"].includes(m.status)) throw new NetworkError("social_channel");
  return { id: String(c.id), network: "telegram", name: (c.title || c.username || String(c.id)).slice(0, 120), kind: c.username ? `@${c.username}` : c.type, ready: true };
}
export async function telegramPost(token: string, c: Channel, text: string, image: string | null): Promise<Result> {
  if (text.length > (image ? 1024 : 4096)) throw new NetworkError("social_long");
  const m = await bot<{ message_id: number }>(token, image ? "sendPhoto" : "sendMessage", image ? { chat_id: c.id, photo: image, caption: text } : { chat_id: c.id, text });
  return { status: "sent", link: c.kind.startsWith("@") ? `https://t.me/${c.kind.slice(1)}/${m.message_id}` : null };
}
