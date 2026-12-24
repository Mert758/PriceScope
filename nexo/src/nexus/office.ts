import { DEPT_IDS, type DeptId } from "./departments";

/*
 * The office floor: one small person per department who works, makes coffee, sits down and strolls about. This file only
 * decides who goes where; office-floor.tsx draws it. The people are decoration. What is real: whoever takes part in a
 * running command goes to the desk and stays there until it is finished.
 */
export const W = 22, H = 14;
export type Doing = "work" | "walk" | "coffee" | "sofa" | "chat" | "stroll";
/** 0 = +x, 1 = +y, 2 = -x, 3 = -y. */
export type Face = 0 | 1 | 2 | 3;
export interface Cell { x: number; y: number }
interface Spot extends Cell { face: Face }
export interface Person { id: DeptId; seat: Spot; x: number; y: number; face: Face; doing: Doing; then: Doing; until: number; path: Cell[]; spot: string | null; cup: number; turn: Face }

const key = (c: Cell) => `${c.x},${c.y}`;
/** The CEO assistant has the corner room, everybody else a place in one of four rows. */
export const DESKS: { id: DeptId; x: number; y: number }[] = [{ id: "ceo", x: 18, y: 10 }, ...DEPT_IDS.filter((d) => d !== "ceo").map((id, i) => ({ id, x: 1 + (i % 5) * 3, y: 1 + Math.floor(i / 5) * 3 }))];
export const COUNTER: Cell[] = [17, 18, 19, 20].map((x) => ({ x, y: 0 })), SOFA: Cell[] = [17, 18, 19].map((x) => ({ x, y: 5 })), TABLES: Cell[] = [{ x: 18, y: 7 }], BAR: Cell[] = [{ x: 18, y: 3 }], GLASS: Cell[] = [17, 18, 19, 20, 21].map((x) => ({ x, y: 9 })), PLANTS: Cell[] = [{ x: 0, y: 0 }, { x: 21, y: 4 }, { x: 21, y: 13 }, { x: 0, y: 13 }];
const SPOTS: Record<"coffee" | "sofa" | "chat", Spot[]> = {
  coffee: [18, 19, 20].map((x) => ({ x, y: 1, face: 3 })), sofa: SOFA.map((c) => ({ ...c, face: 1 })), chat: [{ x: 17, y: 3, face: 0 }, { x: 19, y: 3, face: 2 }, { x: 18, y: 4, face: 3 }],
};
const seats = new Set(DESKS.map((d) => key({ x: d.x, y: d.y + 1 }))), sofas = new Set(SOFA.map(key));
const solid = new Set([...DESKS.flatMap((d) => [d, { x: d.x + 1, y: d.y }]), ...COUNTER, ...TABLES, ...BAR, ...GLASS, ...PLANTS].map(key));
export const isFree = (c: Cell) => c.x >= 0 && c.y >= 0 && c.x < W && c.y < H && !solid.has(key(c)) && !seats.has(key(c)) && !sofas.has(key(c));

/** Shortest way around the furniture. Chairs and sofas can be a goal, never a passage. */
export function way(from: Cell, to: Cell): Cell[] {
  const start = key(from), goal = key(to), back = new Map<string, Cell | null>([[start, null]]), queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    if (key(c) === goal) { const out: Cell[] = []; for (let p: Cell | null = c; p && key(p) !== start; p = back.get(key(p)) ?? null) out.unshift(p); return out; }
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const n = { x: c.x + dx, y: c.y + dy }; if (!back.has(key(n)) && (isFree(n) || key(n) === goal)) { back.set(key(n), c); queue.push(n); } }
  }
  return [];
}

export class Office {
  readonly people: Person[];
  private time = 0;
  private taken = new Map<string, DeptId>();
  constructor(private random: () => number = Math.random) {
    this.people = DESKS.map((d) => { const seat: Spot = { x: d.x, y: d.y + 1, face: 3 }; return { id: d.id, seat, x: seat.x, y: seat.y, face: 3, turn: 3, doing: "work", then: "work", until: 1 + this.random() * 45, path: [], spot: null, cup: 0 }; });
  }
  private span(a: number, b: number) { return a + this.random() * (b - a); }
  private leave(p: Person) { if (p.spot) { this.taken.delete(p.spot); p.spot = null; } }
  private send(p: Person, to: Spot, then: Doing) {
    this.leave(p);
    p.path = way({ x: Math.round(p.x), y: Math.round(p.y) }, to); p.then = then; p.turn = to.face; p.doing = "walk";
    if (then === "coffee" || then === "sofa" || then === "chat") { p.spot = key(to); this.taken.set(p.spot, p.id); }
  }
  private stroll(p: Person) { for (let i = 0; i < 40; i++) { const c = { x: Math.floor(this.random() * W), y: Math.floor(this.random() * H) }; if (isFree(c) && way({ x: Math.round(p.x), y: Math.round(p.y) }, c).length) return this.send(p, { ...c, face: Math.floor(this.random() * 4) as Face }, "stroll"); } this.send(p, p.seat, "work"); }
  private next(p: Person) {
    const r = this.random();
    if (p.doing !== "work" && r < 0.66) return this.send(p, p.seat, "work");
    const want = r < 0.62 ? (r < 0.27 ? "coffee" : r < 0.45 ? "stroll" : "sofa") : r < 0.74 ? "coffee" : r < 0.82 ? "chat" : r < 0.9 ? "sofa" : "stroll";
    if (want === "stroll" || want === p.doing) return this.stroll(p);
    const free = SPOTS[want].filter((s) => !this.taken.has(key(s)));
    if (!free.length) return this.stroll(p);
    this.send(p, free[Math.floor(this.random() * free.length)], want);
  }
  /** Moves everybody on by `dt` seconds. */
  step(dt: number, running: ReadonlySet<DeptId> = new Set()) {
    this.time += dt;
    for (const p of this.people) {
      const called = running.has(p.id);
      if (called && p.then !== "work") {
        // Finish the current step first, so that nobody jumps to a grid point.
        if (p.path.length) { p.path = [p.path[0]]; if (Math.abs(p.x - p.path[0].x) + Math.abs(p.y - p.path[0].y) < 0.05) p.path = []; }
        if (!p.path.length) this.send(p, p.seat, "work");
      }
      if (p.path.length) {
        let left = dt * (called ? 4.6 : 2.1);
        while (left > 0 && p.path.length) {
          const to = p.path[0], dx = to.x - p.x, dy = to.y - p.y, far = Math.abs(dx) + Math.abs(dy);
          if (far > 1e-6) p.face = dx > 0.001 ? 0 : dx < -0.001 ? 2 : dy > 0 ? 1 : 3;
          if (far <= left) { p.x = to.x; p.y = to.y; left -= far; p.path.shift(); } else { p.x += Math.sign(dx) * Math.min(left, Math.abs(dx)); if (Math.abs(dx) < 1e-6) p.y += Math.sign(dy) * left; left = 0; }
        }
      }
      if (!p.path.length && p.doing === "walk") {
        p.doing = p.then; p.face = p.turn;
        const [a, b] = { work: [22, 60], coffee: [4, 8], sofa: [8, 17], chat: [6, 12], stroll: [1, 4], walk: [0, 0] }[p.doing];
        p.until = this.time + this.span(a, b);
      } else if (p.doing !== "walk" && this.time > p.until && !called) {
        // Whoever has made coffee carries the cup along for a while.
        if (p.doing === "coffee") p.cup = this.time + 30;
        this.next(p);
      }
    }
  }
  hasCup(p: Person) { return p.doing === "coffee" || p.cup > this.time; }
}
