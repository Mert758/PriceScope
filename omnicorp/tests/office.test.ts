import assert from "node:assert/strict";
import { test } from "node:test";
import { isSolid, Office, route, SPOTS } from "../src/office/sim.ts";
const seeded = (s: number) => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
test("every seat and the coffee machine can be reached", () => { for (const s of SPOTS) { assert.ok(!isSolid(...s.at), s.id); assert.ok(route([1, 4], s.at), s.id); } });
test("20 minutes of office life: nobody walks through furniture, shares a seat or freezes", () => {
  const o = new Office(seeded(7)), seen = new Map(o.people.map((p) => [p.i, new Set<string>()])), idle = o.people.map(() => 0);
  for (let i = 0; i < 20 * 60 * 20; i++) {
    const was = o.people.map((p) => p.x + p.y); o.step(0.05);
    const spots = o.people.map((p) => p.spot?.id).filter(Boolean); assert.equal(new Set(spots).size, spots.length, "two people on one spot");
    o.people.forEach((p, k) => { seen.get(p.i)!.add(p.doing); idle[k] = was[k] === p.x + p.y ? idle[k] + 0.05 : 0; assert.ok(idle[k] < 60, `${p.slug} froze: ${p.doing}`); for (const [x, y] of p.path) assert.ok(!isSolid(x, y)); });
  }
  for (const [i, s] of seen) for (const d of ["work", "coffee", "sit", "stroll", "chat"]) assert.ok(s.has(d), `${i} never did ${d}`);
});
test("work that ends before the person arrives still brings them to the desk once", () => {
  const o = new Office(seeded(5)); for (let i = 0; i < 1500; i++) o.step(0.05); o.setJobs(["legal"]); o.setJobs([]); const p = o.people.find((p) => p.slug === "legal")!; let sat = false;
  for (let i = 0; i < 800; i++) { o.step(0.05); sat ||= p.busy && p.seated; } assert.ok(sat && !p.release);
});
test("a command sends departments to their desks until they are done", () => {
  const o = new Office(seeded(3)); for (let i = 0; i < 2000; i++) o.step(0.05); o.setJobs(["finance", "hr"]); for (let i = 0; i < 400; i++) o.step(0.05);
  for (const s of ["finance", "hr"]) { const p = o.people.find((p) => p.slug === s)!; assert.ok(p.busy && p.seated && p.doing === "work" && p.spot!.owner === p.i, s); }
  o.setJobs([]); for (let i = 0; i < 80; i++) o.step(0.05); assert.ok(o.people.every((p) => !p.busy));
});
