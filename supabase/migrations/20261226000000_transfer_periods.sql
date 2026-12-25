-- Bank transfer: a paid period ends like a Shopify one, and the admin can confirm the next payment.

-- no new payment 3 days after the paid period: access ends until the next payment (called by the scheduled price check)
create or replace function public.shopify_expire() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.accounts set status = 'past_due'
   where pay_method in ('shopify', 'transfer') and status = 'active' and not comp and renews < now() - interval '3 days';
  get diagnostics n = row_count; return n;
end $$;

-- "money received": also for the next period; days of a running trial or period are not lost
create or replace function public.admin_update_account(target uuid, patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare old public.accounts;
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  select * into old from public.accounts where id = target;
  if patch ? 'startup_status' and patch->>'startup_status' not in ('pending', 'approved', 'rejected') then
    raise exception 'bad_startup_status';
  end if;
  update public.accounts set
    plan     = coalesce(patch->>'plan', plan),
    cycle    = coalesce(patch->>'cycle', cycle),
    status   = coalesce(patch->>'status', status),
    amount   = coalesce((patch->>'amount')::numeric, amount),
    currency = coalesce(patch->>'currency', currency),
    company  = coalesce(patch->>'company', company),
    name     = coalesce(patch->>'name', name),
    startup  = case when patch ? 'startup_status' and startup is not null
                    then jsonb_set(startup, '{status}', to_jsonb(patch->>'startup_status')) || jsonb_build_object('decided', now())
                    else startup end
  where id = target;
  -- a bank transfer the admin marked as received counts as a payment
  if old.id is not null and old.pay_method = 'transfer' and old.status <> 'suspended' and patch->>'status' = 'active' then
    update public.accounts set renews = greatest(now(), case old.status when 'trial' then old.trial_ends when 'active' then old.renews end) + case when old.cycle = 'yearly' then interval '365 days' else interval '30 days' end where id = target;
    insert into public.payments (account_id, company, plan, cycle, amount, currency, kind, ref)
    values (old.id, old.company, old.plan, old.cycle,
            -- launch offer: discounted while it lasts (monthly plans)
            case when to_jsonb(old)->'launch' is not null and old.cycle = 'monthly'
                      and (to_jsonb(old)->'launch'->>'until')::timestamptz > now()
                 then round(old.amount * (100 - (to_jsonb(old)->'launch'->>'pct')::numeric) / 100, 2)
                 else old.amount end,
            old.currency, 'transfer',
            'transfer-' || old.id || '-' || extract(epoch from now())::bigint);
  end if;
end $$;
