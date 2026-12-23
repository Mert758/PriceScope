import type { Params } from "./types.ts";
import { fold } from "./util.ts";

const CURRENCY: Record<string, string> = {
  "$": "USD", "€": "EUR", "£": "GBP", "₺": "TRY", "¥": "JPY", usd: "USD", dollar: "USD", dollars: "USD", dolar: "USD",
  eur: "EUR", euro: "EUR", euros: "EUR", avro: "EUR", gbp: "GBP", pound: "GBP", pounds: "GBP", sterlin: "GBP",
  try: "TRY", tl: "TRY", lira: "TRY", chf: "CHF", aed: "AED", cad: "CAD", aud: "AUD", jpy: "JPY",
};
const SCALE: Record<string, number> = {
  k: 1e3, thousand: 1e3, bin: 1e3, m: 1e6, mn: 1e6, million: 1e6, milyon: 1e6, bn: 1e9, billion: 1e9, milyar: 1e9,
};

/** "1,250.50", "1.250,50", "50.000", "2.5" */
export function parseNumber(s: string): number {
  s = s.replace(/[.,]+$/, "");
  const dot = s.lastIndexOf("."), comma = s.lastIndexOf(",");
  if (dot >= 0 && comma >= 0) s = dot > comma ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  else {
    const sep = dot >= 0 ? "." : ",";
    const parts = s.split(sep);
    if (parts.length > 1) s = parts.slice(1).every((p) => p.length === 3) ? parts.join("") : parts.join(".");
  }
  return Number(s);
}

const NUM = "(\\d[\\d.,]*)";
const SCALES = "(k|m|mn|bn|thousand|million|billion|bin|milyon|milyar)?";
const WORDS = "(usd|dollars?|dolar|eur|euros?|avro|gbp|pounds?|sterlin|try|tl|lira|chf|aed|cad|aud|jpy)";

export function parseMoney(text: string): { amount: number; currency: string | null; index: number }[] {
  const t = fold(text), out: { amount: number; currency: string | null; index: number }[] = [];
  const take = (n: string, scale: string | undefined, cur: string | null, index: number) => {
    const v = parseNumber(n) * (scale ? SCALE[scale] : 1);
    if (Number.isFinite(v) && v > 0 && !out.some((x) => Math.abs(x.index - index) < 4)) out.push({ amount: v, currency: cur, index });
  };
  for (const m of t.matchAll(new RegExp(`([$€£₺¥])\\s?${NUM}\\s?${SCALES}\\b`, "g"))) take(m[2], m[3], CURRENCY[m[1]], m.index!);
  for (const m of t.matchAll(new RegExp(`\\b${NUM}\\s?${SCALES}\\s?(?:([$€£₺¥])|${WORDS}\\b)`, "g")))
    take(m[1], m[2], CURRENCY[m[3] ?? m[4]], m.index!);
  return out;
}

/** Trade bloc decides which compliance checklist applies. */
export const MARKETS: { name: string; bloc: "EU" | "UK" | "US" | "TR" | "GCC" | "OTHER"; words: string[] }[] = [
  { name: "European Union", bloc: "EU", words: ["european union", "europe$", "european", "avrupa", "eu$"] },
  { name: "Germany", bloc: "EU", words: ["german", "almanya"] },
  { name: "France", bloc: "EU", words: ["france", "french", "fransa"] },
  { name: "Italy", bloc: "EU", words: ["italy", "italian", "italya"] },
  { name: "Spain", bloc: "EU", words: ["spain", "spanish", "ispanya"] },
  { name: "Netherlands", bloc: "EU", words: ["netherlands", "dutch", "hollanda"] },
  { name: "Poland", bloc: "EU", words: ["poland", "polish$", "polonya"] },
  { name: "Sweden", bloc: "EU", words: ["sweden", "swedish", "isvec$"] },
  { name: "United Kingdom", bloc: "UK", words: ["united kingdom", "uk$", "britain", "england", "ingiltere", "birlesik krallik"] },
  { name: "United States", bloc: "US", words: ["united states", "usa$", "u.s.", "america", "amerika", "abd$"] },
  { name: "Türkiye", bloc: "TR", words: ["turkiye", "turkey", "turkish"] },
  { name: "United Arab Emirates", bloc: "GCC", words: ["united arab emirates", "uae$", "dubai", "birlesik arap"] },
  { name: "Saudi Arabia", bloc: "GCC", words: ["saudi", "suudi"] },
  { name: "Canada", bloc: "OTHER", words: ["canada", "kanada"] },
  { name: "Australia", bloc: "OTHER", words: ["australia", "avustralya"] },
  { name: "Japan", bloc: "OTHER", words: ["japan", "japon"] },
  { name: "India", bloc: "OTHER", words: ["india$", "indian", "hindistan"] },
  { name: "Brazil", bloc: "OTHER", words: ["brazil", "brezilya"] },
];
export const blocOf = (market: string) => MARKETS.find((m) => m.name === market)?.bloc ?? "OTHER";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Position of a stem at the start of a word, or -1. A trailing "$" asks for the whole word; " * " allows a few words in between. */
export function findWord(folded: string, stem: string): number {
  const whole = stem.endsWith("$");
  const m = new RegExp(`(?<![a-z0-9])${(whole ? stem.slice(0, -1) : stem).split(" * ").map(escape).join("[^.!?]{0,40}?(?<![a-z0-9])")}${whole ? "(?![a-z0-9])" : ""}`).exec(folded);
  return m ? m.index : -1;
}

export const PRODUCTS: { key: string; name: string; words: string[] }[] = [
  { key: "clothing", name: "clothing", words: ["cloth", "fashion", "apparel", "giyim", "kiyafet", "tekstil", "textile"] },
  { key: "electronics", name: "electronics", words: ["electronic", "elektronik", "headphone", "kulaklik", "smart home", "gadget", "laptop", "device", "cihaz"] },
  { key: "food", name: "food and drink", words: ["food", "gida", "yemek", "restaurant", "restoran", "coffee", "kahve", "beverage", "snack"] },
  { key: "cosmetics", name: "cosmetics", words: ["cosmetic", "kozmetik", "beauty", "skincare", "cilt bakim"] },
  { key: "software", name: "software", words: ["software", "yazilim", "saas$", "mobile app", "uygulama", "platform$"] },
  { key: "furniture", name: "furniture", words: ["furniture", "mobilya"] },
];
export const sectorOf = (text: string) => PRODUCTS.find((p) => p.words.some((w) => findWord(fold(text), w) >= 0));

export function parseParams(text: string, currency: string): Params {
  const t = fold(text), p: Params = {};
  const near = (i: number, words: RegExp) => words.test(t.slice(Math.max(0, i - 28), i));
  for (const m of parseMoney(text)) {
    const own = !m.currency || m.currency === currency;
    if (own && near(m.index, /(price|pricing|sell|fiyat)[^.]*$/)) p.unit_price ??= m.amount;
    else if (own && near(m.index, /(unit cost|cost per unit|birim maliyet)[^.]*$/)) p.unit_cost ??= m.amount;
    else if (own) p.budget ??= m.amount;
    else p.foreign_budget ??= { amount: m.amount, currency: m.currency! };
  }
  if (p.budget === undefined && !p.foreign_budget) {
    const m = new RegExp(`(?:budget|butce\\w*)(?: of| is|:)?\\s+${NUM}\\s?${SCALES}(?![\\w%])`).exec(t);
    if (m) p.budget = parseNumber(m[1]) * (m[2] ? SCALE[m[2]] : 1);
  }
  const time = /\b(\d{1,3})[\s-]?(day|gun|week|hafta|month|ay|quarter|ceyrek|year|yil)(?:s|lik|da|de|icinde)?\b/.exec(t);
  if (time) {
    const per: Record<string, number> = { day: 1 / 30, gun: 1 / 30, week: 1 / 4.345, hafta: 1 / 4.345, month: 1, ay: 1, quarter: 3, ceyrek: 3, year: 12, yil: 12 };
    p.timeline_months = Math.max(1, Math.round(Number(time[1]) * per[time[2]]));
  }
  const units = new RegExp(`\\b${NUM}\\s?${SCALES}\\s?(?:units?|pieces|adet)\\b`).exec(t);
  if (units) p.monthly_units = parseNumber(units[1]) * (units[2] ? SCALE[units[2]] : 1);
  const markets = MARKETS.filter((m) => m.words.some((w) => findWord(t, w) >= 0)).map((m) => m.name);
  if (markets.length) p.markets = markets;
  const product = sectorOf(text);
  if (product) p.product = product.name;
  return p;
}

/** External or irreversible actions. The engine prepares them; a person decides. */
export const ACTIONS: { kind: string; department: string; title: string; consequences: string; words: RegExp }[] = [
  { kind: "send_email", department: "marketing", title: "Send e-mail outside the company", words: /\b(send|gonder)\w*\b[^.]{0,40}\b(e-?mails?|e-?posta\w*|newsletters?|bulten\w*)|\b(e-?posta|bulten)\w*\b[^.]{0,30}\bgonder/,
    consequences: "Recipients receive the message under your company's name. It cannot be recalled." },
  { kind: "publish", department: "pr", title: "Publish content", words: /\b(publish|yayinla|post)\w*\b[^.]{0,40}\b(posts?|article|press|content|website|social|icerik\w*|basin|paylasim\w*)|\b(icerik|basin|paylasim)\w*\b[^.]{0,30}\byayinla/,
    consequences: "The content becomes public and may be copied or quoted even if you remove it later." },
  { kind: "purchase", department: "procurement", title: "Place a purchase", words: /\b(purchase|buy|satin al|siparis ver)\w*\b/,
    consequences: "Commits company money and can create an obligation to the supplier." },
  { kind: "transfer_money", department: "finance", title: "Transfer money", words: /\b(transfer|wire)\b[^.]{0,30}\b(money|funds|payment)|\bpay (the|our) (invoice|supplier)|\bpara (transfer|gonder)\w*|\bhavale\b/,
    consequences: "Money leaves the company account. Recovering a wrong transfer is slow and not guaranteed." },
  { kind: "sign_contract", department: "legal", title: "Sign a contract", words: /\bsign\b[^.]{0,30}\b(contract|agreement|lease|nda)|\b(sozlesme|kontrat)\w*\b[^.]{0,20}\bimzala/,
    consequences: "Creates binding legal obligations. Have a qualified lawyer review the text first." },
  { kind: "submit_legal", department: "legal", title: "Submit an official filing", words: /\b(file|submit)\b[^.]{0,40}\b(tax|trademark|patent|registration|court|legal document)|\b(beyanname|tescil|basvuru)\w*\b[^.]{0,20}\b(ver|gonder)/,
    consequences: "The filing becomes part of an official record and may carry penalties if it is wrong." },
  { kind: "delete_data", department: "it", title: "Delete company data", words: /\b(delete|erase|wipe|purge)\b[^.]{0,40}\b(data|database|records|files|customers?|documents?)|\bveri\w*\b[^.]{0,20}\bsil/,
    consequences: "Deleted data may not be recoverable." },
  { kind: "change_production", department: "it", title: "Change a production system", words: /\b(deploy|migrate|shut down|restart)\b[^.]{0,40}\b(production|server|live|website|system)|\bcanli\w*\b[^.]{0,20}\b(al|degistir)/,
    consequences: "Can interrupt service for customers. Have a rollback plan ready." },
];
export const detectActions = (text: string) => ACTIONS.filter((a) => a.words.test(fold(text)));
