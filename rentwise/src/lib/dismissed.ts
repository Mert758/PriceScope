import { useSyncExternalStore } from 'react'
/** Decisions the user has already answered on this device. Kept locally: they are hints, not records. */
const subs = new Set<() => void>(), cache = new Map<string, string[]>(), none: string[] = []
const read = (org: string) => { if (!cache.has(org)) { let v = none; try { v = JSON.parse(localStorage.getItem('rentwise-answered-' + org) ?? '[]') } catch { /* storage blocked */ } cache.set(org, v) } return cache.get(org)! }
export function dismiss(org: string, id: string) { const v = [...read(org).filter(x => x !== id), id].slice(-200); cache.set(org, v); try { localStorage.setItem('rentwise-answered-' + org, JSON.stringify(v)) } catch { /* storage blocked */ } subs.forEach(f => f()) }
export const useDismissed = (org: string) => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => read(org))
