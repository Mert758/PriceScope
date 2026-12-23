import { useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { db, type Building, type Query, type Table, type Tables } from './db'
import { errorText, useApp, useOrg } from './session'
import { toast } from '../components/ui'

export function useList<T extends Table>(table: T, q: Query = {}, opts: { enabled?: boolean; refresh?: number } = {}) {
  return useQuery({ queryKey: [table, q], queryFn: () => db.list(table, q), enabled: opts.enabled ?? true, refetchInterval: opts.refresh })
}
export function useRpc<R>(fn: string, args: Record<string, unknown>, enabled = true) {
  return useQuery({ queryKey: ['rpc', fn, args], queryFn: () => db.rpc<R>(fn, args), enabled })
}
/** Runs a change, then refreshes every figure on screen. Returns false if it failed; the error is shown. */
export function useAct() {
  const qc = useQueryClient(), { t } = useApp()
  return async (fn: () => Promise<unknown>, done?: string): Promise<boolean> => {
    try { await fn(); await qc.invalidateQueries(); if (done) toast(done); return true }
    catch (e) { console.warn(e); toast(errorText(t, e), 'error'); return false }
  }
}
const byId = <X extends { id: string }>(rows?: X[]) => new Map((rows ?? []).map(r => [r.id, r]))
/** Buildings, apartments, people and leases of the organisation, with name lookups. */
export function useRefs() {
  const { org } = useOrg(), eq = { org_id: org.id }
  const b = useList('buildings', { eq, order: 'name' }), a = useList('apartments', { eq, order: 'number' })
  const r = useList('residents', { eq, order: 'full_name' }), o = useList('owners', { eq, order: 'full_name' }), l = useList('leases', { eq, order: 'start_date', desc: true })
  return useMemo(() => {
    const buildings = b.data ?? [], apartments = [...(a.data ?? [])].sort((x, y) => x.floor - y.floor || x.number.localeCompare(y.number, undefined, { numeric: true })), residents = r.data ?? [], owners = o.data ?? [], leases = l.data ?? []
    const bm = byId(buildings), am = byId(apartments), rm = byId(residents), om = byId(owners)
    const activeByApt = new Map(leases.filter(x => x.status === 'active').map(x => [x.apartment_id, x]))
    const activeByRes = new Map(leases.filter(x => x.status === 'active').map(x => [x.resident_id, x]))
    return {
      loading: b.isPending || a.isPending || r.isPending || o.isPending || l.isPending, error: b.error ?? a.error ?? r.error ?? o.error ?? l.error,
      buildings, live: buildings.filter((x: Building) => !x.archived_at), apartments, residents, owners, leases, bm, am, rm, om, activeByApt, activeByRes,
      place: (building_id: string, apartment_id?: string | null) => [bm.get(building_id)?.name, apartment_id && am.get(apartment_id)?.number].filter(Boolean).join(', '),
    }
  }, [b.data, a.data, r.data, o.data, l.data, b.isPending, a.isPending, r.isPending, o.isPending, l.isPending, b.error, a.error, r.error, o.error, l.error])
}
export type Refs = ReturnType<typeof useRefs>
export type Row<T extends Table> = Tables[T]
