import { Refusal, serveUser, service } from "../_shared/http.ts";
import { paymentSettings, readProduct, type Item } from "../_shared/shopify.ts";

/* Steps of the administration that need more than the database: reading the Shopify store, deleting an account with its files. */
serveUser("admin", async (body, user) => {
  const { data: me, error: denied } = await service.from("users").select("platform_role").eq("id", user.id).maybeSingle();
  if (denied) throw denied;
  if (me?.platform_role !== "admin") throw new Refusal("not_allowed", 403);

  if (body.action === "shopify_save") {
    const links = (body.products ?? {}) as Record<string, unknown>, { data: plans, error } = await service.from("plans").select("id").eq("active", true).not("price_cents", "is", null).order("sort");
    if (error) throw error;
    const products: Record<string, Item> = {}, failed: string[] = [];
    await Promise.all(plans.map(async ({ id }) => {
      const link = String(links[id] ?? "").trim();
      if (!link) { failed.push(id); return; }
      try { products[id] = await readProduct(link); } catch { failed.push(id); }
    }));
    if (failed.length) return { failed };
    if (new Set(Object.values(products).map((p) => p.variant)).size !== plans.length) throw new Refusal("shopify_same");
    const secret = String(body.secret ?? "").trim();
    if (secret && secret.length < 16) throw new Refusal("shopify_secret");
    const { error: e } = await service.rpc("shopify_save", { p_payment: { shopify: { enabled: body.enabled !== false, products } }, p_secret: secret || null, p_test: body.test === true });
    if (e) throw e.message.includes("secret_required") ? new Refusal("shopify_secret") : e;
    return { saved: true };
  }
  if (body.action === "shopify_off") {
    const p = await paymentSettings();
    if (p.shopify) { const { error } = await service.from("site_settings").update({ value: { ...p, shopify: { ...p.shopify, enabled: false } }, updated_at: new Date().toISOString() }).eq("key", "payment"); if (error) throw error; }
    return { saved: true };
  }

  if (body.action === "delete_user") {
    const id = String(body.user_id ?? "");
    const { data: target, error } = await service.from("users").select("id, email, platform_role").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!target || target.email !== body.email) throw new Refusal("not_found", 404);
    if (target.platform_role === "admin") throw new Refusal("not_allowed", 403);
    const { data: owned, error: e2 } = await service.from("memberships").select("business_id, businesses(subscriptions!subscriptions_business_id_fkey(source, status, cancel_at_period_end))").eq("user_id", id).eq("role", "owner");
    if (e2) throw e2;
    for (const o of owned) {
      const s = [(o.businesses as unknown as { subscriptions: unknown }).subscriptions].flat()[0] as { source: string; status: string; cancel_at_period_end: boolean } | undefined;
      if (s?.source === "stripe" && s.status !== "canceled" && !s.cancel_at_period_end) throw new Refusal("cancel_subscription_first", 409);
    }
    for (const { business_id } of owned) {
      // Files are not covered by the database's cascade.
      for (const bucket of ["receipts", "social"]) for (;;) {
        const { data: files, error } = await service.storage.from(bucket).list(business_id, { limit: 100 });
        if (error) throw error;
        if (!files.length) break;
        const gone = await service.storage.from(bucket).remove(files.map((f) => `${business_id}/${f.name}`));
        if (gone.error || !gone.data.length) throw gone.error ?? new Error("receipts could not be removed");
      }
      const { error } = await service.from("businesses").delete().eq("id", business_id);
      if (error) throw error;
    }
    const { error: e3 } = await service.auth.admin.deleteUser(id);
    if (e3) throw e3;
    return { deleted: true };
  }
  throw new Refusal("bad_request");
});
