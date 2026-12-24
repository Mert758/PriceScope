import { useSyncExternalStore } from "react";
import { matchSystemBars } from "./app";

const listeners = new Set<() => void>();
const isDark = () => document.documentElement.dataset.theme === "dark";
export function setDark(dark: boolean) {
  if (dark) document.documentElement.dataset.theme = "dark"; else delete document.documentElement.dataset.theme;
  localStorage.setItem("nexo.theme", dark ? "dark" : "light");
  matchSystemBars(dark);
  listeners.forEach((f) => f());
}
/** Dark mode is more than colours: it switches the app to the NEXUS command centre. */
export const useDark = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, isDark);
