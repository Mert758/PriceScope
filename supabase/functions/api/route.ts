export type Route = { kind: "products" } | { kind: "competitors" } | { kind: "history"; id: string; days: number };
/** the address after ".../api" */
export function route(u: URL): Route | null {
  const p = u.pathname.replace(/^.*?\/api(?=\/|$)/, "").replace(/\/+$/, "");
  if (p === "/products") return { kind: "products" };
  if (p === "/competitors") return { kind: "competitors" };
  const m = p.match(/^\/products\/([\w-]{1,60})\/history$/);
  if (!m) return null;
  const d = Number(u.searchParams.get("days") || 30);
  return { kind: "history", id: m[1], days: Math.min(1830, Math.max(1, isFinite(d) ? d : 30)) };
}
