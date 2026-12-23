// Reads the local keys from the Supabase CLI and runs the integration tests with them.
import { execSync, spawnSync } from "node:child_process";
const s = JSON.parse(execSync("npx supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString().replace(/^[^{]*/, ""));
const r = spawnSync("node", ["--test", "--test-reporter=spec", "tests/integration.test.ts"], {
  stdio: "inherit", env: { ...process.env, SUPABASE_URL: s.API_URL, SUPABASE_ANON_KEY: s.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: s.SERVICE_ROLE_KEY },
});
process.exit(r.status ?? 1);
