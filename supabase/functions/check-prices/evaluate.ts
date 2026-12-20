// Pure decision logic: given old and new competitor prices, which alerts and phone alarms fire?
import type { Product, Rules } from "../_shared/workspace.ts";

export type Change = { pid: string; prod: string; cid: string; comp: string; from: number | null; to: number; pct: number | null };
export type Alert = { kind: "change" | "alarm"; push: boolean; reason: "move" | "below" | "undercut" | "any"; change: Change; limit?: number };

export function evaluate(p: Product, compName: (cid: string) => string, oldC: Record<string, number>, newC: Record<string, number>, rules: Rules): Alert[] {
  const out: Alert[] = [];
  for (const [cid, to] of Object.entries(newC)) {
    const from = oldC[cid] ?? null;
    if (from === to) continue;
    const pct = from ? ((to - from) / from) * 100 : null;
    const change: Change = { pid: p.id, prod: p.name, cid, comp: compName(cid), from, to, pct };
    // general rules: any change, or a drop of at least dropPct %
    const ruleHit = from != null && (rules.anyChange || (pct != null && pct <= -(rules.dropPct ?? 3)));
    // the product's own alarm
    const a = p.alarm;
    let alarm: Alert | null = null;
    if (a?.type === "below" && a.value && to <= a.value && (from == null || from > a.value)) {
      alarm = { kind: "alarm", push: true, reason: "below", change, limit: a.value };
    } else if (a?.type === "undercut" && p.me > 0 && to < p.me && (from == null || from >= p.me)) {
      alarm = { kind: "alarm", push: true, reason: "undercut", change };
    } else if (a?.type === "any" && from != null) {
      alarm = { kind: "alarm", push: true, reason: "any", change };
    }
    if (alarm) out.push(alarm);
    else if (ruleHit) out.push({ kind: "change", push: rules.push !== false, reason: "move", change });
  }
  return out;
}
