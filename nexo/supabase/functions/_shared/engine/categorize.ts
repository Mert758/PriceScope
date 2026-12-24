import type { ExpenseCategory } from "./types.ts";

// Keyword rules in the five interface languages plus common vendor names.
// Order matters: the first match wins, so specific groups come before general ones.
const RULES: [ExpenseCategory, RegExp][] = [
  ["payroll", /payroll|salar|wage|staff|maaş|maas|personel|sgk|gehalt|löhn|lohn|nómina|nomina|sueldo|رواتب|راتب/],
  ["rent", /\brent\b|lease|landlord|kira|miete|pacht|alquiler|arrendamiento|إيجار|ايجار/],
  ["taxes", /\bvat\b|\btax|vergi|\bkdv\b|steuer|finanzamt|impuesto|\biva\b|ضريب/],
  ["insurance", /insur|sigorta|versicherung|seguro|تأمين/],
  ["bank_fees", /bank fee|card fee|stripe|paypal|iyzico|sumup|commission|komisyon|gebühr|comisi[oó]n|bank|banka|رسوم/],
  ["utilities", /electric|water|\bgas\b|energy|internet|phone|telecom|vodafone|elektrik|\bsu\b|doğalgaz|dogalgaz|strom|wasser|telefon|electricidad|\bagua\b|كهرباء|مياه|هاتف/],
  ["marketing", /marketing|advert|\bads?\b|meta ads|google ads|facebook|instagram|reklam|werbung|publicidad|flyer|إعلان|تسويق/],
  ["software", /software|subscription|saas|hosting|domain|microsoft|adobe|google workspace|shopify|slack|yazılım|yazilim|abonelik|lizenz|suscripci|اشتراك|برنامج/],
  ["delivery", /deliver|courier|shipping|freight|uber eats|doordash|wolt|dhl|fedex|\bups\b|kargo|kurye|versand|lieferdienst|envío|envio|mensajer|توصيل|شحن/],
  ["maintenance", /repair|maint|cleaning|plumb|tamir|bakım|bakim|temizlik|reparatur|wartung|reinigung|reparaci|limpieza|صيانة|تنظيف/],
  ["professional", /account(ant|ing)|lawyer|legal|consult|notar|muhasebe|avukat|danışman|danisman|steuerberater|anwalt|contable|abogado|محاسب|محام/],
  ["travel", /travel|flight|hotel|taxi|fuel|petrol|parking|seyahat|uçak|yakıt|akaryakıt|otopark|reise|tankstelle|viaje|combustible|سفر|وقود/],
  ["inventory", /inventory|stock|wholesale|supplier|ingredient|produce|seafood|fish|meat|dairy|bakery|beverage|stok|toptan|malzeme|gıda|gida|hal\b|ware(n|neinkauf)|großhandel|metro|mercanc|proveedor|mayorista|بضاعة|مخزون|مورد/],
];

/** Suggested category from vendor and description, or null when nothing matches. */
export function categorize(...parts: (string | null | undefined)[]): ExpenseCategory | null {
  const s = parts.filter(Boolean).join(" ").toLocaleLowerCase("en").replace(/i̇/g, "i");
  if (!s.trim()) return null;
  return RULES.find(([, re]) => re.test(s))?.[0] ?? null;
}
