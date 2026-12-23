import { bySlug, DEPARTMENTS } from "./departments/index.ts";
import { GENERAL, INTENTS, type Intent } from "./intents.ts";
import { detectActions, findWord, parseParams } from "./parse.ts";
import type { Params } from "./types.ts";
import { fold } from "./util.ts";

export interface PlannedTask { slug: string; title: string; objective: string; reason: string; dependsOn: string[]; stage: number }
export interface Plan {
  intent: string; label: string; outcome: string; confidence: number;
  params: Params; tasks: PlannedTask[]; actions: string[]; skipped: { slug: string; reason: string }[];
}
export interface PlanOptions {
  currency: string;
  /** Department slugs switched off in the settings. */
  disabled?: string[];
  /** Exact departments chosen by a person. */
  only?: string[];
  /** A selection proposed by the AI model; checked here like any other input. */
  proposal?: { intent?: string; departments: { slug: string; objective?: string }[] };
}

export function detectIntent(text: string): { intent: Intent; confidence: number } {
  const t = fold(text);
  const scored = INTENTS.map((intent, order) => {
    const hits = intent.words.filter((w) => findWord(t, w) >= 0);
    return { intent, order, score: hits.reduce((s, w) => s + w.split(" ").length, 0) };
  }).sort((a, b) => b.score - a.score || a.order - b.order);
  const [a, b] = scored;
  if (!a.score) return { intent: GENERAL, confidence: 0 };
  return { intent: a.intent, confidence: Math.min(95, 55 + 15 * (a.score - (b?.score ?? 0)) + 5 * a.score) };
}

/** Departments the command names, with the words that name them; and those it rules out. */
export function mentioned(text: string) {
  const t = fold(text), hits: Record<string, string[]> = {}, excluded: string[] = [];
  for (const d of DEPARTMENTS) {
    const own = [fold(d.name), ...d.keywords];
    for (const k of own) {
      const i = findWord(t, k);
      if (i < 0) continue;
      if (/(without|excluding|except|no|not|skip)( the| any| our)? $/.test(t.slice(Math.max(0, i - 18), i)) ||
          /^\S* (haric|olmadan|olmasin)/.test(t.slice(i))) { excluded.push(d.slug); break; }
      const word = /^[^\s,.;:!?]+/.exec(t.slice(i).replace(/^\s+/, ""))?.[0] ?? k;
      const full = k.replace("$", "").trim();
      (hits[d.slug] ??= []).push(full.includes(" ") ? full : word);
    }
    if (excluded.includes(d.slug)) delete hits[d.slug];
  }
  return { hits, excluded };
}

/** Dependencies between the chosen departments, and the stage each one runs in. */
export function arrange(slugs: string[]) {
  const set = new Set(slugs), dep: Record<string, string[]> = {}, stage: Record<string, number> = {};
  for (const s of slugs) dep[s] = bySlug[s].needs.filter((n) => set.has(n));
  const visit = (s: string, path: string[]): number => {
    if (path.includes(s)) throw new Error(`Circular dependency: ${[...path, s].join(" > ")}`);
    return (stage[s] ??= dep[s].length ? 1 + Math.max(...dep[s].map((n) => visit(n, [...path, s]))) : 0);
  };
  slugs.forEach((s) => visit(s, []));
  return { dep, stage };
}

export function plan(text: string, o: PlanOptions): Plan {
  const { intent: found, confidence } = detectIntent(text);
  const params = parseParams(text, o.currency);
  const { hits, excluded } = mentioned(text);
  const valid = (o.proposal?.departments ?? []).filter((d) => bySlug[d.slug]);
  const intent = (valid.length && INTENTS.find((i) => i.id === o.proposal?.intent)) || found;
  const chosen = new Map<string, { objective: string; reason: string }>();
  const add = (slug: string, reason: string, objective?: string) => {
    if (!chosen.has(slug)) chosen.set(slug, { reason, objective: objective || intent.tasks[slug] || bySlug[slug].defaultObjective });
  };
  const words = (slug: string) => `Named in the command: ${[...new Set(hits[slug])].slice(0, 3).map((w) => `“${w}”`).join(", ")}`;
  if (o.only?.length) o.only.filter((s) => bySlug[s]).forEach((s) => add(s, "Chosen by you"));
  else if (valid.length) {
    valid.forEach((d) => add(d.slug, "Selected by the AI model", d.objective?.slice(0, 300)));
    Object.keys(hits).forEach((s) => add(s, words(s)));
  } else {
    Object.keys(intent.tasks).forEach((s) => add(s, hits[s] ? words(s) : `Part of “${intent.label}”`));
    Object.keys(hits).forEach((s) => add(s, words(s)));
  }
  // Several departments at once need someone to combine the work.
  if (!o.only?.length && chosen.size >= 4) add("ceo", "Combines the results of several departments");
  const skipped: Plan["skipped"] = [];
  for (const s of [...chosen.keys()]) {
    const reason = !o.only?.length && excluded.includes(s) ? "Excluded in the command" : o.disabled?.includes(s) ? "Switched off in the settings" : null;
    if (reason) { chosen.delete(s); skipped.push({ slug: s, reason }); }
  }
  const slugs = DEPARTMENTS.map((d) => d.slug).filter((s) => chosen.has(s));
  const { dep, stage } = arrange(slugs);
  const tasks = slugs.map((slug) => {
    const { objective, reason } = chosen.get(slug)!;
    return { slug, objective, reason, dependsOn: dep[slug], stage: stage[slug], title: objective.replace(/\.$/, "").slice(0, 140) };
  }).sort((a, b) => a.stage - b.stage);
  return {
    intent: intent.id, label: intent.label, outcome: intent.outcome, params, tasks, skipped, actions: detectActions(text).map((a) => a.kind),
    confidence: o.only?.length ? 100 : valid.length ? 80 : confidence || (tasks.length ? 40 : 0),
  };
}
