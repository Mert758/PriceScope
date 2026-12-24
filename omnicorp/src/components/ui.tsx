import { type ButtonHTMLAttributes, cloneElement, type FormEvent, type ReactElement, type ReactNode, useEffect, useId, useRef } from "react";
import { byId } from "@engine/departments/index.ts";
import type { TaskStatus } from "../lib/types.ts";

type Kind = "primary" | "secondary" | "quiet" | "danger" | "light";
const KIND: Record<Kind, string> = {
  primary: "bg-blue text-on-blue hover:bg-blue-2", secondary: "border border-line bg-surface hover:bg-wash", quiet: "text-blue hover:bg-tint", danger: "border border-red/40 bg-surface text-red hover:bg-red-tint",
  light: "border border-navy-3 text-white hover:bg-navy-2",
};
export function Button({ kind = "secondary", busy, className = "", children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: Kind; busy?: boolean }) {
  return <button type="button" {...p} disabled={p.disabled || busy} aria-busy={busy || undefined} className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-md px-3.5 py-1.5 font-medium transition-colors disabled:opacity-50 ${busy ? "working" : ""} ${KIND[kind]} ${className}`}>{children}</button>;
}
export function Page({ title, intro, actions, children }: { title: ReactNode; intro?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return <div className="mx-auto max-w-6xl px-4 py-7 sm:px-8">
    <header className="mb-7 flex flex-wrap items-start justify-between gap-4"><div className="min-w-0 max-w-2xl"><h1 className="text-[1.7rem] font-semibold leading-tight tracking-tight">{title}</h1>{intro && <p className="mt-1.5 text-soft">{intro}</p>}</div>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</header>
    {children}</div>;
}
export function Section({ title, aside, children, className = "" }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`mb-9 ${className}`}><div className="mb-3 flex flex-wrap items-baseline justify-between gap-3 border-b border-line pb-2"><h2 className="text-lg font-semibold">{title}</h2>{aside}</div>{children}</section>;
}
export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: ReactElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }> }) {
  const id = useId();
  return <div><label htmlFor={id} className="mb-1 block font-medium">{label}</label>{cloneElement(children, { id, "aria-describedby": `${id}-h`, "aria-invalid": !!error || undefined })}
    <p id={`${id}-h`} className={`mt-1 text-sm ${error ? "text-red" : "text-soft"}`}>{error || hint}</p></div>;
}
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${checked ? "bg-blue" : "bg-off"}`}><span className={`absolute top-0.5 size-5 rounded-full bg-white transition-all ${checked ? "left-[1.35rem]" : "left-0.5"}`} /></button>;
}
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} aria-label={title} className={`m-auto w-[calc(100%-2rem)] rounded-lg bg-surface p-0 text-ink backdrop:bg-navy/50 ${wide ? "max-w-3xl" : "max-w-lg"}`}>
    <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3.5"><h2 className="text-lg font-semibold">{title}</h2><button type="button" aria-label="Close" className="px-2 text-xl leading-none text-soft hover:text-ink" onClick={onClose}>×</button></div>
    <div className="max-h-[75vh] overflow-y-auto p-5">{children}</div></dialog>;
}
export function Confirm({ title, text, action, onYes, onClose, busy }: { title: string; text: string; action: string; onYes: () => void; onClose: () => void; busy?: boolean }) {
  return <Modal title={title} onClose={onClose}><p>{text}</p><div className="mt-5 flex justify-end gap-2"><Button onClick={onClose}>Keep it</Button><Button kind="danger" busy={busy} onClick={onYes}>{action}</Button></div></Modal>;
}
export const Form = ({ onSubmit, children, className = "" }: { onSubmit: () => void; children: ReactNode; className?: string }) => <form noValidate className={className} onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>{children}</form>;

const TONE = { grey: "text-soft", blue: "text-blue", green: "text-green", amber: "text-amber", red: "text-red" } as const;
const STATUS: Record<string, { label: string; tone: keyof typeof TONE; mark: "ring" | "dot" | "check" | "bang" | "dash"; live?: boolean }> = {
  pending: { label: "Pending", tone: "grey", mark: "ring" }, waiting: { label: "Waiting", tone: "grey", mark: "ring" }, planned: { label: "Not started", tone: "grey", mark: "ring" },
  analyzing: { label: "Analyzing", tone: "blue", mark: "dot", live: true }, in_progress: { label: "In progress", tone: "blue", mark: "dot", live: true }, running: { label: "Running", tone: "blue", mark: "dot", live: true }, under_review: { label: "Under review", tone: "blue", mark: "dot", live: true }, processing: { label: "Reading", tone: "blue", mark: "dot", live: true },
  needs_approval: { label: "Needs approval", tone: "amber", mark: "bang" }, completed: { label: "Completed", tone: "green", mark: "check" }, failed: { label: "Failed", tone: "red", mark: "bang" }, cancelled: { label: "Cancelled", tone: "grey", mark: "dash" },
  active: { label: "Active", tone: "blue", mark: "dot" }, on_hold: { label: "On hold", tone: "amber", mark: "dash" }, ready: { label: "Ready", tone: "green", mark: "check" }, approved: { label: "Approved", tone: "green", mark: "check" }, rejected: { label: "Rejected", tone: "red", mark: "dash" },
  online: { label: "Online", tone: "green", mark: "check" }, offline: { label: "Offline", tone: "red", mark: "bang" }, not_configured: { label: "Not connected", tone: "grey", mark: "ring" }, off: { label: "Switched off", tone: "grey", mark: "dash" }, resolved: { label: "Resolved", tone: "green", mark: "check" }, clarifying: { label: "Being clarified", tone: "blue", mark: "dot", live: true }, needs_decision: { label: "Needs your decision", tone: "amber", mark: "bang" },
};
export const isLive = (s: TaskStatus) => ["analyzing", "in_progress", "under_review"].includes(s);
export function Mark({ status, light }: { status: string; light?: boolean }) {
  const s = STATUS[status] ?? STATUS.pending;
  return <svg viewBox="0 0 14 14" aria-hidden className={`size-3.5 shrink-0 ${light ? "text-current" : TONE[s.tone]} ${s.live ? "working" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {s.mark === "ring" && <circle cx="7" cy="7" r="4.5" />}{s.mark === "dot" && <circle cx="7" cy="7" r="4.5" fill="currentColor" />}{s.mark === "check" && <path d="M2.5 7.5 5.8 11l6-7.5" />}{s.mark === "dash" && <path d="M3 7h8" />}{s.mark === "bang" && <path d="M7 2v5.5M7 11.4v.1" />}</svg>;
}
export const statusLabel = (s: string) => STATUS[s]?.label ?? s;
export const Status = ({ value }: { value: string }) => <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium ${TONE[STATUS[value]?.tone ?? "grey"]}`}><Mark status={value} />{statusLabel(value)}</span>;
export const Demo = () => <span className="rounded bg-amber-tint px-2 py-0.5 text-sm font-medium text-amber">Fictional demo data</span>;
export const deptName = (id: number | null | undefined) => (id ? byId[id]?.name ?? "Unknown" : "Everyone");

export function Loading({ what = "data" }: { what?: string }) { return <p className="working py-8 text-soft" role="status">Loading {what}…</p>; }
export function Empty({ title, children }: { title: string; children?: ReactNode }) { return <div className="rounded-md bg-wash px-5 py-7"><p className="font-medium">{title}</p>{children && <div className="mt-1 max-w-prose text-soft">{children}</div>}</div>; }
export function Problem({ error, retry }: { error: Error | string; retry?: () => void }) {
  return <div role="alert" className="rounded-md bg-red-tint px-4 py-3 text-red"><p>{typeof error === "string" ? error : error.message}</p>{retry && <button type="button" className="mt-1 font-medium underline" onClick={retry}>Try again</button>}</div>;
}
/** Loading, error and content of one query in the right order. */
export function Load<T>({ q, what, children }: { q: { data: T | undefined; error: Error | null; refetch: () => unknown }; what?: string; children: (d: T) => ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  return q.error ? <Problem error={q.error} retry={() => q.refetch()} /> : <Loading what={what} />;
}
export function Progress({ done, total }: { done: number; total: number }) {
  const p = total ? Math.round((done / total) * 100) : 0;
  return <div className="flex items-center gap-3"><div role="progressbar" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} aria-label="Progress" className="h-1.5 w-full min-w-20 overflow-hidden rounded-full bg-line"><div className={`h-full transition-[width] duration-500 ${p === 100 ? "bg-green" : "bg-blue"}`} style={{ width: `${p}%` }} /></div><span className="whitespace-nowrap text-sm text-soft">{done} of {total}</span></div>;
}
export const Table = ({ head, children }: { head: string[]; children: ReactNode }) => <div className="relative overflow-x-auto"><table className="w-full text-left"><thead><tr className="border-b border-line text-sm text-soft">{head.map((h, i) => <th key={i} className="whitespace-nowrap py-2 pr-4 font-medium">{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead><tbody className="[&_td]:py-2.5 [&_td]:pr-4 [&_tr]:border-b [&_tr]:border-line">{children}</tbody></table></div>;
