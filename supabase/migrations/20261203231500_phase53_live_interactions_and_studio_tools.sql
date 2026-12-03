BEGIN;

-- Phase 5.3: Floating Hearts, Live Gift Goal, Pinned Chat, Live Polls & Q&A,
-- Slow Mode, Chat History Persistence, and Live Broadcast Interactions.

ALTER TABLE famo_private.broadcasts
  ADD COLUMN IF NOT EXISTS like_count bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS slow_mode_seconds integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS chat_history_visible boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS pinned_message_id bigint DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS gift_goal jsonb DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS active_poll jsonb DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS qa_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS featured_qa_id bigint DEFAULT NULL;

DO $$
BEGIN
  ALTER TABLE famo_private.broadcasts DROP CONSTRAINT IF EXISTS broadcasts_slow_mode_seconds_check;
  ALTER TABLE famo_private.broadcasts ADD CONSTRAINT broadcasts_slow_mode_seconds_check
    CHECK (slow_mode_seconds IN (0, 5, 10, 15, 30, 60));
END $$;

CREATE TABLE IF NOT EXISTS famo_private.broadcast_poll_votes (
  broadcast_id uuid NOT NULL REFERENCES famo_private.broadcasts(id) ON DELETE CASCADE,
  poll_id uuid NOT NULL,
  user_id uuid NOT NULL,
  option_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (broadcast_id, poll_id, user_id)
);

CREATE TABLE IF NOT EXISTS famo_private.broadcast_qa_questions (
  id bigserial PRIMARY KEY,
  broadcast_id uuid NOT NULL REFERENCES famo_private.broadcasts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 300),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_broadcast_qa_questions_broadcast_status
  ON famo_private.broadcast_qa_questions (broadcast_id, status, created_at DESC);

DROP TRIGGER IF EXISTS broadcast_poll_votes_signal ON famo_private.broadcast_poll_votes;
CREATE TRIGGER broadcast_poll_votes_signal
  AFTER INSERT OR UPDATE ON famo_private.broadcast_poll_votes
  FOR EACH ROW EXECUTE FUNCTION famo_private.broadcast_signal();

DROP TRIGGER IF EXISTS broadcast_qa_questions_signal ON famo_private.broadcast_qa_questions;
CREATE TRIGGER broadcast_qa_questions_signal
  AFTER INSERT OR UPDATE ON famo_private.broadcast_qa_questions
  FOR EACH ROW EXECUTE FUNCTION famo_private.broadcast_signal();

-- Auto-increment live gift goal progress whenever a gift is sent in the broadcast.
CREATE OR REPLACE FUNCTION famo_private.broadcast_gift_goal_progress()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_coins bigint := 0;
  v_gift_id bigint;
  v_goal jsonb;
  v_target bigint;
  v_next bigint;
BEGIN
  IF NEW.sent_gift_id IS NOT NULL THEN
    SELECT coalesce(sg.coins_spent, sg.cost, 0)::bigint, sg.gift_id
      INTO v_coins, v_gift_id
      FROM public.sent_gifts sg
     WHERE sg.id = NEW.sent_gift_id;
  END IF;

  IF coalesce(v_coins, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT b.gift_goal INTO v_goal
    FROM famo_private.broadcasts b
   WHERE b.id = NEW.broadcast_id
   FOR UPDATE;

  IF v_goal IS NOT NULL AND jsonb_typeof(v_goal) = 'object' THEN
    IF nullif(v_goal->>'gift_id', '') IS NULL OR (v_goal->>'gift_id')::bigint = v_gift_id THEN
      v_target := greatest(1, coalesce((v_goal->>'target_coins')::bigint, 1));
      v_next := coalesce((v_goal->>'current_coins')::bigint, 0) + v_coins;
      UPDATE famo_private.broadcasts
         SET gift_goal = jsonb_set(
               jsonb_set(v_goal, '{current_coins}', to_jsonb(v_next)),
               '{completed_at}',
               CASE
                 WHEN v_next >= v_target AND nullif(v_goal->>'completed_at', '') IS NULL
                   THEN to_jsonb(clock_timestamp())
                 ELSE coalesce(v_goal->'completed_at', 'null'::jsonb)
               END
             )
       WHERE id = NEW.broadcast_id;
    END IF;
  END IF;

  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS broadcast_gift_goal_trigger ON famo_private.broadcast_gift_events;
CREATE TRIGGER broadcast_gift_goal_trigger
  AFTER INSERT ON famo_private.broadcast_gift_events
  FOR EACH ROW EXECUTE FUNCTION famo_private.broadcast_gift_goal_progress();

-- Update broadcast_state to expose pinnedMessage, pollSummary, and qa alongside all Phase 5.2 fields.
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
 'access',case when a=b.host_id then (select coalesce(jsonb_agg(jsonb_build_object('user_id',x.user_id,'name',pr.name)),'[]') from famo_private.broadcast_access x join public.profiles pr on pr.id=x.user_id where x.broadcast_id=b.id and x.revoked_at is null) else '[]'::jsonb end,
 'pinnedMessage',(select jsonb_build_object('id',c.id,'sender_id',c.sender_id,'name',pr.name,'avatar_url',pr.avatar_url,'body',c.body,'created_at',c.created_at) from famo_private.broadcast_chat c join public.profiles pr on pr.id=c.sender_id where c.id=b.pinned_message_id and c.broadcast_id=b.id and c.deleted_at is null),
 'pollSummary',case when b.active_poll is null then null else jsonb_build_object(
   'total',(select count(*) from famo_private.broadcast_poll_votes v where v.broadcast_id=b.id and v.poll_id=(b.active_poll->>'id')::uuid),
   'counts',coalesce((select jsonb_object_agg(option_id,cnt) from (select option_id,count(*)::int as cnt from famo_private.broadcast_poll_votes v where v.broadcast_id=b.id and v.poll_id=(b.active_poll->>'id')::uuid group by option_id) t),'{}'::jsonb),
   'myOption',(select v.option_id from famo_private.broadcast_poll_votes v where v.broadcast_id=b.id and v.poll_id=(b.active_poll->>'id')::uuid and v.user_id=a)
 ) end,
 'qa',jsonb_build_object(
   'enabled',b.qa_enabled,
   'featured',(select jsonb_build_object('id',q.id,'user_id',q.user_id,'name',pr.name,'avatar_url',pr.avatar_url,'body',q.body,'status',q.status,'created_at',q.created_at) from famo_private.broadcast_qa_questions q join public.profiles pr on pr.id=q.user_id where q.id=b.featured_qa_id and q.broadcast_id=b.id and q.status<>'dismissed'),
   'openCount',(select count(*) from famo_private.broadcast_qa_questions q where q.broadcast_id=b.id and q.status='open'),
   'items',coalesce((select jsonb_agg(to_jsonb(x)) from (select q.id,q.user_id,pr.name,pr.avatar_url,q.body,q.status,q.created_at from famo_private.broadcast_qa_questions q join public.profiles pr on pr.id=q.user_id where q.broadcast_id=b.id and q.status<>'dismissed' and famo_private.collaboration_allowed(a,q.user_id) order by (q.id=b.featured_qa_id) desc,(q.status='open') desc,q.created_at desc limit 25)x),'[]'::jsonb)
 ))
 into result from public.profiles p where p.id=b.host_id;
 return result;
end$function$;

-- Update broadcast_music_parity_base_api so chat_read supports chat_history_visible & returns slowModeSeconds.
CREATE OR REPLACE FUNCTION famo_private.broadcast_music_parity_base_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts;m famo_private.broadcast_members;r jsonb;boundary timestamptz;msg_boundary timestamptz;history boolean;item jsonb;output jsonb='[]';old famo_private.broadcast_emoji_events;
begin
 if p_action not in ('chat_read','welcome_save','emoji_send','host_navigation_start','host_navigation_end') then return famo_private.broadcast_parity_base_api(p_actor,p_action,p_body);end if;
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
 perform famo_private.broadcast_parity_base_api(p_actor,'read',p_body);
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid;
 if not famo_private.broadcast_classic_scope(b) then raise exception 'broadcast_disabled';end if;
 select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
 if p_action in ('host_navigation_start','host_navigation_end') then
  if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
  if not coalesce(m.admitted,false) or m.identity is distinct from p_body->>'identity' then raise exception 'broadcast_changed';end if;
  if b.state not in ('live','reconnecting') or b.host_away or m.media_suspended then raise exception 'broadcast_not_started';end if;
  if p_body->>'requestId' is null then raise exception 'broadcast_invalid';end if;
  if p_action='host_navigation_start' and b.host_navigation_until is null then
   update famo_private.broadcasts set host_navigation_until=clock_timestamp()+interval '3 minutes',host_navigation_request=(p_body->>'requestId')::uuid where id=b.id;
   insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,action,details) values(b.channel_id,b.id,p_actor,'navigation_start',jsonb_build_object('transport_state',b.state));
  elsif p_action='host_navigation_end' and b.host_navigation_request=(p_body->>'requestId')::uuid then
   -- Provider observation must confirm the returned Host before removing grace.
   if not b.host_connected or b.state<>'live' then raise exception 'broadcast_media_unavailable';end if;
   update famo_private.broadcasts set host_navigation_until=null,host_navigation_request=null where id=b.id;
   insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,action,details) values(b.channel_id,b.id,p_actor,'navigation_end','{}');
  end if;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='welcome_save' then
  if b.host_id<>p_actor then raise exception 'broadcast_host_required';end if;
  if jsonb_typeof(p_body->'text') is distinct from 'string' or char_length(p_body->>'text')>500 then raise exception 'broadcast_invalid';end if;
  update famo_private.broadcast_channels set welcome_message=p_body->>'text' where id=b.channel_id;
  return jsonb_build_object('welcome',p_body->>'text');
 end if;
 boundary=case when b.host_id=p_actor then b.started_at else m.joined_at end;
 if p_action='emoji_send' then
  if not coalesce(m.admitted,false) or boundary is null then raise exception 'broadcast_join_required';end if;
  if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
  if m.chat_muted then raise exception 'broadcast_chat_muted';end if;
  if p_body->>'requestId' is null or p_body->>'emoji' is null then raise exception 'broadcast_invalid';end if;
  select * into old from famo_private.broadcast_emoji_events where broadcast_id=b.id and user_id=p_actor and request_id=(p_body->>'requestId')::uuid;
  if found then
   if old.emoji<>p_body->>'emoji' then raise exception 'broadcast_invalid';end if;
   return jsonb_build_object('ok',true,'replayed',true);
  end if;
  if exists(select 1 from famo_private.broadcast_emoji_events where broadcast_id=b.id and user_id=p_actor and created_at>clock_timestamp()-(case when b.qa_test and b.stage_presentation->>'mode'='classic' and (select qa_creation_only from famo_private.broadcast_config where singleton) and exists(select 1 from famo_private.broadcast_qa_accounts q where q.user_id=p_actor and q.expires_at>now()) then interval '100 milliseconds' else interval '800 milliseconds' end)) then raise exception 'broadcast_rate_limit';end if;
  insert into famo_private.broadcast_emoji_events(broadcast_id,user_id,request_id,emoji) values(b.id,p_actor,(p_body->>'requestId')::uuid,p_body->>'emoji');
  return jsonb_build_object('ok',true);
 end if;
 history=coalesce((p_body->>'history')::boolean,false);
 if history and not (p_actor=b.host_id or (coalesce(m.admitted,false) and m.joined_at is not null and m.moderator)) then raise exception 'broadcast_host_required';end if;
 msg_boundary=case when coalesce(b.chat_history_visible,true) and coalesce(m.admitted,false) then coalesce(b.started_at,b.created_at) else boundary end;
 r=famo_private.broadcast_parity_base_api(p_actor,p_action,p_body);
 for item in select value from jsonb_array_elements(r->'messages') loop
  if history or (msg_boundary is not null and (item->>'created_at')::timestamptz>=msg_boundary) then
   if not history and item->'reply' is not null and not exists(select 1 from famo_private.broadcast_chat where id=(item->'reply'->>'id')::bigint and created_at>=msg_boundary) then item=item||jsonb_build_object('reply',null);end if;
   output=output||jsonb_build_array(item);
  end if;
 end loop;
 return jsonb_build_object(
   'joinedAt',msg_boundary,
   'slowModeSeconds',coalesce(b.slow_mode_seconds,0),
   'chatHistoryVisible',coalesce(b.chat_history_visible,true),
   'messages',output,
   'welcome',(select welcome_message from famo_private.broadcast_channels where id=b.channel_id),
   'emojiEvents',case when boundary is null then '[]'::jsonb else coalesce((select jsonb_agg(x) from (select e.id,e.emoji,e.created_at from famo_private.broadcast_emoji_events e where e.broadcast_id=b.id and e.created_at>=boundary and e.created_at>clock_timestamp()-interval '5 seconds' and famo_private.collaboration_allowed(p_actor,e.user_id) order by e.id desc limit 20)x),'[]') end
 );
end $function$;

-- Update broadcast_session_api preserving all Phase 5.2 logic + adding Phase 5.3 actions.
CREATE OR REPLACE FUNCTION famo_private.broadcast_session_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  b famo_private.broadcasts;
  m famo_private.broadcast_members;
  t famo_private.broadcast_members;
  r famo_private.broadcast_guest_requests;
  target uuid;
  is_mod boolean;
  seat_no int;
  max_seats int;
  locked_arr smallint[];
  join_mode text;
  turn_secs int;
  guests_on boolean;
  result jsonb;
  msg famo_private.broadcast_chat;
  like_delta int;
  v_slow int;
  v_goal_title text;
  v_goal_target bigint;
  v_goal_cur bigint;
  v_poll_q text;
  v_poll_opts jsonb;
  v_poll_dur int;
  v_opt_val text;
  v_opt_idx int;
  v_poll_id uuid;
  v_qa_row famo_private.broadcast_qa_questions;
  v_qa_action text;
  v_qa_text text;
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
 elsif p_action='like_burst' then
 if p_actor<>b.host_id and not coalesce(m.admitted,false) then raise exception 'broadcast_join_required';end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 like_delta=greatest(1,least(25,coalesce((p_body->>'count')::int,1)));
 update famo_private.broadcasts set like_count=like_count+like_delta where id=b.id;
 return jsonb_build_object('ok',true,'likeCount',b.like_count+like_delta);
 elsif p_action='chat_send' then
 if p_actor<>b.host_id and (not coalesce(m.admitted,false) or m.joined_at is null) then raise exception 'broadcast_join_required';end if;
 if coalesce(m.chat_muted,false) then raise exception 'broadcast_chat_muted';end if;
 select * into msg from famo_private.broadcast_chat where broadcast_id=b.id and sender_id=p_actor and request_id=(p_body->>'requestId')::uuid;
 if found then return jsonb_build_object('messageId',msg.id);end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 if p_actor<>b.host_id and not is_mod and coalesce(b.slow_mode_seconds,0)>0 then
  if exists(select 1 from famo_private.broadcast_chat where broadcast_id=b.id and sender_id=p_actor and created_at>clock_timestamp()-make_interval(secs=>b.slow_mode_seconds)) then
   raise exception 'broadcast_slow_mode';
  end if;
 end if;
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
 if b.pinned_message_id=msg.id then
  update famo_private.broadcasts set pinned_message_id=null where id=b.id;
 end if;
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
 elsif p_action='chat_pin' then
 if p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 if nullif(p_body->>'messageId','') is null then
  update famo_private.broadcasts set pinned_message_id=null where id=b.id;
 else
  select * into msg from famo_private.broadcast_chat where id=(p_body->>'messageId')::bigint and broadcast_id=b.id and deleted_at is null;
  if not found then raise exception 'broadcast_invalid';end if;
  target=msg.sender_id;
  update famo_private.broadcasts set pinned_message_id=msg.id where id=b.id;
 end if;
 elsif p_action='chat_settings' then
 if p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 v_slow=coalesce((p_body->>'slowModeSeconds')::int, b.slow_mode_seconds);
 if v_slow not in (0,5,10,15,30,60) then raise exception 'broadcast_invalid';end if;
 update famo_private.broadcasts
    set slow_mode_seconds=v_slow,
        chat_history_visible=coalesce((p_body->>'chatHistoryVisible')::boolean, b.chat_history_visible)
  where id=b.id;
 elsif p_action='gift_goal_set' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 if coalesce((p_body->>'clear')::boolean,false) then
  update famo_private.broadcasts set gift_goal=null where id=b.id;
 else
  v_goal_title=left(btrim(coalesce(p_body->>'title','')),80);
  v_goal_target=coalesce((p_body->>'targetCoins')::bigint,0);
  if char_length(v_goal_title)<1 or v_goal_target<10 or v_goal_target>10000000 then raise exception 'broadcast_invalid';end if;
  v_goal_cur=case when coalesce((p_body->>'preserveProgress')::boolean,false) and b.gift_goal is not null then coalesce((b.gift_goal->>'current_coins')::bigint,0) else 0 end;
  update famo_private.broadcasts set gift_goal=jsonb_build_object(
   'title',v_goal_title,
   'target_coins',v_goal_target,
   'current_coins',v_goal_cur,
   'gift_id',nullif(p_body->>'giftId','')::bigint,
   'gift_name',nullif(left(btrim(coalesce(p_body->>'giftName','')),60),''),
   'gift_icon',nullif(left(btrim(coalesce(p_body->>'giftIcon','')),400),''),
   'completed_at',case when v_goal_cur>=v_goal_target then to_jsonb(clock_timestamp()) else 'null'::jsonb end,
   'updated_at',clock_timestamp()
  ) where id=b.id;
 end if;
 elsif p_action='poll_create' then
 if p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 v_poll_q=left(btrim(coalesce(p_body->>'question','')),140);
 if char_length(v_poll_q)<2 or jsonb_typeof(p_body->'options')<>'array' then raise exception 'broadcast_invalid';end if;
 v_poll_opts='[]'::jsonb;
 v_opt_idx=0;
 for v_opt_val in select btrim(value) from jsonb_array_elements_text(p_body->'options') loop
  if char_length(v_opt_val)>=1 then
   v_opt_idx=v_opt_idx+1;
   if v_opt_idx>4 then exit;end if;
   v_poll_opts=v_poll_opts||jsonb_build_array(jsonb_build_object('id','o'||v_opt_idx::text,'label',left(v_opt_val,60)));
  end if;
 end loop;
 if jsonb_array_length(v_poll_opts)<2 then raise exception 'broadcast_invalid';end if;
 v_poll_dur=greatest(30,least(600,coalesce((p_body->>'durationSeconds')::int,120)));
 update famo_private.broadcasts set active_poll=jsonb_build_object(
  'id',gen_random_uuid(),
  'question',v_poll_q,
  'options',v_poll_opts,
  'status','open',
  'created_at',clock_timestamp(),
  'closes_at',clock_timestamp()+make_interval(secs=>v_poll_dur)
 ) where id=b.id;
 elsif p_action='poll_vote' then
 if p_actor<>b.host_id and not coalesce(m.admitted,false) then raise exception 'broadcast_join_required';end if;
 if b.active_poll is null or b.active_poll->>'status'<>'open' or (b.active_poll->>'closes_at')::timestamptz<=clock_timestamp() then raise exception 'broadcast_invalid';end if;
 v_poll_id=nullif(p_body->>'pollId','')::uuid;
 v_opt_val=nullif(btrim(coalesce(p_body->>'optionId','')),'');
 if v_poll_id is distinct from (b.active_poll->>'id')::uuid or v_opt_val is null
    or not exists(select 1 from jsonb_array_elements(b.active_poll->'options') x where x->>'id'=v_opt_val) then
  raise exception 'broadcast_invalid';
 end if;
 insert into famo_private.broadcast_poll_votes(broadcast_id,poll_id,user_id,option_id)
  values(b.id,v_poll_id,p_actor,v_opt_val)
  on conflict(broadcast_id,poll_id,user_id) do update set option_id=excluded.option_id,created_at=clock_timestamp();
 elsif p_action='poll_close' then
 if p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 if coalesce((p_body->>'clear')::boolean,false) then
  update famo_private.broadcasts set active_poll=null where id=b.id;
 elsif b.active_poll is not null then
  update famo_private.broadcasts set active_poll=jsonb_set(b.active_poll,'{status}','"closed"'::jsonb) where id=b.id;
 end if;
 elsif p_action='qa_toggle' then
 if p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 update famo_private.broadcasts set qa_enabled=coalesce((p_body->>'enabled')::boolean,false) where id=b.id;
 elsif p_action='qa_ask' then
 if p_actor<>b.host_id and (not coalesce(m.admitted,false) or m.joined_at is null) then raise exception 'broadcast_join_required';end if;
 if coalesce(m.chat_muted,false) then raise exception 'broadcast_chat_muted';end if;
 if not b.qa_enabled then raise exception 'broadcast_invalid';end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 v_qa_text=left(btrim(coalesce(p_body->>'text','')),300);
 if char_length(v_qa_text)<2 then raise exception 'broadcast_invalid';end if;
 if p_actor<>b.host_id and not is_mod and exists(select 1 from famo_private.broadcast_qa_questions where broadcast_id=b.id and user_id=p_actor and created_at>clock_timestamp()-interval '15 seconds') then
  raise exception 'broadcast_rate_limit';
 end if;
 insert into famo_private.broadcast_qa_questions(broadcast_id,user_id,body) values(b.id,p_actor,v_qa_text);
 elsif p_action='qa_manage' then
 if p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 v_qa_action=lower(btrim(coalesce(p_body->>'qaAction','')));
 if v_qa_action='unfeature' then
  update famo_private.broadcasts set featured_qa_id=null where id=b.id;
 else
  select * into v_qa_row from famo_private.broadcast_qa_questions where id=(p_body->>'questionId')::bigint and broadcast_id=b.id for update;
  if not found then raise exception 'broadcast_invalid';end if;
  target=v_qa_row.user_id;
  if v_qa_action='feature' then
   update famo_private.broadcast_qa_questions set status='open' where id=v_qa_row.id and status='dismissed';
   update famo_private.broadcasts set featured_qa_id=v_qa_row.id where id=b.id;
  elsif v_qa_action='answer' then
   update famo_private.broadcast_qa_questions set status='answered' where id=v_qa_row.id;
   if b.featured_qa_id=v_qa_row.id then
    update famo_private.broadcasts set featured_qa_id=null where id=b.id;
   end if;
  elsif v_qa_action='dismiss' then
   update famo_private.broadcast_qa_questions set status='dismissed' where id=v_qa_row.id;
   if b.featured_qa_id=v_qa_row.id then
    update famo_private.broadcasts set featured_qa_id=null where id=b.id;
   end if;
  else raise exception 'broadcast_invalid';end if;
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

COMMIT;
