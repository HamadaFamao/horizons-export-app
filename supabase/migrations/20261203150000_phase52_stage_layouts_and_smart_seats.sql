-- Phase 5.2: 9 Multi-Guest Layouts, Smart Guest Seats (1..8), Zero-Disconnect Mute/Cam Controls,
-- Audio-Only Seats, Guest Turn Timer, Moderator Guest Cancel, and Seat Policies.

DO $$
BEGIN
  ALTER TABLE famo_private.broadcasts DROP CONSTRAINT IF EXISTS broadcasts_stage_layout_check;
  ALTER TABLE famo_private.broadcasts ADD CONSTRAINT broadcasts_stage_layout_check
    CHECK (stage_layout = ANY (ARRAY['solo'::text, 'fluid_panel'::text, 'trio'::text, 'grid'::text, 'overlay'::text, 'split'::text, 'duo'::text, 'roundtable_1'::text, 'roundtable_2'::text]));

  ALTER TABLE famo_private.broadcasts DROP CONSTRAINT IF EXISTS broadcasts_stage_order_check;
  ALTER TABLE famo_private.broadcasts ADD CONSTRAINT broadcasts_stage_order_check
    CHECK (cardinality(stage_order) <= 9);

  ALTER TABLE famo_private.broadcast_members DROP CONSTRAINT IF EXISTS broadcast_members_seat_check;
  ALTER TABLE famo_private.broadcast_members ADD CONSTRAINT broadcast_members_seat_check
    CHECK (seat >= 1 AND seat <= 8);
END $$;

ALTER TABLE famo_private.broadcasts
  ADD COLUMN IF NOT EXISTS max_guest_seats smallint NOT NULL DEFAULT 4,
  ADD COLUMN IF NOT EXISTS locked_seats smallint[] NOT NULL DEFAULT '{}'::smallint[],
  ADD COLUMN IF NOT EXISTS guest_join_mode text NOT NULL DEFAULT 'approval',
  ADD COLUMN IF NOT EXISTS guest_turn_seconds integer DEFAULT NULL;

DO $$
BEGIN
  ALTER TABLE famo_private.broadcasts DROP CONSTRAINT IF EXISTS broadcasts_max_guest_seats_check;
  ALTER TABLE famo_private.broadcasts ADD CONSTRAINT broadcasts_max_guest_seats_check
    CHECK (max_guest_seats BETWEEN 1 AND 8);

  ALTER TABLE famo_private.broadcasts DROP CONSTRAINT IF EXISTS broadcasts_guest_join_mode_check;
  ALTER TABLE famo_private.broadcasts ADD CONSTRAINT broadcasts_guest_join_mode_check
    CHECK (guest_join_mode IN ('approval', 'open', 'invite_only'));

  ALTER TABLE famo_private.broadcasts DROP CONSTRAINT IF EXISTS broadcasts_guest_turn_seconds_check;
  ALTER TABLE famo_private.broadcasts ADD CONSTRAINT broadcasts_guest_turn_seconds_check
    CHECK (guest_turn_seconds IS NULL OR (guest_turn_seconds BETWEEN 30 AND 3600));
END $$;

ALTER TABLE famo_private.broadcast_members
  ADD COLUMN IF NOT EXISTS camera_blocked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS audio_only boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS seat_expires_at timestamptz DEFAULT NULL;

-- Update broadcast_state to expose camera_blocked, audio_only, and seat_expires_at on guests.
CREATE OR REPLACE FUNCTION famo_private.broadcast_state(a uuid, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts; result jsonb;begin
 select * into b from famo_private.broadcasts where id=p_id;
 if not found or not famo_private.broadcast_allowed(a,b) then raise exception 'broadcast_unavailable';end if;
 select jsonb_build_object('broadcast',to_jsonb(b)-array['request_id','lease_id','lease_until'],
 'host',jsonb_build_object('id',p.id,'name',p.name,'avatar_url',p.avatar_url,'profile_id',p.profile_id),
 'self',(select to_jsonb(m)-'issued_at' from famo_private.broadcast_members m where m.broadcast_id=b.id and m.user_id=a),
 'presence',(select jsonb_build_object('connected',pr.connected,'lastSeenAt',pr.last_seen_at) from famo_private.broadcast_presence pr where pr.broadcast_id=b.id and pr.user_id=a),
 'setup',case when a=b.host_id then (select jsonb_build_object('camera_facing',c.camera_facing,'category',c.category,'settings',c.settings) from famo_private.broadcast_channels c where c.id=b.channel_id) else null end,
 'hostIdentity',(select identity from famo_private.broadcast_members where broadcast_id=b.id and role='host'),
 'mediaCleanupPending',exists(select 1 from famo_private.broadcast_media_jobs where broadcast_id=b.id and done_at is null),
 'watching',(select count(*) from famo_private.broadcast_presence pr join famo_private.broadcast_members m using(broadcast_id,user_id) where pr.broadcast_id=b.id and pr.connected and m.admitted and m.role='viewer' and m.joined_at is null and b.state<>'ended' and b.observed_at>clock_timestamp()-interval '30 seconds'),
 'joined',(select count(*) from famo_private.broadcast_presence pr join famo_private.broadcast_members m using(broadcast_id,user_id) where pr.broadcast_id=b.id and pr.connected and m.admitted and m.role in ('viewer','guest') and m.joined_at is not null and b.state<>'ended' and b.observed_at>clock_timestamp()-interval '30 seconds'),
 'audience',famo_private.broadcast_audience(a,b),
 'guests',(select coalesce(jsonb_agg(jsonb_build_object('user_id',m.user_id,'identity',m.identity,'seat',m.seat,'name',q.name,'avatar_url',q.avatar_url,'moderator',m.moderator,'mic_blocked',m.mic_blocked,'camera_blocked',m.camera_blocked,'audio_only',m.audio_only,'seat_expires_at',m.seat_expires_at,'connected',coalesce(pr.connected,false)) order by m.seat),'[]') from famo_private.broadcast_members m join public.profiles q on q.id=m.user_id left join famo_private.broadcast_presence pr using(broadcast_id,user_id) where m.broadcast_id=b.id and m.admitted and m.role='guest' and famo_private.collaboration_allowed(a,m.user_id)),
 'giftRecipients',(select coalesce(jsonb_agg(x),'[]') from (select b.host_id user_id,'host'::text role where b.state<>'ended'
 union all select gm.user_id,'guest' from famo_private.broadcast_members gm join famo_private.broadcast_presence gp using(broadcast_id,user_id) where gm.broadcast_id=b.id and gm.role='guest' and gm.admitted and gm.seat is not null and gp.connected and b.state<>'ended' and b.observed_at>clock_timestamp()-interval '30 seconds' and famo_private.broadcast_allowed(gm.user_id,b))x),
 'requests',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (select r.id,r.user_id,r.kind,r.expires_at,q.name,case when r.status='pending' and (r.expires_at<=clock_timestamp() or b.state='ended') then 'expired' else r.status end status from famo_private.broadcast_guest_requests r join public.profiles q on q.id=r.user_id where r.broadcast_id=b.id and (a=b.host_id or r.user_id=a or exists(select 1 from famo_private.broadcast_members mm where mm.broadcast_id=b.id and mm.user_id=a and mm.admitted and mm.moderator)) order by r.created_at desc limit 50)x),
 'access',case when a=b.host_id then (select coalesce(jsonb_agg(jsonb_build_object('user_id',x.user_id,'name',pr.name)),'[]') from famo_private.broadcast_access x join public.profiles pr on pr.id=x.user_id where x.broadcast_id=b.id and x.revoked_at is null) else '[]'::jsonb end)
 into result from public.profiles p where p.id=b.host_id;
 return result;
end$function$;

-- Update broadcast_preview_base_worker to include cameraBlocked & audioOnly in permissions sync.
CREATE OR REPLACE FUNCTION famo_private.broadcast_preview_base_worker(p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts; lid uuid; count_now integer; host_connected_value boolean; host_media boolean; invalid jsonb; permitted jsonb;
begin
 perform famo_private.broadcast_expire();
 if p_action='heartbeat' then
  return jsonb_build_object('ids',(select coalesce(jsonb_agg(id),'[]') from (select id from famo_private.broadcasts where state<>'ended' order by observed_at nulls first limit 100)b));
 elsif p_action='healthy' then
  update famo_private.broadcast_config set worker_seen_at=clock_timestamp() where singleton=true;return '{}'::jsonb;
 elsif p_action='webhook' then
  update famo_private.broadcast_config set webhook_seen_at=clock_timestamp() where singleton=true;return '{}'::jsonb;
 elsif p_action='jobs' then
  return jsonb_build_object('jobs',(select coalesce(jsonb_agg(j),'[]') from (select * from famo_private.broadcast_media_jobs where done_at is null order by created_at limit 100)j));
 elsif p_action='ack' then
  update famo_private.broadcast_media_jobs set done_at=clock_timestamp(),attempts=attempts+1,last_error=null where id=(p_body->>'jobId')::uuid and done_at is null;return '{}'::jsonb;
 elsif p_action='failure' then
  update famo_private.broadcast_media_jobs set attempts=attempts+1,last_error=left(p_body->>'error',100) where id=(p_body->>'jobId')::uuid and done_at is null;return '{}'::jsonb;
 end if;
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
 if not found then return jsonb_build_object('missing',true);end if;
 if p_action='claim' then
  if b.lease_until>clock_timestamp() then return jsonb_build_object('busy',true);end if;
  if not coalesce((p_body->>'force')::boolean,false) and b.observed_at>clock_timestamp()-interval '3 seconds' then return jsonb_build_object('busy',true);end if;
  lid=gen_random_uuid();update famo_private.broadcasts set lease_id=lid,lease_until=clock_timestamp()+interval '15 seconds' where id=b.id;
  return jsonb_build_object('lease',lid,'state',b.state);
 elsif p_action='sync' then
  if b.lease_id is distinct from (p_body->>'lease')::uuid or b.lease_until<clock_timestamp() then return jsonb_build_object('stale',true);end if;
  if b.state<>'ended' and (not exists(select 1 from public.profiles where id=b.host_id and not coalesce(is_blocked,false)) or not exists(select 1 from famo_private.creator_profiles where user_id=b.host_id)) then
   perform famo_private.broadcast_end(b.id,'host_unavailable');select * into b from famo_private.broadcasts where id=b.id;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('identity',m.identity,'role',m.role,'micBlocked',m.mic_blocked,'cameraBlocked',m.camera_blocked,'audioOnly',m.audio_only,'mediaSuspended',m.media_suspended,'musicAllowed',famo_private.broadcast_music_allowed(b.id,m.user_id))),'[]') into permitted from famo_private.broadcast_members m
   where m.broadcast_id=b.id and m.admitted and m.role in ('host','viewer','guest') and b.state<>'ended' and famo_private.broadcast_allowed(m.user_id,b);
  select coalesce(jsonb_agg(x->>'identity'),'[]') into invalid from jsonb_array_elements(coalesce(p_body->'participants','[]'))x
   where not exists(select 1 from jsonb_array_elements(permitted)p where p->>'identity'=x->>'identity');
  if b.state='ended' then return jsonb_build_object('remove',invalid,'permissions','[]'::jsonb,'ended',true);end if;
  select exists(select 1 from jsonb_array_elements(p_body->'participants')x join famo_private.broadcast_members m on m.identity=x->>'identity'
   where m.broadcast_id=b.id and m.role='host' and x->>'active'='true'),
   exists(select 1 from jsonb_array_elements(p_body->'participants')x join famo_private.broadcast_members m on m.identity=x->>'identity'
   where m.broadcast_id=b.id and m.role='host' and x->>'active'='true' and x->>'media'='true') into host_connected_value,host_media;

 if host_media and not b.host_away and b.away_returned_at is not null and not exists(
  select 1 from famo_private.broadcast_channel_audit where session_id=b.id and action='media_resumed' and created_at>=b.away_returned_at) then
  insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,action,details)
   values(b.channel_id,b.id,b.host_id,'media_resumed',jsonb_build_object('returned_at',b.away_returned_at,'source','trusted_media_observation'));
 end if;
 if not host_connected_value and not b.host_away and not coalesce(b.host_navigation_until>clock_timestamp(),false) and b.main_stage_user_id is not null then
   insert into famo_private.broadcast_social_audit(broadcast_id,action,target_id) values(b.id,'stage_suspended_host_absent',b.main_stage_user_id);
  end if;
  update famo_private.broadcasts set host_connected=host_connected_value,main_stage_user_id=case when host_connected_value or b.host_away or b.host_navigation_until>clock_timestamp() then main_stage_user_id else null end where id=b.id;

  if host_connected_value and b.host_away and b.away_returned_at is not null then
   update famo_private.broadcasts set host_away=false where id=b.id;
  end if;
  if b.state='preparing' and b.start_requested_at is not null and host_connected_value and host_media then
   update famo_private.broadcasts set state='live',started_at=clock_timestamp() where id=b.id;
  elsif b.state='live' and not b.host_away and not host_connected_value then
   update famo_private.broadcasts set state='reconnecting',disconnect_deadline=clock_timestamp()+interval '90 seconds' where id=b.id;
  elsif b.state='reconnecting' and host_connected_value and (b.disconnect_deadline>clock_timestamp() or b.host_navigation_until>clock_timestamp()) then
   update famo_private.broadcasts set state='live',disconnect_deadline=null where id=b.id;
  end if;
  update famo_private.broadcast_presence set connected=false where broadcast_id=b.id;
  insert into famo_private.broadcast_presence(broadcast_id,user_id)
  select distinct b.id,m.user_id from jsonb_array_elements(p_body->'participants')x join famo_private.broadcast_members m on m.identity=x->>'identity'
  where m.broadcast_id=b.id and m.admitted and m.role in ('viewer','guest') and x->>'active'='true' and famo_private.broadcast_allowed(m.user_id,b)
  on conflict(broadcast_id,user_id) do update set connected=true,last_seen_at=clock_timestamp();
  -- Cancel only incoming requests after authoritative observation; invitations remain deliverable.
  with cancelled as (
   update famo_private.broadcast_guest_requests r set status='cancelled',answered_at=clock_timestamp()
   where r.broadcast_id=b.id and r.kind='request' and r.status='pending' and not exists(
    select 1 from famo_private.broadcast_members mm join famo_private.broadcast_presence pp using(broadcast_id,user_id)
    where mm.broadcast_id=b.id and mm.user_id=r.user_id and mm.admitted and mm.joined_at is not null and mm.role='viewer' and pp.connected)
   returning r.user_id
  ) insert into famo_private.broadcast_social_audit(broadcast_id,target_id,action) select b.id,user_id,'guest_request_presence_cancelled' from cancelled;
  select count(*) into count_now from famo_private.broadcast_presence p join famo_private.broadcast_members m using(broadcast_id,user_id) where p.broadcast_id=b.id and p.connected and m.role='viewer';
  update famo_private.broadcasts set viewer_count=count_now,peak_viewers=greatest(peak_viewers,count_now),
   unique_viewers=(select count(*) from famo_private.broadcast_presence where broadcast_id=b.id),observed_at=clock_timestamp(),lease_id=null,lease_until=null where id=b.id;
  return jsonb_build_object('remove',invalid,'permissions',permitted);
 end if;
 raise exception 'broadcast_invalid';
end$function$;

-- Update broadcast_session_api with 9 layouts, smart seats 1..8, zero-disconnect mute/cam controls,
-- audio-only mode, guest turn timer, moderator invite cancel, and seat policies.
CREATE OR REPLACE FUNCTION famo_private.broadcast_session_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts;m famo_private.broadcast_members;t famo_private.broadcast_members;r famo_private.broadcast_guest_requests;target uuid;is_mod boolean;seat_no int;max_seats int;locked_arr smallint[];join_mode text;turn_secs int;guests_on boolean;result jsonb;msg famo_private.broadcast_chat;
begin
 if p_actor is null or not exists(select 1 from public.profiles where id=p_actor and not coalesce(is_blocked,false)) then raise exception 'broadcast_auth_required';end if;
 perform famo_private.broadcast_expire();
 if p_action='invitations' then
 return jsonb_build_object('invitations',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
 select ri.id,ri.broadcast_id as session_id,'live'::text kind,bi.title,bi.state live_state,bi.channel_id,bi.host_id,p.name,p.avatar_url,ri.created_at,ri.expires_at,ri.expires_at valid_until,
 case when ri.status='pending' and bi.state='ended' then 'cancelled' when ri.status='pending' and ri.expires_at<=clock_timestamp() then 'expired' else ri.status end status
 from famo_private.broadcast_guest_requests ri join famo_private.broadcasts bi on bi.id=ri.broadcast_id join public.profiles p on p.id=bi.host_id
 where ri.kind='invite' and ri.user_id=p_actor and famo_private.broadcast_allowed(p_actor,bi) order by ri.created_at desc limit 100)x));
 end if;
 if p_action='mine' then return jsonb_build_object('broadcasts',(select coalesce(jsonb_agg(x),'[]') from (select id,title,state,visibility,created_at,started_at,ended_at from famo_private.broadcasts d where host_id=p_actor and famo_private.broadcast_allowed(p_actor,d) order by created_at desc limit 20)x));end if;
 if p_action in ('discover','create') then return famo_private.broadcast_core_api(p_actor,p_action,p_body);end if;
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
 if not found or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
 if not famo_private.broadcast_classic_scope(b) then
 if p_action not in ('read','join','start','end','allow','revoke','leave') then raise exception 'broadcast_disabled';end if;
 return famo_private.broadcast_core_api(p_actor,p_action,p_body);
 end if;
 select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
 is_mod=coalesce(m.admitted and m.moderator and m.joined_at is not null,false);
 if p_action='read' then return famo_private.broadcast_state(p_actor,b.id);end if;
 if p_action='audience' then return jsonb_build_object('audience',famo_private.broadcast_audience(p_actor,b,coalesce((p_body->>'offset')::int,0)));end if;
 if p_action='chat_read' then
 return jsonb_build_object('messages',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') from (
 select c.id,c.sender_id,case when c.deleted_at is null then c.body else null end body,c.deleted_at,c.created_at,p.name,p.avatar_url
 from famo_private.broadcast_chat c join public.profiles p on p.id=c.sender_id
 where c.broadcast_id=b.id and famo_private.collaboration_allowed(p_actor,c.sender_id)
 and (p_body->>'before' is null or c.id<(p_body->>'before')::bigint) order by c.id desc limit 50)x));
 end if;
 if p_action='end' then return famo_private.broadcast_core_api(p_actor,p_action,p_body);end if;
 if b.state='ended' then raise exception 'broadcast_ended';end if;
 if p_action='leave' and p_actor<>b.host_id then
 if p_body->>'identity' is null or p_body->>'identity' is distinct from m.identity then
 return famo_private.broadcast_state(p_actor,b.id);
 end if;
 update famo_private.broadcasts set lease_id=null,lease_until=null where id=b.id;
 end if;
 if p_action in ('start','allow','revoke','leave') then
 result=famo_private.broadcast_core_api(p_actor,p_action,p_body);
 if p_action in ('leave','revoke') then
 target=case when p_action='leave' then p_actor else (p_body->>'userId')::uuid end;
 if target<>b.host_id then
 update famo_private.broadcast_members set joined_at=null,moderator=false,role='viewer',seat=null,mic_blocked=false,camera_blocked=false,audio_only=false,seat_expires_at=null where broadcast_id=b.id and user_id=target;
 update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=target and status='pending';
 update famo_private.broadcasts set main_stage_user_id=null where id=b.id and main_stage_user_id=target;
 end if;
 end if;
 return famo_private.broadcast_state(p_actor,b.id);
 end if;
 if p_action='join' then
 if p_actor=b.host_id then return famo_private.broadcast_core_api(p_actor,'join',p_body);end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 -- Fresh explicit admission supersedes prior tab credentials, without restoring roles.
 if m.user_id is not null and m.admitted then
 perform famo_private.broadcast_change_media(b.id,p_actor,m.role,m.seat,m.mic_blocked);
 end if;
 update famo_private.broadcasts set lease_id=null,lease_until=null where id=b.id;
 insert into famo_private.broadcast_members(broadcast_id,user_id,role) values(b.id,p_actor,'viewer') on conflict(broadcast_id,user_id) do update set admitted=true,issued_at=clock_timestamp();
 elsif p_action='join_audience' then
 if not coalesce(m.admitted,false) then raise exception 'broadcast_join_required';end if;
 update famo_private.broadcast_members set joined_at=coalesce(joined_at,clock_timestamp()) where broadcast_id=b.id and user_id=p_actor;
 elsif p_action='leave_audience' then
 if m.role='guest' then
  perform famo_private.broadcast_change_media(b.id,p_actor,'viewer',null);
  update famo_private.broadcast_members set camera_blocked=false,audio_only=false,seat_expires_at=null where broadcast_id=b.id and user_id=p_actor;
 end if;
 if p_actor<>b.host_id then update famo_private.broadcast_members set joined_at=null,moderator=false where broadcast_id=b.id and user_id=p_actor;end if;
 elsif p_action='chat_send' then
 if p_actor<>b.host_id and (not coalesce(m.admitted,false) or m.joined_at is null) then raise exception 'broadcast_join_required';end if;
 if coalesce(m.chat_muted,false) then raise exception 'broadcast_chat_muted';end if;
 select * into msg from famo_private.broadcast_chat where broadcast_id=b.id and sender_id=p_actor and request_id=(p_body->>'requestId')::uuid;
 if found then return jsonb_build_object('messageId',msg.id);end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 if exists(select 1 from famo_private.broadcast_chat where broadcast_id=b.id and sender_id=p_actor and created_at>clock_timestamp()-interval '2 seconds') or (select count(*) from famo_private.broadcast_chat where broadcast_id=b.id and sender_id=p_actor and created_at>clock_timestamp()-interval '1 minute')>=15 then raise exception 'broadcast_rate_limit';end if;
 insert into famo_private.broadcast_chat(broadcast_id,sender_id,request_id,body) values(b.id,p_actor,(p_body->>'requestId')::uuid,btrim(p_body->>'text')) returning * into msg;
 return jsonb_build_object('messageId',msg.id);
 elsif p_action in ('moderator_set','chat_mute','audience_kick','audience_ban','chat_delete') then
 if p_actor<>b.host_id and (not is_mod or p_action='moderator_set') then raise exception 'broadcast_host_required';end if;
 if p_action='chat_delete' then
 select * into msg from famo_private.broadcast_chat where id=(p_body->>'messageId')::bigint and broadcast_id=b.id;
 if not found then raise exception 'broadcast_invalid';end if;
 target=msg.sender_id;
 else target=(p_body->>'userId')::uuid;end if;
 select * into t from famo_private.broadcast_members where broadcast_id=b.id and user_id=target;
 if target is null or (p_action<>'chat_delete' and (target=b.host_id or (p_actor<>b.host_id and coalesce(t.moderator,false)))) then raise exception 'broadcast_host_required';end if;
 if p_action='chat_delete' then
 if msg.deleted_at is not null then return famo_private.broadcast_state(p_actor,b.id);end if;
 update famo_private.broadcast_chat set deleted_at=clock_timestamp(),deleted_by=p_actor where id=msg.id;
 elsif p_action in ('moderator_set','chat_mute') then
 if not coalesce(t.admitted,false) or (p_action='moderator_set' and t.joined_at is null) then raise exception 'broadcast_join_required';end if;
 if p_action='moderator_set' then
 update famo_private.broadcast_members set moderator=coalesce((p_body->>'enabled')::boolean,false) where broadcast_id=b.id and user_id=target;
 else update famo_private.broadcast_members set chat_muted=coalesce((p_body->>'enabled')::boolean,true) where broadcast_id=b.id and user_id=target;end if;
 else
 if t.user_id is null then raise exception 'broadcast_invalid';end if;
 if p_action='audience_ban' then insert into famo_private.broadcast_bans(broadcast_id,user_id,actor_id) values(b.id,target,p_actor) on conflict do nothing;end if;
 if t.admitted then perform famo_private.broadcast_change_media(b.id,target,'viewer',null);end if;
 update famo_private.broadcast_members set admitted=false,joined_at=null,moderator=false,camera_blocked=false,audio_only=false,seat_expires_at=null where broadcast_id=b.id and user_id=target;
 update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=target and status='pending';
 end if;
 elsif p_action='guest_request' then
 if not coalesce(m.admitted,false) or m.joined_at is null or m.role<>'viewer' then raise exception 'broadcast_join_required';end if;
 if b.guest_join_mode='invite_only' then raise exception 'broadcast_guest_unavailable';end if;
 if not coalesce((select (settings->>'guests_enabled')::boolean from famo_private.broadcast_channels where id=b.channel_id),true) then raise exception 'broadcast_guest_unavailable';end if;
 if b.guest_join_mode='open' then
  if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
  if b.host_away or not b.host_connected or b.observed_at<clock_timestamp()-interval '15 seconds' then raise exception 'broadcast_host_disconnected';end if;
  select n into seat_no from generate_series(1,coalesce(b.max_guest_seats,4))n
   where not (n::smallint = any(coalesce(b.locked_seats,'{}'::smallint[])))
     and not exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and seat=n and admitted)
   order by n limit 1;
  if seat_no is null then raise exception 'broadcast_full';end if;
  perform famo_private.broadcast_change_media(b.id,p_actor,'guest',seat_no);
  update famo_private.broadcast_members set camera_blocked=false,audio_only=false,seat_expires_at=case when b.guest_turn_seconds is not null then clock_timestamp()+make_interval(secs=>b.guest_turn_seconds) else null end where broadcast_id=b.id and user_id=p_actor;
  update famo_private.broadcast_guest_requests set status='accepted',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=p_actor and status='pending';
 else
  update famo_private.broadcast_guest_requests set status='expired',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=p_actor and status='pending' and expires_at<=clock_timestamp();
  if (select count(*) from famo_private.broadcast_guest_requests where broadcast_id=b.id and user_id=p_actor and created_at>clock_timestamp()-interval '1 minute')>=3 then raise exception 'broadcast_rate_limit';end if;
  insert into famo_private.broadcast_guest_requests(broadcast_id,user_id,kind) values(b.id,p_actor,'request') on conflict(broadcast_id,user_id) where status='pending' do nothing;
 end if;
 elsif p_action='guest_invite' then
 if p_actor<>b.host_id and not coalesce(is_mod,false) then raise exception 'broadcast_host_required';end if;
 if not coalesce((select (settings->>'guests_enabled')::boolean from famo_private.broadcast_channels where id=b.channel_id),true) then raise exception 'broadcast_guest_unavailable';end if;
 if not exists(select 1 from generate_series(1,coalesce(b.max_guest_seats,4))n where not (n::smallint = any(coalesce(b.locked_seats,'{}'::smallint[]))) and not exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and admitted and seat=n)) then raise exception 'broadcast_full';end if;
 if b.host_away or not b.host_connected or b.observed_at<clock_timestamp()-interval '15 seconds' then raise exception 'broadcast_host_disconnected';end if;
 target=(p_body->>'userId')::uuid;
 if target=b.host_id or not famo_private.collaboration_allowed(p_actor,target) then raise exception 'broadcast_unavailable';end if;
 if b.visibility='private' then
  insert into famo_private.broadcast_access(broadcast_id,user_id) values(b.id,target)
   on conflict(broadcast_id,user_id) do update set revoked_at=null,granted_at=clock_timestamp();
 end if;
 if not famo_private.broadcast_allowed(target,b) then raise exception 'broadcast_unavailable';end if;
 update famo_private.broadcast_guest_requests set status='expired',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=target and status='pending' and expires_at<=clock_timestamp();
 if (select count(*) from famo_private.broadcast_guest_requests where broadcast_id=b.id and user_id=target and created_at>clock_timestamp()-interval '1 minute')>=3 then raise exception 'broadcast_rate_limit';end if;
 insert into famo_private.broadcast_guest_requests(broadcast_id,user_id,kind) values(b.id,target,'invite') on conflict(broadcast_id,user_id) where status='pending' do nothing;
 elsif p_action in ('guest_accept','guest_decline','guest_cancel') then
 select * into r from famo_private.broadcast_guest_requests where id=(p_body->>'invitationId')::uuid and broadcast_id=b.id for update;
 if not found then raise exception 'broadcast_invitation_changed';end if;
 if not ((r.kind='invite' and r.user_id=p_actor and p_action in ('guest_accept','guest_decline')) or (r.kind='request' and (p_actor=b.host_id or is_mod) and p_action in ('guest_accept','guest_decline')) or (p_action='guest_cancel' and (p_actor in (b.host_id,r.user_id) or is_mod))) then raise exception 'broadcast_host_required';end if;
 if r.status<>'pending' or r.expires_at<=clock_timestamp() then raise exception 'broadcast_invitation_changed';end if;
 if p_action='guest_accept' then
 if r.kind='request' and not exists(select 1 from famo_private.broadcast_members mm join famo_private.broadcast_presence pp using(broadcast_id,user_id) where mm.broadcast_id=b.id and mm.user_id=r.user_id and mm.admitted and mm.joined_at is not null and mm.role='viewer' and pp.connected and pp.last_seen_at>clock_timestamp()-interval '30 seconds') then raise exception 'broadcast_invitation_changed';end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 if not famo_private.broadcast_allowed(r.user_id,b) then raise exception 'broadcast_unavailable';end if;
 select n into seat_no from generate_series(1,coalesce(b.max_guest_seats,4))n
  where not (n::smallint = any(coalesce(b.locked_seats,'{}'::smallint[])))
    and not exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and seat=n and admitted)
  order by n limit 1;
 if seat_no is null then raise exception 'broadcast_full';end if;
 insert into famo_private.broadcast_members(broadcast_id,user_id,role,joined_at) values(b.id,r.user_id,'viewer',clock_timestamp()) on conflict(broadcast_id,user_id) do update set admitted=true,joined_at=coalesce(broadcast_members.joined_at,clock_timestamp());
 perform famo_private.broadcast_change_media(b.id,r.user_id,'guest',seat_no);
 update famo_private.broadcast_members set camera_blocked=false,audio_only=false,seat_expires_at=case when b.guest_turn_seconds is not null then clock_timestamp()+make_interval(secs=>b.guest_turn_seconds) else null end where broadcast_id=b.id and user_id=r.user_id;
 end if;
 update famo_private.broadcast_guest_requests set status=case p_action when 'guest_accept' then 'accepted' when 'guest_decline' then 'declined' else 'cancelled' end,answered_at=clock_timestamp() where id=r.id;
 elsif p_action in ('guest_leave','guest_remove','guest_mute','guest_allow_mic','guest_camera_block','guest_camera_allow','guest_audio_mode','guest_set_turn') then
 target=case when p_action='guest_leave' then p_actor else (p_body->>'userId')::uuid end;
 if p_action<>'guest_leave' and p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 if p_action='guest_set_turn' and p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 select * into t from famo_private.broadcast_members where broadcast_id=b.id and user_id=target;
 if t.role is distinct from 'guest' then raise exception 'broadcast_invalid';end if;
 if p_action<>'guest_leave' and p_actor<>b.host_id and t.moderator then raise exception 'broadcast_host_required';end if;
 if p_action in ('guest_mute','guest_allow_mic') then
  -- Zero-disconnect mute/unmute: update mic_blocked in-place so LiveKit sync uses UpdateParticipant.
  if t.mic_blocked=(p_action='guest_mute') then return famo_private.broadcast_state(p_actor,b.id);end if;
  update famo_private.broadcast_members set mic_blocked=(p_action='guest_mute') where broadcast_id=b.id and user_id=target;
 elsif p_action in ('guest_camera_block','guest_camera_allow') then
  update famo_private.broadcast_members set camera_blocked=(p_action='guest_camera_block') where broadcast_id=b.id and user_id=target;
 elsif p_action='guest_audio_mode' then
  update famo_private.broadcast_members set audio_only=coalesce((p_body->>'enabled')::boolean,false) where broadcast_id=b.id and user_id=target;
 elsif p_action='guest_set_turn' then
  if p_body ? 'seconds' and p_body->>'seconds' is not null then
   turn_secs=greatest(30,least(3600,(p_body->>'seconds')::int));
   update famo_private.broadcast_members set seat_expires_at=clock_timestamp()+make_interval(secs=>turn_secs) where broadcast_id=b.id and user_id=target;
  else
   update famo_private.broadcast_members set seat_expires_at=null where broadcast_id=b.id and user_id=target;
  end if;
 else
  perform famo_private.broadcast_change_media(b.id,target,'viewer',null);
  update famo_private.broadcast_members set camera_blocked=false,audio_only=false,seat_expires_at=null where broadcast_id=b.id and user_id=target;
 end if;
 elsif p_action='guests_mute_all' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 update famo_private.broadcast_members set mic_blocked=true where broadcast_id=b.id and admitted and role='guest';
 elsif p_action='guests_clear_all' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 for t in select * from famo_private.broadcast_members where broadcast_id=b.id and admitted and role='guest' loop
  perform famo_private.broadcast_change_media(b.id,t.user_id,'viewer',null);
 end loop;
 update famo_private.broadcast_members set camera_blocked=false,audio_only=false,seat_expires_at=null where broadcast_id=b.id and role='viewer';
 update famo_private.broadcasts set main_stage_user_id=null where id=b.id and main_stage_user_id is not null;
 elsif p_action='stage_seats_configure' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 if b.state='ended' then raise exception 'broadcast_ended';end if;
 max_seats=coalesce((p_body->>'maxGuestSeats')::int, b.max_guest_seats);
 if max_seats<1 or max_seats>8 then raise exception 'broadcast_invalid';end if;
 if p_body ? 'lockedSeats' then
  if jsonb_typeof(coalesce(p_body->'lockedSeats','null'))<>'array' then raise exception 'broadcast_invalid';end if;
  select coalesce(array_agg(distinct s::smallint order by s::smallint),'{}'::smallint[]) into locked_arr
   from jsonb_array_elements_text(p_body->'lockedSeats') x(v) cross join lateral (select (x.v)::int as s) sub
   where s between 1 and 8;
 else
  locked_arr=coalesce(b.locked_seats,'{}'::smallint[]);
 end if;
 join_mode=coalesce(nullif(p_body->>'guestJoinMode',''), b.guest_join_mode);
 if join_mode not in ('approval','open','invite_only') then raise exception 'broadcast_invalid';end if;
 if p_body ? 'guestTurnSeconds' then
  if p_body->>'guestTurnSeconds' is null then turn_secs=null;
  else
   turn_secs=(p_body->>'guestTurnSeconds')::int;
   if turn_secs<30 or turn_secs>3600 then raise exception 'broadcast_invalid';end if;
  end if;
 else
  turn_secs=b.guest_turn_seconds;
 end if;
 update famo_private.broadcasts set
  max_guest_seats=max_seats,
  locked_seats=locked_arr,
  guest_join_mode=join_mode,
  guest_turn_seconds=turn_secs
  where id=b.id;
 if p_body ? 'guestsEnabled' then
  guests_on=coalesce((p_body->>'guestsEnabled')::boolean,true);
  update famo_private.broadcast_channels
   set settings=jsonb_set(coalesce(settings,'{}'::jsonb),'{guests_enabled}',to_jsonb(guests_on))
   where id=b.channel_id;
 end if;
 elsif p_action='stage_layout' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 if b.host_away or not b.host_connected or b.state<>'live' or b.observed_at<clock_timestamp()-interval '15 seconds' then raise exception 'broadcast_host_disconnected';end if;
 if coalesce(p_body->>'layout','') not in ('solo','fluid_panel','trio','grid','overlay','split','duo','roundtable_1','roundtable_2')
  or jsonb_typeof(coalesce(p_body->'order','null'))<>'array' then raise exception 'broadcast_invalid';end if;
 if jsonb_array_length(p_body->'order')>9 then raise exception 'broadcast_invalid';end if;
 if (select count(*)<>count(distinct value) from jsonb_array_elements_text(p_body->'order'))
  or exists(select 1 from jsonb_array_elements_text(p_body->'order') x where not exists(
   select 1 from famo_private.broadcast_members mm where mm.broadcast_id=b.id and mm.user_id=x.value::uuid and mm.admitted and mm.role in ('host','guest'))) then raise exception 'broadcast_invalid';end if;

 if p_body ? 'presentation' then
  if jsonb_typeof(p_body->'presentation')<>'object'
   or coalesce(p_body#>>'{presentation,mode}','') not in ('classic','podcast')
   or coalesce(p_body#>>'{presentation,preset}','') not in ('modern','minimal','night')
   or coalesce(p_body#>>'{presentation,shot}','') not in ('wide','host','guest','conversation')
   or coalesce(p_body#>>'{presentation,anchor}','') not in ('left','right')
   or (p_body->'presentation')-array['mode','preset','shot','anchor','focusUserId']<>'{}'::jsonb
   then raise exception 'broadcast_invalid';end if;
 end if;
 update famo_private.broadcasts set stage_layout=p_body->>'layout',
 stage_order=array(select value::uuid from jsonb_array_elements_text(p_body->'order')),
 stage_presentation=coalesce(p_body->'presentation',stage_presentation) where id=b.id;

 elsif p_action in ('stage_delegate','stage_reclaim') then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 if b.host_away or not b.host_connected or b.state<>'live' or b.observed_at<clock_timestamp()-interval '15 seconds' then raise exception 'broadcast_host_disconnected';end if;
 target=case when p_action='stage_reclaim' then null else (p_body->>'userId')::uuid end;
 if target is not null and not exists(select 1 from famo_private.broadcast_members mm join famo_private.broadcast_presence pr using(broadcast_id,user_id) where mm.broadcast_id=b.id and mm.user_id=target and mm.role='guest' and mm.admitted and pr.connected) then raise exception 'broadcast_invalid';end if;
 update famo_private.broadcasts set main_stage_user_id=target where id=b.id;
 else raise exception 'broadcast_invalid';end if;
 insert into famo_private.broadcast_social_audit(broadcast_id,actor_id,target_id,action) values(b.id,p_actor,coalesce(target,r.user_id),p_action);
 return famo_private.broadcast_state(p_actor,b.id);
end$function$;
