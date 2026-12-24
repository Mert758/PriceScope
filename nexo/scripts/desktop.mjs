// Copies the built app into the desktop project, together with the address of the database for its security policy.
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
rmSync(at("desktop/web"), { recursive: true, force: true });
cpSync(at("dist"), at("desktop/web"), { recursive: true });
writeFileSync(at("desktop/web/server.txt"), /VITE_SUPABASE_URL=(\S+)/.exec(readFileSync(at(".env.production"), "utf8"))[1]);
