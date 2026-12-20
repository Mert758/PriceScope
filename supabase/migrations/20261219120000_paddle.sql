-- Paddle Billing: the customer's Paddle subscription / customer ids (written by the billing and paddle-webhook functions).
alter table public.accounts add column if not exists paddle_subscription text;
alter table public.accounts add column if not exists paddle_customer text;
create index if not exists accounts_paddle_sub on public.accounts (paddle_subscription);
