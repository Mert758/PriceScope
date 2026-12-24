import { useSyncExternalStore } from "react";
import { COMPANY } from "./config";
import { supabase } from "./session";

export const CONTACT_FIELDS = ["company", "email", "phone", "whatsapp", "address", "hours", "register", "instagram", "linkedin", "x"] as const;
export type Contact = Record<(typeof CONTACT_FIELDS)[number], string>;
export interface ShopItem { url: string; variant: string; plan?: string; price: number; currency: string; title: string }
interface Site { contact: Contact; shop: { enabled: boolean; products: Record<string, ShopItem> } | null }

const none = Object.fromEntries(CONTACT_FIELDS.map((k) => [k, ""])) as Contact;
let site: Site = { contact: { ...none, company: COMPANY.name, address: COMPANY.address, email: COMPANY.email, register: COMPANY.register }, shop: null }, asked = false;
const listeners = new Set<() => void>();
/** Reads what the administrator entered: contact details, and the Shopify products with their prices. */
export async function loadSite() {
  asked = true;
  const { data } = (await supabase?.from("site_settings").select("key, value")) ?? {};
  if (!data) return;
  const of = (k: string) => data.find((x) => x.key === k)?.value;
  site = { contact: { ...site.contact, ...of("contact") }, shop: of("payment")?.shopify ?? null };
  listeners.forEach((f) => f());
}
export const useSite = () => useSyncExternalStore((f) => { listeners.add(f); if (!asked) void loadSite(); return () => listeners.delete(f); }, () => site);
