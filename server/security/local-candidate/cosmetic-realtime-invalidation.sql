-- LOCAL CANDIDATE ONLY. Advisory invalidation, never cosmetic/grant authority.
begin;
create table public.cosmetic_invalidations(
 viewer_id uuid primary key references auth.users(id) on delete cascade,
 revision uuid not null default gen_random_uuid()
);
alter table public.cosmetic_invalidations enable row level security;
revoke all on public.cosmetic_invalidations from public,anon,authenticated,service_role;
grant select on public.cosmetic_invalidations to authenticated;
create policy cosmetic_invalidation_owner on public.cosmetic_invalidations for select to authenticated
 using(viewer_id=(select auth.uid()) and famo_activity.session_ok());
create table famo_private.cosmetic_watchers(
 viewer_id uuid not null references auth.users(id) on delete cascade,
 surface text not null,context_id uuid not null,target_id uuid not null references auth.users(id) on delete cascade,
 expires_at timestamptz not null,primary key(viewer_id,surface,context_id,target_id)
);
alter table famo_private.cosmetic_watchers enable row level security;
revoke all on famo_private.cosmetic_watchers from public,anon,authenticated,service_role;
create index cosmetic_watch_target on famo_private.cosmetic_watchers(target_id);
create index cosmetic_watch_context on famo_private.cosmetic_watchers(context_id);
create index cosmetic_watch_expiry on famo_private.cosmetic_watchers(expires_at);
create function public.cosmetic_appearance_watch(p_surface text,p_context uuid,p_targets uuid[]) returns jsonb
language plpgsql volatile security definer set search_path='' set statement_timeout='4s' as $f$
declare actor uuid;result jsonb;
begin
 actor=famo_competitions.require_viewer();
 -- Keep the existing authority and response shape, including all context checks and TTL.
 result=public.cosmetic_appearance_read(p_surface,p_context,p_targets);
 delete from famo_private.cosmetic_watchers where expires_at<clock_timestamp();
 delete from famo_private.cosmetic_watchers where viewer_id=actor and surface=p_surface and context_id=p_context;
 -- No activity subscription for a hidden/blocked or unrelated target, including unequipped targets.
 insert into famo_private.cosmetic_watchers
 select actor,p_surface,p_context,t,clock_timestamp()+interval '15 seconds' from unnest(p_targets) t
 where famo_identity.can_disclose(t) and (p_surface='profile'
 or (p_surface='thread' and exists(select 1 from public.threads x where x.id=p_context and t in(x.user_a,x.user_b)))
 or (p_surface='room' and exists(select 1 from public.live_room_messages x where x.room_id=p_context and x.sender_user_id=t and x.deleted_at is null)))
 on conflict(viewer_id,surface,context_id,target_id) do update set expires_at=excluded.expires_at;
 insert into public.cosmetic_invalidations(viewer_id) values(actor) on conflict do nothing;
 return result;
end $f$;
revoke all on function public.cosmetic_appearance_watch(text,uuid,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.cosmetic_appearance_watch(text,uuid,uuid[]) to authenticated;
create function famo_private.invalidate_cosmetic_watchers() returns trigger
language plpgsql security definer set search_path='' as $f$
declare rowdata jsonb;targets uuid[];room uuid;viewers uuid[];invalidate_privacy boolean=false;
begin
 rowdata=case when TG_OP='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 if TG_TABLE_NAME='blocks' then targets=array[(rowdata->>'blocker')::uuid,(rowdata->>'blocked')::uuid];invalidate_privacy=true;
 elsif TG_TABLE_NAME in('profiles','users') then targets=array[(rowdata->>'id')::uuid];invalidate_privacy=true;
 elsif TG_TABLE_NAME in('live_room_participants','live_room_bans') then
   targets=array[(rowdata->>'user_id')::uuid];room=(rowdata->>'room_id')::uuid;invalidate_privacy=true;
 elsif TG_TABLE_NAME='live_rooms' then room=(rowdata->>'id')::uuid;invalidate_privacy=true;
 else targets=array[(rowdata->>'user_id')::uuid];end if;
 select array_agg(distinct viewer_id) into viewers from famo_private.cosmetic_watchers w
 where w.expires_at>clock_timestamp() and
 ((room is null and (w.target_id=any(targets) or (invalidate_privacy and w.viewer_id=any(targets))))
 or (room is not null and w.surface='room' and w.context_id=room and (targets is null or w.viewer_id=any(targets))));
 if viewers is not null then
   insert into public.cosmetic_invalidations(viewer_id,revision) select unnest(viewers),gen_random_uuid()
   on conflict(viewer_id) do update set revision=excluded.revision;
 end if;
 -- Stop timing hints after loss/change of privacy; only a fresh authorized read can register again.
 if invalidate_privacy then delete from famo_private.cosmetic_watchers where viewer_id=any(viewers);end if;
 return null;
end $f$;
revoke all on function famo_private.invalidate_cosmetic_watchers() from public,anon,authenticated,service_role;
create trigger cosmetic_loadout_hint after insert or update or delete on famo_private.cosmetic_loadouts for each row execute function famo_private.invalidate_cosmetic_watchers();
create trigger cosmetic_award_hint after update or delete on famo_private.cosmetic_awards for each row execute function famo_private.invalidate_cosmetic_watchers();
create trigger cosmetic_block_hint after insert or delete on public.blocks for each row execute function famo_private.invalidate_cosmetic_watchers();
create trigger cosmetic_profile_hint after update of settings,avatar_url,name on public.profiles for each row when(old is distinct from new) execute function famo_private.invalidate_cosmetic_watchers();
create trigger cosmetic_participant_hint after update of left_at,admitted_at or delete on public.live_room_participants for each row execute function famo_private.invalidate_cosmetic_watchers();
create trigger cosmetic_ban_hint after insert or update or delete on public.live_room_bans for each row execute function famo_private.invalidate_cosmetic_watchers();
create trigger cosmetic_room_hint after update of status,is_locked on public.live_rooms for each row when(old is distinct from new) execute function famo_private.invalidate_cosmetic_watchers();
commit;
