import { describe, expect, it } from "vitest";
import { INTENTS, Ledger, recommend } from "@engine";
import { buildDemo } from "@/data/demo";
import en from "@/i18n/en";
import { DESKS, H, Office, W, isFree, way, type Doing } from "@/nexus/office";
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

describe("the office floor", () => {
  const seeded = (n: number) => () => { n = (n * 1664525 + 1013904223) % 4294967296; return n / 4294967296; };
  it("has a desk for everybody, and every place can be reached", () => {
    expect(new Set(DESKS.map((d) => d.id))).toEqual(new Set(DEPT_IDS));
    for (const d of DESKS) expect(way({ x: 16, y: 13 }, { x: d.x, y: d.y + 1 }).length, d.id).toBeGreaterThan(0);
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (isFree({ x, y }) && (x !== 16 || y !== 13)) expect(way({ x: 16, y: 13 }, { x, y }).length, `${x},${y}`).toBeGreaterThan(0);
  });
  it("keeps people out of the furniture, off each other's seats, and gives them a varied day", () => {
    const o = new Office(seeded(7)), seen = new Map(o.people.map((p) => [p.id, new Set<Doing>()])), working: number[] = [];
    for (let i = 0; i < 20 * 60 * 10; i++) {
      o.step(0.05);
      const sitting = new Set<string>();
      for (const p of o.people) {
        seen.get(p.id)!.add(p.doing);
        if (p.doing === "walk") continue;
        const k = `${p.x},${p.y}`;
        expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
        if (p.doing === "stroll") expect(isFree(p)).toBe(true); else { expect(sitting.has(k), `${k} ${p.doing}`).toBe(false); sitting.add(k); }
        if (p.doing === "work") expect(p).toMatchObject({ x: p.seat.x, y: p.seat.y });
      }
      if (i % 20 === 0) working.push(o.people.filter((p) => p.doing === "work").length);
    }
    for (const [id, s] of seen) expect(s.has("work") && s.has("walk"), id).toBe(true);
    expect([...seen.values()].filter((s) => s.has("coffee")).length).toBeGreaterThan(15);
    expect([...seen.values()].filter((s) => s.has("sofa")).length).toBeGreaterThan(8);
    const mean = working.reduce((a, b) => a + b, 0) / working.length;
    expect(mean).toBeGreaterThan(10); expect(mean).toBeLessThan(18);
  });
  it("brings those a command needs to their desks, and keeps them there", () => {
    const o = new Office(seeded(3)); for (let i = 0; i < 900; i++) o.step(0.05);
    const need = new Set(["finance", "marketing", "ceo"] as const); for (let i = 0; i < 260; i++) o.step(0.05, need);
    for (let i = 0; i < 1500; i++) { o.step(0.05, need); for (const p of o.people) if ((need as Set<string>).has(p.id)) expect(p.doing).toBe("work"); }
  });
});
