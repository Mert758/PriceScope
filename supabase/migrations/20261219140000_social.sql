-- Competitor rating, number of reviews and units sold (read by check-prices next to the price): {competitorId: {rating, reviews, sold}}
alter table public.price_history add column if not exists m jsonb not null default '{}'::jsonb;
