import { PLAN, planLines } from "../lib/planinfo.ts";
import { C } from "./copy.ts";
import type { Lang } from "./text.ts";
/** Plan contents while there is no database yet. Same values as in the migration; prices are set by the administrator. */
const PLANS = [{ id: "starter", companies: 1, members: 2, commands: 100, own_ai: true, recommended: false }, { id: "pro", companies: 3, members: 10, commands: 500, own_ai: true, recommended: true }, { id: "business", companies: 10, members: 50, commands: 3000, own_ai: true, recommended: false }];
export default function StaticPlans({ lang }: { lang: Lang }) { return <div className="mt-8 grid gap-px border border-line bg-line md:grid-cols-3">{PLANS.map((p) => <div key={p.id} className="bg-[#0a111b] p-6"><h3 className="flex justify-between text-lg font-semibold">{PLAN[p.id]}{p.recommended && <span className="text-sm text-blue">{lang === "tr" ? "Önerilen" : "Recommended"}</span>}</h3><p className="mt-2 text-lg text-soft">{C[lang].soonPrice}</p><ul className="mt-5 space-y-1.5 text-mist">{planLines(p, lang === "tr").map((x) => <li key={x}>{x}</li>)}</ul></div>)}</div>; }
