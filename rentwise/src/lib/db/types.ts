export type Role = 'manager' | 'owner' | 'resident'
export type Lang = 'en' | 'tr' | 'de' | 'es' | 'ar'
export interface Profile { id: string; email: string; full_name: string; phone: string | null; language: Lang; is_super_admin: boolean; status: 'active' | 'suspended'; created_at: string }
export interface Organisation { id: string; name: string; country: string; currency: string; timezone: string; date_format: 'locale' | 'dmy' | 'mdy' | 'ymd'; contact_email: string | null; contact_phone: string | null; contact_address: string | null; status: 'active' | 'suspended'; is_demo: boolean; created_at: string }
export interface Membership { id: string; org_id: string; user_id: string; role: Role; is_admin: boolean; created_at: string }
export interface Plan { id: string; name: string; price_monthly: number | null; currency: string; max_buildings: number | null; max_managers: number | null; features: string[]; is_fallback: boolean; active: boolean; sort: number }
export interface Building { id: string; org_id: string; name: string; kind: string; address: string; city: string; postal_code: string; country: string; floors: number | null; year_built: number | null; resident_info: string | null; image_path: string | null; archived_at: string | null; created_at: string }
export interface Apartment { id: string; org_id: string; building_id: string; owner_id: string | null; number: string; floor: number; bedrooms: number | null; bathrooms: number | null; area_sqm: number | null; target_rent: number | null; description: string | null }
export interface Owner { id: string; org_id: string; user_id: string | null; full_name: string; email: string | null; phone: string | null; address: string | null; notes: string | null; created_at: string }
export interface Resident { id: string; org_id: string; user_id: string | null; full_name: string; email: string | null; phone: string | null; emergency_contact: string | null; created_at: string }
export interface Lease { id: string; org_id: string; building_id: string; apartment_id: string; resident_id: string; start_date: string; end_date: string | null; rent_amount: number; fee_amount: number; deposit_amount: number; due_day: number; status: 'upcoming' | 'active' | 'ended' }
export type ChargeStatus = 'paid' | 'pending' | 'overdue' | 'partial'
export interface Charge { id: string; org_id: string; building_id: string; apartment_id: string; resident_id: string; lease_id: string | null; kind: 'rent' | 'maintenance_fee' | 'additional'; description: string | null; amount: number; period: string | null; due_date: string; paid_amount: number; balance: number; last_paid_on: string | null; status: ChargeStatus }
export interface Payment { id: string; org_id: string; building_id: string; apartment_id: string; charge_id: string; amount: number; paid_on: string; method: string; reference: string | null; created_at: string }
export interface Expense { id: string; org_id: string; building_id: string; apartment_id: string | null; category: string; vendor: string | null; description: string | null; amount: number; spent_on: string; maintenance_request_id: string | null; shared_with_owners: boolean }
export interface Transaction { id: string; org_id: string; building_id: string; apartment_id: string | null; kind: 'income' | 'expense'; category: string; amount: number; occurred_on: string; description: string | null; source: 'payment' | 'expense' | 'manual'; payment_id: string | null; expense_id: string | null }
export interface Staff { id: string; org_id: string; full_name: string; job: string; email: string | null; phone: string | null; active: boolean }
export type RequestStatus = 'submitted' | 'under_review' | 'assigned' | 'in_progress' | 'completed'
export interface MaintenanceRequest { id: string; org_id: string; building_id: string; apartment_id: string | null; resident_id: string | null; title: string; description: string; category: string; priority: 'low' | 'normal' | 'high' | 'urgent'; status: RequestStatus; assigned_staff_id: string | null; created_by: string | null; created_at: string; completed_at: string | null }
export interface MaintenanceEvent { id: string; request_id: string; kind: 'status' | 'comment'; status: RequestStatus | null; body: string | null; by_management: boolean; author_id: string | null; created_at: string }
export interface MaintenanceImage { id: string; request_id: string; path: string }
export interface Announcement { id: string; org_id: string; kind: 'general' | 'news' | 'maintenance' | 'meeting' | 'emergency'; title: string; body: string; audience: 'all' | 'building' | 'apartments' | 'residents'; building_id: string | null; target_ids: string[]; include_owners: boolean; meeting_at: string | null; created_by: string | null; created_at: string }
export interface Conversation { id: string; org_id: string; resident_id: string | null; owner_id: string | null; last_message_at: string; management_read_at: string; person_read_at: string }
export interface Message { id: string; conversation_id: string; sender_id: string | null; from_management: boolean; body: string; created_at: string }
export interface Notification { id: string; org_id: string | null; type: string; params: Record<string, any>; link: string | null; read_at: string | null; created_at: string }
export interface AutomationRule { id: string; org_id: string; key: string; enabled: boolean; days: number; notify_resident: boolean }
export interface AutomationRun { id: string; result: Record<string, number>; manual: boolean; created_at: string }
export interface MonthlySummary { id: string; period: string; data: Record<string, number> }
export interface Invitation { id: string; org_id: string; email: string; role: Role; is_admin: boolean; token: string; expires_at: string; accepted_at: string | null; resident_id: string | null; owner_id: string | null }
export interface AuditLog { id: string; actor_email: string | null; action: 'insert' | 'update' | 'delete'; entity: string; entity_id: string | null; changes: Record<string, { from: any; to: any }>; created_at: string }

export interface Tables {
  profiles: Profile; organisations: Organisation; memberships: Membership; plans: Plan; buildings: Building; apartments: Apartment; owners: Owner; residents: Resident
  leases: Lease; charges: Charge; charge_balances: Charge; payments: Payment; expenses: Expense; transactions: Transaction; staff: Staff
  maintenance_requests: MaintenanceRequest; maintenance_events: MaintenanceEvent; maintenance_images: MaintenanceImage
  announcements: Announcement; conversations: Conversation; messages: Message; notifications: Notification
  automation_rules: AutomationRule; automation_runs: AutomationRun; monthly_summaries: MonthlySummary; invitations: Invitation; audit_logs: AuditLog
  manager_buildings: { membership_id: string; building_id: string; org_id: string }
  platform_settings: { id: boolean; signup_open: boolean; trial_days: number; trial_plan: string; support_email: string | null }
}
export type Table = keyof Tables

export interface Query { eq?: Record<string, unknown>; in?: Record<string, unknown[]>; gte?: Record<string, unknown>; lte?: Record<string, unknown>; order?: string; desc?: boolean; limit?: number }
export interface Session { userId: string; email: string }

/** The one interface the app uses. Supabase and the in-browser demo database both implement it. */
export interface Backend {
  demo: boolean
  list<T extends Table>(table: T, q?: Query): Promise<Tables[T][]>
  insert<T extends Table>(table: T, row: Record<string, unknown>): Promise<Tables[T]>
  update<T extends Table>(table: T, id: string, patch: Record<string, unknown>, key?: string): Promise<Tables[T]>
  remove(table: Table, id: string): Promise<void>
  rpc<R = any>(fn: string, args?: Record<string, unknown>): Promise<R>
  uploadPhoto(path: string, file: Blob): Promise<void>
  photoUrl(path: string): Promise<string | null>
  session(): Promise<Session | null>
  onSession(cb: () => void): () => void
  signIn(email: string, password: string): Promise<void>
  /** Returns false when the address must be confirmed by e-mail first. */
  signUp(email: string, password: string, name: string, language: string): Promise<boolean>
  signOut(): Promise<void>
  requestPasswordReset(email: string): Promise<void>
  setPassword(password: string): Promise<void>
  /** Hosted mode only: streams the answer of the AI assistant. */
  askAI?(orgId: string, language: string, messages: { role: 'user' | 'assistant'; content: string }[]): Promise<{ text: string; used?: string[] }>
  /** Demo mode only. */
  demoAccounts?(): Promise<{ id: string; email: string; full_name: string }[]>
  demoReset?(): Promise<void>
}

/** Database errors carry a short code; the interface translates it. */
export class AppError extends Error { constructor(public code: string, message?: string) { super(message ?? code) } }
const known = ['ai_limit', 'plan_limit_buildings', 'plan_limit_managers', 'plan_feature', 'plan_multi_org', 'currency_locked', 'invalid_timezone', 'payment_exceeds_balance', 'payment_in_future', 'charge_below_paid', 'staff_required', 'signup_closed', 'invitation_invalid', 'invitation_other_email', 'last_admin', 'not_allowed', 'not_yourself', 'leases_one_active']
export function toAppError(e: any): AppError {
  const msg = String(e?.message ?? e)
  const code = known.find(k => msg.includes(k))
  if (code) return new AppError(code)
  const pg = e?.code
  if (pg === '23503' || /foreign key/.test(msg)) return new AppError('in_use', msg)
  if (pg === '23505' || /duplicate key/.test(msg)) return new AppError('duplicate', msg)
  if (pg === '42501' || /row-level security|permission denied/.test(msg)) return new AppError('not_allowed', msg)
  if (pg === '23514' || /check constraint/.test(msg)) return new AppError('invalid_value', msg)
  if (/Invalid login credentials/i.test(msg)) return new AppError('bad_login')
  if (/Email not confirmed/i.test(msg)) return new AppError('email_unconfirmed')
  if (/already registered/i.test(msg)) return new AppError('email_taken')
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return new AppError('offline')
  return new AppError('unknown', msg)
}
