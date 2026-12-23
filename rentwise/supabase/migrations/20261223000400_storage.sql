-- Private bucket for building and maintenance photos. Path: <org>/<buildings|maintenance>/<record>/<file>.
-- The sub-selects run under the caller's own row-level security, so a file is visible exactly when its record is.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, '{image/jpeg,image/png,image/webp}') on conflict (id) do nothing;

create policy rentwise_read on storage.objects for select to authenticated using (bucket_id = 'photos' and (
  ((storage.foldername(name))[2] = 'buildings' and (storage.foldername(name))[3] in (select id::text from public.buildings))
  or ((storage.foldername(name))[2] = 'maintenance' and (storage.foldername(name))[3] in (select id::text from public.maintenance_requests))));
create policy rentwise_upload on storage.objects for insert to authenticated with check (bucket_id = 'photos' and (
  ((storage.foldername(name))[2] = 'buildings' and (storage.foldername(name))[3] in (select private.managed_buildings()::text))
  or ((storage.foldername(name))[2] = 'maintenance' and (storage.foldername(name))[3] in (select id::text from public.maintenance_requests))));
create policy rentwise_delete on storage.objects for delete to authenticated using (bucket_id = 'photos'
  and (storage.foldername(name))[2] = 'buildings' and (storage.foldername(name))[3] in (select private.managed_buildings()::text));
