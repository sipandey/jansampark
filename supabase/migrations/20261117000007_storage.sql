-- 0007_storage: private buckets; policies mirror table access via the first path segment = profile_id
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('photos',  'photos',  false, 10485760, array['image/jpeg','image/png','image/webp','image/heic']),
  ('posters', 'posters', false, 10485760, array['image/png','image/jpeg']),
  ('audio',   'audio',   false,  5242880, array['audio/webm','audio/mp4','audio/x-m4a','audio/m4a','audio/mpeg']),
  ('assets',  'assets',  false, 10485760, null)
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Path convention {profileId}/{entityId}/{file}; non-uuid first segments resolve to null (no access).
create function storage_path_profile(p_name text) returns uuid
language sql immutable set search_path = public as $$
  select case when (string_to_array(p_name, '/'))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then ((string_to_array(p_name, '/'))[1])::uuid end
$$;
grant execute on function storage_path_profile(text) to authenticated;

-- photos: view if any access; upload by owner/editor; change by owner/editor; delete by editor
create policy photos_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.profile_access(public.storage_path_profile(name)) is not null);
create policy photos_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and public.profile_access(public.storage_path_profile(name)) in ('owner','editor'));
create policy photos_obj_update on storage.objects for update to authenticated
  using (bucket_id = 'photos' and public.profile_access(public.storage_path_profile(name)) in ('owner','editor'))
  with check (bucket_id = 'photos' and public.profile_access(public.storage_path_profile(name)) in ('owner','editor'));
create policy photos_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.profile_access(public.storage_path_profile(name)) = 'editor');

-- posters: read-only for clients (rendered by the server)
create policy posters_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'posters' and public.profile_access(public.storage_path_profile(name)) is not null);

-- audio: voice requests uploaded by owner/editor; deleted server-side after transcription
create policy audio_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'audio' and public.profile_access(public.storage_path_profile(name)) = 'editor');
create policy audio_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'audio' and public.profile_access(public.storage_path_profile(name)) in ('owner','editor'));

-- assets: template backgrounds, readable by any signed-in user; written by service role
create policy assets_obj_select on storage.objects for select to authenticated using (bucket_id = 'assets');
