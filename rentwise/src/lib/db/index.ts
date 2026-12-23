import type { Backend } from './types'
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined, key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
export const isDemo = !url || !key
// Only the needed one is downloaded.
export let db: Backend
export async function initBackend() {
  db = isDemo ? (await import('./demo')).demoBackend() : (await import('./supabase')).supabaseBackend(url!, key!)
}
export * from './types'
