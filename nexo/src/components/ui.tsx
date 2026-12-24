import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Inbox, LoaderCircle, Lock, TrendingDown, TrendingUp, X, type LucideIcon } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { StoreError } from "@/data/store";
import { FAILED, IS_MOBILE_APP } from "@/lib/app";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const BTN = "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-50 whitespace-nowrap";
const KIND = {
  primary: "bg-brand text-onbrand hover:opacity-88", secondary: "border border-line2 bg-surface hover:bg-sunken", ghost: "text-soft hover:bg-sunken hover:text-ink", danger: "bg-neg text-surface hover:opacity-90",
};
const SIZE = { md: "min-h-10 px-4", sm: "min-h-8 px-3 text-sm", lg: "min-h-12 px-6 text-base", icon: "size-9" };
interface Look { kind?: keyof typeof KIND; size?: keyof typeof SIZE; className?: string }

export function Button({ kind = "primary", size = "md", className, busy, children, ...p }: Look & { busy?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} disabled={p.disabled || busy} className={cx(BTN, KIND[kind], SIZE[size], className)}>{busy && <LoaderCircle size={16} className="animate-spin" aria-hidden />}{children}</button>;
}
export function ButtonLink({ to, kind = "primary", size = "md", className, children }: Look & { to: string; children: ReactNode }) {
  return <Link to={to} className={cx(BTN, KIND[kind], SIZE[size], className)}>{children}</Link>;
}
export function IconButton({ label, icon: Icon, className, ...p }: { label: string; icon: LucideIcon } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} {...p} className={cx(BTN, KIND.ghost, SIZE.icon, "shrink-0", className)}><Icon size={17} aria-hidden /></button>;
}

export function Panel({ title, note, action, children, className, flush }: { title?: ReactNode; note?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cx("panel min-w-0", className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-4">
          <div className="min-w-0">{title && <h2 className="text-base">{title}</h2>}{note && <p className="mt-0.5 max-w-prose text-sm text-muted">{note}</p>}</div>
          {action}
        </header>
      )}
      <div className={flush ? "pt-3" : "p-5 pt-4"}>{children}</div>
    </section>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  useEffect(() => { document.title = `${title} | NEXO`; }, [title]);
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0"><h1 className="text-2xl">{title}</h1>{sub && <p className="mt-1 max-w-prose text-sm text-muted">{sub}</p>}</div>
      {children && <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

const TONE = { neutral: "bg-sunken text-soft", good: "bg-postint text-pos", bad: "bg-negtint text-neg", warn: "bg-warntint text-warn", info: "bg-tint text-link" };
export type Tone = keyof typeof TONE;
export const Badge = ({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) => <span className={cx("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[13px] font-medium whitespace-nowrap", TONE[tone])}>{children}</span>;

export function Notice({ tone = "info", children, action }: { tone?: Tone; children: ReactNode; action?: ReactNode }) {
  return <div role={tone === "bad" ? "alert" : "status"} className={cx("flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm", TONE[tone])}><div className="flex min-w-0 items-start gap-2.5"><AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden /><div>{children}</div></div>{action}</div>;
}

/** Change against the period before. `inverse` for costs, where up is bad. */
export function Delta({ value, inverse, format }: { value: number | null; inverse?: boolean; format: (v: number) => string }) {
  const { t } = useTranslation();
  if (value === null) return <span className="text-sm text-muted">{t("common.noPrevious")}</span>;
  if (Math.abs(value) < 0.0005) return <span className="text-sm text-muted">{t("common.noChange")}</span>;
  const up = value > 0, good = inverse ? !up : up, Icon = up ? TrendingUp : TrendingDown;
  return <span dir="ltr" className={cx("inline-flex items-center gap-1 text-sm font-medium tabular-nums", good ? "text-pos" : "text-neg")}><Icon size={15} aria-hidden />{format(value)}</span>;
}

export function Empty({ icon: Icon = Inbox, title, children, action }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="mx-auto flex max-w-md flex-col items-center px-5 py-12 text-center"><Icon size={26} className="mb-3 text-muted" aria-hidden /><h3 className="text-base">{title}</h3>{children && <p className="mt-1 text-sm text-muted">{children}</p>}{action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}</div>;
}
export const Loading = ({ full }: { full?: boolean }) => { const { t } = useTranslation(); return <div role="status" className={cx("flex items-center justify-center gap-2 text-muted", full ? "min-h-dvh" : "py-16")}><LoaderCircle size={18} className="animate-spin" aria-hidden />{t("common.loading")}</div>; };
export function Skeleton() {
  const { t } = useTranslation();
  return <div role="status" aria-label={t("common.loading")} className="mx-auto max-w-[1280px] animate-[pulse2_1.4s_ease-in-out_infinite] space-y-4 p-6"><div className="h-8 w-52 rounded-lg bg-line" /><div className="h-28 rounded-xl bg-line" /><div className="grid gap-4 lg:grid-cols-2"><div className="h-72 rounded-xl bg-line" /><div className="h-72 rounded-xl bg-line" /></div></div>;
}
export function Locked({ feature, plan }: { feature: string; plan: string }) {
  const { t } = useTranslation();
  return <div className="panel"><Empty icon={Lock} title={t("bill.locked")} action={!IS_MOBILE_APP && <ButtonLink to="../settings/billing">{t("bill.see")}</ButtonLink>}>{IS_MOBILE_APP ? feature : t("bill.lockedBody", { feature, plan })}</Empty></div>;
}

export function Tabs<T extends string>({ value, options, onChange, label }: { value: T; options: [T, ReactNode][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-lg border border-line2 bg-surface p-0.5">
      {options.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} className={cx("min-h-8 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors", v === value ? "bg-brand text-onbrand" : "text-soft hover:bg-sunken")}>{text}</button>)}
    </div>
  );
}

// Forms -----------------------------------------------------------------------------------------
export function Field({ label, error, hint, children, className }: { label: ReactNode; error?: string | null; hint?: ReactNode; className?: string; children: (a: { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined; className: string }) => ReactNode }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      {children({ id, "aria-invalid": !!error, "aria-describedby": error || hint ? `${id}-d` : undefined, className: "field" })}
      {(error || hint) && <p id={`${id}-d`} className={cx("mt-1 text-sm", error ? "text-neg" : "text-muted")}>{error || hint}</p>}
    </div>
  );
}
export const Check = ({ label, checked, onChange, disabled }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) => (
  <label className="inline-flex items-start gap-2.5 py-1 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-[var(--c-accent)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>
);

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), { t } = useTranslation(), id = useId();
  // The browser's own dialog: focus stays inside, Escape closes, the page behind is inert.
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} className={cx("panel max-h-[92dvh] w-[calc(100%-2rem)] overflow-y-auto bg-surface p-0 shadow-2xl backdrop:bg-navy/50", wide ? "max-w-3xl" : "max-w-lg")}>
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-surface px-5 py-3"><h2 id={id} className="text-lg">{title}</h2><IconButton label={t("common.close")} icon={X} onClick={onClose} /></header>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

// Feedback --------------------------------------------------------------------------------------
interface Feedback { toast: (text: string, bad?: boolean) => void; confirm: (text: string, yes: string) => Promise<boolean>; attempt: <T>(run: () => Promise<T>, done?: string) => Promise<T | undefined> }
const FeedbackCtx = createContext<Feedback | null>(null);
export const useFeedback = () => useContext(FeedbackCtx)!;

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState<{ id: number; text: string; bad: boolean }[]>([]);
  const [ask, setAsk] = useState<{ text: string; yes: string; end: (v: boolean) => void } | null>(null);
  const next = useRef(0);
  const toast = useCallback((text: string, bad = false) => {
    const id = next.current++;
    setToasts((x) => [...x.slice(-2), { id, text, bad }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), bad ? 8000 : 3500);
  }, []);
  const confirm = useCallback((text: string, yes: string) => new Promise<boolean>((end) => setAsk({ text, yes, end: (v) => { setAsk(null); end(v); } })), []);
  /** Runs an action, says what happened, and never lets a failure pass unseen. */
  const attempt = useCallback(async <T,>(run: () => Promise<T>, done?: string) => {
    try { const r = await run(); if (done) toast(done); return r; }
    catch (e) { toast(t(e instanceof StoreError ? e.key : navigator.onLine ? "err.save" : "err.offline"), true); return undefined; }
  }, [toast, t]);
  useEffect(() => { const f = () => toast(t("err.save"), true); addEventListener(FAILED, f); return () => removeEventListener(FAILED, f); }, [toast, t]);
  return (
    <FeedbackCtx.Provider value={{ toast, confirm, attempt }}>
      {children}
      {ask && <Modal title={ask.yes} onClose={() => ask.end(false)}><p>{ask.text}</p><div className="mt-5 flex justify-end gap-2"><Button kind="secondary" onClick={() => ask.end(false)}>{t("common.cancel")}</Button><Button kind="danger" onClick={() => ask.end(true)}>{ask.yes}</Button></div></Modal>}
      <div aria-live="polite" className="no-print pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2">
        {toasts.map((x) => <div key={x.id} role={x.bad ? "alert" : "status"} className="pointer-events-auto flex max-w-md animate-[pop_0.16s_ease-out] items-center gap-2.5 rounded-lg bg-brand px-4 py-2.5 text-sm font-medium text-onbrand shadow-lg">{x.bad ? <AlertCircle size={17} aria-hidden /> : <CheckCircle2 size={17} aria-hidden />}{x.text}</div>)}
      </div>
    </FeedbackCtx.Provider>
  );
}

// Tables ----------------------------------------------------------------------------------------
export interface Column<T> { key: string; head: string; cell: (r: T) => ReactNode; sort?: (r: T) => number | string; num?: boolean; hide?: "sm" | "md" | "lg" }
const HIDE = { sm: "max-sm:hidden", md: "max-md:hidden", lg: "max-lg:hidden" };

export function DataTable<T extends { id: string }>({ rows, columns, initial, size = 15, empty }: { rows: T[]; columns: Column<T>[]; initial?: { key: string; desc: boolean }; size?: number; empty: ReactNode }) {
  const { t } = useTranslation();
  const [sort, setSort] = useState(initial), [page, setPage] = useState(0);
  const by = sort && columns.find((c) => c.key === sort.key)?.sort;
  const sorted = by ? [...rows].sort((a, b) => { const x = by(a), y = by(b); return (typeof x === "string" && typeof y === "string" ? x.localeCompare(y) : x < y ? -1 : x > y ? 1 : 0) * (sort.desc ? -1 : 1); }) : rows;
  const pages = Math.max(1, Math.ceil(rows.length / size)), at = Math.min(page, pages - 1), shown = sorted.slice(at * size, (at + 1) * size);
  if (!rows.length) return <>{empty}</>;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line text-muted">
            {columns.map((c) => {
              const on = sort?.key === c.key;
              return <th key={c.key} scope="col" aria-sort={on ? (sort.desc ? "descending" : "ascending") : undefined} className={cx("px-3 py-2 align-bottom font-medium first:ps-5 last:pe-5", c.num ? "text-end" : "text-start", c.hide && HIDE[c.hide])}>
                {c.sort ? <button type="button" className={cx("font-medium hover:text-ink", on && "text-ink")} onClick={() => { setSort({ key: c.key, desc: on ? !sort.desc : !!c.num }); setPage(0); }}>{c.head}<span aria-hidden className="inline-block w-3.5 text-center">{on ? (sort.desc ? "↓" : "↑") : ""}</span></button> : c.head}
              </th>;
            })}
          </tr></thead>
          <tbody>{shown.map((r) => <tr key={r.id} className="border-b border-line last:border-0 hover:bg-sunken/60">{columns.map((c) => <td key={c.key} className={cx("px-3 py-2.5 first:ps-5 last:pe-5", c.num && "text-end whitespace-nowrap", c.hide && HIDE[c.hide])}>{c.cell(r)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="flex items-center justify-between gap-3 border-t border-line px-5 py-2.5 text-sm text-muted" aria-label={t("common.actions")}>
          <span>{t("common.showing", { from: at * size + 1, to: at * size + shown.length, total: rows.length })}</span>
          <span className="flex gap-1"><IconButton label={t("common.previous")} icon={ChevronLeft} className="rtl:-scale-x-100" disabled={at === 0} onClick={() => setPage(at - 1)} /><IconButton label={t("common.next")} icon={ChevronRight} className="rtl:-scale-x-100" disabled={at === pages - 1} onClick={() => setPage(at + 1)} /></span>
        </nav>
      )}
    </>
  );
}
export const SearchBox = ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => <input type="search" className="field max-w-xs" placeholder={label} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />;

export const Logo = ({ className }: { className?: string }) => (
  <span className={cx("inline-flex items-center gap-2 text-[17px] font-semibold tracking-tight", className)} dir="ltr">
    <svg viewBox="7 7 18 18" className="size-[18px]" aria-hidden><path d="M7 7h5v18H7z" fill="currentColor" /><path d="M13.5 7h5v7h-5z" fill="currentColor" opacity=".45" /><path d="M20 14h5v11h-5z" fill="var(--c-accent)" /></svg>NEXO
  </span>
);
