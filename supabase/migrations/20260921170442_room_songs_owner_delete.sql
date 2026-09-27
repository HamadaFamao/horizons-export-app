-- Approved shared music-object deletion hardening only. No object/data rewrite.
alter policy "Uploader can delete songs"
on storage.objects
to authenticated
using (
  bucket_id = 'room-songs'
  and owner_id = (select auth.uid()::text)
);
