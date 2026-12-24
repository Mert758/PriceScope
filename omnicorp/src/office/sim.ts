// The office floor: who is where and what they do next. No drawing here, so it can be tested.
import { DEPARTMENTS } from "@engine/departments/index.ts";

export const GW = 20, GH = 16;
export type Doing = "work" | "coffee" | "sit" | "stroll" | "chat" | "walk";
export type Dir = "+x" | "-x" | "+y" | "-y";
export interface Spot { id: string; kind: "desk" | "coffee" | "sofa" | "meeting" | "view"; x: number; y: number; at: [number, number]; dir: Dir; owner?: number }
export interface Person {
  i: number; slug: string; x: number; y: number; dir: Dir; path: [number, number][]; plan: Exclude<Doing, "walk">; doing: Doing; left: number; spot: Spot | null; seated: boolean;
  cup: number; step: number; speed: number; partner: number; wave: number; bubble: string; busy: boolean; /** The job ended: finish the way to the desk, then relax. */ release: boolean;
}

export const CLUSTERS: [number, number][] = [[2, 6], [8, 6], [14, 6], [4, 11], [10, 11]];
const solid = new Set<number>(), key = (x: number, y: number) => y * GW + x;
const block = (x: number, y: number, w = 1, d = 1) => { for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) solid.add(key(x + a, y + b)); };
export const SPOTS: Spot[] = [];
CLUSTERS.forEach(([cx, cy], c) => {
  block(cx, cy + 1, 4, 2);
  [[0, 0], [2, 0], [0, 3], [2, 3]].forEach(([a, b], k) => SPOTS.push({ id: `desk${c * 4 + k}`, kind: "desk", x: cx + a + 0.42, y: cy + b + (b ? -0.12 : 0.12), at: [cx + a, cy + b], dir: b ? "-y" : "+y", owner: c * 4 + k }));
});
block(1, 0, 7);                                  // kitchen counter and fridge
[2, 3, 4].forEach((x) => SPOTS.push({ id: `coffee${x}`, kind: "coffee", x, y: 1, at: [x, 1], dir: "-y" }));
block(10, 1, 4); block(15, 2, 1, 3); block(11, 3, 2);   // two sofas and a low table
[10, 11, 12, 13].forEach((x) => SPOTS.push({ id: `sofaA${x}`, kind: "sofa", x, y: 1.22, at: [x, 2], dir: "+y" }));
[2, 3, 4].forEach((y) => SPOTS.push({ id: `sofaB${y}`, kind: "sofa", x: 14.8, y, at: [14, y], dir: "-x" }));
block(16, 12, 2, 2);                             // meeting table
([[16, 11, "+y"], [17, 11, "+y"], [16, 14, "-y"], [17, 14, "-y"], [15, 12, "+x"], [15, 13, "+x"], [18, 12, "-x"], [18, 13, "-x"]] as [number, number, Dir][]).forEach(([x, y, dir]) => SPOTS.push({ id: `meet${x}-${y}`, kind: "meeting", x, y, at: [x, y], dir }));
[3, 6, 9, 12].forEach((y) => SPOTS.push({ id: `view${y}`, kind: "view", x: 0, y, at: [0, y], dir: "-x" }));
export const PLANTS: [number, number][] = [[0, 0], [9, 0], [19, 0], [0, 15], [19, 9], [9, 15], [19, 15], [8, 11]];
PLANTS.forEach(([x, y]) => block(x, y));
export const isSolid = (x: number, y: number) => x < 0 || y < 0 || x >= GW || y >= GH || solid.has(key(x, y));
const seatTiles = new Set(SPOTS.filter((s) => s.kind === "desk" || s.kind === "meeting").map((s) => key(...s.at)));

/** Shortest way over free tiles. Goes around chairs when it can. */
export function route(from: [number, number], to: [number, number]): [number, number][] | null {
  const a = key(...from), b = key(...to), cost = new Map([[a, 0]]), prev = new Map<number, number>(), open = [a];
  while (open.length) {
    let m = 0; for (let i = 1; i < open.length; i++) if (cost.get(open[i])! < cost.get(open[m])!) m = i;
    const c = open.splice(m, 1)[0]; if (c === b) break; const x = c % GW, y = Math.floor(c / GW);
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (isSolid(nx, ny)) continue; const n = key(nx, ny), v = cost.get(c)! + (seatTiles.has(n) && n !== b ? 6 : 1);
      if (v < (cost.get(n) ?? Infinity)) { cost.set(n, v); prev.set(n, c); if (!open.includes(n)) open.push(n); }
    }
  }
  if (!cost.has(b)) return null;
  const out: [number, number][] = []; for (let c = b; c !== a; c = prev.get(c)!) out.unshift([c % GW, Math.floor(c / GW)]); return out;
}

const TIME: Record<Exclude<Doing, "walk">, [number, number]> = { work: [9, 24], coffee: [4, 6], sit: [7, 16], stroll: [1.5, 5], chat: [5, 9] };
export class Office {
  people: Person[]; private rnd: () => number;
  /** Departments with real work: they go to their desk and stay there until it is done. */
  private jobs = new Set<string>();
  constructor(rnd: () => number = Math.random) {
    this.rnd = rnd;
    this.people = DEPARTMENTS.map((d, i) => {
      const s = SPOTS[i]; return { i, slug: d.slug, x: s.x, y: s.y, dir: s.dir, path: [], plan: "work", doing: "work", left: 1 + rnd() * 12, spot: s, seated: true, cup: 0, step: 0, speed: 1.25 + rnd() * 0.5, partner: -1, wave: 0, bubble: "", busy: false, release: false };
    });
    // Do not open on a room full of statues: some people are already elsewhere.
    for (let i = 0; i < 9; i++) { const p = this.people[(i * 7 + 1) % 20]; this.choose(p); if (p.path.length) { [p.x, p.y] = p.path[Math.floor(p.path.length * 0.6)]; p.path = p.path.slice(Math.floor(p.path.length * 0.6) + 1); } }
  }
  setJobs(slugs: Iterable<string>) {
    this.jobs = new Set(slugs);
    for (const p of this.people) { const b = this.jobs.has(p.slug); if (b) p.release = false; if (b && !p.busy) { p.busy = true; if (p.plan !== "work") this.go(p, "work", SPOTS[p.i]); } else if (!b && p.busy && !p.release) { p.release = true; p.left = Math.max(p.left, 1.5); if (p.doing === "work") p.left = 1.5; } }
  }
  private free(kind: Spot["kind"]) { const used = new Set(this.people.map((p) => p.spot?.id)); return SPOTS.filter((s) => s.kind === kind && !used.has(s.id)); }
  private any<T>(a: T[]): T | undefined { return a[Math.floor(this.rnd() * a.length)]; }
  private tile(p: Person): [number, number] { if (p.seated && p.spot) return p.spot.at; return [Math.round(p.x), Math.round(p.y)]; }
  private go(p: Person, plan: Person["plan"], spot: Spot | null, to?: [number, number]) {
    const path = route(this.tile(p), to ?? spot!.at); if (!path) return false;
    if (p.partner >= 0) { const o = this.people[p.partner]; if (o.partner === p.i) { o.partner = -1; o.bubble = ""; o.left = Math.min(o.left, 1); } }
    Object.assign(p, { plan, spot, path: p.seated ? [this.tile(p), ...path] : path, doing: "walk", seated: false, partner: -1, bubble: "" }); return true;
  }
  private choose(p: Person): void {
    if (p.busy) { this.go(p, "work", SPOTS[p.i]); return; }
    const r = this.rnd(), last = p.plan;
    if (last !== "work" && r < 0.42) { this.go(p, "work", SPOTS[p.i]); return; }
    if (last === "coffee" || (last !== "sit" && r < 0.6)) { const s = this.any([...this.free("sofa"), ...this.free("meeting")]); if (s && (last !== "coffee" || this.rnd() < 0.55)) { this.go(p, "sit", s); return; } }
    if (!p.cup && r < 0.82) { const s = this.any(this.free("coffee")); if (s) { this.go(p, "coffee", s); return; } }
    if (r < 0.9) {                                       // walk over to someone who stands or sits around
      const o = this.any(this.people.filter((o) => o !== p && !o.busy && o.partner < 0 && o.doing !== "walk" && o.doing !== "coffee")), t = o && this.tile(o);
      const side = t && this.any(([[t[0] + 1, t[1]], [t[0] - 1, t[1]], [t[0], t[1] + 1], [t[0], t[1] - 1]] as [number, number][]).filter(([x, y]) => !isSolid(x, y) && !this.people.some((q) => q !== p && Math.abs(q.x - x) < 0.6 && Math.abs(q.y - y) < 0.6)));
      if (o && side && this.go(p, "chat", null, side)) { p.partner = o.i; return; }
    }
    const v = this.any(this.free("view")); if (v && this.rnd() < 0.35) { this.go(p, "stroll", v); return; }
    for (let k = 0; k < 8; k++) { const x = Math.floor(this.rnd() * GW), y = Math.floor(this.rnd() * GH); if (!isSolid(x, y) && !seatTiles.has(key(x, y)) && this.go(p, "stroll", null, [x, y])) return; }
  }
  private arrive(p: Person) {
    p.doing = p.plan; const [a, b] = TIME[p.plan]; p.left = a + this.rnd() * (b - a);
    if (p.spot) { p.x = p.spot.x; p.y = p.spot.y; p.dir = p.spot.dir; p.seated = ["desk", "sofa", "meeting"].includes(p.spot.kind); }
    if (p.plan === "chat") {
      const o = this.people[p.partner];
      if (!o || o.busy || o.doing === "walk" || o.partner >= 0 || Math.hypot(o.x - p.x, o.y - p.y) > 1.9) { p.partner = -1; p.plan = p.doing = "stroll"; p.left = 1; return; }
      o.partner = p.i; o.left = Math.max(o.left, p.left + 0.5); const dx = o.x - p.x, dy = o.y - p.y; p.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "+x" : "-x") : dy > 0 ? "+y" : "-y";
      if (!o.seated) o.dir = { "+x": "-x", "-x": "+x", "+y": "-y", "-y": "+y" }[p.dir] as Dir;
    }
  }
  step(dt: number) {
    for (const p of this.people) {
      p.cup = Math.max(0, p.cup - dt); p.wave = Math.max(0, p.wave - dt);
      if (p.doing === "walk") {
        let go = p.speed * (p.busy ? 1.9 : 1) * dt; p.step += go;
        while (go > 0 && p.path.length) { const [tx, ty] = p.path[0], dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy); if (d > 0.01) p.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "+x" : "-x") : dy > 0 ? "+y" : "-y"; if (d <= go) { p.x = tx; p.y = ty; go -= d; p.path.shift(); } else { p.x += (dx / d) * go; p.y += (dy / d) * go; go = 0; } }
        if (!p.path.length) this.arrive(p); continue;
      }
      if (p.busy && p.doing === "work") { if (p.release && (p.left -= dt) <= 0) { p.busy = p.release = false; p.wave = 1.6; p.left = 2 + this.rnd() * 6; } else if (p.release) p.left = Math.min(p.left, 2.5); continue; }
      p.left -= dt; if (p.doing === "chat") { const mine = Math.floor(p.left * 0.7) % 2 === 0; p.bubble = mine ? "talk" : ""; const o = this.people[p.partner]; if (o && o.partner === p.i) o.bubble = mine ? "" : "talk"; }
      if (p.left <= 0) { if (p.doing === "coffee") p.cup = 22 + this.rnd() * 20; if (p.partner >= 0) { const o = this.people[p.partner]; if (o.partner === p.i) { o.partner = -1; o.bubble = ""; } p.partner = -1; p.bubble = ""; } this.choose(p); if ((p.doing as Doing) !== "walk") p.left = 2; }
    }
  }
}
