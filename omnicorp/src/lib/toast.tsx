import { createContext, type ReactNode, useCallback, useContext, useState } from "react";
const Toasts = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(Toasts);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, set] = useState<{ id: number; text: string; bad?: boolean }[]>([]);
  const add = useCallback((text: string, bad?: boolean) => { const id = Date.now() + Math.random(); set((s) => [...s.slice(-2), { id, text, bad }]); setTimeout(() => set((s) => s.filter((x) => x.id !== id)), bad ? 8000 : 4000); }, []);
  return <Toasts.Provider value={add}>{children}
    <div className="fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2" role="status" aria-live="polite">
      {items.map((t) => <div key={t.id} className={`max-w-lg rounded-md px-4 py-3 text-white shadow-lg ${t.bad ? "bg-[#a3221b]" : "bg-navy ring-1 ring-navy-3"}`}>{t.text}</div>)}
    </div></Toasts.Provider>;
}
