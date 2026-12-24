import { useQuery } from "@tanstack/react-query";
import { get, supabase } from "./supabase.ts";
export interface Plan { id: "starter" | "pro" | "business"; price: number | null; currency: string; companies: number; members: number; commands: number; own_ai: boolean; recommended: boolean; shop: { price: number; currency: string } | null }
export type Contact = Partial<Record<"company" | "person" | "email" | "phone" | "whatsapp" | "address" | "tax" | "hours" | "instagram" | "website", string>>;
export interface SiteInfo { contact: Contact; trial_days: number; selling: boolean; plans: Plan[] }
export interface Account { admin: boolean; open: boolean; plan: Plan["id"]; status: "trial" | "active" | "ended"; source: string; paid_until: string | null; suspended: boolean; commands: number; orders: { name: string; plan: string; amount: number; currency: string; refunded: number; at: string }[] }
export const useSiteInfo = () => useQuery({ queryKey: ["site"], queryFn: () => get<SiteInfo>(supabase.rpc("site_info")), staleTime: 60000 });
export const useAccount = () => useQuery({ queryKey: ["account"], queryFn: () => get<Account>(supabase.rpc("my_account")) });
export const PLAN: Record<string, string> = { starter: "Starter", pro: "Pro", business: "Business" };
export const price = (n: number, c: string, lang = "en") => { try { return new Intl.NumberFormat(lang, { style: "currency", currency: c, minimumFractionDigits: n % 1 ? 2 : 0 }).format(n); } catch { return `${n} ${c}`; } };
/** The shop's price is what people pay, so it wins over the announced one. */
export const planPrice = (p: Plan, lang = "en") => (p.shop ? price(Number(p.shop.price), p.shop.currency, lang) : p.price ? price(Number(p.price), p.currency, lang) : null);
export function planLines(p: Plan, tr: boolean): string[] { const n = (x: number) => new Intl.NumberFormat(tr ? "tr" : "en").format(x); return tr ? [`${n(p.companies)} şirket`, `Şirket başına ${n(p.members)} kişi`, `Ayda ${n(p.commands)} komut`, "20 departmanın tamamı", ...(p.own_ai ? ["Kendi yapay zekâ hesaplarınız"] : [])] : [`${n(p.companies)} ${p.companies === 1 ? "company" : "companies"}`, `${n(p.members)} people per company`, `${n(p.commands)} commands a month`, "All 20 departments", ...(p.own_ai ? ["Your own AI accounts"] : [])]; }
