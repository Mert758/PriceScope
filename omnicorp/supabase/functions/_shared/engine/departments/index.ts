import type { Department } from "../types.ts";
import { accounting, ceo, finance, hr, marketing } from "./a.ts";
import { legal, operations, rnd, sales, support } from "./b.ts";
import { data, it, procurement, product, security } from "./c.ts";
import { logistics, pm, pr, quality, strategy } from "./d.ts";

export const DEPARTMENTS: Department[] = [ceo, finance, accounting, hr, marketing, sales, support, legal, operations, rnd,
  product, it, security, data, procurement, logistics, quality, pr, strategy, pm];
export const bySlug: Record<string, Department> = Object.fromEntries(DEPARTMENTS.map((d) => [d.slug, d]));
export const byId: Record<number, Department> = Object.fromEntries(DEPARTMENTS.map((d) => [d.id, d]));
