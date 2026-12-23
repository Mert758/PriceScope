import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  // Set BASE_PATH when the app is served from a sub-folder, e.g. "/revenueos/".
  base: process.env.BASE_PATH || "/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@engine": at("./supabase/functions/_shared/engine/index.ts"), "@": at("./src") } },
  test: { include: ["tests/unit/**/*.test.ts"] },
});
