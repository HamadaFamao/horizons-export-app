-- Transaction-only Production smoke. No users, profiles or rooms are persisted.
begin;
update famo_private.quality_gate_config set enabled=true;
select set_config('request.jwt.claim.sub',(select p.id::text from public.profiles p join auth.users u on u.id=p.id where not famo_private.quality_complete(p.id) and famo_private.quality_existing(p.id) limit 1),true);
set local role authenticated;
do $$
declare s jsonb;
begin
  s:=public.profile_quality_status();
  if not (s->>'existing')::boolean or (s->>'complete')::boolean or not famo_private.quality_can_browse() then raise exception 'legacy_gate_failed'; end if;
  begin
    insert into public.posts(user_id) values(auth.uid());
    raise exception 'creation_not_blocked';
  exception when check_violation then
    if sqlerrm not like '%profile_quality_required%' then raise; end if;
  end;
  if exists(select 1 from public.profiles p where p.id<>auth.uid() and not famo_private.quality_complete(p.id)) then raise exception 'discovery_leak'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',(select p.id::text from profiles p where famo_private.quality_complete(p.id) and (p.isadmin or p.staff_role='manager') limit 1),true);
set local role authenticated;
do $$
begin
  if not (public.profile_quality_status()->>'complete')::boolean then raise exception 'complete_account_failed'; end if;
  perform famo_private.admin_rooms_directory('', '{"quality":"cover"}',0);
  perform famo_private.admin_rooms_directory('', '{"quality":"profile"}',0);
  perform famo_private.admin_rooms_directory('', '{"quality":"ready"}',0);
  perform famo_private.admin_rooms_directory('', '{"quality":"attention"}',0);
end $$;
reset role;
rollback;
select 'Quality Gate transaction smoke passed; no account or room changes persisted' result;
