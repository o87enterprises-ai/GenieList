-- Storage deletes a file only if its owner may also read its row, so without this a deleted page's photo stayed
-- reachable. Owners see their own folder only. (Supabase Storage only, like 0003.)
create policy photos_owner_select on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
