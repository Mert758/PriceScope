-- Tighten who may call the database functions directly (Supabase grants EXECUTE to anon/authenticated by default).
-- Visitors (anon) may call only the three public helpers; signed-in users only what the site and the RLS rules need.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosecdef
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.proname in ('handle_new_user', 'owner_on_signup', 'support_rate_limit', 'track_peak_customers', 'grant_owner') then
      execute format('revoke execute on function %s from authenticated', f.sig);   -- trigger / internal only
    end if;
  end loop;
end $$;
grant execute on function public.launch_spots_left() to anon, authenticated;
grant execute on function public.capacity_ok() to anon, authenticated;

