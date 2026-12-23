import { Link } from 'react-router'
import type { Apartment, Building } from '../lib/db'
import { useApp } from '../lib/session'
import { cx } from './ui'

export type UnitState = 'occupied' | 'vacant' | 'overdue'
/** The building drawn as its front: one window per apartment, floor by floor. Lit = occupied. */
export function Elevation({ building, apartments, state, small }: { building: Building; apartments: Apartment[]; state: (a: Apartment) => UnitState; small?: boolean }) {
  const { t } = useApp()
  const floors = [...new Set(apartments.map(a => a.floor))].sort((a, b) => b - a)
  const look: Record<UnitState, string> = { occupied: 'bg-[#cfe3d9] text-[#14553b]', vacant: 'bg-[#35496a] text-[#c4cfdf]', overdue: 'bg-[#f0b9a9] text-[#6d1f16]' }
  const text = { occupied: t('occupied'), vacant: t('vacant'), overdue: t('legend_overdue') }
  if (small) return <div aria-hidden className="flex flex-col gap-[3px] rounded-t-md bg-navy p-2 pb-0">
    {floors.map(f => <div key={f} className="flex justify-center gap-[3px]">{apartments.filter(a => a.floor === f).slice(0, 12).map(a => <i key={a.id} className={cx('h-3 w-2.5 rounded-[2px]', look[state(a)])} />)}</div>)}
    <div className="mx-auto h-2.5 w-3 rounded-t-[2px] bg-[#8b9bb3]" /></div>
  return <div>
    <div className="overflow-x-auto"><div className="mx-auto w-fit min-w-[min(100%,20rem)]">
      <div className="mx-3 h-2.5 rounded-t-md bg-navy-2" />
      <div className="rounded-t-lg bg-navy px-3 pt-4 sm:px-5" role="group" aria-label={`${building.name}: ${t('elevation')}`}>
        {floors.map(f => <div key={f} className="flex items-stretch gap-3 border-b border-white/10 py-2 first:pt-0">
          <span className="w-6 self-center text-end text-[13px] text-[#a9b7ca]">{f}</span>
          <div className="flex flex-1 justify-center gap-2 pe-9">{apartments.filter(a => a.floor === f).map(a => { const s = state(a); return <Link key={a.id} to={`/apartments/${a.id}`} title={text[s]} aria-label={`${t('apartment')} ${a.number}: ${text[s]}`}
            className={cx('grid h-14 w-13 place-items-center rounded-[5px] text-[14px] font-semibold transition-transform hover:-translate-y-0.5 focus-visible:outline-white', look[s])}>{a.number}</Link> })}</div></div>)}
        <div className="mx-auto h-6 w-9 rounded-t-md bg-[#8b9bb3]" /></div>
      <div className="h-1.5 rounded-b bg-[#b9c4d0]" /></div></div>
    <div className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 text-[14px] text-muted">{(['occupied', 'vacant', 'overdue'] as UnitState[]).map(s => <span key={s} className="flex items-center gap-1.5"><i className={cx('h-3.5 w-3 rounded-[2px]', look[s])} />{text[s]}</span>)}</div>
  </div>
}
