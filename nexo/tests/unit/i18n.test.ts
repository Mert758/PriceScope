import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import ar from "@/i18n/ar";
import de from "@/i18n/de";
import en from "@/i18n/en";
import es from "@/i18n/es";
import tr from "@/i18n/tr";
import { INTENTS, Ledger, answer, recommend, type Value } from "@engine";
import { buildDemo } from "@/data/demo";

type Tree = { [k: string]: string | Tree };
const flat = (t: Tree, p = ""): Record<string, string> => Object.assign({}, ...Object.entries(t).map(([k, v]) => (typeof v === "string" ? { [p + k]: v } : flat(v, `${p}${k}.`))));
const source = flat(en), vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join();
const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !f.includes("i18n")).map((f) => readFileSync(`src/${f}`, "utf8")).join("\n");

describe.each(Object.entries({ tr, de, es, ar }))("%s", (_, l) => {
  const x = flat(l as Tree);
  it("has every text with the same placeholders", () => {
    expect(Object.keys(x).sort()).toEqual(Object.keys(source).sort());
    expect(Object.keys(source).filter((k) => vars(x[k]) !== vars(source[k]))).toEqual([]);
    expect(Object.keys(x).filter((k) => !x[k].trim())).toEqual([]);
  });
  it("is translated", () => {
    const same = Object.keys(source).filter((k) => x[k] === source[k] && /[a-z]{4,} [a-z]{3,}/i.test(source[k].replace(/\{\{\w+\}\}/g, "")));
    expect(same).toEqual([]);
  });
});
it("every text used in the code exists", () => {
  const used = [...files.matchAll(/\bt\(\s*"([a-z][\w.]+)"/gi)].map((m) => m[1]);
  expect(used.length).toBeGreaterThan(300);
  expect([...new Set(used)].filter((k) => !(k in source))).toEqual([]);
});
it("every engine result has its sentences, with all values filled in", () => {
  const miss: string[] = [], fits = (k: string, p: Record<string, Value> = {}) => { if (!(k in source)) miss.push(k); else for (const v of vars(source[k]).split(",").filter(Boolean)) if (!(v in p)) miss.push(`${k}:${v}`); };
  for (const day of ["2026-12-24", "2026-03-31", "2027-01-02", "2027-08-15"]) {
    const l = new Ledger(buildDemo(day));
    const rec = (r: ReturnType<typeof recommend>[number]) => { for (const s of ["title", "what", "why", "action"]) fits(`rec.${r.type}.${s}`, r.params); r.evidence.forEach((e) => fits(`ev.${e.label}`)); };
    recommend(l, day).forEach(rec);
    for (const i of INTENTS) for (const q of ["", "last month"]) for (const b of answer(l, day, q || en.ai.q[i], i).blocks) {
      if (b.t === "say") fits(`ans.${b.key}`, b.params); else if (b.t === "calc") fits(`calc.${b.key}`, b.params); else if (b.t === "rec") rec(b.rec); else b.columns.forEach((c) => fits(`col.${c}`));
    }
  }
  expect(miss).toEqual([]);
});
it("the built-in analyst understands its own suggested questions in every language", async () => {
  const { detectIntent } = await import("@engine");
  const wrong = Object.entries({ en, tr, de, es, ar }).flatMap(([lang, l]) => INTENTS.filter((i) => detectIntent(l.ai.q[i]) !== i).map((i) => `${lang}: ${l.ai.q[i]} -> ${detectIntent(l.ai.q[i])}`));
  expect(wrong).toEqual([]);
});
