// Lets Node resolve the "@engine/" alias that Vite and TypeScript use.
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, next) => next(s.startsWith("@engine/") ? new URL(`../supabase/functions/_shared/engine/${s.slice(8)}`, import.meta.url).href : s, c) });
