import { DEPARTMENTS } from "@engine/departments/index.ts";
import { CLUSTERS, type Dir, GH, GW, type Office, type Person, PLANTS } from "./sim.ts";

const HW = 32, HH = 16, WALL = 112;
export const WORLD = { w: (GW + GH) * HW + 24, h: (GW + GH) * HH + WALL + 34, ox: GH * HW + 12, oy: WALL + 8 };
export const px = (x: number, y: number): [number, number] => [WORLD.ox + (x - y) * HW, WORLD.oy + (x + y) * HH];
type G = CanvasRenderingContext2D;
const shade = (hex: string, k: number) => { const n = parseInt(hex.slice(1), 16), f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const poly = (g: G, p: [number, number][], fill: string) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); };
/** A block standing on the floor. x and y are its back corner in tiles, h and z are pixels. */
function box(g: G, x: number, y: number, w: number, d: number, h: number, c: string, z = 0) {
  const a = px(x, y), b = px(x + w, y), e = px(x + w, y + d), f = px(x, y + d), t = (p: [number, number], k: number): [number, number] => [p[0], p[1] - z - k];
  poly(g, [t(f, h), t(e, h), t(e, 0), t(f, 0)], shade(c, -0.22)); poly(g, [t(b, h), t(e, h), t(e, 0), t(b, 0)], shade(c, -0.42)); poly(g, [t(a, h), t(b, h), t(e, h), t(f, h)], c);
}
const LOOKS = ["#f2c6a0", "#8d5a3b", "#e3ab7c", "#c68a5c", "#f6d3b5", "#6b4229"], HAIR = ["#2a1c14", "#111318", "#6e4424", "#c9a05a", "#8a8f98", "#93402a"];
export const SHIRT: Record<string, string> = Object.fromEntries(DEPARTMENTS.map((d, i) => [d.slug, ["#f4f7fb", "#39c98d", "#7bd3a8", "#ff8fa3", "#ff7a45", "#ffb347", "#5ec8f2", "#9a8cff", "#3f8cff", "#c26bff", "#ff5d8f", "#22b8cf", "#e5484d", "#46d6d0", "#d9a441", "#b0784f", "#8bc34a", "#ff9ecb", "#6d7cff", "#ffd84d"][i]]));

export function drawRoom(g: G) {
  const c = (x: number, y: number, z = 0): [number, number] => { const p = px(x, y); return [p[0], p[1] - z]; };
  poly(g, [c(0, GH), c(GW, GH), c(GW, GH, -14), c(0, GH, -14)], "#0b1c2b"); poly(g, [c(GW, 0), c(GW, GH), c(GW, GH, -14), c(GW, 0, -14)], "#07131e");
  for (let x = 0; x < GW; x++) for (let y = 0; y < GH; y++) { const lounge = x >= 9 && y <= 5, kitchen = x < 9 && y <= 3, k = (x + y) % 2; poly(g, [c(x, y), c(x + 1, y), c(x + 1, y + 1), c(x, y + 1)], kitchen ? (k ? "#29485c" : "#24404f") : lounge ? (k ? "#3a3558" : "#36314f") : k ? "#1d3c55" : "#1a374f"); }
  poly(g, [c(9.8, 1.9), c(14.4, 1.9), c(14.4, 5), c(9.8, 5)], "#5b4a8c"); poly(g, [c(10, 2.1), c(14.2, 2.1), c(14.2, 4.8), c(10, 4.8)], "#6a57a0");
  poly(g, [c(14.6, 10.6), c(19.2, 10.6), c(19.2, 15.2), c(14.6, 15.2)], "#1f4d63");
  // Left wall with windows over a night city, right wall with the kitchen and the screen
  poly(g, [c(0, GH), c(0, 0), c(0, 0, WALL), c(0, GH, WALL)], "#12283b"); poly(g, [c(0, 0), c(GW, 0), c(GW, 0, WALL), c(0, 0, WALL)], "#173249");
  for (let i = 0; i < 5; i++) {
    const y = 1.2 + i * 3; g.save(); g.beginPath(); [c(0, y), c(0, y + 2.4), c(0, y + 2.4), c(0, y)].forEach(([a, b], k) => { const q = [a, b - [28, 28, 98, 98][k]] as const; if (k) g.lineTo(...q); else g.moveTo(...q); }); g.closePath(); g.clip();
    const s = g.createLinearGradient(0, c(0, y)[1] - 110, 0, c(0, y)[1] + 20); s.addColorStop(0, "#0b1740"); s.addColorStop(0.6, "#3b2d74"); s.addColorStop(1, "#c8607a"); g.fillStyle = s; g.fillRect(0, 0, WORLD.w, WORLD.h);
    for (let b = 0; b < 7; b++) { const yy = y + b * 0.36, h = 26 + ((b * 37 + i * 53) % 44), p = c(0, yy), q = c(0, yy + 0.32); poly(g, [[p[0], p[1]], [q[0], q[1]], [q[0], q[1] - 28 - h * 0.75], [p[0], p[1] - 28 - h * 0.75]], "#0c1530"); for (let l = 0; l < 5; l++) if ((b * 5 + l * 3 + i) % 4 < 2) { g.fillStyle = "#ffd98a"; g.fillRect((p[0] + q[0]) / 2 - 2 + (l % 2) * 3, p[1] - 34 - l * 8, 1.6, 2.4); } }
    g.restore(); g.strokeStyle = "#2f5675"; g.lineWidth = 2; g.beginPath(); [c(0, y, 28), c(0, y + 2.4, 28), c(0, y + 2.4, 98), c(0, y, 98)].forEach((p, k) => (k ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(...c(0, y + 1.2, 28)); g.lineTo(...c(0, y + 1.2, 98)); g.stroke();
  }
  // Upper kitchen shelves
  poly(g, [c(1, 0, 74), c(6, 0, 74), c(6, 0, 98), c(1, 0, 98)], "#284f6d"); for (let i = 0; i < 5; i++) { g.strokeStyle = "#173249"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(...c(1 + i, 0, 74)); g.lineTo(...c(1 + i, 0, 98)); g.stroke(); }
  poly(g, [c(14, 0, 34), c(18.4, 0, 34), c(18.4, 0, 100), c(14, 0, 100)], "#061019");
}
/** The wall screen carries the ring of the product: one segment per department. */
export function drawScreen(g: G, t: number, on: Set<string>) {
  const [cx, cy0] = px(16.2, 0), cy = cy0 - 67; g.save(); g.transform(1, 0.5, 0, 1, cx, cy);
  for (let i = 0; i < 20; i++) { const a = -Math.PI / 2 + (i / 20) * Math.PI * 2, l = on.has(DEPARTMENTS[i].slug); g.strokeStyle = l ? "#00f0ff" : "#2c7fa3"; g.lineWidth = l ? 5 : 3; g.beginPath(); g.arc(0, 0, 25, a - 0.12, a + 0.12); g.stroke(); }
  g.strokeStyle = "#8b5cff"; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, 17, t * 0.6, t * 0.6 + 4); g.stroke(); g.fillStyle = "#7cefff"; g.beginPath(); g.arc(0, 0, 6 + Math.sin(t * 2) * (on.size ? 1.6 : 0.6), 0, 7); g.fill(); g.restore();
}

interface Item { k: number; f: () => void }
function person(g: G, p: Person, t: number, hot: boolean) {
  const [X, Y0] = px(p.x + 0.5, p.y + 0.5), front = p.dir === "+x" || p.dir === "+y", flip = p.dir === "+x" || p.dir === "-y" ? 1 : -1, walk = p.doing === "walk", sw = walk ? Math.sin(p.step * 9) : 0, bob = walk ? Math.abs(Math.cos(p.step * 9)) * 1.6 : Math.sin(t * 2 + p.i) * 0.4, seat = p.seated, Y = Y0 - (seat ? 4 : 0), hop = p.wave > 1.1 ? Math.sin(((1.6 - p.wave) / 0.5) * Math.PI) * 7 : 0, c = SHIRT[p.slug], skin = LOOKS[p.i % 6], hair = HAIR[(p.i * 5 + 1) % 6], type = p.doing === "work";
  g.fillStyle = "rgba(0,0,0,.32)"; g.beginPath(); g.ellipse(X, Y0, 10, 5, 0, 0, 7); g.fill(); g.save(); g.translate(X, Y - bob - hop); g.lineCap = "round";
  g.strokeStyle = "#20304a"; g.lineWidth = 4.6;
  if (seat) { g.beginPath(); g.moveTo(-2.5, -9); g.lineTo(-2.5 + flip * (front ? 6 : 3), front ? -6 : -10); if (front) g.lineTo(-2.5 + flip * 6, 1); g.moveTo(2.5, -9); g.lineTo(2.5 + flip * (front ? 6 : 3), front ? -5 : -9); if (front) g.lineTo(2.5 + flip * 6, 2); g.stroke(); }
  else { g.beginPath(); g.moveTo(-2.6, -12); g.lineTo(-2.6 + sw * 4 * flip, bob + hop - 1 - Math.max(0, sw) * 2); g.moveTo(2.6, -12); g.lineTo(2.6 - sw * 4 * flip, bob + hop - 1 - Math.max(0, -sw) * 2); g.stroke(); }
  const arm = (s: number, back: boolean) => { g.strokeStyle = shade(c, back ? -0.3 : -0.14); g.lineWidth = 3.8; g.beginPath(); g.moveTo(s * 6, -22); let hx = s * 7.5 + sw * s * 3.5, hy = -12;
    if (p.wave > 0 && s === flip) { hx = s * 11; hy = -34 + Math.sin(t * 16) * 2; } else if (type) { hx = s * 4 + flip * 6; hy = -15 + Math.sin(t * 14 + s) * (p.busy ? 1.7 : 1); } else if ((p.cup > 0 || p.doing === "coffee") && s === flip) { const sip = p.cup > 0 && !walk && (t + p.i * 1.7) % 6 < 1.1; hx = flip * (sip ? 5 : 10); hy = sip ? -27 : -17; if (p.cup > 0) { g.lineTo(hx, hy); g.stroke(); g.fillStyle = "#fff"; g.fillRect(hx - 2.4, hy - 5.5, 5, 6); g.fillStyle = "#6f4327"; g.fillRect(hx - 1.6, hy - 5.5, 3.4, 1.4); if (!sip) { g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1; g.beginPath(); g.moveTo(hx, hy - 8); g.quadraticCurveTo(hx + 2 * Math.sin(t * 3), hy - 11, hx, hy - 14); g.stroke(); } return; } }
    else if (p.bubble) { hx = s * 9; hy = -15 + Math.sin(t * 7 + s) * 3; } g.lineTo(hx, hy); g.stroke(); g.fillStyle = skin; g.beginPath(); g.arc(hx, hy, 2, 0, 7); g.fill(); };
  arm(-flip, true); g.fillStyle = c; g.beginPath(); g.roundRect(-6.6, -25, 13.2, 16, 5); g.fill(); g.fillStyle = shade(c, -0.18); g.beginPath(); g.roundRect(flip > 0 ? -6.6 : 2.6, -25, 4, 16, 3); g.fill();
  if (p.i % 3 === 0 && front) { g.fillStyle = shade(c, -0.55); g.fillRect(flip * 1.5 - 1, -24, 2.2, 9); }
  arm(flip, false);
  g.fillStyle = skin; g.beginPath(); g.arc(0, -31.5, 6.8, 0, 7); g.fill(); g.fillStyle = hair; g.beginPath();
  if (front) { g.arc(0, -32.6, 7.1, Math.PI * 1.02, Math.PI * 1.98); g.lineTo(flip * 6.6, -34); g.quadraticCurveTo(0, -36.5, -flip * 6.8, -30); g.fill(); g.fillStyle = "#16202e"; const blink = (t * 0.9 + p.i) % 4 < 0.12 ? 0.3 : 1.1; [flip * 0.6, flip * 4.4].forEach((x) => { g.beginPath(); g.ellipse(x, -30.8, 0.95, blink, 0, 0, 7); g.fill(); }); if (p.i % 5 === 2) { g.strokeStyle = "#16202e"; g.lineWidth = 0.8; [flip * 0.6, flip * 4.4].forEach((x) => { g.beginPath(); g.arc(x, -30.8, 2, 0, 7); g.stroke(); }); } }
  else { g.arc(0, -32, 7.2, 0, 7); g.fill(); g.fillStyle = skin; g.beginPath(); g.arc(flip * 5.6, -30.4, 2, 0, 7); g.fill(); }
  if (p.i % 4 === 1) { g.fillStyle = hair; g.beginPath(); g.ellipse(-flip * 5.6, -28, 2.8, 5.6, 0, 0, 7); g.fill(); }
  if (hot) { g.strokeStyle = "#00f0ff"; g.lineWidth = 1.5; g.beginPath(); g.ellipse(0, bob + hop, 13, 6.5, 0, 0, 7); g.stroke(); } g.restore();
}
function chair(g: G, x: number, y: number, back: "near" | "far") { const [X, Y] = px(x + 0.5, y + 0.5); if (back === "far") { g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(X, Y + 1, 9, 4.5, 0, 0, 7); g.fill(); g.fillStyle = "#2d4a66"; g.beginPath(); g.ellipse(X, Y - 7, 9, 4.8, 0, 0, 7); g.fill(); } }

export function drawScene(g: G, o: Office, t: number, hot: number) {
  const L: Item[] = [], add = (k: number, f: () => void) => L.push({ k, f }), busy = new Set(o.people.filter((p) => p.busy && p.doing === "work").map((p) => p.slug));
  add(1, () => { box(g, 1, 0.05, 6, 0.8, 27, "#e7edf3"); box(g, 1, 0.05, 6, 0.85, 3, "#8a6a4d", 27); });
  add(7.6, () => box(g, 7, 0.05, 0.9, 0.85, 62, "#c5d3de"));
  // Coffee machine: the light is on and it steams while someone waits for a cup
  add(4.5, () => { const making = o.people.some((p) => p.doing === "coffee"); box(g, 2.9, 0.12, 1, 0.5, 24, "#2b3542", 30); const [X, Y] = px(3.4, 0.62); g.fillStyle = making ? "#ff9b42" : "#39e6a0"; g.beginPath(); g.arc(X + 5, Y - 45, 2, 0, 7); g.fill(); g.fillStyle = "#fff"; g.fillRect(X - 5, Y - 37, 5, 5.5); if (making) { g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 1.4; for (let i = 0; i < 3; i++) { const u = (t * 0.7 + i / 3) % 1; g.globalAlpha = 1 - u; g.beginPath(); g.moveTo(X - 6 + i * 4, Y - 56 - u * 18); g.quadraticCurveTo(X - 2 + i * 4 + Math.sin(t * 3 + i) * 4, Y - 62 - u * 18, X - 6 + i * 4, Y - 68 - u * 18); g.stroke(); } g.globalAlpha = 1; } [5, 5.4, 5.8].forEach((x) => box(g, x, 0.4, 0.18, 0.18, 6, "#ffffff", 30)); });
  add(12.0, () => { box(g, 9.9, 0.55, 4.3, 0.35, 30, "#e06b57"); box(g, 9.9, 0.9, 4.3, 0.95, 12, "#ef8069"); box(g, 9.75, 0.6, 0.25, 1.25, 19, "#d45f4c"); });
  add(12.9, () => box(g, 14.2, 0.6, 0.25, 1.25, 19, "#d45f4c"));
  for (let y = 2; y < 5; y++) add(15.2 + y - 0.35, () => { box(g, 15, y, 0.95, 1, 12, "#3fa796"); }); for (let y = 2; y < 5; y++) add(15.9 + y - 0.35, () => box(g, 15.75, y, 0.35, 1, 30, "#348c7e"));
  add(15.3, () => { box(g, 11, 3, 2, 0.95, 12, "#9b7350"); box(g, 11.5, 3.3, 0.5, 0.35, 1.5, "#f4f7fb", 12); });
  for (const [cx, cy] of CLUSTERS) for (const a of [0, 2]) {
    const top = SPOT(o, cx + a, cy), low = SPOT(o, cx + a, cy + 3), lit = (p?: Person) => (p?.busy ? "#00f0ff" : p ? "#7cc7ff" : "#1b2c3d");
    add(cx + a + cy + 0.55, () => chair(g, cx + a + 0.42, cy + 0.12, "far")); add(cx + a + cy + 3.3, () => chair(g, cx + a + 0.42, cy + 2.88, "far"));
    add(cx + a + 0.9 + cy + 1.6, () => { box(g, cx + a + 0.05, cy + 1.08, 0.1, 0.8, 20, "#31475c"); box(g, cx + a + 0.02, cy + 1.02, 1.86, 0.95, 3, "#d8b48a", 20); box(g, cx + a + 0.55, cy + 1.55, 0.8, 0.08, 17, "#18222e", 25); if (top) { const [X, Y] = px(cx + a + 0.95, cy + 1.3); const w = g.createRadialGradient(X, Y - 28, 1, X, Y - 28, 24); w.addColorStop(0, top.busy ? "rgba(0,240,255,.5)" : "rgba(124,199,255,.22)"); w.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = w; g.fillRect(X - 24, Y - 52, 48, 48); } });
    add(cx + a + 0.9 + cy + 2.5, () => { box(g, cx + a + 1.75, cy + 2.1, 0.1, 0.8, 20, "#31475c"); box(g, cx + a + 0.02, cy + 2.0, 1.86, 0.95, 3, "#d8b48a", 20); box(g, cx + a + 0.55, cy + 2.2, 0.8, 0.08, 17, "#18222e", 25); const q = (x: number, z: number): [number, number] => { const p = px(x, cy + 2.29); return [p[0], p[1] - z]; }; poly(g, [q(cx + a + 0.6, 27.5), q(cx + a + 1.3, 27.5), q(cx + a + 1.3, 40), q(cx + a + 0.6, 40)], lit(low)); if (low) { g.fillStyle = "rgba(4,20,32,.65)"; for (let l = 0; l < 3; l++) { const [X, Y] = q(cx + a + 0.68, 37 - l * 3.6); g.save(); g.transform(1, 0.5, 0, 1, X, Y); g.fillRect(0, 0, 8 + ((Math.floor(t * (low.busy ? 6 : 2)) + l * 5) % 9), 1.5); g.restore(); } } box(g, cx + a + 0.62, cy + 2.55, 0.6, 0.2, 1.2, "#eef3f8", 23); });
  }
  add(29.2, () => { box(g, 16.6, 12.6, 0.8, 0.8, 20, "#31475c"); box(g, 16, 12, 2, 2, 3, "#e8d2b0", 20); box(g, 16.4, 12.5, 0.6, 0.4, 1.2, "#ffffff", 23); });
  for (const [x, y] of [[16, 11], [17, 11], [16, 14], [17, 14], [15, 12], [15, 13], [18, 12], [18, 13]]) add(x + y + 0.55, () => chair(g, x, y, "far"));
  for (const [x, y] of PLANTS) add(x + y + 0.9, () => { box(g, x + 0.3, y + 0.3, 0.42, 0.42, 12, "#c97b52"); const [X, Y] = px(x + 0.5, y + 0.5); for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, s = Math.sin(t * 0.8 + x + i) * 1.2; g.fillStyle = i % 2 ? "#3f9d63" : "#2f8152"; g.beginPath(); g.ellipse(X + Math.cos(a) * 7 + s, Y - 24 - Math.sin(a) * 6 - (i % 3) * 4, 5, 9, a / 2, 0, 7); g.fill(); } });
  for (const p of o.people) { const sofa = p.seated && p.spot?.kind === "sofa"; add(p.x + p.y + 1 + (sofa ? 0.45 : 0), () => person(g, p, t, hot === p.i)); }
  L.sort((a, b) => a.k - b.k).forEach((i) => i.f());
  drawScreen(g, t, busy);
}
const SPOT = (o: Office, x: number, y: number) => o.people.find((p) => p.seated && p.spot?.kind === "desk" && p.spot.at[0] === x && p.spot.at[1] === y);
/** Name tags are drawn last and in screen pixels, so they stay sharp and readable at every size. */
export function drawTags(g: G, o: Office, k: number, name: (slug: string) => string, hot: number, t: number) {
  const size = Math.max(9.5, Math.min(13, 11.5 * k)); g.font = `600 ${size}px "Saira Variable", system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  for (const p of [...o.people].sort((a, b) => (a.i === hot ? 1 : b.i === hot ? -1 : a.x + a.y - b.x - b.y))) {
    const [X, Y] = px(p.x + 0.5, p.y + 0.5), x = X * k, y = (Y - (p.seated ? 50 : 46)) * k, s = name(p.slug), w = g.measureText(s).width + 9, h = size + 5.5;
    g.fillStyle = p.i === hot || p.busy ? "#00c8ff" : "rgba(5,12,20,.82)"; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 3); g.fill(); g.fillStyle = p.i === hot || p.busy ? "#04202c" : "#eaf6ff"; g.fillText(s, x, y + 0.5);
    if (p.bubble) { g.fillStyle = "#fff"; g.beginPath(); g.roundRect(x - 10, y - h - 9, 20, 11, 5); g.fill(); g.fillStyle = "#24405a"; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(x - 5 + i * 5, y - h - 3.5 - Math.max(0, Math.sin(t * 7 - i)) * 1.6, 1.3, 0, 7); g.fill(); } }
  }
}
export type { Dir };
