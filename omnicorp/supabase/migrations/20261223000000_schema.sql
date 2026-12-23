-- OmniCorp AI: tables, row level security, helper functions.
-- Rule of thumb: people read through RLS; everything the workflow engine owns
-- (commands, tasks, reports, approvals) is written only by the server (service role).

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create type public.member_role as enum ('owner','admin','manager','member','viewer');
create type public.task_priority as enum ('low','normal','high','urgent');
create type public.task_status as enum
  ('pending','analyzing','in_progress','waiting','under_review','needs_approval','completed','failed','cancelled');
create type public.command_status as enum ('planned','running','completed','failed','cancelled');
create type public.execution_mode as enum ('auto','review','plan_only');

-- ───────────── people and companies
create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '' check (length(full_name) <= 120),
  created_at timestamptz not null default now()
);
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  industry text not null default '' check (length(industry) <= 80),
  size text not null default '1-10' check (size in ('1-10','11-50','51-200','201-1000','1000+')),
  country text not null default '' check (length(country) <= 60),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  time_zone text not null default 'UTC' check (length(time_zone) <= 60),
  is_demo boolean not null default false,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.departments (
  id smallint primary key,
  slug text not null unique,
  name text not null,
  role_title text not null
);
create table public.company_members (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role public.member_role not null default 'member',
  department_ids smallint[],              -- null = every department
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);
create index on public.company_members(user_id);
create table public.company_invitations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  email text not null check (email = lower(email) and email like '%_@_%'),
  role public.member_role not null default 'member' check (role <> 'owner'),
  department_ids smallint[],
  invited_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (company_id, email)
);
create table public.department_configs (
  company_id uuid not null references public.companies(id) on delete cascade,
  department_id smallint not null references public.departments(id),
  enabled boolean not null default true,
  default_priority public.task_priority not null default 'normal',
  instructions text not null default '' check (length(instructions) <= 2000),
  share_findings boolean not null default true,
  use_knowledge boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (company_id, department_id)
);

-- ───────────── work
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 160),
  description text not null default '' check (length(description) <= 2000),
  status text not null default 'active' check (status in ('active','on_hold','completed','cancelled')),
  deadline date,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, company_id)
);
create index on public.projects(company_id, created_at desc);
create table public.commands (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  text text not null check (length(text) between 3 and 4000),
  intent text not null,
  outcome text not null default '',
  params jsonb not null default '{}',
  plan jsonb not null default '{}',
  priority public.task_priority not null default 'normal',
  deadline date,
  mode public.execution_mode not null default 'auto',
  status public.command_status not null default 'planned',
  engine text not null default 'rules' check (engine in ('rules','rules+ai')),
  document_ids uuid[] not null default '{}',
  error text,
  lease_until timestamptz,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (id, company_id)
);
create index on public.commands(company_id, created_at desc);
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001) unique,
  company_id uuid not null references public.companies(id) on delete cascade,
  command_id uuid not null,
  project_id uuid references public.projects(id) on delete set null,
  department_id smallint not null references public.departments(id),
  kind text not null default 'work' check (kind in ('work','clarification')),
  title text not null check (length(trim(title)) between 1 and 200),
  description text not null default '' check (length(description) <= 4000),
  priority public.task_priority not null default 'normal',
  status public.task_status not null default 'pending',
  review_status text not null default 'not_reviewed'
    check (review_status in ('not_reviewed','passed','flagged','approved','rejected')),
  review_notes jsonb not null default '[]',
  revision_note text not null default '',
  stage int not null default 0,
  deadline date,
  attempts int not null default 0,
  lease_until timestamptz,
  error text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  foreign key (command_id, company_id) references public.commands(id, company_id) on delete cascade,
  unique (id, company_id)
);
create index on public.tasks(command_id);
create index on public.tasks(company_id, status);
create index on public.tasks(company_id, department_id, created_at desc);
create table public.subtasks (
  id bigint generated always as identity primary key,
  task_id uuid not null,
  company_id uuid not null,
  position int not null,
  title text not null,
  status text not null default 'pending' check (status in ('pending','done','skipped','failed')),
  detail text not null default '',
  finished_at timestamptz,
  foreign key (task_id, company_id) references public.tasks(id, company_id) on delete cascade,
  unique (task_id, position)
);
create table public.task_dependencies (
  task_id uuid not null,
  depends_on uuid not null,
  company_id uuid not null,
  primary key (task_id, depends_on),
  check (task_id <> depends_on),
  foreign key (task_id, company_id) references public.tasks(id, company_id) on delete cascade,
  foreign key (depends_on, company_id) references public.tasks(id, company_id) on delete cascade
);
create index on public.task_dependencies(depends_on);
create table public.department_reports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  command_id uuid not null,
  task_id uuid not null,
  department_id smallint not null references public.departments(id),
  output jsonb not null,
  confidence int not null check (confidence between 0 and 100),
  engine text not null check (engine in ('rules','rules+ai')),
  superseded boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (task_id, company_id) references public.tasks(id, company_id) on delete cascade
);
create index on public.department_reports(company_id, department_id, created_at desc);
create index on public.department_reports(command_id);
create index on public.department_reports(task_id);
create table public.shared_items (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  command_id uuid not null,
  source_task_id uuid not null,
  from_department smallint not null references public.departments(id),
  to_department smallint references public.departments(id),   -- null = everyone in the command
  kind text not null check (kind in ('request','finding','correction')),
  content text not null,
  created_at timestamptz not null default now(),
  foreign key (source_task_id, company_id) references public.tasks(id, company_id) on delete cascade
);
create index on public.shared_items(command_id);
create index on public.shared_items(company_id, created_at desc);
create index on public.shared_items(source_task_id);
create table public.conflicts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  command_id uuid not null,
  figure text not null,
  label text not null,
  positions jsonb not null,              -- [{department_id, task_id, value, unit}]
  status text not null default 'clarifying' check (status in ('clarifying','resolved','needs_decision')),
  clarification_task_id uuid references public.tasks(id) on delete set null,
  resolution text not null default '',
  created_at timestamptz not null default now(),
  foreign key (command_id, company_id) references public.commands(id, company_id) on delete cascade,
  unique (command_id, figure)
);
create table public.company_reports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  command_id uuid references public.commands(id) on delete cascade,
  type text not null check (type in
    ('executive','financial','marketing','sales','research','operational','project','full')),
  title text not null,
  content jsonb not null,
  engine text not null check (engine in ('rules','rules+ai')),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.company_reports(company_id, created_at desc);
create index on public.company_reports(command_id);
create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  command_id uuid references public.commands(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete cascade,
  department_id smallint references public.departments(id),
  kind text not null check (kind in ('task_output','send_email','publish','purchase','transfer_money',
    'sign_contract','submit_legal','delete_data','change_production','irreversible')),
  title text not null,
  reason text not null,
  supporting jsonb not null default '[]',
  consequences text not null,
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  outcome text not null default '',
  decision_note text not null default '',
  requested_by uuid references public.users(id) on delete set null,
  decided_by uuid references public.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.approvals(company_id, status, created_at desc);
create index on public.approvals(command_id);
create index on public.approvals(task_id);

-- ───────────── knowledge and department registers
create table public.company_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (length(name) between 1 and 200),
  folder text not null default 'General' check (length(folder) between 1 and 80),
  category text not null default 'internal_policies' check (category in ('financial','product','customer',
    'supplier','marketing','legal','internal_policies','strategy')),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  size_bytes bigint not null default 0,
  storage_path text,
  allowed_departments smallint[],        -- null = every department
  status text not null default 'processing' check (status in ('processing','ready','failed')),
  error text,
  char_count int not null default 0,
  is_demo boolean not null default false,
  uploaded_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.company_documents(company_id, created_at desc);
create table public.knowledge_chunks (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.company_documents(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  position int not null,
  content text not null,
  tsv tsvector generated always as (to_tsvector('simple', content)) stored
);
create index on public.knowledge_chunks using gin(tsv);
create index on public.knowledge_chunks(document_id);
create index on public.knowledge_chunks(company_id);
-- One row per entry in a department's own register (ledger months, deals, suppliers, risks …).
-- The fields of each register are defined in functions/_shared/engine/departments.
create table public.business_records (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  department_id smallint not null references public.departments(id),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 8000),
  is_demo boolean not null default false,
  created_by uuid references public.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.business_records(company_id, department_id, created_at);

-- ───────────── AI
create table public.ai_model_configs (
  company_id uuid primary key references public.companies(id) on delete cascade,
  enabled boolean not null default false,
  provider text not null default 'ollama' check (provider in ('ollama','openai_compatible')),
  endpoint text not null default '' check (length(endpoint) <= 300),
  model text not null default '' check (length(model) <= 120),
  temperature numeric(3,2) not null default 0.2 check (temperature between 0 and 2),
  max_context_chars int not null default 6000 check (max_context_chars between 1000 and 60000),
  cache_enabled boolean not null default true,
  cache_hours int not null default 72 check (cache_hours between 1 and 8760),
  hardware_gb int check (hardware_gb between 1 and 2048),
  has_key boolean not null default false,
  status text not null default 'not_configured' check (status in ('not_configured','online','offline')),
  status_message text not null default '',
  status_checked_at timestamptz,
  updated_at timestamptz not null default now()
);
create table public.ai_model_secrets (      -- server only: no policy, no grant
  company_id uuid primary key references public.companies(id) on delete cascade,
  api_key text not null,
  updated_at timestamptz not null default now()
);
create table public.ai_cache (              -- server only
  company_id uuid not null references public.companies(id) on delete cascade,
  key text not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (company_id, key)
);
create table public.ai_calls (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  command_id uuid references public.commands(id) on delete set null,
  department_id smallint references public.departments(id),
  purpose text not null,
  model text not null,
  cached boolean not null default false,
  ok boolean not null,
  prompt_tokens int not null default 0,
  output_tokens int not null default 0,
  duration_ms int not null default 0,
  error text,
  created_at timestamptz not null default now()
);
create index on public.ai_calls(company_id, created_at desc);

create table public.workflow_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) on delete cascade,   -- null = built in
  name text not null check (length(trim(name)) between 1 and 80),
  command_text text not null check (length(command_text) between 3 and 4000),
  department_ids smallint[],            -- null = let the orchestrator choose
  position int not null default 100,
  created_by uuid references public.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table public.activity_logs (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  actor_id uuid references public.users(id) on delete set null,   -- null = the system
  department_id smallint references public.departments(id),
  action text not null,
  entity text not null,
  entity_id text,
  message text not null,
  created_at timestamptz not null default now()
);
create index on public.activity_logs(company_id, created_at desc);
create index on public.activity_logs(company_id, entity_id);

-- ───────────── access helpers (security definer: they read membership without recursion)
create function private.role_of(c uuid) returns public.member_role
  language sql stable security definer set search_path = '' as
  $$ select role from public.company_members where company_id = c and user_id = (select auth.uid()) $$;
create function private.is_member(c uuid) returns boolean
  language sql stable security definer set search_path = '' as
  $$ select exists(select 1 from public.company_members where company_id = c and user_id = (select auth.uid())) $$;
create function private.is_admin(c uuid) returns boolean
  language sql stable security definer set search_path = '' as
  $$ select coalesce(private.role_of(c) in ('owner','admin'), false) $$;
create function private.can_write(c uuid) returns boolean
  language sql stable security definer set search_path = '' as
  $$ select coalesce(private.role_of(c) <> 'viewer', false) $$;
create function private.sees_department(c uuid, d smallint) returns boolean
  language sql stable security definer set search_path = '' as
  $$ select exists(select 1 from public.company_members where company_id = c and user_id = (select auth.uid())
       and (role in ('owner','admin') or department_ids is null or d is null or d = any(department_ids))) $$;
create function private.sees_all(c uuid) returns boolean
  language sql stable security definer set search_path = '' as
  $$ select exists(select 1 from public.company_members where company_id = c and user_id = (select auth.uid())
       and (role in ('owner','admin') or department_ids is null)) $$;
create function private.sees_document(c uuid, allowed smallint[]) returns boolean
  language sql stable security definer set search_path = '' as
  $$ select exists(select 1 from public.company_members where company_id = c and user_id = (select auth.uid())
       and (role in ('owner','admin') or allowed is null or department_ids is null or allowed && department_ids)) $$;
create function private.shares_company(u uuid) returns boolean
  language sql stable security definer set search_path = '' as
  $$ select exists(select 1 from public.company_members a join public.company_members b using (company_id)
       where a.user_id = (select auth.uid()) and b.user_id = u) $$;
create function private.sees_task(t uuid) returns boolean
  language sql stable security definer set search_path = '' as
  $$ select exists(select 1 from public.tasks where id = t and private.sees_department(company_id, department_id)) $$;
create function private.my_email() returns text
  language sql stable security definer set search_path = '' as
  $$ select lower(email) from auth.users where id = (select auth.uid()) and email_confirmed_at is not null $$;
revoke execute on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;

-- ───────────── row level security
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    if t not in ('ai_model_secrets','ai_cache') then
      execute format('grant select on public.%I to authenticated', t);
    end if;
  end loop;
end $$;
alter default privileges in schema public revoke all on tables from anon, authenticated;
grant usage on all sequences in schema public to service_role;

create policy read on public.users for select to authenticated using (id = (select auth.uid()) or private.shares_company(id));
create policy edit_self on public.users for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant update (full_name) on public.users to authenticated;

create policy read on public.companies for select to authenticated using (private.is_member(id));
create policy edit on public.companies for update to authenticated using (private.is_admin(id)) with check (private.is_admin(id));
grant update (name, industry, size, country, currency, time_zone) on public.companies to authenticated;

create policy read on public.departments for select to authenticated using (true);
create policy read on public.company_members for select to authenticated using (private.is_member(company_id));
create policy read on public.company_invitations for select to authenticated
  using (private.is_admin(company_id) or email = (select private.my_email()));

create policy read on public.department_configs for select to authenticated using (private.is_member(company_id));
create policy edit on public.department_configs for update to authenticated
  using (private.is_admin(company_id)) with check (private.is_admin(company_id));
grant update (enabled, default_priority, instructions, share_findings, use_knowledge) on public.department_configs to authenticated;

create policy read on public.projects for select to authenticated using (private.is_member(company_id));
create policy add on public.projects for insert to authenticated with check (private.can_write(company_id) and created_by = (select auth.uid()));
create policy edit on public.projects for update to authenticated using (private.can_write(company_id)) with check (private.can_write(company_id));
grant insert (company_id, name, description, deadline, created_by) on public.projects to authenticated;
grant update (name, description, status, deadline) on public.projects to authenticated;

create policy read on public.commands for select to authenticated using (private.is_member(company_id));
create policy read on public.tasks for select to authenticated using (private.sees_department(company_id, department_id));
create policy read on public.subtasks for select to authenticated using (private.sees_task(task_id));
create policy read on public.task_dependencies for select to authenticated using (private.is_member(company_id));
create policy read on public.department_reports for select to authenticated using (private.sees_department(company_id, department_id));
create policy read on public.shared_items for select to authenticated using (private.sees_department(company_id, from_department));
-- These combine several departments, so only people who may see every department read them.
create policy read on public.company_reports for select to authenticated using (private.sees_all(company_id));
create policy read on public.conflicts for select to authenticated using (private.sees_all(company_id));
create policy read on public.approvals for select to authenticated using (private.sees_department(company_id, department_id));
create policy read on public.ai_calls for select to authenticated using (private.is_admin(company_id));
create policy read on public.activity_logs for select to authenticated using (private.sees_department(company_id, department_id));

create policy read on public.company_documents for select to authenticated using (private.sees_document(company_id, allowed_departments));
create policy edit on public.company_documents for update to authenticated
  using (private.can_write(company_id) and private.sees_document(company_id, allowed_departments))
  with check (private.can_write(company_id) and private.sees_document(company_id, allowed_departments));
grant update (name, folder, category, tags) on public.company_documents to authenticated;
create policy read on public.knowledge_chunks for select to authenticated
  using (exists(select 1 from public.company_documents d where d.id = document_id));   -- inherits the document's policy

create policy read on public.business_records for select to authenticated using (private.sees_department(company_id, department_id));
create policy add on public.business_records for insert to authenticated
  with check (private.can_write(company_id) and private.sees_department(company_id, department_id));
create policy edit on public.business_records for update to authenticated
  using (private.can_write(company_id) and private.sees_department(company_id, department_id))
  with check (private.can_write(company_id) and private.sees_department(company_id, department_id));
create policy del on public.business_records for delete to authenticated
  using (private.can_write(company_id) and private.sees_department(company_id, department_id));
grant insert (company_id, department_id, data), update (data), delete on public.business_records to authenticated;

create policy read on public.ai_model_configs for select to authenticated using (private.is_member(company_id));
create policy edit on public.ai_model_configs for update to authenticated
  using (private.is_admin(company_id)) with check (private.is_admin(company_id));
grant update (enabled, temperature, max_context_chars, cache_enabled, cache_hours, hardware_gb) on public.ai_model_configs to authenticated;

create policy read on public.workflow_templates for select to authenticated using (company_id is null or private.is_member(company_id));
create policy add on public.workflow_templates for insert to authenticated with check (company_id is not null and private.can_write(company_id));
create policy del on public.workflow_templates for delete to authenticated using (company_id is not null and private.can_write(company_id));
grant insert (company_id, name, command_text, department_ids), delete on public.workflow_templates to authenticated;

-- ───────────── sign-up, companies, members
create function private.on_auth_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.users(id, email, full_name)
  values (new.id, lower(new.email), left(coalesce(new.raw_user_meta_data->>'full_name', ''), 120))
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;
create trigger on_auth_user after insert or update of email on auth.users
  for each row execute function private.on_auth_user();

create function public.create_company(p_name text, p_industry text default '', p_size text default '1-10',
  p_country text default '', p_currency text default 'USD', p_time_zone text default 'UTC')
returns uuid language plpgsql security definer set search_path = '' as $$
declare c uuid; u uuid := auth.uid();
begin
  if u is null then raise exception 'Sign in first'; end if;
  if (select count(*) from public.companies where created_by = u) >= 20 then
    raise exception 'You can create at most 20 companies'; end if;
  insert into public.companies(name, industry, size, country, currency, time_zone, created_by)
    values (trim(p_name), p_industry, p_size, p_country, p_currency, p_time_zone, u) returning id into c;
  insert into public.company_members(company_id, user_id, role) values (c, u, 'owner');
  insert into public.department_configs(company_id, department_id) select c, id from public.departments;
  insert into public.ai_model_configs(company_id) values (c);
  insert into public.activity_logs(company_id, actor_id, action, entity, entity_id, message)
    values (c, u, 'created', 'company', c::text, 'Created the company ' || trim(p_name));
  return c;
end $$;

create function public.invite_member(p_company uuid, p_email text, p_role public.member_role, p_departments smallint[] default null)
returns void language plpgsql security definer set search_path = '' as $$
declare e text := lower(trim(p_email));
begin
  if not private.is_admin(p_company) then raise exception 'Only owners and admins can invite people'; end if;
  if p_role = 'owner' or (p_role = 'admin' and private.role_of(p_company) <> 'owner') then
    raise exception 'Only the owner can add an admin'; end if;
  if exists(select 1 from public.company_members m join public.users u on u.id = m.user_id
            where m.company_id = p_company and u.email = e) then
    raise exception 'This person is already a member'; end if;
  insert into public.company_invitations(company_id, email, role, department_ids, invited_by)
    values (p_company, e, p_role, p_departments, auth.uid())
  on conflict (company_id, email) do update set role = excluded.role, department_ids = excluded.department_ids;
  insert into public.activity_logs(company_id, actor_id, action, entity, message)
    values (p_company, auth.uid(), 'invited', 'member', 'Invited ' || e || ' as ' || p_role);
end $$;
create function public.revoke_invitation(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.company_invitations where id = p_id and private.is_admin(company_id);
  if not found then raise exception 'Invitation not found'; end if;
end $$;
create function public.my_invitations() returns table(id uuid, company_name text, role public.member_role)
language sql stable security definer set search_path = '' as $$
  select i.id, c.name, i.role from public.company_invitations i join public.companies c on c.id = i.company_id
  where i.email = private.my_email() $$;
create function public.accept_invitation(p_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare i public.company_invitations;
begin
  delete from public.company_invitations where id = p_id and email = private.my_email() returning * into i;
  if i.id is null then raise exception 'Invitation not found'; end if;
  insert into public.company_members(company_id, user_id, role, department_ids)
    values (i.company_id, auth.uid(), i.role, i.department_ids) on conflict do nothing;
  insert into public.activity_logs(company_id, actor_id, action, entity, message)
    values (i.company_id, auth.uid(), 'joined', 'member', i.email || ' joined as ' || i.role);
  return i.company_id;
end $$;
create function public.update_member(p_company uuid, p_user uuid, p_role public.member_role, p_departments smallint[] default null)
returns void language plpgsql security definer set search_path = '' as $$
declare mine public.member_role := private.role_of(p_company); theirs public.member_role;
begin
  select role into theirs from public.company_members where company_id = p_company and user_id = p_user;
  if theirs is null or not private.is_admin(p_company) then raise exception 'Only owners and admins can change members'; end if;
  if theirs = 'owner' or p_role = 'owner' then raise exception 'The owner role cannot be changed here'; end if;
  if mine <> 'owner' and (theirs = 'admin' or p_role = 'admin') then raise exception 'Only the owner can change admins'; end if;
  update public.company_members set role = p_role, department_ids = p_departments
    where company_id = p_company and user_id = p_user;
  insert into public.activity_logs(company_id, actor_id, action, entity, entity_id, message)
    values (p_company, auth.uid(), 'updated', 'member', p_user::text, 'Changed a member''s access to ' || p_role);
end $$;
create function public.remove_member(p_company uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare mine public.member_role := private.role_of(p_company); theirs public.member_role;
begin
  select role into theirs from public.company_members where company_id = p_company and user_id = p_user;
  if mine is null or theirs is null then raise exception 'Member not found'; end if;
  if theirs = 'owner' then raise exception 'The owner cannot be removed'; end if;
  if p_user <> auth.uid() and (mine not in ('owner','admin') or (theirs = 'admin' and mine <> 'owner')) then
    raise exception 'You cannot remove this member'; end if;
  delete from public.company_members where company_id = p_company and user_id = p_user;
  insert into public.activity_logs(company_id, actor_id, action, entity, entity_id, message)
    values (p_company, auth.uid(), 'removed', 'member', p_user::text, 'Removed a member');
end $$;

-- Search with the caller's own permissions (security invoker).
create function private.or_query(q text) returns tsquery language sql immutable set search_path = '' as $$
  select coalesce(string_agg(quote_literal(w) || ':*', ' | '), '')::tsquery
  from (select distinct w from unnest(regexp_split_to_array(lower(q), '[^[:alnum:]]+')) w where length(w) >= 3 limit 40) s $$;
grant execute on function private.or_query(text) to authenticated, service_role;
create function public.search_knowledge(p_company uuid, p_query text)
returns table(document_id uuid, document_name text, category text, content text, rank real)
language sql stable security invoker set search_path = '' as $$
  select d.id, d.name, d.category, k.content, ts_rank(k.tsv, private.or_query(p_query))
  from public.knowledge_chunks k join public.company_documents d on d.id = k.document_id
  where k.company_id = p_company and k.tsv @@ private.or_query(p_query)
  order by 5 desc limit 20 $$;
-- Same search for the engine: limited to what one department may read.
create function public.department_knowledge(p_company uuid, p_department smallint, p_query text, p_documents uuid[], p_limit int)
returns table(document_id uuid, document_name text, content text, rank real)
language sql stable security invoker set search_path = '' as $$
  select d.id, d.name, k.content,
         ts_rank(k.tsv, private.or_query(p_query)) + case when d.id = any(p_documents) then 1 else 0 end
  from public.knowledge_chunks k join public.company_documents d on d.id = k.document_id
  where k.company_id = p_company and d.status = 'ready'
    and (d.allowed_departments is null or p_department = any(d.allowed_departments))
    and (k.tsv @@ private.or_query(p_query) or d.id = any(p_documents))
  order by 4 desc, k.position limit p_limit $$;

-- Hands out tasks whose dependencies are finished. SKIP LOCKED means two workers never get the same task;
-- the lease lets another worker pick a task up again when the first one died.
create function public.claim_ready_tasks(p_command uuid, p_limit int)
returns setof public.tasks language sql security invoker set search_path = '' as $$
  update public.tasks set status = 'analyzing', lease_until = now() + interval '5 minutes',
         started_at = now(), attempts = attempts + 1, error = null
  where id in (
    select t.id from public.tasks t join public.commands c on c.id = t.command_id
    where t.command_id = p_command and c.status = 'running'
      and (t.status in ('pending','waiting')
           or (t.status in ('analyzing','in_progress','under_review') and t.lease_until < now()))
      and not exists (select 1 from public.task_dependencies d join public.tasks x on x.id = d.depends_on
                      where d.task_id = t.id and x.status not in ('completed','failed','cancelled'))
    order by t.stage, t.number limit p_limit for update of t skip locked)
  returning * $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function public.create_company, public.invite_member, public.revoke_invitation, public.my_invitations,
  public.accept_invitation, public.update_member, public.remove_member, public.search_knowledge to authenticated;

-- ───────────── audit trail for what people change directly
create function private.log_change() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb := to_jsonb(coalesce(new, old)); u uuid := auth.uid();
        c uuid := coalesce(r->>'company_id', r->>'id')::uuid; what text := replace(tg_argv[0], '_', ' ');
begin
  if u is null then return null; end if;           -- server writes log themselves
  if not exists(select 1 from public.companies where id = c) then return null; end if;
  insert into public.activity_logs(company_id, actor_id, department_id, action, entity, entity_id, message)
  values (c, u, case when tg_argv[0] in ('register_entry','department_settings') then (r->>'department_id')::smallint end,
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end, tg_argv[0], r->>'id',
    case tg_op when 'INSERT' then 'Added ' when 'UPDATE' then 'Updated ' else 'Deleted ' end || what
      || coalesce(': ' || nullif(r->>'name', ''), ''));
  return null;
end $$;
create trigger audit after insert or update or delete on public.business_records for each row execute function private.log_change('register_entry');
create trigger audit after update on public.department_configs for each row execute function private.log_change('department_settings');
create trigger audit after update on public.companies for each row execute function private.log_change('company_settings');
create trigger audit after update on public.ai_model_configs for each row execute function private.log_change('ai_settings');
create trigger audit after insert or update on public.projects for each row execute function private.log_change('project');
create trigger audit after update on public.company_documents for each row execute function private.log_change('document');
create trigger audit after insert or delete on public.workflow_templates for each row execute function private.log_change('workflow');

-- ───────────── file storage: private bucket, path = <company>/<document>/<file>
insert into storage.buckets(id, name, public, file_size_limit) values ('company-documents', 'company-documents', false, 20971520)
  on conflict (id) do nothing;
create policy omnicorp_docs_read on storage.objects for select to authenticated using (
  bucket_id = 'company-documents' and exists(select 1 from public.company_documents d where d.storage_path = storage.objects.name));
-- No insert/update/delete policy: uploads use a one-time signed URL from the knowledge function.

-- ───────────── fixed data
insert into public.departments(id, slug, name, role_title) values
 (1,'ceo','CEO Office','Chief Executive Officer'),
 (2,'finance','Finance','Chief Financial Officer'),
 (3,'accounting','Accounting','Chief Accounting Officer'),
 (4,'hr','Human Resources','HR Director'),
 (5,'marketing','Marketing','Chief Marketing Officer'),
 (6,'sales','Sales','Chief Sales Officer'),
 (7,'support','Customer Support','Customer Experience Director'),
 (8,'legal','Legal','Legal Department'),
 (9,'operations','Operations','Chief Operating Officer'),
 (10,'rnd','Research & Development','Research Director'),
 (11,'product','Product Management','Product Director'),
 (12,'it','IT Department','Chief Technology Officer'),
 (13,'security','Cybersecurity','Security Director'),
 (14,'data','Data Analytics','Chief Data Officer'),
 (15,'procurement','Procurement','Procurement Director'),
 (16,'logistics','Logistics','Logistics Director'),
 (17,'quality','Quality Assurance','Quality Director'),
 (18,'pr','Public Relations','Communications Director'),
 (19,'strategy','Strategy','Chief Strategy Officer'),
 (20,'pm','Project Management','Project Management Director');
insert into public.workflow_templates(name, command_text, position) values
 ('Analyze my business','Analyze my company and find ways to increase profitability.',1),
 ('Create a business plan','Create a business plan for the next 12 months, including goals, budget and main risks.',2),
 ('Launch a product','Launch a new product. Research the market, calculate the budget, plan the marketing and prepare a launch roadmap.',3),
 ('Reduce expenses','Find where we can reduce expenses without hurting sales.',4);
