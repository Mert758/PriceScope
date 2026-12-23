-- RENTWISE schema. Money is numeric(14,3): some currencies (KWD, BHD, TND) use three decimals.
-- Child tables carry org_id and reference (org_id, id), so a row can never point into another organisation.
create schema if not exists private;

-- ───────────── Platform ─────────────
create table public.plans (
  id text primary key check (id ~ '^[a-z0-9_-]{2,30}$'),
  name text not null check (length(trim(name)) between 1 and 60),
  price_monthly numeric(14,3) check (price_monthly >= 0),          -- null = price on request
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  max_buildings int check (max_buildings > 0),                     -- null = no limit
  max_managers int check (max_managers > 0),
  features text[] not null default '{}',
  is_fallback boolean not null default false,                      -- used when a trial or subscription lapses
  active boolean not null default true,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
create unique index plans_one_fallback on public.plans (is_fallback) where is_fallback;

create table public.platform_settings (
  id boolean primary key default true check (id),
  signup_open boolean not null default true,
  trial_days int not null default 14 check (trial_days between 0 and 365),
  trial_plan text not null references public.plans(id),
  support_email text,
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '' check (length(full_name) <= 120),
  phone text check (length(phone) <= 40),
  language text not null default 'en' check (language in ('en','tr','de','es','ar')),
  is_super_admin boolean not null default false,
  status text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now()
);

create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  country text not null default '' check (length(country) <= 80),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'UTC',
  date_format text not null default 'locale' check (date_format in ('locale','dmy','mdy','ymd')),
  contact_email text, contact_phone text, contact_address text,
  status text not null default 'active' check (status in ('active','suspended')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  org_id uuid primary key references public.organisations(id) on delete cascade,
  plan_id text not null references public.plans(id),
  status text not null check (status in ('trialing','active','past_due','cancelled')),
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  requested_plan text references public.plans(id),
  requested_at timestamptz,
  -- filled in by a payment provider webhook once one is connected
  provider text, provider_customer_id text, provider_subscription_id text,
  updated_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('manager','owner','resident')),
  is_admin boolean not null default false,          -- administrator = all buildings, team and settings
  created_at timestamptz not null default now(),
  unique (org_id, user_id, role), unique (org_id, id),
  check (not is_admin or role = 'manager')
);
create index on public.memberships (user_id);

-- ───────────── Property ─────────────
create table public.buildings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  kind text not null default 'apartment_building' check (kind in ('apartment_building','complex','house','mixed_use','commercial')),
  address text not null check (length(trim(address)) between 1 and 200),
  city text not null default '', postal_code text not null default '', country text not null default '',
  floors int check (floors between 1 and 200),
  year_built int check (year_built between 1000 and 2200),
  resident_info text check (length(resident_info) <= 4000),  -- shown to residents
  image_path text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, id)
);

create table public.manager_buildings (
  org_id uuid not null,
  membership_id uuid not null,
  building_id uuid not null,
  primary key (membership_id, building_id),
  foreign key (org_id, membership_id) references public.memberships(org_id, id) on delete cascade,
  foreign key (org_id, building_id) references public.buildings(org_id, id) on delete cascade
);
create index on public.manager_buildings (building_id);

create table public.owners (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  email text, phone text, address text, notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (org_id, id), unique (org_id, user_id)
);

create table public.residents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  email text, phone text, emergency_contact text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (org_id, id), unique (org_id, user_id)
);

create table public.apartments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  building_id uuid not null,
  owner_id uuid,
  number text not null check (length(trim(number)) between 1 and 20),
  floor int not null default 0 check (floor between -10 and 200),
  bedrooms int check (bedrooms between 0 and 50),
  bathrooms int check (bathrooms between 0 and 50),
  area_sqm numeric(8,2) check (area_sqm > 0),
  target_rent numeric(14,3) check (target_rent >= 0),
  description text check (length(description) <= 2000),
  created_at timestamptz not null default now(),
  unique (building_id, number), unique (org_id, id), unique (org_id, building_id, id),
  foreign key (org_id, building_id) references public.buildings(org_id, id) on delete cascade,
  foreign key (org_id, owner_id) references public.owners(org_id, id) on delete set null (owner_id)
);
create index on public.apartments (owner_id);

create table public.leases (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  building_id uuid not null,
  apartment_id uuid not null,
  resident_id uuid not null,
  start_date date not null,
  end_date date,
  rent_amount numeric(14,3) not null default 0 check (rent_amount >= 0),
  fee_amount numeric(14,3) not null default 0 check (fee_amount >= 0),
  deposit_amount numeric(14,3) not null default 0 check (deposit_amount >= 0),
  due_day int not null default 1 check (due_day between 1 and 28),
  status text not null default 'active' check (status in ('upcoming','active','ended')),
  created_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  unique (org_id, id),
  foreign key (org_id, building_id, apartment_id) references public.apartments(org_id, building_id, id),
  foreign key (org_id, resident_id) references public.residents(org_id, id)
);
create unique index leases_one_active on public.leases (apartment_id) where status = 'active';
create index on public.leases (resident_id);
create index on public.leases (building_id);

-- ───────────── Finance ─────────────
-- A charge is what a resident owes. Its status is never stored: charge_balances derives it from payments,
-- so nothing can read as paid without a payment record.
create table public.charges (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  building_id uuid not null,
  apartment_id uuid not null,
  resident_id uuid not null,
  lease_id uuid,
  kind text not null check (kind in ('rent','maintenance_fee','additional')),
  description text check (length(description) <= 300),
  amount numeric(14,3) not null check (amount > 0),
  period date check (extract(day from period) = 1),
  due_date date not null,
  created_at timestamptz not null default now(),
  unique (org_id, building_id, apartment_id, id),
  unique (lease_id, kind, period),
  foreign key (org_id, building_id, apartment_id) references public.apartments(org_id, building_id, id),
  foreign key (org_id, resident_id) references public.residents(org_id, id),
  foreign key (org_id, lease_id) references public.leases(org_id, id)
);
create index on public.charges (org_id, due_date);
create index on public.charges (resident_id);
create index on public.charges (building_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  building_id uuid not null,
  apartment_id uuid not null,
  charge_id uuid not null,
  amount numeric(14,3) not null check (amount > 0),
  paid_on date not null,
  method text not null check (method in ('bank_transfer','cash','card','cheque','direct_debit','other')),
  reference text check (length(reference) <= 120),
  recorded_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (org_id, building_id, apartment_id, charge_id) references public.charges(org_id, building_id, apartment_id, id)
);
create index on public.payments (charge_id);

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  job text not null default 'other' check (job in ('caretaker','plumber','electrician','cleaner','security','technician','administration','other')),
  email text, phone text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (org_id, id)
);

create table public.maintenance_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  building_id uuid not null,
  apartment_id uuid,                                  -- null = common area
  resident_id uuid,
  title text not null check (length(trim(title)) between 3 and 140),
  description text not null check (length(trim(description)) between 3 and 4000),
  category text not null check (category in ('plumbing','electricity','heating','cleaning','elevator','security','other')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'submitted' check (status in ('submitted','under_review','assigned','in_progress','completed')),
  assigned_staff_id uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (org_id, id),
  foreign key (org_id, building_id) references public.buildings(org_id, id) on delete cascade,
  foreign key (org_id, building_id, apartment_id) references public.apartments(org_id, building_id, id) on delete cascade,
  foreign key (org_id, resident_id) references public.residents(org_id, id) on delete set null (resident_id),
  foreign key (org_id, assigned_staff_id) references public.staff(org_id, id) on delete set null (assigned_staff_id)
);
create index on public.maintenance_requests (building_id, created_at desc);
create index on public.maintenance_requests (created_by);

create table public.maintenance_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  request_id uuid not null,
  kind text not null check (kind in ('status','comment')),
  status text,
  body text check (length(body) <= 2000),
  by_management boolean not null default false,
  author_id uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (org_id, request_id) references public.maintenance_requests(org_id, id) on delete cascade
);
create index on public.maintenance_events (request_id, created_at);

create table public.maintenance_images (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  request_id uuid not null,
  path text not null,
  created_at timestamptz not null default now(),
  foreign key (org_id, request_id) references public.maintenance_requests(org_id, id) on delete cascade
);
create index on public.maintenance_images (request_id);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  building_id uuid not null,
  apartment_id uuid,
  category text not null check (category in ('electricity','water','cleaning','security','repairs','maintenance','salaries','other')),
  vendor text check (length(vendor) <= 120),
  description text check (length(description) <= 300),
  amount numeric(14,3) not null check (amount > 0),
  spent_on date not null,
  maintenance_request_id uuid,
  shared_with_owners boolean not null default true,
  created_at timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, building_id) references public.buildings(org_id, id),
  foreign key (org_id, building_id, apartment_id) references public.apartments(org_id, building_id, id),
  foreign key (org_id, maintenance_request_id) references public.maintenance_requests(org_id, id) on delete set null (maintenance_request_id)
);
create index on public.expenses (building_id, spent_on);

-- The ledger every chart and report reads. Triggers mirror payments and expenses into it;
-- only 'manual' rows (other income) are written directly.
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  building_id uuid not null,
  apartment_id uuid,
  kind text not null check (kind in ('income','expense')),
  category text not null,
  amount numeric(14,3) not null check (amount > 0),
  occurred_on date not null,
  description text check (length(description) <= 300),
  source text not null default 'manual' check (source in ('payment','expense','manual')),
  payment_id uuid unique references public.payments(id) on delete cascade,
  expense_id uuid unique references public.expenses(id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((source = 'payment') = (payment_id is not null)),
  check ((source = 'expense') = (expense_id is not null)),
  foreign key (org_id, building_id) references public.buildings(org_id, id),
  foreign key (org_id, building_id, apartment_id) references public.apartments(org_id, building_id, id)
);
create index on public.transactions (org_id, occurred_on);
create index on public.transactions (building_id, occurred_on);

-- ───────────── Communication ─────────────
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  kind text not null default 'general' check (kind in ('general','news','maintenance','meeting','emergency')),
  title text not null check (length(trim(title)) between 3 and 140),
  body text not null check (length(trim(body)) between 3 and 6000),
  audience text not null check (audience in ('all','building','apartments','residents')),
  building_id uuid,
  target_ids uuid[] not null default '{}',
  include_owners boolean not null default false,
  meeting_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (audience not in ('building','apartments') or building_id is not null),
  check (audience not in ('apartments','residents') or cardinality(target_ids) > 0),
  check (kind <> 'meeting' or meeting_at is not null),
  foreign key (org_id, building_id) references public.buildings(org_id, id) on delete cascade
);
create index on public.announcements (org_id, created_at desc);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  resident_id uuid unique,
  owner_id uuid unique,
  last_message_at timestamptz not null default now(),
  management_read_at timestamptz not null default now(),
  person_read_at timestamptz not null default now(),
  check (num_nonnulls(resident_id, owner_id) = 1),
  unique (org_id, id),
  foreign key (org_id, resident_id) references public.residents(org_id, id) on delete cascade,
  foreign key (org_id, owner_id) references public.owners(org_id, id) on delete cascade
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  conversation_id uuid not null,
  sender_id uuid default auth.uid(),
  from_management boolean not null default false,
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  foreign key (org_id, conversation_id) references public.conversations(org_id, id) on delete cascade
);
create index on public.messages (conversation_id, created_at);

-- Notifications store a type and parameters; the app renders them in the reader's language.
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organisations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  params jsonb not null default '{}',
  link text,
  dedupe_key text unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);

-- ───────────── Automation, invitations, audit ─────────────
create table public.automation_rules (
  org_id uuid not null references public.organisations(id) on delete cascade,
  key text not null check (key in ('monthly_charges','payment_reminder','overdue_alert','maintenance_new','maintenance_status','monthly_summary','meeting_reminder')),
  id uuid not null default gen_random_uuid() unique,
  enabled boolean not null default true,
  days int not null default 0 check (days between 0 and 60),
  notify_resident boolean not null default false,
  primary key (org_id, key)
);

create table public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  result jsonb not null,
  manual boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.automation_runs (org_id, created_at desc);

create table public.monthly_summaries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  period date not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  unique (org_id, period)
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role text not null check (role in ('manager','owner','resident')),
  is_admin boolean not null default false,
  building_ids uuid[] not null default '{}',
  resident_id uuid, owner_id uuid,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (org_id, resident_id) references public.residents(org_id, id) on delete cascade,
  foreign key (org_id, owner_id) references public.owners(org_id, id) on delete cascade
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organisations(id) on delete cascade,
  actor_id uuid,
  actor_email text,
  action text not null check (action in ('insert','update','delete')),
  entity text not null,
  entity_id text,
  changes jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.audit_logs (org_id, created_at desc);

insert into public.plans (id, name, price_monthly, currency, max_buildings, max_managers, features, is_fallback, sort) values
 ('starter','Starter',29,'EUR',2,1,'{}',true,1),
 ('professional','Professional',99,'EUR',20,3,'{advanced_reports,automation,ai_assistant}',false,2),
 ('business','Business',249,'EUR',100,25,'{advanced_reports,automation,ai_assistant,advanced_automation,advanced_permissions,exports,priority_support}',false,3),
 ('enterprise','Enterprise',null,'EUR',null,null,'{advanced_reports,automation,ai_assistant,advanced_automation,advanced_permissions,exports,priority_support,multi_organisation,custom_integrations,dedicated_support}',false,4);
insert into public.platform_settings (trial_plan) values ('business');
