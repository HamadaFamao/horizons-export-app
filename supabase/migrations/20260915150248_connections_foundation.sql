-- Connections is directed follows; friendship is the intersection of both directions.
-- Keep the old request rows for pending invitations and audit, never as the relationship source.
lock table public.user_follows, public.user_friends, public.posts in share row exclusive mode;
create table famo_private.connections_migration_backup(kind text not null, row_data jsonb not null);
alter table famo_private.connections_migration_backup enable row level security;
revoke all on famo_private.connections_migration_backup from public,anon,authenticated;
insert into famo_private.connections_migration_backup select 'follow',to_jsonb(f) from public.user_follows f;
insert into famo_private.connections_migration_backup select 'friend',to_jsonb(f) from public.user_friends f;

create temporary table connections_audience_before on commit drop as
 select p.id as post_id,f.requester_id as viewer from public.posts p join public.user_friends f on f.addressee_id=p.user_id where p.visibility='friends' and f.status='accepted'
 union select p.id,f.addressee_id from public.posts p join public.user_friends f on f.requester_id=p.user_id where p.visibility='friends' and f.status='accepted'
 union select p.id,f.follower_id from public.posts p join public.user_follows f on f.following_id=p.user_id where p.visibility='followers';

-- Suppress only migration-generated follow notifications, in this locked transaction.
alter table public.user_follows disable trigger trg_after_follow;
insert into public.user_follows(follower_id,following_id)
 select requester_id,addressee_id from public.user_friends where status='accepted'
 union select addressee_id,requester_id from public.user_friends where status='accepted'
 on conflict(follower_id,following_id) do nothing;
alter table public.user_follows enable trigger trg_after_follow;
create temporary table connections_audience_after on commit drop as
 select p.id as post_id,f.follower_id as viewer from public.posts p join public.user_follows f on f.following_id=p.user_id
 where p.visibility='followers' or (p.visibility='friends' and exists(select 1 from public.user_follows r where r.follower_id=p.user_id and r.following_id=f.follower_id));
do $$begin
 if exists((select * from connections_audience_before except select * from connections_audience_after) union all (select * from connections_audience_after except select * from connections_audience_before)) then
 raise exception 'connections_migration_changes_existing_content_audience'; end if;
end$$;
create index connections_following_lookup on public.user_follows(following_id,follower_id);

create function famo_private.connections_mutual(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select a<>b and exists(select 1 from public.user_follows where follower_id=a and following_id=b) and exists(select 1 from public.user_follows where follower_id=b and following_id=a)
$$;
create function famo_private.connections_allowed(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=a and not coalesce(is_blocked,false)) and exists(select 1 from public.profiles where id=b and not coalesce(is_blocked,false))
 and not exists(select 1 from public.blocks where (blocker=a and blocked=b) or (blocker=b and blocked=a))
$$;
revoke all on function famo_private.connections_mutual(uuid,uuid),famo_private.connections_allowed(uuid,uuid) from public,anon,authenticated;

create table public.connection_signals(user_id uuid primary key references public.profiles(id) on delete cascade,revision uuid not null default gen_random_uuid());
alter table public.connection_signals enable row level security;
revoke all on public.connection_signals from public,anon,authenticated;
grant select on public.connection_signals to authenticated;
create function famo_private.connection_signal_visible(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$select auth.uid() is not null and famo_private.connections_allowed(auth.uid(),p_user)$$;
revoke all on function famo_private.connection_signal_visible(uuid) from public,anon;
grant execute on function famo_private.connection_signal_visible(uuid) to authenticated;
create policy connections_follow_visibility on public.user_follows as restrictive for select to authenticated using(famo_private.connection_signal_visible(follower_id) and famo_private.connection_signal_visible(following_id));
revoke select on public.user_follows,public.user_friends from anon;
create policy connections_visible_signal on public.connection_signals for select to authenticated using(famo_private.connection_signal_visible(user_id));
alter publication supabase_realtime add table public.connection_signals;

create function famo_private.connections_signal() returns trigger language plpgsql security definer set search_path='' as $$
 declare a uuid; b uuid; u uuid; begin
 if tg_table_name='user_follows' then a:=coalesce(new.follower_id,old.follower_id);b:=coalesce(new.following_id,old.following_id);
 else a:=coalesce(new.blocker,old.blocker);b:=coalesce(new.blocked,old.blocked); end if;
 for u in select distinct x from unnest(array[a,b]) x where x is not null order by x loop
 insert into public.connection_signals(user_id) select u where exists(select 1 from public.profiles where id=u) on conflict(user_id) do update set revision=gen_random_uuid();end loop;
 return null;end$$;
create trigger connections_follow_signal after insert or delete on public.user_follows for each row execute function famo_private.connections_signal();
create trigger connections_block_signal after insert or delete on public.blocks for each row execute function famo_private.connections_signal();

create function famo_private.connections_block_guard() returns trigger language plpgsql security definer set search_path='' as $$begin
 perform pg_advisory_xact_lock(hashtextextended(least(new.blocker,new.blocked)::text||greatest(new.blocker,new.blocked)::text,719));
 delete from public.user_follows where (follower_id=new.blocker and following_id=new.blocked) or (follower_id=new.blocked and following_id=new.blocker);
 return new;end$$;
create trigger connections_block_guard before insert on public.blocks for each row execute function famo_private.connections_block_guard();
revoke all on function famo_private.connections_signal(),famo_private.connections_block_guard() from public,anon,authenticated;

-- All browser mutations use authenticated, validated commands; old SELECT policies remain.
revoke insert,update,delete,truncate,references,trigger on public.user_follows,public.user_friends from public,anon,authenticated;

create function famo_private.connections_stats(a uuid,b uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('success',true,'user_id',b,'followers',(select count(*) from public.user_follows f where f.following_id=b and famo_private.connections_allowed(b,f.follower_id)),
 'following',(select count(*) from public.user_follows f where f.follower_id=b and famo_private.connections_allowed(b,f.following_id)),
 'friends',(select count(*) from public.user_follows f where f.follower_id=b and famo_private.connections_mutual(b,f.following_id) and famo_private.connections_allowed(b,f.following_id)),
 'is_following',exists(select 1 from public.user_follows where follower_id=a and following_id=b),
 'friend_status',case when famo_private.connections_mutual(a,b) then 'friends' when exists(select 1 from public.user_friends where requester_id=a and addressee_id=b and status='pending') then 'pending_sent' when exists(select 1 from public.user_friends where requester_id=b and addressee_id=a and status='pending') then 'pending_received' else 'none' end,
 'privacy','public','private_available',false)
$$;
revoke all on function famo_private.connections_stats(uuid,uuid) from public,anon,authenticated;

create function famo_private.connections_command(p_action text,p_body jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
 declare actor uuid:=auth.uid(); target uuid; owner_id uuid; k text; desired boolean; off integer; lim integer; result jsonb; total bigint; req public.user_friends; cmd text;
 begin
 if actor is null or not exists(select 1 from public.profiles where id=actor and not coalesce(is_blocked,false)) then raise exception 'connections_auth_required';end if;
 if p_action in ('follow','toggle','legacy') then
 target:=(p_body->>'target')::uuid;
 if target is null or target=actor then raise exception 'connections_invalid_target';end if;
 perform pg_advisory_xact_lock(hashtextextended(least(actor,target)::text||greatest(actor,target)::text,719));
 if not famo_private.connections_allowed(actor,target) then raise exception 'connections_unavailable';end if;
 if p_action='legacy' then
 cmd:=p_body->>'action';
 select * into req from public.user_friends where (requester_id=actor and addressee_id=target) or (requester_id=target and addressee_id=actor) for update;
 if cmd='accept' then
 if req.id is null or req.addressee_id<>actor or req.status not in ('pending','accepted') then raise exception 'connections_request_unavailable';end if;
 if req.status='pending' then
 insert into public.user_follows(follower_id,following_id) values(actor,target),(target,actor) on conflict(follower_id,following_id) do nothing;
 update public.user_friends set status='accepted',updated_at=now() where id=req.id;end if;
 return famo_private.connections_stats(actor,target)||jsonb_build_object('status','friends');
 elsif cmd in ('reject','cancel') then
 if req.id is null or req.status<>'pending' or (cmd='reject' and req.addressee_id<>actor) or (cmd='cancel' and req.requester_id<>actor) then raise exception 'connections_request_unavailable';end if;
 if cmd='reject' then update public.user_friends set status='rejected',updated_at=now() where id=req.id;else delete from public.user_friends where id=req.id;end if;
 return jsonb_build_object('success',true,'status','none');
 elsif cmd='unfriend' then desired:=false;
 else raise exception 'connections_use_follow';end if;
 else
 if p_action='toggle' then desired:=not exists(select 1 from public.user_follows where follower_id=actor and following_id=target);
 else desired:=(p_body->>'following')::boolean;if desired is null then raise exception 'connections_invalid_action';end if;end if;
 end if;
 if desired then
 if not famo_private.quality_complete(actor) or not famo_private.quality_complete(target) then raise exception 'profile_quality_required';end if;
 insert into public.user_follows(follower_id,following_id) values(actor,target) on conflict(follower_id,following_id) do nothing;
 else delete from public.user_follows where follower_id=actor and following_id=target;end if;
 return famo_private.connections_stats(actor,target)||jsonb_build_object('following',desired,'follower_count',(select count(*) from public.user_follows where following_id=target));
 end if;
 if p_action='requests' then
 select coalesce(jsonb_agg(x),'[]') into result from (select f.id,f.requester_id,p.profile_id,p.name,p.avatar_url,f.created_at from public.user_friends f join public.profiles p on p.id=f.requester_id where f.addressee_id=actor and f.status='pending' and famo_private.connections_allowed(actor,f.requester_id) order by f.created_at,f.id limit 100) x;
 return jsonb_build_object('success',true,'items',result);end if;
 if p_body->>'profileId' is null then owner_id:=actor;
 elsif (p_body->>'profileId') ~ '^[0-9]{1,18}$' then
 select id into owner_id from public.profiles where profile_id=(p_body->>'profileId')::bigint;
 elsif (p_body->>'profileId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
 select id into owner_id from public.profiles where id=(p_body->>'profileId')::uuid;
 else raise exception 'connections_invalid_target';end if;
 if owner_id is null or not famo_private.connections_allowed(actor,owner_id) then raise exception 'connections_unavailable';end if;
 if p_action='stats' then return famo_private.connections_stats(actor,owner_id);end if;
 if p_action<>'list' then raise exception 'connections_invalid_action';end if;
 k:=p_body->>'kind';if k not in ('followers','following','friends','mutual') or k is null then raise exception 'connections_invalid_action';end if;
 off:=greatest(0,least(coalesce((p_body->>'offset')::integer,0),100000));lim:=greatest(1,least(coalesce((p_body->>'limit')::integer,24),50));
 with candidates as (
 select case when k='followers' then f.follower_id else f.following_id end as id from public.user_follows f
 where case when k='followers' then f.following_id=owner_id else f.follower_id=owner_id end
 and (k not in ('friends','mutual') or famo_private.connections_mutual(owner_id,f.following_id))
 and (k<>'mutual' or famo_private.connections_mutual(actor,f.following_id))
 ), visible as (select p.* from candidates c join public.profiles p on p.id=c.id where famo_private.connections_allowed(actor,p.id) and famo_private.connections_allowed(owner_id,p.id) and famo_private.quality_complete(p.id)), page as (
 select p.id,p.profile_id,p.name,p.avatar_url,p.country,p.living_in_code,p.living_in,coalesce(p.last_seen_at,p.last_seen) as last_seen,p.vip_number,p.verified,
 exists(select 1 from famo_private.creator_profiles cp where cp.user_id=p.id) as creator,
 exists(select 1 from public.user_follows f where f.follower_id=actor and f.following_id=p.id) as is_following,
 famo_private.connections_mutual(actor,p.id) as is_friend
 from visible p order by p.profile_id,p.id limit lim offset off)
 select jsonb_build_object('success',true,'available',true,'display','full','owner_id',owner_id,'items',coalesce((select jsonb_agg(page) from page),'[]'),'total',(select count(*) from visible),'next_offset',off+lim,'has_more',(select count(*) from visible)>off+lim) into result;
 return result;
 end$$;
revoke all on function famo_private.connections_command(text,jsonb) from public,anon;
grant usage on schema famo_private to authenticated;
grant execute on function famo_private.connections_command(text,jsonb) to authenticated;
create function public.connections_v1(p_action text,p_body jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select famo_private.connections_command(p_action,p_body)$$;
revoke all on function public.connections_v1(text,jsonb) from public,anon;
grant execute on function public.connections_v1(text,jsonb) to authenticated;

create or replace function public.toggle_follow(p_target_id uuid) returns jsonb language sql security invoker set search_path='' as $$select famo_private.connections_command('toggle',jsonb_build_object('target',p_target_id))$$;
create or replace function public.handle_friend_request(p_target_id uuid,p_action text) returns jsonb language sql security invoker set search_path='' as $$select famo_private.connections_command('legacy',jsonb_build_object('target',p_target_id,'action',p_action))$$;
create or replace function public.get_profile_social_stats(p_profile_id bigint) returns jsonb language sql security invoker set search_path='' as $$select famo_private.connections_command('stats',jsonb_build_object('profileId',p_profile_id))$$;
revoke all on function public.toggle_follow(uuid),public.handle_friend_request(uuid,text),public.get_profile_social_stats(bigint) from public,anon;
grant execute on function public.toggle_follow(uuid),public.handle_friend_request(uuid,text),public.get_profile_social_stats(bigint) to authenticated;
CREATE OR REPLACE FUNCTION public.get_user_posts(p_profile_id bigint, p_limit integer DEFAULT 12, p_offset integer DEFAULT 0)
 RETURNS TABLE(post_id bigint, post_user_id uuid, post_user_name text, post_user_avatar text, post_user_profile_id bigint, post_type text, post_caption text, post_media_url text, post_thumbnail_url text, post_duration_seconds integer, post_view_count integer, like_count bigint, comment_count bigint, save_count bigint, share_count bigint, gift_count bigint, total_gems_from_gifts bigint, is_liked boolean, is_saved boolean, post_created_at timestamp with time zone, repost_of bigint, original_user_name text, original_user_profile_id bigint, is_pinned boolean, post_visibility text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_owner_id uuid;
  v_viewer_id uuid := auth.uid();
BEGIN
  SELECT pr.id INTO v_owner_id
  FROM profiles pr
  WHERE pr.profile_id = p_profile_id;

  IF v_owner_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT
    p.id AS post_id,
    p.user_id AS post_user_id,
    pr.name AS post_user_name,
    pr.avatar_url AS post_user_avatar,
    pr.profile_id AS post_user_profile_id,
    p.type AS post_type,
    p.caption AS post_caption,
    p.media_url AS post_media_url,
    p.thumbnail_url AS post_thumbnail_url,
    p.duration_seconds AS post_duration_seconds,
    p.view_count AS post_view_count,
    COUNT(DISTINCT pl.id)::bigint AS like_count,
    COUNT(DISTINCT pc.id)::bigint AS comment_count,
    COUNT(DISTINCT ps.id)::bigint AS save_count,
    COUNT(DISTINCT psh.id)::bigint AS share_count,
    COUNT(DISTINCT pg.id)::bigint AS gift_count,
    COALESCE(SUM(pg.gems_awarded), 0)::bigint AS total_gems_from_gifts,
    EXISTS(SELECT 1 FROM post_likes pl2 WHERE pl2.post_id = p.id AND pl2.user_id = v_viewer_id) AS is_liked,
    EXISTS(SELECT 1 FROM post_saves ps2 WHERE ps2.post_id = p.id AND ps2.user_id = v_viewer_id) AS is_saved,
    p.created_at AS post_created_at,
    p.repost_of,
    opr.name AS original_user_name,
    opr.profile_id AS original_user_profile_id,
    COALESCE(p.is_pinned, false) AS is_pinned,
    COALESCE(p.visibility, 'public') AS post_visibility
  FROM posts p
  JOIN profiles pr ON pr.id = p.user_id
  LEFT JOIN posts op ON op.id = p.repost_of
  LEFT JOIN profiles opr ON opr.id = op.user_id
  LEFT JOIN post_likes pl ON pl.post_id = p.id
  LEFT JOIN post_comments pc ON pc.post_id = p.id AND pc.is_active = true
  LEFT JOIN post_saves ps ON ps.post_id = p.id
  LEFT JOIN post_shares psh ON psh.post_id = p.id
  LEFT JOIN post_gifts pg ON pg.post_id = p.id
  WHERE p.user_id = v_owner_id
    AND p.is_active = true
    AND (
      COALESCE(p.visibility, 'public') = 'public'
      OR p.user_id = v_viewer_id
      OR (COALESCE(p.visibility, 'public') = 'friends' AND famo_private.connections_mutual(v_viewer_id,v_owner_id))
      OR (COALESCE(p.visibility, 'public') = 'followers' AND EXISTS(
        SELECT 1 FROM user_follows uf2
        WHERE uf2.follower_id = v_viewer_id AND uf2.following_id = v_owner_id
      ))
    )
  GROUP BY p.id, pr.name, pr.avatar_url, pr.profile_id, opr.name, opr.profile_id
  ORDER BY COALESCE(p.is_pinned, false) DESC, p.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$function$


;
