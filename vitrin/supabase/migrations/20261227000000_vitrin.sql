-- Vitrin: requests from the website, and a panel that only the owner and invited store owners can open.
create extension if not exists pgcrypto with schema extensions;

create table public.settings (
  id int primary key default 1 check (id = 1),
  whatsapp text not null default '' check (whatsapp ~ '^[0-9]{0,15}$')   -- country code first, digits only
);
insert into public.settings default values;

create table public.plans (
  key text primary key,
  sort int not null,
  once_usd int not null check (once_usd between 0 and 100000),
  monthly_usd int not null check (monthly_usd between 0 and 100000)
);
insert into public.plans values ('site',1,449,0), ('care',2,449,15), ('yearly',3,500,30), ('monthly',4,549,50);

create table public.staff (
  user_id uuid primary key references auth.users on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9._-]{3,30}$'),
  role text not null check (role in ('owner','store'))
);

create table public.requests (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('website','store','menu','other')),
  details text not null default '' check (length(details) <= 3000),
  reason text not null default '' check (length(reason) <= 1000),
  shop text not null check (length(shop) between 1 and 120),
  link text not null default '' check (length(link) <= 300),
  style text not null default '' check (length(style) <= 300),
  plan text not null references public.plans,
  once_usd int not null,        -- the price on the day of the request
  monthly_usd int not null,
  name text not null check (length(name) between 1 and 120),
  phone text not null default '' check (length(phone) <= 40),
  email text not null default '' check (length(email) <= 200),
  lang text not null default 'en' check (lang in ('en','tr')),
  status text not null default 'new' check (status in ('new','talking','building','live','declined')),
  check (phone <> '' or email <> '')
);
create index on public.requests (created_at desc);

create table public.request_notes (   -- private to the owner
  request_id bigint primary key references public.requests on delete cascade,
  note text not null default '' check (length(note) <= 5000)
);
create table public.request_access (  -- which store owner sees which request
  request_id bigint references public.requests on delete cascade,
  user_id uuid references public.staff on delete cascade,
  primary key (request_id, user_id)
);
create index on public.request_access (user_id);
create table public.request_log (at timestamptz not null default now(), visitor text not null);
create index on public.request_log (at);

create function public.is_owner() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.staff where user_id = (select auth.uid()) and role = 'owner') $$;

alter table public.settings enable row level security;
alter table public.plans enable row level security;
alter table public.staff enable row level security;
alter table public.requests enable row level security;
alter table public.request_notes enable row level security;
alter table public.request_access enable row level security;
alter table public.request_log enable row level security;

revoke all on public.settings, public.plans, public.staff, public.requests, public.request_notes, public.request_access, public.request_log from anon, authenticated;
grant select on public.settings, public.plans to anon, authenticated;
grant update (whatsapp) on public.settings to authenticated;
grant update (once_usd, monthly_usd) on public.plans to authenticated;
grant select on public.staff, public.requests to authenticated;
grant update (status) on public.requests to authenticated;
grant delete on public.requests to authenticated;
grant select, insert, update on public.request_notes to authenticated;
grant select, insert, delete on public.request_access to authenticated;

create policy read on public.settings for select to anon, authenticated using (true);
create policy change on public.settings for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy read on public.plans for select to anon, authenticated using (true);
create policy change on public.plans for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy read on public.staff for select to authenticated using (user_id = (select auth.uid()) or (select public.is_owner()));
create policy read on public.requests for select to authenticated using ((select public.is_owner())
  or exists (select 1 from public.request_access a where a.request_id = id and a.user_id = (select auth.uid())));
create policy change on public.requests for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy remove on public.requests for delete to authenticated using ((select public.is_owner()));
create policy owner on public.request_notes for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy read on public.request_access for select to authenticated using (user_id = (select auth.uid()) or (select public.is_owner()));
create policy give on public.request_access for insert to authenticated with check ((select public.is_owner()));
create policy take on public.request_access for delete to authenticated using ((select public.is_owner()));

-- The only way in for visitors. Prices come from the plans table, never from the browser.
create function public.submit_request(r jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare p public.plans; v text; new_id bigint; h jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
  f constant text[] := array['kind','details','reason','shop','link','style','name','phone','email','lang']; k text; c jsonb := '{}';
begin
  if coalesce(r->>'website2','') <> '' then return 0; end if;   -- hidden field that only bots fill in
  foreach k in array f loop c := c || jsonb_build_object(k, trim(coalesce(r->>k,''))); end loop;
  select * into p from public.plans where key = r->>'plan';
  if p.key is null then raise exception 'plan' using errcode = '22023'; end if;
  if c->>'email' <> '' and c->>'email' !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email' using errcode = '22023'; end if;
  if c->>'phone' <> '' and length(regexp_replace(c->>'phone','\D','','g')) < 7 then raise exception 'phone' using errcode = '22023'; end if;
  v := encode(extensions.digest(coalesce(h->>'cf-connecting-ip', 'unknown') || current_date::text, 'sha256'), 'hex');
  delete from public.request_log where at < now() - interval '1 day';
  if (select count(*) from public.request_log where visitor = v and at > now() - interval '1 hour') >= 5
     or (select count(*) from public.request_log) >= 300 then raise exception 'too_many' using errcode = '22023'; end if;
  insert into public.request_log (visitor) values (v);
  insert into public.requests (kind, details, reason, shop, link, style, plan, once_usd, monthly_usd, name, phone, email, lang)
  values (c->>'kind', c->>'details', c->>'reason', c->>'shop', c->>'link', c->>'style', p.key, p.once_usd, p.monthly_usd, c->>'name', c->>'phone', c->>'email', c->>'lang')
  returning id into new_id;
  return new_id;
end $$;

-- Panel accounts are made only from the Supabase SQL editor:
--   select public.add_staff('kullanici', 'en az 10 karakter', 'store');
create function public.add_staff(uname text, pw text, r text) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := gen_random_uuid(); mail text := lower(uname) || '@panel.invalid';
begin
  if length(pw) < 10 then raise exception 'password needs at least 10 characters'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', mail, extensions.crypt(pw, extensions.gen_salt('bf', 10)),
      now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u, u::text, 'email', jsonb_build_object('sub', u::text, 'email', mail, 'email_verified', true), now(), now(), now());
  insert into public.staff values (u, lower(uname), r);
  return u;
end $$;

revoke execute on function public.is_owner(), public.submit_request(jsonb), public.add_staff(text,text,text) from public, anon, authenticated;
grant execute on function public.is_owner() to authenticated;
grant execute on function public.submit_request(jsonb) to anon, authenticated;
