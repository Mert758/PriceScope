import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
export type Theme = "dark" | "light";
const Ctx = createContext<{ theme: Theme; dark: boolean; setTheme: (t: Theme) => void }>(null!);
export const useTheme = () => useContext(Ctx);
/** Dark is the NEXUS interface, light the classic one. The choice is kept in this browser. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === "light" ? "light" : "dark"));
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem("omnicorp.theme", theme); document.querySelector("meta[name=theme-color]")?.setAttribute("content", theme === "dark" ? "#05080d" : "#0a1a33"); }, [theme]);
  return <Ctx.Provider value={{ theme, dark: theme === "dark", setTheme }}>{children}</Ctx.Provider>;
}
export function ThemeButton({ className = "" }: { className?: string }) { const { dark, setTheme } = useTheme(); return <button type="button" className={className} onClick={() => setTheme(dark ? "light" : "dark")}>{dark ? "Switch to light mode" : "Switch to dark mode"}</button>; }
