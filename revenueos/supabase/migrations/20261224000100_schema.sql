-- RevenueOS schema. Every business record carries business_id, and composite foreign keys
-- (business_id, id) make it impossible to link a row to another business.

create schema if not exists private;
grant usage on schema private to authenticated, service_role;

-- People ---------------------------------------------------------------------------------------
create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '' check (length(full_name) <= 120),
  locale text not null default 'en' check (locale in ('en', 'tr', 'de', 'es', 'ar')),
  platform_role text not null default 'user' check (platform_role in ('user', 'admin')),
  -- Set with the first business. Deleting a business and creating a new one does not restart the trial.
  trial_ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  industry text not null default 'other' check (industry in ('restaurant', 'retail', 'services', 'ecommerce', 'manufacturing', 'other')),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  opening_balance numeric(14, 2) not null default 0,
  opening_date date not null default current_date,
  created_at timestamptz not null default now()
);

create table public.memberships (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);
create index memberships_user on public.memberships (user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  email text not null check (email = lower(email) and email like '%_@_%' and length(email) <= 254),
  role text not null check (role in ('admin', 'editor', 'viewer')),
  invited_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (business_id, email)
);

-- Plans and subscriptions ----------------------------------------------------------------------
create table public.plans (
  id text primary key,
  sort int not null,
  -- Null = custom pricing.
  price_cents int check (price_cents > 0),
  currency text not null default 'USD',
  features jsonb not null,
  active boolean not null default true
);
insert into public.plans (id, sort, price_cents, features) values
  ('starter', 1, 1900, '{"ai_questions":20,"products":false,"customers":false,"cashflow":false,"forecast_days":0,"pdf":false,"reports":false,"history_months":12,"multi_business":false}'),
  ('growth', 2, 4900, '{"ai_questions":200,"products":true,"customers":true,"cashflow":true,"forecast_days":30,"pdf":false,"reports":false,"history_months":24,"multi_business":false}'),
  ('professional', 3, 9900, '{"ai_questions":600,"products":true,"customers":true,"cashflow":true,"forecast_days":90,"pdf":true,"reports":true,"history_months":120,"multi_business":false}'),
  ('enterprise', 4, null, '{"ai_questions":3000,"products":true,"customers":true,"cashflow":true,"forecast_days":90,"pdf":true,"reports":true,"history_months":120,"multi_business":true}');

create table public.subscriptions (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  plan_id text not null references public.plans (id),
  status text not null check (status in ('trialing', 'active', 'past_due', 'canceled')),
  source text not null default 'trial' check (source in ('trial', 'stripe', 'manual')),
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  -- Further businesses of an Enterprise customer follow the first one's subscription.
  parent_business_id uuid references public.businesses (id) on delete cascade,
  updated_at timestamptz not null default now()
);

-- Records --------------------------------------------------------------------------------------
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('sales', 'expenses', 'products', 'customers', 'invoices')),
  file_name text not null check (length(file_name) <= 255),
  source text not null check (source in ('csv', 'excel', 'pdf')),
  row_count int not null,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 160),
  email text,
  created_at timestamptz not null default now(),
  unique (business_id, id)
);
create unique index suppliers_name on public.suppliers (business_id, lower(name));

create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 200),
  sku text check (length(sku) <= 80),
  category text check (length(category) <= 80),
  price numeric(12, 2) not null default 0 check (price >= 0),
  unit_cost numeric(12, 4) not null default 0 check (unit_cost >= 0),
  supplier_id uuid,
  active boolean not null default true,
  import_id uuid,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, supplier_id) references public.suppliers (business_id, id) on delete set null (supplier_id),
  foreign key (business_id, import_id) references public.import_batches (business_id, id) on delete set null (import_id)
);
create unique index products_name on public.products (business_id, lower(name));

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 200),
  email text check (length(email) <= 254),
  phone text check (length(phone) <= 40),
  import_id uuid,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, import_id) references public.import_batches (business_id, id) on delete set null (import_id)
);
create index customers_name on public.customers (business_id, lower(name));

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  sold_on date not null check (sold_on between '1990-01-01' and '2100-01-01'),
  reference text check (length(reference) <= 120),
  customer_id uuid,
  channel text check (length(channel) <= 60),
  status text not null default 'completed' check (status in ('completed', 'refunded')),
  import_id uuid,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, customer_id) references public.customers (business_id, id) on delete set null (customer_id),
  foreign key (business_id, import_id) references public.import_batches (business_id, id) on delete cascade
);
create index sales_date on public.sales (business_id, sold_on);
create index sales_customer on public.sales (business_id, customer_id);
create index sales_import on public.sales (business_id, import_id) where import_id is not null;

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  sale_id uuid not null,
  product_id uuid,
  description text not null default '' check (length(description) <= 300),
  quantity numeric(12, 3) not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  unit_cost numeric(12, 4) not null default 0 check (unit_cost >= 0),
  discount numeric(12, 2) not null default 0 check (discount >= 0),
  foreign key (business_id, sale_id) references public.sales (business_id, id) on delete cascade,
  foreign key (business_id, product_id) references public.products (business_id, id) on delete set null (product_id)
);
create index sale_items_sale on public.sale_items (business_id, sale_id);
create index sale_items_product on public.sale_items (business_id, product_id);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  spent_on date not null check (spent_on between '1990-01-01' and '2100-01-01'),
  amount numeric(14, 2) not null check (amount > 0),
  category text not null check (category in ('inventory', 'payroll', 'rent', 'utilities', 'marketing', 'software', 'delivery', 'maintenance', 'insurance', 'professional', 'travel', 'bank_fees', 'taxes', 'other')),
  vendor text check (length(vendor) <= 160),
  description text check (length(description) <= 500),
  paid_on date,
  due_on date,
  recurring boolean not null default false,
  receipt_path text check (receipt_path is null or receipt_path like business_id::text || '/%'),
  import_id uuid,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, import_id) references public.import_batches (business_id, id) on delete cascade
);
create index expenses_date on public.expenses (business_id, spent_on);
create index expenses_import on public.expenses (business_id, import_id) where import_id is not null;

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  direction text not null check (direction in ('receivable', 'payable')),
  number text not null check (length(trim(number)) between 1 and 80),
  party text not null check (length(trim(party)) between 1 and 160),
  category text not null default 'other' check (category in ('inventory', 'payroll', 'rent', 'utilities', 'marketing', 'software', 'delivery', 'maintenance', 'insurance', 'professional', 'travel', 'bank_fees', 'taxes', 'other')),
  issued_on date not null,
  due_on date not null,
  amount numeric(14, 2) not null check (amount > 0),
  direct_cost numeric(14, 2) not null default 0 check (direct_cost >= 0),
  paid_on date,
  import_id uuid,
  created_at timestamptz not null default now(),
  check (due_on >= issued_on),
  unique (business_id, id),
  foreign key (business_id, import_id) references public.import_batches (business_id, id) on delete cascade
);
create index invoices_date on public.invoices (business_id, issued_on);
create index invoices_import on public.invoices (business_id, import_id) where import_id is not null;

create table public.cash_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  occurred_on date not null,
  amount numeric(14, 2) not null check (amount <> 0),
  kind text not null check (kind in ('owner_contribution', 'owner_draw', 'loan_received', 'loan_repayment', 'transfer', 'adjustment')),
  note text check (length(note) <= 300),
  created_at timestamptz not null default now()
);
create index cash_transactions_date on public.cash_transactions (business_id, occurred_on);

-- Analyst and recommendations ------------------------------------------------------------------
create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.users (id) on delete cascade,
  title text not null check (length(title) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ai_conversations_user on public.ai_conversations (business_id, user_id, updated_at desc);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  -- Who wrote an assistant message: the built-in rules or the language model.
  engine text not null default 'builtin' check (engine in ('builtin', 'llm')),
  content jsonb not null check (pg_column_size(content) < 200000),
  created_at timestamptz not null default clock_timestamp()
);
create index ai_messages_conversation on public.ai_messages (conversation_id, created_at);

-- Findings are calculated live; this table keeps what the team decided about them.
create table public.recommendations (
  business_id uuid not null references public.businesses (id) on delete cascade,
  key text not null check (length(key) <= 200),
  type text not null,
  status text not null check (status in ('approved', 'dismissed', 'done')),
  snapshot jsonb not null,
  decided_by uuid default auth.uid() references public.users (id) on delete set null,
  decided_at timestamptz not null default now(),
  primary key (business_id, key)
);

-- Work the team decided to do. An approved recommendation becomes a task; nothing is carried out automatically.
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  department text not null check (department ~ '^[a-z]{2,20}$'),
  status text not null default 'open' check (status in ('open', 'doing', 'done')),
  due_on date,
  source_key text check (length(source_key) <= 200),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index tasks_business on public.tasks (business_id, status);

-- Platform -------------------------------------------------------------------------------------
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 160),
  body text not null default '' check (length(body) <= 2000),
  level text not null default 'info' check (level in ('info', 'warning')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.issues (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references public.users (id) on delete set null,
  business_id uuid references public.businesses (id) on delete set null,
  subject text not null check (length(trim(subject)) between 3 and 160),
  body text not null check (length(trim(body)) between 10 and 5000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  created_at timestamptz not null default now()
);

create table public.contact_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  email text not null check (email like '%_@_%._%' and length(email) <= 254),
  company text check (length(company) <= 160),
  message text not null check (length(trim(message)) between 10 and 5000),
  handled boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.usage_events (
  id bigint generated always as identity primary key,
  business_id uuid references public.businesses (id) on delete cascade,
  user_id uuid references public.users (id) on delete set null,
  kind text not null check (kind in ('ai_question', 'import', 'export')),
  -- For AI questions: duration_ms, input_tokens, output_tokens, ok.
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index usage_events_business on public.usage_events (business_id, kind, created_at);
create index usage_events_time on public.usage_events (created_at);

create table public.error_log (
  id bigint generated always as identity primary key,
  source text not null check (source in ('web', 'function')),
  message text not null,
  context jsonb not null default '{}',
  user_id uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index error_log_time on public.error_log (created_at desc);

create table private.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  hits int not null
);
create table private.stripe_events (id text primary key, received_at timestamptz not null default now());
