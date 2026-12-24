import type { CapacitorConfig } from "@capacitor/cli";

// The id is fixed for good with the first release in a store.
const config: CapacitorConfig = {
  appId: "com.nexobusiness.app",
  appName: "NEXO",
  webDir: "dist",
  backgroundColor: "#05080d",
  plugins: { SystemBars: { insetsHandling: "css", initialViewportFitValueHint: "cover" } },
};
export default config;
