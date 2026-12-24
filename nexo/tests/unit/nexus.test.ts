import { describe, expect, it } from "vitest";
import { INTENTS, Ledger, recommend } from "@engine";
import { buildDemo } from "@/data/demo";
import en from "@/i18n/en";
import { DEPARTMENTS, DEPT_IDS, OWNER, TOOL_DEPT, forIntent, readDepartment } from "@/nexus/departments";

const T = "2026-12-24", ledger = new Ledger(buildDemo(T)), recs = recommend(ledger, T), ctx = { ledger, today: T, tasks: [], recs };
const has = (k: string) => k.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown> | undefined)?.[p], en);

describe("departments", () => {
  it("are twenty-one, with name, description and valid links", () => {
    expect(new Set(DEPT_IDS).size).toBe(21);
    for (const d of DEPARTMENTS) { expect(has(`nx.dept.${d.id}`)).toBeTruthy(); expect(has(`nx.about.${d.id}`)).toBeTruthy(); d.links.forEach((l) => expect(DEPT_IDS).toContain(l)); expect(d.links).not.toContain(d.id); }
  });
  it("show the engine's own figures", () => {
    const f = readDepartment(DEPARTMENTS.find((d) => d.id === "finance")!, ctx), net = f.facts.find((x) => x.label === "metric.netProfit")!;
    expect(net.value.v).toBe(ledger.summary({ from: "2026-11-25", to: T }).netProfit);
  });
  it("name every figure, and return only finite numbers", () => {
    for (const d of DEPARTMENTS) for (const f of readDepartment(d, ctx).facts) { expect(typeof has(f.label), f.label).toBe("string"); if (typeof f.value.v === "number") expect(Number.isFinite(f.value.v)).toBe(true); }
  });
  it("admit it when they have no data", () => {
    for (const d of DEPARTMENTS.filter((x) => !x.read)) { const r = readDepartment(d, ctx); expect(r).toMatchObject({ status: "standby", facts: [], findings: [] }); expect(has(`nx.missing.${d.id}`)).toBeTruthy(); }
    const empty = { ...ctx, recs: [], ledger: new Ledger({ ...ledger.ds, sales: [], expenses: [], invoices: [], cash: [] }) };
    for (const d of DEPARTMENTS) expect(readDepartment(d, empty)).toMatchObject({ status: "standby", facts: [] });
  });
  it("leave no question and no finding without an owner", () => {
    for (const i of INTENTS) expect(forIntent(i).length, i).toBeGreaterThan(0);
    for (const r of recs) { expect(DEPARTMENTS.find((d) => d.id === OWNER[r.type])!.recs).toContain(r.type); expect(has(`nx.opp.${r.type}`)).toBeTruthy(); expect(has(`nx.risk.${r.type}`)).toBeTruthy(); }
    for (const d of Object.values(TOOL_DEPT)) expect(DEPT_IDS).toContain(d);
  });
});
