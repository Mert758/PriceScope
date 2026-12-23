import { DEPARTMENTS } from "@engine/departments/index.ts";
import { useApp } from "../lib/app.tsx";

/** The company at a glance: all 20 departments. While you type a command, the ones it needs light up. */
export function Board({ lit, reasons, onToggle, note }: { lit: Set<string>; reasons?: Record<string, string>; onToggle?: (slug: string) => void; note: string }) {
  const { config, departments } = useApp();
  return <div>
    <p className="mb-2.5 min-h-6 text-mist" aria-live="polite">{note}</p>
    <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-md bg-navy-3/60 sm:grid-cols-4 lg:grid-cols-5">
      {DEPARTMENTS.map((d) => {
        const on = lit.has(d.slug), off = config[d.id]?.enabled === false, no = !!departments && !departments.includes(d.id);
        return <li key={d.slug}><button type="button" disabled={!onToggle || off || no} aria-pressed={on} onClick={() => onToggle?.(d.slug)} title={off ? "Switched off in the settings" : no ? "You have no access to this department" : reasons?.[d.slug] ?? d.mission}
          className={`block h-full w-full px-3 py-2.5 text-left text-sm leading-snug transition-colors duration-300 disabled:cursor-default ${on ? "bg-blue font-medium text-on-blue" : off || no ? "bg-navy text-mist/50 line-through" : "bg-navy text-mist enabled:hover:bg-navy-2"}`}>{d.name}</button></li>;
      })}
    </ul></div>;
}
