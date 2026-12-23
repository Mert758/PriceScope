import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { db, type Announcement, type Notification } from '../lib/db'
import { useApp, useOrg } from '../lib/session'
import { useAct, useList, useRefs } from '../lib/hooks'
import type { Fmt, Key, T } from '../lib/i18n'
import { messages } from '../lib/messages'
import { ask, Button, cx, Empty, Failed, Loading, Note, PageHead, Panel, Status } from '../components/ui'
import { FormDialog, type Field, type Values } from '../components/Form'

const akinds = ['general', 'news', 'maintenance', 'meeting', 'emergency'] as const
export function AnnouncementDialog({ initial, onClose }: { initial?: Values; onClose: () => void }) {
  const { t, f, org, isAdmin } = useOrg(), refs = useRefs(), [b, setB] = useState(''), nav = useNavigate()
  if (refs.loading) return null
  const fields: Field[] = [{ name: 'kind', label: t('type'), type: 'select', required: true, half: true, options: akinds.map(k => [k, t(`a_${k}`)]) }, { name: 'audience', label: t('audience'), type: 'select', required: true, half: true, options: (['all', 'building', 'apartments', 'residents'] as const).filter(a => a !== 'all' || isAdmin).map(a => [a, t(`au_${a}`)]) },
    { name: 'building_id', label: t('building'), type: 'select', required: true, show: v => v.audience === 'building' || v.audience === 'apartments', options: refs.live.map(x => [x.id, x.name]) },
    { name: 'apts', label: t('apartments'), type: 'checks', required: true, show: v => v.audience === 'apartments' && !!v.building_id, options: refs.apartments.filter(a => a.building_id === b && refs.activeByApt.has(a.id)).map(a => [a.id, `${a.number}, ${refs.rm.get(refs.activeByApt.get(a.id)!.resident_id)?.full_name ?? ''}`]) },
    { name: 'people', label: t('residents'), type: 'checks', required: true, show: v => v.audience === 'residents', options: refs.residents.map(r => [r.id, r.full_name]) }, { name: 'meeting_at', label: t('meeting_at'), type: 'datetime', required: true, show: v => v.kind === 'meeting' },
    { name: 'title', label: t('title'), required: true, minLength: 3, maxLength: 140 }, { name: 'body', label: t('text'), type: 'textarea', required: true, minLength: 3, maxLength: 6000 }, { name: 'include_owners', label: t('include_owners'), type: 'checkbox', show: v => v.audience !== 'residents' }]
  return <FormDialog title={t('new_announcement')} submit={t('publish')} done={t('published')} onClose={onClose} fields={fields} initial={{ kind: 'general', audience: isAdmin ? 'all' : 'building', ...initial }} onChange={(v, n) => { if (n === 'building_id') { setB(v.building_id); return { ...v, apts: [] } } return v }}
    save={async ({ apts, people, meeting_at, ...v }) => { await db.insert('announcements', { org_id: org.id, ...v, target_ids: apts ?? people ?? [], meeting_at: meeting_at ? f.fromLocal(meeting_at) : null }); nav('/announcements') }}><Note>{t('in_app_only')}</Note></FormDialog>
}
export function Announcements() {
  const { t, f, org, role, profile, isAdmin } = useOrg(), refs = useRefs(), act = useAct(), [params] = useSearchParams(), [add, setAdd] = useState(params.has('new')), q = useList('announcements', { eq: { org_id: org.id }, order: 'created_at', desc: true })
  if (q.error) return <Failed error={q.error} />
  if (q.isPending) return <Loading />
  const manager = role === 'manager', target = (a: Announcement) => a.audience === 'all' ? t('au_all') : a.audience === 'building' ? refs.bm.get(a.building_id!)?.name : a.audience === 'apartments' ? `${refs.bm.get(a.building_id!)?.name}: ${a.target_ids.map(i => refs.am.get(i)?.number).filter(Boolean).join(', ')}` : a.target_ids.map(i => refs.rm.get(i)?.full_name).filter(Boolean).join(', ')
  return <><PageHead title={t('announcements')}>{manager && <Button kind="primary" onClick={() => setAdd(true)}>{t('new_announcement')}</Button>}</PageHead>
    {q.data.length ? <div className="grid max-w-3xl gap-4">{q.data.map(a => <article key={a.id} className={cx('panel p-5', a.kind === 'emergency' && 'border-red')}><div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-muted"><Status k={'a_' + a.kind} /><span>{f.dateTime(a.created_at)}</span>{manager && <span>{t('audience')}: {target(a)}</span>}</div>
      <h2>{a.title}</h2>{a.meeting_at && <p className="mt-1 font-semibold text-green">{f.dateTime(a.meeting_at)}</p>}<p className="mt-2 max-w-[70ch] whitespace-pre-line">{a.body}</p>
      {manager && (isAdmin || a.created_by === profile!.id) && <div className="mt-3"><Button small onClick={async () => { if (await ask(t, t('delete_confirm', { name: a.title }), t('delete'))) await act(() => db.remove('announcements', a.id), t('deleted')) }}>{t('delete')}</Button></div>}</article>)}</div> : <Panel><Empty>{t('no_announcements')}</Empty></Panel>}
    {add && manager && <AnnouncementDialog onClose={() => setAdd(false)} />}</>
}

export function Messages() {
  const { id } = useParams(), { t, f, org, role } = useOrg(), refs = useRefs(), act = useAct(), nav = useNavigate(), manager = role === 'manager', [text, setText] = useState(''), [who, setWho] = useState(''), end = useRef<HTMLDivElement>(null)
  const list = useList('conversations', { eq: { org_id: org.id }, order: 'last_message_at', desc: true }, { refresh: 20_000 }), all = list.data ?? []
  const person = (c: { resident_id: string | null; owner_id: string | null }) => refs.rm.get(c.resident_id ?? '') ?? refs.om.get(c.owner_id ?? '')
  const mine = role === 'resident' ? { resident_id: refs.residents[0]?.id } : { owner_id: refs.owners[0]?.id }
  const c = manager ? all.find(x => x.id === id) : all[0], msgs = useList('messages', { eq: { conversation_id: c?.id }, order: 'created_at' }, { enabled: !!c, refresh: 10_000 })
  const readAt = c && (manager ? c.management_read_at : c.person_read_at), unread = !!c && !!readAt && (msgs.data ?? []).some(m => m.from_management !== manager && m.created_at > readAt)
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [msgs.data?.length, c?.id])
  useEffect(() => { if (unread) void act(() => db.rpc('mark_conversation_read', { p_conversation: c!.id })) }, [unread, c?.id])
  if (refs.loading || list.isPending) return <Loading />
  if (!manager && !Object.values(mine)[0]) return <><PageHead title={t('messages')} /><Panel><Empty>{t('no_lease')}</Empty></Panel></>
  async function send(e: React.FormEvent) { e.preventDefault(); const body = text.trim(); if (!body) return
    if (await act(async () => { const cid = c?.id ?? (await db.insert('conversations', { org_id: org.id, ...mine })).id; await db.insert('messages', { org_id: org.id, conversation_id: cid, body }) })) setText('') }
  const options: [string, string][] = [...refs.residents.map((r): [string, string] => ['r' + r.id, r.full_name]), ...refs.owners.map((o): [string, string] => ['o' + o.id, `${o.full_name} (${t('owner')})`])]
  const start = (v: string) => act(async () => { const key = v[0] === 'r' ? 'resident_id' : 'owner_id', pid = v.slice(1), old = all.find(x => x[key] === pid); setWho(''); nav(`/messages/${(old ?? await db.insert('conversations', { org_id: org.id, [key]: pid })).id}`) })
  const thread = (c || !manager) && <Panel className="flex flex-col" title={manager ? person(c!)?.full_name : t('management')}>
    {manager && !person(c!)?.user_id && <div className="mb-3"><Note tone="amber">{t('no_account_warning')}</Note></div>}
    <div className="flex max-h-[52dvh] min-h-60 flex-col gap-2.5 overflow-y-auto pe-1">{msgs.data?.length ? msgs.data.map(m => <div key={m.id} className={cx('max-w-[80%] rounded-2xl px-3.5 py-2', m.from_management === manager ? 'self-end rounded-ee-sm bg-navy text-white' : 'self-start rounded-es-sm bg-ground')}><p className="break-words whitespace-pre-line">{m.body}</p><span className={cx('text-[12.5px]', m.from_management === manager ? 'text-[#bcc9da]' : 'text-muted')}>{f.dateTime(m.created_at)}</span></div>) : <Empty>{t('no_messages')}</Empty>}<div ref={end} /></div>
    <form onSubmit={send} className="mt-4 flex items-end gap-2"><textarea aria-label={t('message')} rows={2} maxLength={4000} className="input" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send(e) }} /><Button type="submit" kind="primary" disabled={!text.trim()}>{t('send')}</Button></form></Panel>
  if (!manager) return <><PageHead title={t('messages')} />{(org.contact_email || org.contact_phone) && <p className="mb-4 text-muted">{[org.contact_phone, org.contact_email].filter(Boolean).join(', ')}</p>}<div className="max-w-3xl">{thread}</div></>
  return <><PageHead title={t('messages')}><select aria-label={t('new_message')} className="input w-auto max-w-60" value={who} onChange={e => start(e.target.value)}><option value="" disabled>{t('new_message')}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></PageHead>
    <div className="grid items-start gap-4 md:grid-cols-[17rem_1fr]"><Panel flush className={cx(c && 'hidden md:block')}>{all.length ? <ul className="pb-2">{all.map(x => <li key={x.id}><Link to={`/messages/${x.id}`} aria-current={x.id === c?.id || undefined} className={cx('flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-ground', x.id === c?.id && 'bg-ground')}><span className="min-w-0"><b className="block truncate font-semibold">{person(x)?.full_name}</b><span className="text-[13.5px] text-muted">{f.date(x.last_message_at)}</span></span>{x.last_message_at > x.management_read_at && <i className="size-2.5 rounded-full bg-blue" />}</Link></li>)}</ul> : <Empty>{t('no_messages')}</Empty>}</Panel>
      {thread || <Panel className="hidden md:block"><Empty>{t('choose_conversation')}</Empty></Panel>}</div></>
}

export function noticeText(n: Notification, t: T, f: Fmt, planName?: string): string {
  const p = n.params, key = `n_${n.type}` as Key; if (!(key in messages)) return n.type
  return t(key, { title: p.title ?? '', status: p.status ? t(`t_${p.status}` as Key) : '', kind: p.kind ? t(`c_${p.kind}` as Key) : '', amount: p.amount != null ? f.money(p.amount) : '', due: p.due ? f.date(p.due) : '', count: p.count ?? '', period: p.period ? f.month(p.period) : '', at: p.at ? f.dateTime(p.at) : '', name: p.name ?? t('management'), plan: planName ?? p.plan ?? '' })
}
export function NoticeList({ limit }: { limit?: number }) {
  const { t, f, current } = useApp(), act = useAct(), nav = useNavigate(), q = useList('notifications', { order: 'created_at', desc: true, limit: limit ? 40 : 300 })
  const rows = (q.data ?? []).filter(n => !current?.org || !n.org_id || n.org_id === current.org.id).slice(0, limit ?? 300)
  if (q.isPending) return <Loading />
  if (!rows.length) return <Empty>{t('no_notifications')}</Empty>
  return <ul>{rows.map(n => <li key={n.id}><button className="flex w-full items-start gap-3 border-b border-line px-4 py-2.5 text-start hover:bg-ground sm:px-5" onClick={async () => { if (!n.read_at) await act(() => db.update('notifications', n.id, { read_at: new Date().toISOString() })); if (n.link) nav(n.link) }}><i className={cx('mt-2 size-2 shrink-0 rounded-full', n.read_at ? 'bg-transparent' : n.type === 'emergency' ? 'bg-red' : 'bg-blue')} /><span className="min-w-0"><span className={cx('block', !n.read_at && 'font-semibold')}>{noticeText(n, t, f)}</span><span className="text-[13.5px] text-muted">{f.dateTime(n.created_at)}</span></span></button></li>)}</ul>
}
export function Notifications() {
  const { t, current } = useApp(), act = useAct(), unread = (useList('notifications', { eq: { read_at: null } }).data ?? []).filter(n => !current?.org || !n.org_id || n.org_id === current.org.id)
  return <><PageHead title={t('notifications')}>{unread.length > 0 && <Button onClick={() => act(() => Promise.all(unread.map(n => db.update('notifications', n.id, { read_at: new Date().toISOString() }))))}>{t('mark_all_read')}</Button>}</PageHead><Panel flush><NoticeList /></Panel></>
}
