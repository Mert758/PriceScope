// Prepared for a real payment provider; none is connected, so this refuses every call. Nothing here pretends a payment happened.
// To connect one: implement PaymentProvider (verify the signature first), register it below, set its secrets, and deploy with
// verify_jwt = false because providers sign their requests instead of sending a Supabase token.
import { createClient } from 'npm:@supabase/supabase-js@2'

export interface SubscriptionChange { orgId: string; planId: string; status: 'active' | 'past_due' | 'cancelled'; periodEnd: string | null; customerId: string; subscriptionId: string }
export interface PaymentProvider {
  name: string
  /** Must check the provider's signature and throw if it is wrong. Returns null for events that do not change a subscription. */
  verify(req: Request): Promise<SubscriptionChange | null>
}
const provider: PaymentProvider | null = null as PaymentProvider | null

Deno.serve(async req => {
  if (!provider) return Response.json({ code: 'billing_not_configured' }, { status: 501 })
  let change: SubscriptionChange | null
  try { change = await provider.verify(req) } catch { return new Response('invalid signature', { status: 400 }) }
  if (change) {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { error } = await db.from('subscriptions').update({
      plan_id: change.planId, status: change.status, current_period_end: change.periodEnd, provider: provider.name,
      provider_customer_id: change.customerId, provider_subscription_id: change.subscriptionId, requested_plan: null, updated_at: new Date().toISOString(),
    }).eq('org_id', change.orgId)
    if (error) return new Response('not saved', { status: 500 })   // the provider will retry
  }
  return Response.json({ received: true })
})
