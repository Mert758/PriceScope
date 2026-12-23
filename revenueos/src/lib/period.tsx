import { PRESETS, addDays, addMonths, isISODate, presetRange, previousRange, type Preset, type Range } from "@engine";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Tabs } from "@/components/ui";
import { useWorkspace } from "./workspace";

type Choice = { preset: Preset } | { preset: "custom"; from: string; to: string };
const Ctx = createContext<{ choice: Choice; set: (c: Choice) => void } | null>(null);
const LABEL: Record<Preset, string> = { today: "today", "7d": "d7", "30d": "d30", "6m": "m6", "1y": "y1" };

/** The chosen period is shared, so it stays the same while moving between pages. */
export function PeriodProvider({ children }: { children: ReactNode }) {
  const [choice, set] = useState<Choice>({ preset: "30d" });
  return <Ctx.Provider value={useMemo(() => ({ choice, set }), [choice])}>{children}</Ctx.Provider>;
}

export function usePeriod(): { range: Range; prev: Range; valid: boolean } {
  const { choice } = useContext(Ctx)!, { today } = useWorkspace();
  return useMemo(() => {
    const month = presetRange("30d", today);
    if (choice.preset !== "custom") { const range = presetRange(choice.preset, today); return { range, prev: previousRange(range, choice.preset), valid: true }; }
    const valid = isISODate(choice.from) && isISODate(choice.to) && choice.from <= choice.to;
    const range = valid ? { from: choice.from, to: choice.to } : month;
    return { range, prev: previousRange(range), valid };
  }, [choice, today]);
}

export function PeriodPicker() {
  const { t } = useTranslation(), { choice, set } = useContext(Ctx)!, { today, fmt } = useWorkspace(), { prev, valid } = usePeriod();
  return (
    <div className="flex max-w-full min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs label={t("period.from")} value={choice.preset} options={[...PRESETS.map((p): [Preset | "custom", string] => [p, t(`period.${LABEL[p]}`)]), ["custom", t("period.custom")]]}
          onChange={(p) => set(p === "custom" ? { preset: p, from: addDays(addMonths(today, -1), 1), to: today } : { preset: p })} />
        {choice.preset === "custom" && <span className="flex items-center gap-2 text-sm">
          <input type="date" aria-label={t("period.from")} aria-invalid={!valid} className="field w-auto" max={today} value={choice.from} onChange={(e) => set({ ...choice, from: e.target.value })} />
          <span aria-hidden>–</span>
          <input type="date" aria-label={t("period.to")} aria-invalid={!valid} className="field w-auto" value={choice.to} onChange={(e) => set({ ...choice, to: e.target.value })} />
        </span>}
      </div>
      <p className="text-[13px] text-muted">{valid ? t("period.compared", { from: fmt.date(prev.from), to: fmt.date(prev.to) }) : <span role="alert" className="text-neg">{t("period.invalid")}</span>}</p>
    </div>
  );
}
