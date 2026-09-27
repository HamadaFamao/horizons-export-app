begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('live-covers','live-covers',true,1048576,array['image/webp']) on conflict(id) do nothing;
create function famo_private.live_cover_owner(path text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and famo_private.broadcast_qa_allowed(auth.uid())
 and path ~ ('^'||auth.uid()::text||'/[a-zA-Z0-9_-]+\.webp$');
$$;
revoke all on function famo_private.live_cover_owner(text) from public,anon;
grant execute on function famo_private.live_cover_owner(text) to authenticated;
create policy live_cover_insert on storage.objects for insert to authenticated
 with check(bucket_id='live-covers' and famo_private.live_cover_owner(name));
-- Immutable randomized files; replacement uploads a new asset, never another
-- creator's file. Public covers are presentation assets, never access grants.
create policy live_cover_delete on storage.objects for delete to authenticated
 using(bucket_id='live-covers' and famo_private.live_cover_owner(name));
create policy live_cover_owner_read on storage.objects for select to authenticated
 using(bucket_id='live-covers' and famo_private.live_cover_owner(name));
commit;
