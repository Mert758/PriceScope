import { useSyncExternalStore } from 'react'
export type Theme = 'light' | 'dark'
const KEY = 'rentwise-theme', subs = new Set<() => void>()
let theme: Theme = (() => { try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light' } catch { return 'light' } })()
const apply = () => { document.documentElement.dataset.theme = theme; document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#05080d' : '#14233c') }
apply()
export function setTheme(t: Theme) { theme = t; try { localStorage.setItem(KEY, t) } catch { /* storage blocked */ } apply(); subs.forEach(f => f()) }
export const useTheme = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => theme)
