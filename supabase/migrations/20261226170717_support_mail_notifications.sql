-- Contact form messages are e-mailed to the owner (function support-mail). Already applied to the live project on 26 December.
create table if not exists public.support_mail (
  request_id bigint primary key references public.support_requests(id) on delete cascade,
  claimed_at timestamptz not null default now(),
  tries int not null default 1,
  sent_at timestamptz,
  error text
);
alter table public.support_mail enable row level security;
revoke all on public.support_mail from anon, authenticated;
grant select, insert, update, delete on public.support_mail to service_role;

create or replace function public.support_mail_claim() returns setof public.support_requests
language sql security definer set search_path = '' as $$
  with c as (
    insert into public.support_mail as m (request_id)
    select r.id from public.support_requests r
      left join public.support_mail s on s.request_id = r.id
     where r.created_at > now() - interval '30 days'
       and (s.request_id is null or (s.sent_at is null and s.tries < 20 and s.claimed_at < now() - interval '9 minutes'))
     order by r.id limit 20
    on conflict (request_id) do update set claimed_at = now(), tries = m.tries + 1
      where m.sent_at is null and m.claimed_at < now() - interval '9 minutes'
    returning m.request_id)
  select r.* from public.support_requests r join c on c.request_id = r.id order by r.id;
$$;
revoke all on function public.support_mail_claim() from public, anon, authenticated;
grant execute on function public.support_mail_claim() to service_role;

create or replace function public.support_mail_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform net.http_post(url := 'https://ywqpeawizntolifjddud.supabase.co/functions/v1/support-mail', body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 20000);
  exception when others then raise warning 'support mail: %', sqlerrm; -- a mail problem never blocks the customer's message
  end;
  return null;
end $$;
revoke all on function public.support_mail_notify() from public, anon, authenticated;
drop trigger if exists support_mail_new on public.support_requests;
create trigger support_mail_new after insert on public.support_requests for each row execute function public.support_mail_notify();

-- retry anything not e-mailed yet (pg_cron exists only on Supabase)
do $do$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('support-mail-retry', '*/10 * * * *', $c$
      select net.http_post(url := 'https://ywqpeawizntolifjddud.supabase.co/functions/v1/support-mail', body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 20000)
      where exists (select 1 from public.support_requests r left join public.support_mail s on s.request_id = r.id
        where r.created_at > now() - interval '30 days' and s.sent_at is null and coalesce(s.tries, 0) < 20)
    $c$);
  end if;
end $do$;
