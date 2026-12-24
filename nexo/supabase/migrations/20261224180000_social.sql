-- Social media department: accounts the business connects itself, and what was published through them.

create table public.social_connections (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  -- Buffer reaches Instagram, Facebook, TikTok, LinkedIn, X and others with one key; Telegram posts through the business's own bot.
  provider text not null check (provider in ('buffer', 'telegram')),
  name text not null check (length(name) between 1 and 200),
  hint text not null check (length(hint) <= 4),
  -- [{ id, network, name, kind, ready }], as the provider reported them last.
  channels jsonb not null default '[]' check (jsonb_typeof(channels) = 'array' and pg_column_size(channels) < 50000),
  secret_id uuid not null,
  created_by uuid references public.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (business_id, provider, name)
);
create index social_connections_created_by on public.social_connections (created_by);
alter table public.social_connections enable row level security;
revoke all on public.social_connections from anon, authenticated;
grant all on public.social_connections to service_role;
grant select (id, business_id, provider, name, hint, channels, updated_at) on public.social_connections to authenticated;
create policy read on public.social_connections for select to authenticated using (business_id in (select private.my_businesses()));
create trigger forget_secret after delete or update of secret_id on public.social_connections for each row execute function private.forget_secret();

create table public.social_posts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  network text not null check (length(network) <= 40),
  channel text not null check (length(channel) <= 200),
  body text not null check (length(body) <= 5000),
  image_path text check (length(image_path) <= 300),
  -- accepted: the provider took it over and publishes it. sent: it is public.
  status text not null check (status in ('accepted', 'scheduled', 'sent', 'failed')),
  error text check (length(error) <= 300),
  link text check (link ~ '^https://' and length(link) <= 500),
  due_at timestamptz,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index social_posts_business on public.social_posts (business_id, created_at desc);
create index social_posts_created_by on public.social_posts (created_by);
alter table public.social_posts enable row level security;
revoke all on public.social_posts from anon, authenticated;
grant all on public.social_posts to service_role;
grant select on public.social_posts to authenticated;
create policy read on public.social_posts for select to authenticated using (business_id in (select private.my_businesses()));

/* Stores a checked account. Entering the same one again replaces its key. Server function only. */
create function public.social_save(p_user uuid, p_business uuid, p_provider text, p_name text, p_channels jsonb, p_secret text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  if not exists (select 1 from public.memberships where business_id = p_business and user_id = p_user and role in ('owner', 'admin')) then raise exception 'not_allowed'; end if;
  if not private.has_access(p_business) then raise exception 'subscription_required'; end if;
  insert into public.social_connections (business_id, provider, name, hint, channels, secret_id, created_by)
    values (p_business, p_provider, left(p_name, 200), right(p_secret, 4), p_channels, vault.create_secret(p_secret), p_user)
    on conflict (business_id, provider, name) do update set hint = excluded.hint, channels = excluded.channels, secret_id = excluded.secret_id, created_by = excluded.created_by, updated_at = now()
    returning id into r;
  return r;
end $$;

/* The key of one connection, for someone who may publish. Server function only. */
create function public.social_use(p_user uuid, p_business uuid, p_id uuid) returns table (provider text, name text, channels jsonb, secret text)
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.memberships m where m.business_id = p_business and m.user_id = p_user and m.role in ('owner', 'admin', 'editor')) then raise exception 'not_allowed'; end if;
  if not private.has_access(p_business) then raise exception 'subscription_required'; end if;
  perform private.rate_limit('social:' || p_user, 60, 3600);
  return query select c.provider, c.name, c.channels, d.decrypted_secret::text from public.social_connections c join vault.decrypted_secrets d on d.id = c.secret_id where c.id = p_id and c.business_id = p_business;
end $$;

create function public.social_remove(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.social_connections where id = p_id and business_id in (select private.managed());
  if not found then raise exception 'not_allowed'; end if;
end $$;

revoke all on function public.social_save(uuid, uuid, text, text, jsonb, text), public.social_use(uuid, uuid, uuid), public.social_remove(uuid) from public, anon, authenticated;
grant execute on function public.social_remove(uuid) to authenticated;
grant execute on function public.social_save(uuid, uuid, text, text, jsonb, text), public.social_use(uuid, uuid, uuid) to service_role;

-- Pictures for posts: private like the receipts. Networks get a link that expires.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('social', 'social', false, 5242880, array['image/jpeg', 'image/png'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy social_read on storage.objects for select to authenticated using (bucket_id = 'social' and (storage.foldername(name))[1] in (select x::text from private.my_businesses() x));
create policy social_add on storage.objects for insert to authenticated with check (bucket_id = 'social' and (storage.foldername(name))[1] in (select x::text from private.editable() x));
create policy social_remove on storage.objects for delete to authenticated using (bucket_id = 'social' and (storage.foldername(name))[1] in (select x::text from private.editable() x union select y::text from private.managed() y));
