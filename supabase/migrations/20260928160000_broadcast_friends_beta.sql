-- Classic Friends Beta: independent eligibility; no enrollment, no PK/Music expansion.
create table famo_private.broadcast_beta_accounts(
 actor_id uuid primary key references public.profiles(id),
 enabled boolean not null default false,
 provenance text not null check(length(btrim(provenance)) between 1 and 500),
 approved_by uuid references public.profiles(id),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 revoked_at timestamptz,
 check((enabled and revoked_at is null) or not enabled)
);
alter table famo_private.broadcast_beta_accounts enable row level security;
revoke all on famo_private.broadcast_beta_accounts from public,anon,authenticated,service_role;
create table famo_private.broadcast_beta_audit(
 id bigint generated always as identity primary key,
 actor_id uuid not null, enabled boolean not null, provenance text not null,
 approved_by uuid, recorded_at timestamptz not null default clock_timestamp()
);
alter table famo_private.broadcast_beta_audit enable row level security;
revoke all on famo_private.broadcast_beta_audit from public,anon,authenticated,service_role;
alter table famo_private.broadcasts add column rollout_scope text not null default 'legacy';
update famo_private.broadcasts set rollout_scope='qa' where qa_test;
alter table famo_private.broadcasts add constraint broadcast_rollout_scope_check
 check((rollout_scope='qa' and qa_test) or (rollout_scope in('legacy','friends_beta') and not qa_test));

create function famo_private.broadcast_beta_allowed(a uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from famo_private.broadcast_beta_accounts q join public.profiles p on p.id=q.actor_id
 join auth.users u on u.id=q.actor_id
 where q.actor_id=a and q.enabled and q.revoked_at is null and not coalesce(p.is_blocked,false)
 and u.deleted_at is null and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now()));
$$;
create function famo_private.broadcast_classic_allowed(a uuid) returns boolean language sql stable security definer set search_path='' as $$
 select (famo_private.broadcast_qa_allowed(a) or famo_private.broadcast_beta_allowed(a))
 and exists(select 1 from public.profiles where id=a and not coalesce(is_blocked,false));
$$;
create function famo_private.broadcast_classic_scope(b famo_private.broadcasts) returns boolean language sql immutable set search_path='' as $$
 select b.qa_test or b.rollout_scope='friends_beta';
$$;
revoke all on function famo_private.broadcast_beta_allowed(uuid),famo_private.broadcast_classic_allowed(uuid),famo_private.broadcast_classic_scope(famo_private.broadcasts) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION famo_private.broadcast_allowed(a uuid, b famo_private.broadcasts)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.profiles where id=a and not coalesce(is_blocked,false))
 and (case when b.qa_test then famo_private.broadcast_qa_allowed(a) when b.rollout_scope='friends_beta' then famo_private.broadcast_classic_allowed(a) and famo_private.broadcast_classic_allowed(b.host_id) else true end)
 and famo_private.collaboration_allowed(a,b.host_id) and not famo_private.channel_banned(a,b.channel_id,b.id)
 and not exists(select 1 from famo_private.broadcast_bans where broadcast_id=b.id and user_id=a and revoked_at is null)
 and (a=b.host_id or b.visibility in ('public','unlisted') or exists(select 1 from famo_private.broadcast_access where broadcast_id=b.id and user_id=a and revoked_at is null));
$function$
;

CREATE OR REPLACE FUNCTION famo_private.broadcast_core_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts; m famo_private.broadcast_members; bid uuid; target uuid; cfg famo_private.broadcast_config;
begin
 if p_actor is null or not exists(select 1 from public.profiles where id=p_actor and not coalesce(is_blocked,false)) then raise exception 'broadcast_auth_required';end if;
 perform famo_private.broadcast_expire();
 if p_action='mine' then
  return jsonb_build_object('broadcasts',(select coalesce(jsonb_agg(x order by x.created_at desc),'[]') from
   (select id,title,state,visibility,created_at,started_at,ended_at from famo_private.broadcasts where host_id=p_actor order by created_at desc limit 20)x));
 elsif p_action='discover' then
  return jsonb_build_object('broadcasts',(select coalesce(jsonb_agg(x),'[]') from
   (select d.id,d.title,d.viewer_count,d.started_at,p.name,p.avatar_url from famo_private.broadcasts d join public.profiles p on p.id=d.host_id
    where d.state='live' and d.visibility='public' and famo_private.broadcast_allowed(p_actor,d)
    and d.observed_at>clock_timestamp()-interval '30 seconds' order by d.started_at desc limit 50)x));
 elsif p_action='create' then
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text,908));
  -- Recovery wins over new creation, including duplicate clicks and lost responses.
  select * into b from famo_private.broadcasts where host_id=p_actor and (request_id=(p_body->>'requestId')::uuid or state<>'ended') order by created_at desc limit 1;
  if found then return famo_private.broadcast_state(p_actor,b.id);end if;
  select * into cfg from famo_private.broadcast_config;
  if not cfg.creation_enabled or cfg.worker_seen_at is null or cfg.webhook_seen_at is null
   or cfg.worker_seen_at<clock_timestamp()-interval '60 seconds' then raise exception 'broadcast_disabled';end if;
  if not famo_private.broadcast_classic_allowed(p_actor) then raise exception 'broadcast_beta_unavailable';end if;
  if not exists(select 1 from famo_private.creator_profiles where user_id=p_actor) then raise exception 'broadcast_creator_required';end if;
  if not famo_private.quality_complete(p_actor) then raise exception 'profile_quality_required';end if;
  if (select count(*) from famo_private.broadcasts where host_id=p_actor and created_at>clock_timestamp()-interval '1 hour')>=12 then raise exception 'broadcast_rate_limit';end if;
  if nullif(btrim(p_body->>'title'),'') is null or length(p_body->>'title')>100 or coalesce(p_body->>'visibility','') not in ('public','private','unlisted') or p_body->>'requestId' is null then raise exception 'broadcast_invalid';end if;
  insert into famo_private.broadcasts(host_id,request_id,title,visibility,qa_test,rollout_scope) values(p_actor,(p_body->>'requestId')::uuid,btrim(p_body->>'title'),p_body->>'visibility',famo_private.broadcast_qa_allowed(p_actor),case when famo_private.broadcast_qa_allowed(p_actor) then 'qa' else 'friends_beta' end) returning * into b;
  insert into famo_private.broadcast_members(broadcast_id,user_id,role) values(b.id,p_actor,'host');
  return famo_private.broadcast_state(p_actor,b.id);
 end if;
 bid=(p_body->>'broadcastId')::uuid;
 select * into b from famo_private.broadcasts where id=bid for update;
 if not found or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
 if p_action='read' then return famo_private.broadcast_state(p_actor,b.id);end if;
 if p_action='end' then
  if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
  perform famo_private.broadcast_end(b.id,'host_ended');return famo_private.broadcast_state(p_actor,b.id);
 end if;
 if b.state='ended' then raise exception 'broadcast_ended';end if;
 if p_action='join' then
  if p_actor=b.host_id and not exists(select 1 from famo_private.creator_profiles where user_id=p_actor) then raise exception 'broadcast_creator_required';end if;
  if p_actor<>b.host_id and b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
  if b.state='reconnecting' and b.disconnect_deadline<=clock_timestamp() and not coalesce(b.host_navigation_until>clock_timestamp(),false) then raise exception 'broadcast_ended';end if;
  insert into famo_private.broadcast_members(broadcast_id,user_id,role) values(b.id,p_actor,case when p_actor=b.host_id then 'host' else 'viewer' end)
  on conflict(broadcast_id,user_id) do update set admitted=true;
  select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
  if m.role='guest' then raise exception 'broadcast_guest_unavailable';end if;
  update famo_private.broadcast_members set issued_at=clock_timestamp() where broadcast_id=b.id and user_id=p_actor;
 elsif p_action='start' then
  if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
  update famo_private.broadcasts set start_requested_at=coalesce(start_requested_at,clock_timestamp()) where id=b.id;
 elsif p_action in ('allow','revoke') then
  if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
  target=(p_body->>'userId')::uuid;
  if target=b.host_id or not famo_private.collaboration_allowed(p_actor,target) then raise exception 'broadcast_unavailable';end if;
  if p_action='allow' then
   insert into famo_private.broadcast_access(broadcast_id,user_id) values(b.id,target) on conflict(broadcast_id,user_id) do update set revoked_at=null,granted_at=clock_timestamp();
  else
   update famo_private.broadcast_access set revoked_at=clock_timestamp() where broadcast_id=b.id and user_id=target;
   select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=target;
   if found then
    insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(b.id,'remove',jsonb_build_array(m.identity));
    update famo_private.broadcast_members set admitted=false,identity=gen_random_uuid()::text where broadcast_id=b.id and user_id=target;
   end if;
  end if;
 elsif p_action='leave' then
  -- Host navigation is NOT End. Trusted media absence begins grace, never client claims.
  if p_actor<>b.host_id then
   select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
   if found and m.admitted then
    insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(b.id,'remove',jsonb_build_array(m.identity));
    update famo_private.broadcast_members set admitted=false,identity=gen_random_uuid()::text where broadcast_id=b.id and user_id=p_actor;
   end if;
  end if;
 else raise exception 'broadcast_invalid';end if;
 return famo_private.broadcast_state(p_actor,b.id);
end$function$
;

CREATE OR REPLACE FUNCTION famo_private.broadcast_session_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts;m famo_private.broadcast_members;t famo_private.broadcast_members;r famo_private.broadcast_guest_requests;target uuid;is_mod boolean;seat_no int;result jsonb;msg famo_private.broadcast_chat;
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
 update famo_private.broadcast_members set joined_at=null,moderator=false,role='viewer',seat=null,mic_blocked=false where broadcast_id=b.id and user_id=target;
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
 if m.role='guest' then perform famo_private.broadcast_change_media(b.id,p_actor,'viewer',null);end if;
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
 update famo_private.broadcast_members set admitted=false,joined_at=null,moderator=false where broadcast_id=b.id and user_id=target;
 update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=target and status='pending';
 end if;
 elsif p_action='guest_request' then
 if not coalesce(m.admitted,false) or m.joined_at is null or m.role<>'viewer' then raise exception 'broadcast_join_required';end if;
 update famo_private.broadcast_guest_requests set status='expired',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=p_actor and status='pending' and expires_at<=clock_timestamp();
 if (select count(*) from famo_private.broadcast_guest_requests where broadcast_id=b.id and user_id=p_actor and created_at>clock_timestamp()-interval '1 minute')>=3 then raise exception 'broadcast_rate_limit';end if;
 insert into famo_private.broadcast_guest_requests(broadcast_id,user_id,kind) values(b.id,p_actor,'request') on conflict(broadcast_id,user_id) where status='pending' do nothing;
 elsif p_action='guest_invite' then
 if p_actor<>b.host_id and not coalesce(is_mod,false) then raise exception 'broadcast_host_required';end if;
 if not coalesce((select (settings->>'guests_enabled')::boolean from famo_private.broadcast_channels where id=b.channel_id),true) then raise exception 'broadcast_guest_unavailable';end if;
 if (select count(*) from famo_private.broadcast_members where broadcast_id=b.id and admitted and role='guest' and seat is not null)>=4 then raise exception 'broadcast_full';end if;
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
 if not ((r.kind='invite' and r.user_id=p_actor and p_action in ('guest_accept','guest_decline')) or (r.kind='request' and (p_actor=b.host_id or is_mod) and p_action in ('guest_accept','guest_decline')) or (p_action='guest_cancel' and p_actor in (b.host_id,r.user_id))) then raise exception 'broadcast_host_required';end if;
 if r.status<>'pending' or r.expires_at<=clock_timestamp() then raise exception 'broadcast_invitation_changed';end if;
 if p_action='guest_accept' then
 if r.kind='request' and not exists(select 1 from famo_private.broadcast_members mm join famo_private.broadcast_presence pp using(broadcast_id,user_id) where mm.broadcast_id=b.id and mm.user_id=r.user_id and mm.admitted and mm.joined_at is not null and mm.role='viewer' and pp.connected and pp.last_seen_at>clock_timestamp()-interval '30 seconds') then raise exception 'broadcast_invitation_changed';end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 if not famo_private.broadcast_allowed(r.user_id,b) then raise exception 'broadcast_unavailable';end if;
 select n into seat_no from generate_series(1,4)n where not exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and seat=n and admitted) order by n limit 1;
 if seat_no is null then raise exception 'broadcast_full';end if;
 insert into famo_private.broadcast_members(broadcast_id,user_id,role,joined_at) values(b.id,r.user_id,'viewer',clock_timestamp()) on conflict(broadcast_id,user_id) do update set admitted=true,joined_at=coalesce(broadcast_members.joined_at,clock_timestamp());
 perform famo_private.broadcast_change_media(b.id,r.user_id,'guest',seat_no);
 end if;
 update famo_private.broadcast_guest_requests set status=case p_action when 'guest_accept' then 'accepted' when 'guest_decline' then 'declined' else 'cancelled' end,answered_at=clock_timestamp() where id=r.id;
 elsif p_action in ('guest_leave','guest_remove','guest_mute','guest_allow_mic') then
 target=case when p_action='guest_leave' then p_actor else (p_body->>'userId')::uuid end;
 if p_action<>'guest_leave' and p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 select * into t from famo_private.broadcast_members where broadcast_id=b.id and user_id=target;
 if t.role is distinct from 'guest' then raise exception 'broadcast_invalid';end if;
 if p_action<>'guest_leave' and p_actor<>b.host_id and t.moderator then raise exception 'broadcast_host_required';end if;
 -- Allow restores permission only. Media capture is always an explicit user action.
 if p_action in ('guest_mute','guest_allow_mic') and t.mic_blocked=(p_action='guest_mute') then return famo_private.broadcast_state(p_actor,b.id);end if;
 perform famo_private.broadcast_change_media(b.id,target,case when p_action in ('guest_mute','guest_allow_mic') then 'guest' else 'viewer' end,case when p_action in ('guest_mute','guest_allow_mic') then t.seat else null end,p_action='guest_mute');
 
 elsif p_action='stage_layout' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 if b.host_away or not b.host_connected or b.state<>'live' or b.observed_at<clock_timestamp()-interval '15 seconds' then raise exception 'broadcast_host_disconnected';end if;
 if coalesce(p_body->>'layout','') not in ('solo','duo','split','overlay','trio','grid')
  or jsonb_typeof(coalesce(p_body->'order','null'))<>'array' then raise exception 'broadcast_invalid';end if;
 if jsonb_array_length(p_body->'order')>5 then raise exception 'broadcast_invalid';end if;
 if (select count(*)<>count(distinct value) from jsonb_array_elements_text(p_body->'order'))
  or exists(select 1 from jsonb_array_elements_text(p_body->'order') x where not exists(
   select 1 from famo_private.broadcast_members mm where mm.broadcast_id=b.id and mm.user_id=x.value::uuid and mm.admitted and mm.role in ('host','guest'))) then raise exception 'broadcast_invalid';end if;
 
 if p_body ? 'presentation' then
  if jsonb_typeof(p_body->'presentation')<>'object'
   or coalesce(p_body#>>'{presentation,mode}','') not in ('classic','podcast')
   or coalesce(p_body#>>'{presentation,preset}','') not in ('modern','minimal','night')
   or coalesce(p_body#>>'{presentation,shot}','') not in ('wide','host','guest','conversation')
   or coalesce(p_body#>>'{presentation,anchor}','') not in ('left','right')
   or (p_body->'presentation')-array['mode','preset','shot','anchor']<>'{}'::jsonb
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
end$function$
;

CREATE OR REPLACE FUNCTION famo_private.broadcast_setup_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c famo_private.broadcast_channels;b famo_private.broadcasts;result jsonb;mods uuid[];u uuid;previous_id uuid;
begin
 if p_action in ('setup_read','setup_save') then
  if not famo_private.broadcast_classic_allowed(p_actor) or not exists(select 1 from public.profiles where id=p_actor and not coalesce(is_blocked,false)) then raise exception 'broadcast_unavailable';end if;
  if p_action='setup_save' then
   if not famo_private.quality_complete(p_actor) then raise exception 'profile_quality_required';end if;
   if nullif(btrim(p_body->>'title'),'') is null or length(p_body->>'title')>100 or length(coalesce(p_body->>'category',''))>60
    or coalesce(p_body->>'visibility','') not in ('public','private','unlisted') or coalesce(p_body->>'cameraFacing','user') not in ('user','environment')
    or jsonb_typeof(coalesce(p_body->'moderatorIds','[]'))<>'array' or jsonb_array_length(coalesce(p_body->'moderatorIds','[]'))>20 then raise exception 'broadcast_invalid';end if;
   select coalesce(array_agg(distinct value::uuid),'{}') into mods from jsonb_array_elements_text(coalesce(p_body->'moderatorIds','[]'));
   foreach u in array mods loop
    if u=p_actor or not famo_private.broadcast_classic_allowed(u) or not famo_private.collaboration_allowed(p_actor,u) then raise exception 'broadcast_unavailable';end if;
   end loop;
   perform pg_advisory_xact_lock(hashtextextended(p_actor::text,908));
   insert into famo_private.broadcast_channels(owner_id,title,category,visibility,camera_facing,moderator_ids)
   values(p_actor,btrim(p_body->>'title'),btrim(coalesce(p_body->>'category','')),p_body->>'visibility',coalesce(p_body->>'cameraFacing','user'),mods)
   on conflict(owner_id) do update set title=excluded.title,category=excluded.category,visibility=excluded.visibility,camera_facing=excluded.camera_facing,moderator_ids=excluded.moderator_ids,updated_at=clock_timestamp();
  end if;
  select * into c from famo_private.broadcast_channels where owner_id=p_actor;
  return jsonb_build_object('setup',case when c.id is null then null else to_jsonb(c)||jsonb_build_object('moderators',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'avatar_url',p.avatar_url)),'[]') from public.profiles p where p.id=any(c.moderator_ids) and famo_private.collaboration_allowed(p_actor,p.id))) end);
 end if;
 if p_action='create' then
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text,908));
  select id into previous_id from famo_private.broadcasts where host_id=p_actor and (request_id=(p_body->>'requestId')::uuid or state<>'ended') order by created_at desc limit 1;
  result=famo_private.broadcast_session_api(p_actor,p_action,p_body);
  if previous_id is null then
   select * into c from famo_private.broadcast_channels where owner_id=p_actor;
   if c.id is not null then
    update famo_private.broadcasts set channel_id=c.id where id=(result#>>'{broadcast,id}')::uuid and host_id=p_actor and state='preparing';
    insert into famo_private.broadcast_moderator_defaults(broadcast_id,user_id)
    select (result#>>'{broadcast,id}')::uuid,default_mod.user_id from unnest(c.moderator_ids) as default_mod(user_id) where famo_private.broadcast_classic_allowed(default_mod.user_id) and famo_private.collaboration_allowed(p_actor,default_mod.user_id);
   end if;
  end if;
  return famo_private.broadcast_state(p_actor,(result#>>'{broadcast,id}')::uuid);
 end if;
 result=famo_private.broadcast_session_api(p_actor,p_action,p_body);
 if p_action='join_audience' then
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
  -- Defaults do not admit users, bypass Private access, or grant media rights.
  -- Apply once per session only, so a Host removal cannot be undone by reconnect.
  if famo_private.broadcast_classic_scope(b) and b.state<>'ended' and famo_private.broadcast_allowed(p_actor,b)
   and exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor and admitted and joined_at is not null)
   and exists(select 1 from famo_private.broadcast_moderator_defaults where broadcast_id=b.id and user_id=p_actor and applied_at is null) then
   update famo_private.broadcast_moderator_defaults set applied_at=clock_timestamp() where broadcast_id=b.id and user_id=p_actor;
   update famo_private.broadcast_members set moderator=true where broadcast_id=b.id and user_id=p_actor;
   insert into famo_private.broadcast_social_audit(broadcast_id,actor_id,target_id,action) values(b.id,b.host_id,p_actor,'saved_moderator_applied');
   result=famo_private.broadcast_state(p_actor,b.id);
  end if;
 end if;
 return result;
end$function$
;

CREATE OR REPLACE FUNCTION famo_private.channel_allowed(a uuid, c famo_private.broadcast_channels)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select famo_private.broadcast_classic_allowed(a) and famo_private.broadcast_classic_allowed(c.owner_id)
 and famo_private.collaboration_allowed(a,c.owner_id) and not famo_private.channel_banned(a,c.id,(select id from famo_private.broadcasts where channel_id=c.id and state<>'ended' limit 1))
 and (a=c.owner_id or c.visibility in ('public','unlisted') or exists(
 select 1 from famo_private.broadcasts b where b.channel_id=c.id and b.state<>'ended' and famo_private.broadcast_allowed(a,b)));
$function$
;

CREATE OR REPLACE FUNCTION famo_private.broadcast_channel_base_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c famo_private.broadcast_channels;b famo_private.broadcasts;result jsonb;target uuid;enabled boolean;
begin
 if p_action in ('live_resolve','live_summary') then
  select * into c from famo_private.broadcast_channels where id=(p_body->>'broadcastId')::uuid;
  if c.id is not null then
   if not famo_private.channel_allowed(p_actor,c) then raise exception 'broadcast_unavailable';end if;
   return famo_private.broadcast_api(p_actor,'channel_read',jsonb_build_object('channelId',c.id));
  end if;
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid;
  if not found or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
  select * into c from famo_private.broadcast_channels where id=b.channel_id;
  if c.id is not null and famo_private.channel_allowed(p_actor,c) then return famo_private.broadcast_api(p_actor,'channel_read',jsonb_build_object('channelId',c.id));end if;
  return jsonb_build_object('legacy',true,'broadcastId',b.id,'title',b.title,'state',b.state,'host',(select jsonb_build_object('id',id,'name',name,'avatar_url',avatar_url) from public.profiles where id=b.host_id));
 end if;
 if p_action in ('channel_read','channel_favorite','channel_moderator') then
  select * into c from famo_private.broadcast_channels where id=(p_body->>'channelId')::uuid;
  if not found or not famo_private.channel_allowed(p_actor,c) then raise exception 'broadcast_unavailable';end if;
  if p_action='channel_favorite' then
   if coalesce((p_body->>'enabled')::boolean,false) then insert into famo_private.broadcast_channel_favorites(channel_id,user_id) values(c.id,p_actor) on conflict do nothing;
   else delete from famo_private.broadcast_channel_favorites where channel_id=c.id and user_id=p_actor;end if;
  elsif p_action='channel_moderator' then
   if p_actor<>c.owner_id then raise exception 'broadcast_host_required';end if;
   perform pg_advisory_xact_lock(hashtextextended(p_actor::text,908));
   select * into c from famo_private.broadcast_channels where id=c.id for update;
   target=(p_body->>'userId')::uuid;enabled=coalesce((p_body->>'enabled')::boolean,false);
   if target=c.owner_id or not famo_private.broadcast_classic_allowed(target) or not famo_private.collaboration_allowed(c.owner_id,target) then raise exception 'broadcast_unavailable';end if;
   update famo_private.broadcast_channels set moderator_ids=case when enabled then array(select distinct unnest(c.moderator_ids||target)) else array_remove(c.moderator_ids,target) end,updated_at=clock_timestamp() where id=c.id returning * into c;
   -- Permanent removal revokes current moderation too, without changing media role.
   if not enabled then
    for b in select * from famo_private.broadcasts where channel_id=c.id and state<>'ended' for update loop
     update famo_private.broadcast_members set moderator=false where broadcast_id=b.id and user_id=target;
     update famo_private.broadcast_moderator_defaults set applied_at=clock_timestamp() where broadcast_id=b.id and user_id=target;
     insert into famo_private.broadcast_social_audit(broadcast_id,actor_id,target_id,action) values(b.id,p_actor,target,'channel_moderator_removed');
    end loop;
   end if;
  end if;
  select * into b from famo_private.broadcasts where channel_id=c.id and state<>'ended' order by created_at desc limit 1;
  return jsonb_build_object('channel',jsonb_build_object('id',c.id,'owner_id',c.owner_id,'title',c.title,'category',c.category,'visibility',c.visibility,
   'host',(select jsonb_build_object('id',p.id,'name',p.name,'avatar_url',p.avatar_url,'profile_id',p.profile_id) from public.profiles p where p.id=c.owner_id),
   'favorite',exists(select 1 from famo_private.broadcast_channel_favorites where channel_id=c.id and user_id=p_actor),
   'moderatorIds',case when p_actor=c.owner_id then to_jsonb(c.moderator_ids) else null end,
   'session',case when b.id is not null and famo_private.broadcast_allowed(p_actor,b) and (b.state in ('live','reconnecting') or p_actor=c.owner_id) then jsonb_build_object('id',b.id,'state',b.state) else null end));
 end if;
 if p_action='moderator_set' and coalesce((p_body->>'permanent')::boolean,false) then perform pg_advisory_xact_lock(hashtextextended(p_actor::text,908));end if;
 result=famo_private.broadcast_setup_api(p_actor,p_action,p_body);
 if p_action='moderator_set' and coalesce((p_body->>'permanent')::boolean,false) then
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid;
  if b.host_id<>p_actor or b.channel_id is null then raise exception 'broadcast_host_required';end if;
  perform famo_private.broadcast_api(p_actor,'channel_moderator',jsonb_build_object('channelId',b.channel_id,'userId',p_body->>'userId','enabled',p_body->'enabled'));
  result=famo_private.broadcast_state(p_actor,b.id);
 end if;
 if p_action='discover' then
  return jsonb_build_object('broadcasts',(select coalesce(jsonb_agg(x.item||jsonb_build_object('channel_id',discovered.channel_id)),'[]') from jsonb_array_elements(result->'broadcasts') x(item) join famo_private.broadcasts discovered on discovered.id=(x.item->>'id')::uuid));
 end if;
 return result;
end$function$
;

CREATE OR REPLACE FUNCTION famo_private.broadcast_community_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c famo_private.broadcast_channels;b famo_private.broadcasts;m famo_private.broadcast_members;t famo_private.broadcast_members;
 result jsonb;target uuid;is_owner boolean;is_mod boolean;expiry timestamptz;duration int;banid uuid;entry record;old_identity text;
begin
 if p_actor is null then raise exception 'broadcast_unavailable';end if;
 if not famo_private.broadcast_classic_allowed(p_actor) then
  if p_action in ('channel_collections','channel_follow','channel_bans','channel_ban','channel_unban','host_away','host_return','guest_suspend','guest_resume') then raise exception 'broadcast_unavailable';end if;
  return famo_private.broadcast_channel_base_api(p_actor,p_action,p_body);
 end if;
 perform famo_private.broadcast_expire();
 if p_action='audience_ban' then
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid;
  if b.channel_id is not null then
   perform famo_private.broadcast_api(p_actor,'channel_ban',p_body||jsonb_build_object('channelId',b.channel_id,'scope','session'));
   return famo_private.broadcast_state(p_actor,b.id);
  end if;
 end if;
 if p_action='channel_collections' then
  return jsonb_build_object('channels',(select coalesce(jsonb_agg(famo_private.broadcast_api(p_actor,'channel_read',jsonb_build_object('channelId',ch.id))->'channel'),'[]')
  from famo_private.broadcast_channels ch where famo_private.channel_allowed(p_actor,ch) and
  (exists(select 1 from famo_private.broadcast_channel_follows where channel_id=ch.id and user_id=p_actor) or exists(select 1 from famo_private.broadcast_channel_favorites where channel_id=ch.id and user_id=p_actor))));
 end if;
 if p_action in ('host_away','host_return','guest_suspend','guest_resume') then
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
  if not found or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
  if b.state='ended' then raise exception 'broadcast_ended';end if;
  select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
  if not coalesce(m.admitted,false) or p_body->>'identity' is distinct from m.identity then raise exception 'broadcast_changed';end if;
  if p_action in ('guest_suspend','guest_resume') then
   
   if m.role<>'guest' or m.joined_at is null then raise exception 'broadcast_guest_required';end if;
   if m.media_suspended=(p_action='guest_suspend') then return famo_private.broadcast_state(p_actor,b.id);end if;
   insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(b.id,'remove',jsonb_build_array(m.identity));
   update famo_private.broadcast_members set media_suspended=(p_action='guest_suspend'),identity=gen_random_uuid()::text
    where broadcast_id=b.id and user_id=p_actor;
   update famo_private.broadcasts set lease_id=null,lease_until=null where id=b.id;
   insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,action,details)
    values(b.channel_id,b.id,p_actor,p_action,jsonb_build_object('identity_rotated',true,'seat_preserved',true));
 
   return famo_private.broadcast_state(p_actor,b.id);
  end if;
  if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
  if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
  if b.host_away=(p_action='host_away') then return famo_private.broadcast_state(p_actor,b.id);end if;
  old_identity=m.identity;
  insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(b.id,'remove',jsonb_build_array(old_identity));
  update famo_private.broadcast_members set media_suspended=(p_action='host_away'),identity=gen_random_uuid()::text where broadcast_id=b.id and user_id=p_actor;
  if p_action='host_away' then
   update famo_private.broadcasts set host_away=true,away_started_at=clock_timestamp(),away_deadline=clock_timestamp()+make_interval(secs=>cfg.away_max_seconds),away_returned_at=null,
    state='live',disconnect_deadline=null,host_connected=false,lease_id=null,lease_until=null from famo_private.broadcast_config cfg where id=b.id;
  else
   update famo_private.broadcasts set host_away=true,away_returned_at=clock_timestamp(),state='live',disconnect_deadline=null,lease_id=null,lease_until=null where id=b.id;
  end if;
  insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,action,details) values(b.channel_id,b.id,p_actor,p_action,jsonb_build_object('identity_rotated',true));
  return famo_private.broadcast_state(p_actor,b.id);
 end if;
 if p_action in ('channel_follow','channel_bans','channel_ban','channel_unban') then
  select * into c from famo_private.broadcast_channels where id=(p_body->>'channelId')::uuid;
  if not found or not famo_private.channel_allowed(p_actor,c) then raise exception 'broadcast_unavailable';end if;
  if p_action='channel_follow' then
   if coalesce((p_body->>'enabled')::boolean,false) then insert into famo_private.broadcast_channel_follows(channel_id,user_id) values(c.id,p_actor) on conflict do nothing;
   else delete from famo_private.broadcast_channel_follows where channel_id=c.id and user_id=p_actor;end if;
   return famo_private.broadcast_api(p_actor,'channel_read',p_body);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(c.owner_id::text,908));
  select * into b from famo_private.broadcasts where channel_id=c.id and state<>'ended' for update;
  is_owner=p_actor=c.owner_id;
  is_mod=not is_owner and b.id is not null and (p_body->>'broadcastId')::uuid=b.id and famo_private.broadcast_allowed(p_actor,b)
   and exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor and admitted and moderator and joined_at is not null);
  if not is_owner and not coalesce(is_mod,false) then raise exception 'broadcast_host_required';end if;
  if p_action='channel_bans' then
   return jsonb_build_object('presets',(select to_jsonb(ban_duration_presets) from famo_private.broadcast_config),'bans',(select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') from
    (select cb.*,p.name,p.avatar_url,actor.name banned_by,case when cb.revoked_at is not null then 'revoked' when cb.expires_at<=now() or cb.session_id is not null and exists(select 1 from famo_private.broadcasts where id=cb.session_id and state='ended') then 'expired' else 'active' end status
     from famo_private.broadcast_channel_bans cb join public.profiles p on p.id=cb.user_id join public.profiles actor on actor.id=cb.actor_id where cb.channel_id=c.id order by cb.created_at desc limit 200)x));
  end if;
  if p_action='channel_unban' then
   select * into entry from famo_private.broadcast_channel_bans where id=(p_body->>'banId')::uuid and channel_id=c.id for update;
   if not found then raise exception 'broadcast_invalid';end if;target=entry.user_id;
  else target=(p_body->>'userId')::uuid;end if;
  if target is null or target=c.owner_id or target=p_actor or not exists(select 1 from public.profiles where id=target) then raise exception 'broadcast_invalid';end if;
  if not is_owner and (target=any(c.moderator_ids) or exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and user_id=target and moderator)) then raise exception 'broadcast_host_required';end if;
  if p_action='channel_unban' then
   if entry.revoked_at is null then
    update famo_private.broadcast_channel_bans set revoked_at=clock_timestamp(),revoked_by=p_actor where id=entry.id;
    update famo_private.broadcast_bans set revoked_at=clock_timestamp() where broadcast_id=entry.session_id and user_id=target and revoked_at is null;
    insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,target_id,action,details) values(c.id,b.id,p_actor,target,'unban',jsonb_build_object('banId',entry.id));
   end if;
  else
   if length(coalesce(p_body->>'reason',''))>300 then raise exception 'broadcast_invalid';end if;
   if p_body->>'scope' not in ('session','timed','permanent') or p_body->>'scope' is null then raise exception 'broadcast_invalid';end if;
   if p_body->>'scope'='session' and b.id is null then raise exception 'broadcast_ended';end if;
   if p_body->>'scope'='timed' then
    duration=(p_body->>'durationSeconds')::int;
    if duration is null or not duration=any((select ban_duration_presets from famo_private.broadcast_config)::integer[]) then raise exception 'broadcast_invalid';end if;
    expiry=clock_timestamp()+make_interval(secs=>duration);
   end if;
   update famo_private.broadcast_channel_bans set revoked_at=clock_timestamp(),revoked_by=p_actor where channel_id=c.id and user_id=target and revoked_at is null;
   insert into famo_private.broadcast_channel_bans(channel_id,user_id,session_id,actor_id,expires_at,reason)
    values(c.id,target,case when p_body->>'scope'='session' then b.id end,p_actor,expiry,coalesce(p_body->>'reason','')) returning id into banid;
   if b.id is not null then
    select * into t from famo_private.broadcast_members where broadcast_id=b.id and user_id=target;
    if t.user_id is not null then
     insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(b.id,'remove',jsonb_build_array(t.identity));
     update famo_private.broadcast_members set admitted=false,joined_at=null,moderator=false,role='viewer',seat=null,identity=gen_random_uuid()::text where broadcast_id=b.id and user_id=target;
     update famo_private.broadcast_presence set connected=false where broadcast_id=b.id and user_id=target;
     update famo_private.broadcasts set main_stage_user_id=case when main_stage_user_id=target then null else main_stage_user_id end,lease_id=null,lease_until=null where id=b.id;
     update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=target and status='pending';
    end if;
   end if;
   insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,target_id,action,details) values(c.id,b.id,p_actor,target,'ban',jsonb_build_object('banId',banid,'scope',p_body->>'scope','expires',expiry,'reason',p_body->>'reason'));
  end if;
  return jsonb_build_object('moderationSaved',true);
 end if;
 result=famo_private.broadcast_channel_base_api(p_actor,p_action,p_body);
 if result ? 'channel' then
  result=jsonb_set(result,'{channel}',(result->'channel')||jsonb_build_object('following',exists(select 1 from famo_private.broadcast_channel_follows where channel_id=(result#>>'{channel,id}')::uuid and user_id=p_actor)));
 end if;
 return result;
end$function$
;

CREATE OR REPLACE FUNCTION famo_private.broadcast_interaction_base_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts;c famo_private.broadcast_channels;m famo_private.broadcast_members;
 batch famo_private.live_invitation_batches;rid uuid;seat_no int;lim int;cooldown int;eligible uuid[];total int;delivery bigint;sent int:=0;target uuid;
begin
 if p_action not in ('invite_group_preview','invite_group_send','live_notifications','channel_moderators','moderator_guest_join') then
  return famo_private.broadcast_community_api(p_actor,p_action,p_body);
 end if;
 if p_actor is null or not famo_private.broadcast_classic_allowed(p_actor) or not exists(select 1 from public.profiles where id=p_actor and not coalesce(is_blocked,false)) then raise exception 'broadcast_unavailable';end if;
 if p_action='live_notifications' then
  return jsonb_build_object('items',(select coalesce(jsonb_agg(x),'[]') from (
   select d.id,nc.id channel_id,d.broadcast_id,d.created_at,s.name sender_name,h.name host_name,
   s.id=h.id sender_is_host,nc.title channel_title,nb.title live_title,h.avatar_url, nb.cover_url,
   case when nb.state='ended' then 'ended' else nb.state end state
   from famo_private.live_invitation_deliveries d join famo_private.broadcasts nb on nb.id=d.broadcast_id
   join famo_private.broadcast_channels nc on nc.id=d.channel_id join public.profiles s on s.id=d.sender_id join public.profiles h on h.id=nb.host_id
   where d.recipient_id=p_actor and famo_private.connections_allowed(p_actor,d.sender_id)
    and famo_private.channel_allowed(p_actor,nc) and famo_private.broadcast_allowed(p_actor,nb)
   order by d.created_at desc limit 30
  )x));
 end if;
 if p_action='channel_moderators' then
  select * into c from famo_private.broadcast_channels where id=(p_body->>'channelId')::uuid;
  if c.owner_id is distinct from p_actor then raise exception 'broadcast_host_required';end if;
  return jsonb_build_object('moderators',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'avatar_url',p.avatar_url,'profile_id',p.profile_id,
   'present',exists(select 1 from famo_private.broadcast_presence pr join famo_private.broadcasts bb on bb.id=pr.broadcast_id where bb.channel_id=c.id and bb.state<>'ended' and pr.user_id=p.id and pr.connected and pr.last_seen_at>clock_timestamp()-interval '30 seconds'))),'[]') from public.profiles p where p.id=any(c.moderator_ids)));
 end if;
 if p_action='invite_group_send' then
  select * into batch from famo_private.live_invitation_batches where id=(p_body->>'requestId')::uuid and sender_id=p_actor;
  if batch.id is null then raise exception 'broadcast_invitation_changed';end if;
  target=batch.broadcast_id;
 else target=(p_body->>'broadcastId')::uuid;end if;
 -- Same lifecycle lock order as all existing Stage operations.
 select * into b from famo_private.broadcasts where id=target for update;
 if b.id is null or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
 select * into c from famo_private.broadcast_channels where id=b.channel_id;
 if p_action='moderator_guest_join' then
  if b.state not in ('live','reconnecting') or not coalesce((c.settings->>'guests_enabled')::boolean,true) then raise exception 'broadcast_not_started';end if;
  select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
  if not(p_actor=any(c.moderator_ids)) or not coalesce(m.moderator and m.admitted and m.joined_at is not null,false) then raise exception 'broadcast_host_required';end if;
  if m.role='guest' then return famo_private.broadcast_state(p_actor,b.id);end if;
  if not exists(select 1 from famo_private.broadcast_presence where broadcast_id=b.id and user_id=p_actor and connected and last_seen_at>clock_timestamp()-interval '30 seconds') then raise exception 'broadcast_join_required';end if;
  select n into seat_no from generate_series(1,4)n where not exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and admitted and seat=n) order by n limit 1;
  if seat_no is null then raise exception 'broadcast_full';end if;
  perform famo_private.broadcast_change_media(b.id,p_actor,'guest',seat_no,m.mic_blocked);
  update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=p_actor and status='pending';
  insert into famo_private.broadcast_social_audit(broadcast_id,actor_id,target_id,action) values(b.id,p_actor,p_actor,'moderator_guest_join');
  return famo_private.broadcast_state(p_actor,b.id);
 end if;
 perform pg_advisory_xact_lock(hashtextextended('live-invites:'||p_actor::text,0));
 select invitation_batch_limit,invitation_cooldown_seconds into lim,cooldown from famo_private.broadcast_config;
 if p_action='invite_group_preview' then
  if p_body->>'audience' not in ('friends','followers') or p_body->>'audience' is null or p_body->>'requestId' is null then raise exception 'broadcast_invalid';end if;
  select * into batch from famo_private.live_invitation_batches where id=(p_body->>'requestId')::uuid;
  if batch.id is not null then
   if batch.sender_id<>p_actor or batch.broadcast_id<>b.id or batch.audience<>p_body->>'audience' then raise exception 'broadcast_invalid';end if;
   return jsonb_build_object('requestId',batch.id,'eligible',cardinality(batch.recipients),'unavailable',batch.unavailable);
  end if;
  if b.state not in ('live','reconnecting') or c.id is null then raise exception 'broadcast_not_started';end if;
  if exists(select 1 from famo_private.live_invitation_batches where sender_id=p_actor and created_at>clock_timestamp()-interval '5 seconds') then raise exception 'broadcast_rate_limit';end if;
  select count(*),coalesce(array_agg(f.follower_id) filter(where famo_private.live_invitation_eligible(p_actor,f.follower_id,b) and not exists(select 1 from famo_private.live_invitation_deliveries where broadcast_id=b.id and recipient_id=f.follower_id)),'{}') into total,eligible
  from public.user_follows f where f.following_id=p_actor and (p_body->>'audience'='followers' or famo_private.connections_mutual(p_actor,f.follower_id));
  if cardinality(eligible)>lim then raise exception 'broadcast_invitation_batch_limit';end if;
  insert into famo_private.live_invitation_batches(id,sender_id,broadcast_id,audience,recipients,unavailable) values((p_body->>'requestId')::uuid,p_actor,b.id,p_body->>'audience',eligible,total-cardinality(eligible)) returning * into batch;
  return jsonb_build_object('requestId',batch.id,'eligible',cardinality(eligible),'unavailable',batch.unavailable);
 end if;
 select * into batch from famo_private.live_invitation_batches where id=batch.id for update;
 if batch.sent_at is not null then return jsonb_build_object('delivered',batch.delivered,'replayed',true);end if;
 if b.state not in ('live','reconnecting') or batch.created_at<clock_timestamp()-interval '5 minutes' then raise exception 'broadcast_invitation_changed';end if;
 if exists(select 1 from famo_private.live_invitation_batches where sender_id=p_actor and sent_at>clock_timestamp()-make_interval(secs=>cooldown)) then raise exception 'broadcast_rate_limit';end if;
 foreach rid in array batch.recipients loop
  if not famo_private.live_invitation_eligible(p_actor,rid,b) then continue;end if;
  delivery=null;
  insert into famo_private.live_invitation_deliveries(batch_id,broadcast_id,channel_id,sender_id,recipient_id) values(batch.id,b.id,c.id,p_actor,rid) on conflict(broadcast_id,recipient_id) do nothing returning id into delivery;
  if delivery is not null then
   if b.visibility='private' and p_actor=b.host_id then
    insert into famo_private.broadcast_access(broadcast_id,user_id) values(b.id,rid)
     on conflict(broadcast_id,user_id) do update set revoked_at=null,granted_at=clock_timestamp();
   end if;
   insert into public.notifications(user_id,actor_id,type,entity_type,entity_id) values(rid,p_actor,'live_invitation','live_invitation',delivery);
   sent=sent+1;
  end if;
 end loop;
 update famo_private.live_invitation_batches set sent_at=clock_timestamp(),delivered=sent where id=batch.id;
 return jsonb_build_object('delivered',sent,'unavailable',cardinality(batch.recipients)-sent);
end$function$
;

CREATE OR REPLACE FUNCTION famo_private.broadcast_completion_base_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts; m famo_private.broadcast_members; msg famo_private.broadcast_chat; parent famo_private.broadcast_chat;
 result jsonb; item jsonb; output jsonb='[]'; ids uuid[]; target uuid; reaction text; current_reaction famo_private.broadcast_chat_reactions;
begin
 if p_action not in ('chat_send','chat_read','chat_react','host_navigation_start','host_navigation_end') then return famo_private.broadcast_interaction_base_api(p_actor,p_action,p_body);end if;
 -- Serialize with End, bans, revoke and concurrent interaction attempts.
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
 perform famo_private.broadcast_interaction_base_api(p_actor,'read',p_body);
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid;
 if not famo_private.broadcast_classic_scope(b) then raise exception 'broadcast_disabled';end if;
 if p_action in ('host_navigation_start','host_navigation_end') then
  select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
  if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
  if not coalesce(m.admitted,false) or m.identity is distinct from p_body->>'identity' then raise exception 'broadcast_changed';end if;
  if b.state<>'live' or b.host_away or m.media_suspended then raise exception 'broadcast_not_started';end if;
  if p_body->>'requestId' is null then raise exception 'broadcast_invalid';end if;
  if p_action='host_navigation_start' then
   if b.host_navigation_until is null or (b.host_navigation_until<=clock_timestamp() and b.host_navigation_request<>(p_body->>'requestId')::uuid) then
    update famo_private.broadcasts set host_navigation_until=clock_timestamp()+interval '3 minutes',host_navigation_request=(p_body->>'requestId')::uuid where id=b.id;
   end if;
  elsif b.host_navigation_request=(p_body->>'requestId')::uuid then
   update famo_private.broadcasts set host_navigation_until=null,host_navigation_request=null where id=b.id;
  end if;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='chat_read' then
  result=famo_private.broadcast_interaction_base_api(p_actor,p_action,p_body);
  for item in select value from jsonb_array_elements(result->'messages') loop
   select * into msg from famo_private.broadcast_chat where id=(item->>'id')::bigint;
   if msg.deleted_at is null then
    select * into parent from famo_private.broadcast_chat where id=msg.reply_to and broadcast_id=b.id and famo_private.collaboration_allowed(p_actor,sender_id);
    item=item||jsonb_build_object('reply',case when parent.id is not null then jsonb_build_object('id',parent.id,'name',(select name from public.profiles where id=parent.sender_id),'body',case when parent.deleted_at is null then left(parent.body,160) else 'Message removed' end) else null end,
      'reactions',(select coalesce(jsonb_agg(x),'[]') from (select emoji,count(*) count,bool_or(user_id=p_actor) mine from famo_private.broadcast_chat_reactions where message_id=msg.id and emoji is not null and famo_private.collaboration_allowed(p_actor,user_id) group by emoji)x));
   end if;
   output=output||jsonb_build_array(item);
  end loop;
  return jsonb_build_object('messages',output);
 end if;
 select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 if p_actor<>b.host_id and (not coalesce(m.admitted,false) or m.joined_at is null) then raise exception 'broadcast_join_required';end if;
 if coalesce(m.chat_muted,false) then raise exception 'broadcast_chat_muted';end if;
 if p_action='chat_react' then
  select * into msg from famo_private.broadcast_chat where id=(p_body->>'messageId')::bigint and broadcast_id=b.id and deleted_at is null and famo_private.collaboration_allowed(p_actor,sender_id);
  if not found then raise exception 'broadcast_invalid';end if;
  reaction=nullif(p_body->>'emoji','');
  if reaction is not null and reaction not in ('👍','❤️','👎') then raise exception 'broadcast_invalid';end if;
  select * into current_reaction from famo_private.broadcast_chat_reactions where message_id=msg.id and user_id=p_actor;
  if found and current_reaction.emoji is not distinct from reaction then return jsonb_build_object('ok',true);end if;
  if exists(select 1 from famo_private.broadcast_chat_reactions where user_id=p_actor and broadcast_id=b.id and updated_at>clock_timestamp()-interval '1 second') then raise exception 'broadcast_rate_limit';end if;
  insert into famo_private.broadcast_chat_reactions(broadcast_id,message_id,user_id,emoji) values(b.id,msg.id,p_actor,reaction)
   on conflict(message_id,user_id) do update set emoji=excluded.emoji,updated_at=clock_timestamp();
  return jsonb_build_object('ok',true);
 end if;
 -- A retry keeps the original immutable reply/mention context.
 select * into msg from famo_private.broadcast_chat where broadcast_id=b.id and sender_id=p_actor and request_id=(p_body->>'requestId')::uuid;
 if found then return jsonb_build_object('messageId',msg.id);end if;
 if p_body->>'replyTo' is not null then
  select * into parent from famo_private.broadcast_chat where id=(p_body->>'replyTo')::bigint and broadcast_id=b.id and deleted_at is null and famo_private.collaboration_allowed(p_actor,sender_id);
  if not found then raise exception 'broadcast_invalid';end if;
 end if;
 if p_body ? 'mentions' and jsonb_typeof(p_body->'mentions')<>'array' then raise exception 'broadcast_invalid';end if;
 select coalesce(array_agg(distinct value::uuid),'{}') into ids from jsonb_array_elements_text(coalesce(p_body->'mentions','[]'));
 if cardinality(ids)>5 then raise exception 'broadcast_invalid';end if;
 foreach target in array ids loop
   if not famo_private.collaboration_allowed(p_actor,target) or not famo_private.broadcast_allowed(target,b)
    or not ((target=b.host_id and b.host_connected) or exists(select 1 from famo_private.broadcast_members mm join famo_private.broadcast_presence pp using(broadcast_id,user_id)
    where mm.broadcast_id=b.id and mm.user_id=target and mm.admitted and pp.connected)) then raise exception 'broadcast_invalid';end if;
 end loop;
 result=famo_private.broadcast_interaction_base_api(p_actor,'chat_send',p_body);
 update famo_private.broadcast_chat set reply_to=parent.id,mentions=ids where id=(result->>'messageId')::bigint;
 return result;
end $function$
;

CREATE OR REPLACE FUNCTION famo_private.broadcast_parity_base_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts; c famo_private.broadcast_channels; m famo_private.broadcast_members; result jsonb; cover text; background_value text;
begin
 if p_action in ('enter','preview_join') then
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
  if not found or not famo_private.broadcast_classic_scope(b) or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
  if p_action='preview_join' then
   select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
   if b.visibility<>'public' or b.state<>'live' or b.host_id=p_actor
    or (coalesce(m.admitted,false) and (m.role<>'viewer' or m.joined_at is not null)) then raise exception 'broadcast_preview_unavailable';end if;
  end if;
  result=famo_private.broadcast_completion_base_api(p_actor,'join',p_body);
  if p_action='enter' and b.host_id<>p_actor then result=famo_private.broadcast_completion_base_api(p_actor,'join_audience',p_body);end if;
  return result;
 end if;
 if p_action='presentation_save' then
  if not famo_private.broadcast_classic_allowed(p_actor) then raise exception 'broadcast_unavailable';end if;
  -- Match the existing Broadcast -> Channel lock order.
  if p_body->>'broadcastId' is not null then
   select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
   if not found or b.host_id<>p_actor or b.state='ended' or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_host_required';end if;
  end if;
  select * into c from famo_private.broadcast_channels where id=coalesce(b.channel_id,(p_body->>'channelId')::uuid) and owner_id=p_actor for update;
  if not found then raise exception 'broadcast_host_required';end if;
  cover=nullif(p_body->>'coverUrl','');background_value=coalesce(p_body->>'background',c.background);
  if background_value not in ('none','blur','office','studio','family-room') then raise exception 'broadcast_invalid';end if;
  if cover is not null and (length(cover)>1024 or cover !~ ('^https://wymywyrdahtahkfxxkkt\.supabase\.co/storage/v1/object/public/live-covers/'||p_actor::text||'/[a-zA-Z0-9_-]+\.webp$')) then raise exception 'broadcast_invalid_cover';end if;
  if p_body->>'scope'='session' then
   if b.id is null then raise exception 'broadcast_invalid';end if;
   update famo_private.broadcasts set cover_url=cover where id=b.id;
  else
   update famo_private.broadcast_channels set cover_url=case when p_body ? 'coverUrl' then cover else cover_url end,background=background_value,updated_at=clock_timestamp() where id=c.id;
  end if;
  return jsonb_build_object('ok',true);
 end if;
 result=famo_private.broadcast_completion_base_api(p_actor,p_action,p_body);
 if p_action='discover' then
  result=jsonb_build_object('broadcasts',(select coalesce(jsonb_agg(x.item||jsonb_build_object('host_id',bb.host_id,'cover_url',coalesce(bb.cover_url,cc.cover_url))),'[]')
   from jsonb_array_elements(result->'broadcasts') x(item) join famo_private.broadcasts bb on bb.id=(x.item->>'id')::uuid left join famo_private.broadcast_channels cc on cc.id=bb.channel_id));
 end if;
 if p_action='live_notifications' then
  result=jsonb_set(result,'{items}',(select coalesce(jsonb_agg(x.item||jsonb_build_object('cover_url',coalesce(bb.cover_url,cc.cover_url))),'[]')
   from jsonb_array_elements(result->'items') x(item) join famo_private.broadcasts bb on bb.id=(x.item->>'broadcast_id')::uuid left join famo_private.broadcast_channels cc on cc.id=bb.channel_id));
 end if;
 if result ? 'channel' and result->'channel'<>'null'::jsonb then
  select * into c from famo_private.broadcast_channels where id=(result#>>'{channel,id}')::uuid;
  result=jsonb_set(result,'{channel}',result->'channel'||jsonb_build_object('cover_url',c.cover_url,'background',c.background));
  if result#>>'{channel,session,id}' is not null then
   select * into b from famo_private.broadcasts where id=(result#>>'{channel,session,id}')::uuid;
   result=jsonb_set(result,'{channel,session}',result#>'{channel,session}'||jsonb_build_object('cover_url',coalesce(b.cover_url,c.cover_url)));
  end if;
 end if;
 if result ? 'broadcast' and result->'broadcast'<>'null'::jsonb then
  select * into b from famo_private.broadcasts where id=(result#>>'{broadcast,id}')::uuid;
  select * into c from famo_private.broadcast_channels where id=b.channel_id;
  result=result||jsonb_build_object('channelCover',c.cover_url,'background',c.background);
  if famo_private.broadcast_classic_scope(b) and famo_private.broadcast_allowed(p_actor,b) then
   result=result||jsonb_build_object('giftEvents',(select coalesce(jsonb_agg(x order by x.id),'[]') from (
    select e.id,e.recipient_id,e.sender_id,e.created_at,sg.gift_id,sg.coins_spent,p.name sender_name,r.name recipient_name,
     g.name_en gift_name,g.icon_url,g.animation_asset_url animation_url,g.effect_level,g.animation_type
    from famo_private.broadcast_gift_events e join public.sent_gifts sg on sg.id=e.sent_gift_id
    join public.gift_catalog g on g.id=sg.gift_id join public.profiles p on p.id=e.sender_id join public.profiles r on r.id=e.recipient_id
    where e.broadcast_id=b.id and famo_private.collaboration_allowed(p_actor,e.sender_id) and famo_private.collaboration_allowed(p_actor,e.recipient_id)
    order by e.id desc limit 20)x));
  end if;
 end if;
 return result;
end $function$
;

CREATE OR REPLACE FUNCTION famo_private.broadcast_music_parity_base_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts;m famo_private.broadcast_members;r jsonb;boundary timestamptz;history boolean;item jsonb;output jsonb='[]';old famo_private.broadcast_emoji_events;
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
 r=famo_private.broadcast_parity_base_api(p_actor,p_action,p_body);
 for item in select value from jsonb_array_elements(r->'messages') loop
  if history or (boundary is not null and (item->>'created_at')::timestamptz>=boundary) then
   if not history and item->'reply' is not null and not exists(select 1 from famo_private.broadcast_chat where id=(item->'reply'->>'id')::bigint and created_at>=boundary) then item=item||jsonb_build_object('reply',null);end if;
   output=output||jsonb_build_array(item);
  end if;
 end loop;
 return jsonb_build_object('joinedAt',boundary,'messages',output,'welcome',(select welcome_message from famo_private.broadcast_channels where id=b.channel_id),'emojiEvents',case when boundary is null then '[]'::jsonb else coalesce((select jsonb_agg(x) from (select e.id,e.emoji,e.created_at from famo_private.broadcast_emoji_events e where e.broadcast_id=b.id and e.created_at>=boundary and e.created_at>clock_timestamp()-interval '5 seconds' and famo_private.collaboration_allowed(p_actor,e.user_id) order by e.id desc limit 20)x),'[]') end);
end $function$
;

CREATE OR REPLACE FUNCTION famo_private.broadcast_preview_base_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c jsonb;r jsonb;b famo_private.broadcasts;d famo_private.broadcasts;target uuid;bid uuid;op uuid;existing famo_private.broadcast_context_operations;mid text;host boolean;gen bigint;begin
 if not famo_private.broadcast_classic_allowed(p_actor) then
  if p_action='context_read' then return jsonb_build_object('context',null);end if;
  if p_action like 'context_%' then raise exception 'broadcast_unavailable';end if;
  return famo_private.broadcast_context_base_api(p_actor,p_action,p_body);
 end if;
 if not exists(select 1 from public.profiles where id=p_actor and not coalesce(is_blocked,false)) then raise exception 'broadcast_auth_required';end if;
 perform pg_advisory_xact_lock(7220922,1);
 c=famo_private.broadcast_context(p_actor);bid=nullif(p_body->>'broadcastId','')::uuid;
 if p_action='context_read' then return jsonb_build_object('context',c);end if;
 if p_action in('context_switch','context_finish') then
  op=(p_body->>'operationId')::uuid;if op is null then raise exception 'broadcast_invalid';end if;
  select * into existing from famo_private.broadcast_context_operations where actor_id=p_actor and operation_id=op;
  if found then
   if existing.intent is distinct from coalesce(p_body->>'intent','manual') then raise exception 'broadcast_switch_conflict';end if;
   if existing.destination_id is distinct from bid then raise exception 'broadcast_switch_conflict';end if;
   if (c->>'generation')::bigint<>existing.generation or (c->>'operationId')::uuid is distinct from op then raise exception 'broadcast_context_changed';end if;
   if existing.phase<>'retiring' then return jsonb_build_object('context',c,'switchState',existing.phase);end if;
  else
   if p_action<>'context_switch' or c->>'phase'='switching' or (p_body->>'generation')::bigint is distinct from (c->>'generation')::bigint then raise exception 'broadcast_context_changed';end if;
   select * into b from famo_private.broadcasts where id=(c->>'broadcastId')::uuid;
   if b.id is null or b.id=bid then raise exception 'broadcast_context_changed';end if;
   perform 1 from famo_private.broadcasts where id in(b.id,bid) order by id for update;
   select * into d from famo_private.broadcasts where id=bid;
   if d.id is null or d.state not in('live','reconnecting') or not famo_private.broadcast_allowed(p_actor,d) then raise exception 'broadcast_unavailable';end if;
   host=b.host_id=p_actor;
   if coalesce(p_body->>'intent','manual') not in('manual','viewer_feed') then raise exception 'broadcast_invalid';end if;
   if p_body->>'intent'='viewer_feed' and (host or not exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor and admitted and joined_at is not null and role='viewer')
    or exists(select 1 from famo_private.live_pk_sides s join famo_private.live_pk_sessions p on p.id=s.pk_id join famo_private.broadcasts x on x.id=s.broadcast_id where x.host_id=p_actor and p.state in('setup','countdown','battle') and p.result is null))
   then raise exception 'broadcast_viewer_required';end if;
   select identity into mid from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
   gen=(c->>'generation')::bigint+1;
   insert into famo_private.broadcast_context_operations values(p_actor,op,b.id,bid,gen,mid,host,'retiring',clock_timestamp(),coalesce(p_body->>'intent','manual'));
   update famo_private.broadcast_contexts set phase='switching',operation_id=op,generation=gen,updated_at=clock_timestamp() where actor_id=p_actor;
   -- Use existing lifecycle; no new broad provider revocation.
   if host then perform famo_private.broadcast_context_base_api(p_actor,'end',jsonb_build_object('broadcastId',b.id));
   else
    if exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor and admitted and role='guest') then perform famo_private.broadcast_context_base_api(p_actor,'guest_leave',jsonb_build_object('broadcastId',b.id));end if;
    select identity into mid from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
    perform famo_private.broadcast_context_base_api(p_actor,'leave',jsonb_build_object('broadcastId',b.id,'identity',mid));
   end if;
   update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=p_actor and status='pending';
   update famo_private.live_pk_observers set state='REVOKED',reason='context_left' where actor_id=p_actor and primary_id=b.id and state in('PENDING','ACTIVE');
   select * into existing from famo_private.broadcast_context_operations where actor_id=p_actor and operation_id=op;
  end if;
  if not famo_private.broadcast_context_retired(p_actor,existing.source_id)
   or (existing.source_host and exists(select 1 from famo_private.broadcasts where id=existing.source_id and state<>'ended'))
  then return jsonb_build_object('context',famo_private.broadcast_context(p_actor),'switchState','retiring');end if;
  -- Retired original membership is a prerequisite; destination access is checked again.
  select * into d from famo_private.broadcasts where id=existing.destination_id for update;
  if d.state not in('live','reconnecting') or not famo_private.broadcast_allowed(p_actor,d) then
   update famo_private.broadcast_context_operations set phase='destination_unavailable' where actor_id=p_actor and operation_id=op;
   update famo_private.broadcast_contexts set broadcast_id=null,phase='idle' where actor_id=p_actor;
   return jsonb_build_object('context',famo_private.broadcast_context(p_actor),'switchState','destination_unavailable');
  end if;
  update famo_private.broadcast_context_operations set phase='complete' where actor_id=p_actor and operation_id=op;
  update famo_private.broadcast_contexts set broadcast_id=d.id,phase='reserved',updated_at=clock_timestamp() where actor_id=p_actor;
  return jsonb_build_object('context',famo_private.broadcast_context(p_actor),'switchState','complete');
 end if;
 if p_action in('create','join','enter','preview_join','join_audience','guest_request','guest_accept','moderator_guest_join','guest_resume','host_return') then
  if c->>'phase'='switching' then raise exception 'broadcast_switch_pending';end if;
  if c->>'broadcastId' is not null and (c->>'broadcastId')::uuid is distinct from bid then
   if p_action<>'create' then raise exception 'broadcast_context_conflict';end if;
   if not exists(select 1 from famo_private.broadcasts where id=(c->>'broadcastId')::uuid and host_id=p_actor and state<>'ended') then raise exception 'broadcast_context_conflict';end if;
  end if;
  if p_action in('join','enter','preview_join') and (p_body->>'contextGeneration')::bigint is distinct from (c->>'generation')::bigint then raise exception 'broadcast_context_changed';end if;
 end if;
 if p_action in('guest_invite','guest_request','guest_accept','moderator_guest_join','stage_delegate') then
  if famo_private.broadcast_pk_guests_restricted(bid) then raise exception 'broadcast_pk_guests_unavailable';end if;
  target=case when p_action='guest_invite' then (p_body->>'userId')::uuid when p_action='guest_accept' then (select user_id from famo_private.broadcast_guest_requests where id=(p_body->>'invitationId')::uuid and broadcast_id=bid) else p_actor end;
  if target is not null and p_action<>'stage_delegate' then
   r=famo_private.broadcast_context(target);
   if r->>'phase'='switching' or (r->>'broadcastId' is not null and (r->>'broadcastId')::uuid<>bid) then raise exception 'broadcast_context_conflict';end if;
  end if;
 end if;
 r=famo_private.broadcast_context_base_api(p_actor,p_action,p_body);
 if p_action in('create','join','enter','preview_join','join_audience','moderator_guest_join','guest_request') and r ? 'broadcast' then
  update famo_private.broadcast_contexts set generation=generation+case when broadcast_id is distinct from (r#>>'{broadcast,id}')::uuid then 1 else 0 end,
 operation_id=case when broadcast_id is distinct from (r#>>'{broadcast,id}')::uuid then null else operation_id end,
 broadcast_id=(r#>>'{broadcast,id}')::uuid,phase='active',updated_at=clock_timestamp() where actor_id=p_actor;
 elsif p_action='guest_accept' and target is not null then
  update famo_private.broadcast_contexts set generation=generation+case when broadcast_id is distinct from bid then 1 else 0 end,
 operation_id=case when broadcast_id is distinct from bid then null else operation_id end,
 broadcast_id=bid,phase='active',updated_at=clock_timestamp() where actor_id=target;
 elsif p_action='leave' and not exists(select 1 from famo_private.broadcast_members where broadcast_id=bid and user_id=p_actor and admitted) then
  update famo_private.broadcast_contexts set phase='active' where actor_id=p_actor and broadcast_id=bid and phase='reserved';
  update famo_private.live_pk_observers set state='REVOKED',reason='context_left' where actor_id=p_actor and primary_id=bid and state in('PENDING','ACTIVE');
  update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=bid and user_id=p_actor and status='pending';
 end if;
 if p_action='end' then update famo_private.live_pk_observers set state='REVOKED',reason='context_left' where actor_id=p_actor and primary_id=bid and state in('PENDING','ACTIVE');end if;
 if r ? 'broadcast' then r=r||jsonb_build_object('context',famo_private.broadcast_context(p_actor),'guestManagementRestricted',famo_private.broadcast_pk_guests_restricted((r#>>'{broadcast,id}')::uuid));end if;
 return r;
end $function$
;

CREATE OR REPLACE FUNCTION famo_private.broadcast_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p famo_private.broadcast_preview_leases;b famo_private.broadcasts;c jsonb;r jsonb;target uuid;g uuid;begin
 if p_action='capabilities' then
  select x.id into target from famo_private.broadcasts x where x.host_id=p_actor and x.state<>'ended' order by x.created_at desc limit 1;
  if target is null then select x.broadcast_id into target from famo_private.broadcast_contexts x where x.actor_id=p_actor and x.phase<>'idle';end if;
  return jsonb_build_object('classicEligible',famo_private.broadcast_classic_allowed(p_actor),'pkEligible',famo_private.live_pk_enabled(p_actor),'musicEligible',famo_private.broadcast_qa_allowed(p_actor),'retirementRequired',target is not null,'retirementBroadcastId',target);
 end if;
 if not famo_private.broadcast_classic_allowed(p_actor) and p_action in('end','leave','read','context_read') then return famo_private.broadcast_retirement_api(p_actor,p_action,p_body);end if;
 if p_action in('end','leave','read') then
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid;
  if b.id is not null and not coalesce(famo_private.broadcast_allowed(p_actor,b),false) then
   return famo_private.broadcast_retirement_api(p_actor,p_action,p_body);
  end if;
 end if;
 if not famo_private.broadcast_classic_allowed(p_actor) and p_action<>'preview_leave' then
  if p_action in('preview_check','preview_join','preview_read','viewer_resume') then raise exception 'broadcast_unavailable';end if;
  return famo_private.broadcast_preview_base_api(p_actor,p_action,p_body);
 end if;
 perform pg_advisory_xact_lock(7220922,1);
 -- Resume is credential renewal for an existing Viewer, never admission.
 if p_action='viewer_resume' then
  if not famo_private.broadcast_classic_allowed(p_actor) then raise exception 'broadcast_unavailable';end if;
  if not exists(select 1 from famo_private.broadcast_contexts x where x.actor_id=p_actor
   and x.phase='active' and x.broadcast_id=(p_body->>'broadcastId')::uuid
   and x.generation=(p_body->>'contextGeneration')::bigint) then raise exception 'broadcast_context_changed';end if;
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
  if b.id is null or not famo_private.broadcast_classic_scope(b) or b.state<>'live' or not b.host_connected or b.host_away
   or b.host_navigation_until>clock_timestamp() or not famo_private.broadcast_allowed(p_actor,b)
   then raise exception 'broadcast_unavailable';end if;
  if not exists(select 1 from famo_private.broadcast_members m where m.broadcast_id=b.id and m.user_id=p_actor
   and m.admitted and m.joined_at is not null and m.role='viewer' and not m.media_suspended
   and m.identity=p_body->>'identity') then raise exception 'broadcast_context_changed';end if;
  if exists(select 1 from famo_private.broadcast_context_operations where actor_id=p_actor and phase='retiring')
   or exists(select 1 from famo_private.broadcasts where host_id=p_actor and state<>'ended')
   or exists(select 1 from famo_private.broadcast_members m join famo_private.broadcasts x on x.id=m.broadcast_id
    where m.user_id=p_actor and m.admitted and x.state<>'ended' and (m.broadcast_id<>b.id or m.role<>'viewer'))
   or exists(select 1 from famo_private.broadcast_media_jobs where broadcast_id=b.id and done_at is null)
   then raise exception 'broadcast_context_conflict';end if;
  -- Validate ownership BEFORE retiring this actor's old document Preview.
  if not famo_private.broadcast_preview_retire(p_actor) then return jsonb_build_object('previewState','retiring');end if;
  return famo_private.broadcast_state(p_actor,b.id)||jsonb_build_object('context',famo_private.broadcast_context(p_actor));
 end if;

 if p_action in('context_switch','context_finish') and not (p_action='context_finish' and coalesce(p_body->>'abandonReservation','false')='true') then
  -- Validate old/replayed operations BEFORE touching a newer Preview lease.
  c=famo_private.broadcast_context(p_actor);
  if p_action='context_switch' then
   if exists(select 1 from famo_private.broadcast_context_operations where actor_id=p_actor and operation_id=(p_body->>'operationId')::uuid) then
    return famo_private.broadcast_preview_base_api(p_actor,p_action,p_body);
   end if;
   if (p_body->>'generation')::bigint is distinct from (c->>'generation')::bigint or c->>'phase'<>'active' then raise exception 'broadcast_context_changed';end if;
  elsif c->>'phase'<>'switching' or c->>'operationId' is distinct from p_body->>'operationId' then
   return famo_private.broadcast_preview_base_api(p_actor,p_action,p_body);
  end if;
  if not famo_private.broadcast_preview_retire(p_actor) then return jsonb_build_object('previewState','retiring');end if;
 end if;
 if p_action='context_finish' and p_body->>'intent'='viewer_feed' and p_body->>'abandonReservation'='true' then
  if not famo_private.broadcast_classic_allowed(p_actor) then raise exception 'broadcast_unavailable';end if;
  c=famo_private.broadcast_context(p_actor);
  if c->>'phase'<>'reserved' or (c->>'broadcastId')::uuid is distinct from (p_body->>'broadcastId')::uuid or (c->>'operationId')::uuid is distinct from (p_body->>'operationId')::uuid
   or not exists(select 1 from famo_private.broadcast_context_operations o where o.actor_id=p_actor and o.operation_id=(p_body->>'operationId')::uuid and o.intent='viewer_feed' and o.phase='complete' and o.generation=(c->>'generation')::bigint)
   or exists(select 1 from famo_private.broadcast_members where user_id=p_actor and broadcast_id=(c->>'broadcastId')::uuid and admitted)
  then raise exception 'broadcast_context_changed';end if;
  update famo_private.broadcast_context_operations set phase='destination_unavailable' where actor_id=p_actor and operation_id=(p_body->>'operationId')::uuid;
  update famo_private.broadcast_contexts set broadcast_id=null,phase='idle',generation=generation+1,operation_id=null where actor_id=p_actor;
  return jsonb_build_object('context',famo_private.broadcast_context(p_actor),'switchState','destination_unavailable');
 end if;
 if p_action in('preview_check','preview_join','preview_read','preview_leave') then
  -- Retirement remains available after eligibility expires. It is owner+epoch scoped.
  if p_action='preview_leave' then
   select * into p from famo_private.broadcast_preview_leases where actor_id=p_actor;
   if p.broadcast_id is distinct from (p_body->>'broadcastId')::uuid or p.generation is distinct from (p_body->>'previewGeneration')::uuid or p.identity is distinct from p_body->>'identity' then return jsonb_build_object('previewState','stale');end if;
   return jsonb_build_object('previewState',case when famo_private.broadcast_preview_retire(p_actor) then 'closed' else 'retiring' end);
  end if;
  if not famo_private.broadcast_classic_allowed(p_actor) then raise exception 'broadcast_unavailable';end if;
  c=famo_private.broadcast_context(p_actor);
  if p_action in('preview_check','preview_join') then
   if c->>'broadcastId' is not null and (p_body->>'surface' is distinct from 'home' or p_body->>'sourceBroadcastId' is distinct from c->>'broadcastId'
    or (p_body->>'sourceGeneration')::bigint is distinct from (c->>'generation')::bigint) then raise exception 'broadcast_context_conflict';end if;
   if not famo_private.broadcast_preview_source_valid(p_actor,(c->>'broadcastId')::uuid,(c->>'generation')::bigint,p_body->>'sourceIdentity') then raise exception 'broadcast_context_conflict';end if;
  end if;
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
  if b.id is null or not famo_private.broadcast_classic_scope(b) or b.state<>'live' or b.visibility<>'public' or b.host_id=p_actor or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_preview_unavailable';end if;
  if b.id=(c->>'broadcastId')::uuid then raise exception 'broadcast_preview_unavailable';end if;
  if p_action='preview_check' then return jsonb_build_object('sourceBroadcastId',c->'broadcastId');end if;
  select * into p from famo_private.broadcast_preview_leases where actor_id=p_actor for update;
  if p_action='preview_join' then
   if (p_body->>'requestId')::uuid is null then raise exception 'broadcast_invalid';end if;
   if p.state='active' and p.broadcast_id=b.id and p.request_id=(p_body->>'requestId')::uuid and famo_private.broadcast_preview_valid(p_actor) then null;
   else
    if not famo_private.broadcast_preview_retire(p_actor) then return jsonb_build_object('previewState','retiring');end if;
    g=gen_random_uuid();
    insert into famo_private.broadcast_preview_leases(actor_id,broadcast_id,generation,request_id,identity,expires_at,state,retirement_job,source_broadcast_id,source_generation,source_identity)
    values(p_actor,b.id,g,(p_body->>'requestId')::uuid,'preview-'||g::text,clock_timestamp()+interval '45 seconds','active',null,(c->>'broadcastId')::uuid,(c->>'generation')::bigint,case when c->>'broadcastId' is not null then p_body->>'sourceIdentity' end)
    on conflict(actor_id) do update set broadcast_id=excluded.broadcast_id,generation=excluded.generation,request_id=excluded.request_id,identity=excluded.identity,expires_at=excluded.expires_at,state='active',retirement_job=null,source_broadcast_id=excluded.source_broadcast_id,source_generation=excluded.source_generation,source_identity=excluded.source_identity;
   end if;
  else
   if p.broadcast_id is distinct from b.id or p.generation is distinct from (p_body->>'previewGeneration')::uuid or p.identity is distinct from p_body->>'identity' or not famo_private.broadcast_preview_valid(p_actor) then raise exception 'broadcast_preview_unavailable';end if;
  end if;
  if not famo_private.broadcast_preview_valid(p_actor) then raise exception 'broadcast_preview_unavailable';end if;
  update famo_private.broadcast_preview_leases set expires_at=clock_timestamp()+interval '45 seconds' where actor_id=p_actor returning * into p;
  r=famo_private.broadcast_state(p_actor,b.id);
  return (r-'self'-'context')||jsonb_build_object('preview',jsonb_build_object('identity',p.identity,'generation',p.generation,'expiresAt',p.expires_at,'silent',p.source_broadcast_id is not null,'sourceBroadcastId',p.source_broadcast_id,'sourceGeneration',p.source_generation,'sourceIdentity',p.source_identity),'previewState','active');
 end if;
 -- Every real admission is barred by any unacknowledged preview retirement,
 -- including admission initiated by a Host accepting another actor's request.
 if p_action in('create','join','enter','join_audience','guest_request','guest_accept','moderator_guest_join','guest_resume','host_return') then
  if not famo_private.broadcast_classic_allowed(p_actor) then return famo_private.broadcast_preview_base_api(p_actor,p_action,p_body);end if;
  target=p_actor;
  if p_action='guest_accept' then
   -- Invalid/stale invitations retain the existing rejection, before retirement.
   if famo_private.broadcast_pk_guests_restricted((p_body->>'broadcastId')::uuid) then raise exception 'broadcast_pk_guests_unavailable';end if;
   select q.user_id into target from famo_private.broadcast_guest_requests q join famo_private.broadcasts x on x.id=q.broadcast_id
   where q.id=(p_body->>'invitationId')::uuid and q.broadcast_id=(p_body->>'broadcastId')::uuid and q.status='pending' and q.expires_at>clock_timestamp()
   and famo_private.broadcast_allowed(p_actor,x)
   and ((q.kind='invite' and q.user_id=p_actor) or (q.kind='request' and (x.host_id=p_actor or exists(select 1 from famo_private.broadcast_members m where m.broadcast_id=x.id and m.user_id=p_actor and m.admitted and m.joined_at is not null and m.moderator))));
   if target is null then return famo_private.broadcast_preview_base_api(p_actor,p_action,p_body);end if;
  end if;
  if target is not null and not famo_private.broadcast_preview_retire(target) then return jsonb_build_object('previewState','retiring');end if;
 end if;
 return famo_private.broadcast_preview_base_api(p_actor,p_action,p_body);
end $function$
;

CREATE OR REPLACE FUNCTION famo_private.broadcast_preview_source_valid(a uuid, source_id uuid, gen bigint, ident text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from famo_private.broadcast_contexts c where c.actor_id=a and c.generation=gen
 and c.broadcast_id is not distinct from source_id and (
  (source_id is null and c.phase='idle' and ident is null) or
  (source_id is not null and c.phase='active' and exists(
   select 1 from famo_private.broadcasts b
   join famo_private.broadcast_members m on m.broadcast_id=b.id and m.user_id=a
   join famo_private.broadcast_presence pr on pr.broadcast_id=b.id and pr.user_id=a
   where b.id=source_id and b.state='live' and famo_private.broadcast_classic_scope(b) and b.host_connected and not b.host_away
   and (b.host_navigation_until is null or b.host_navigation_until<=clock_timestamp())
   and b.observed_at>clock_timestamp()-interval '15 seconds'
   and m.admitted and m.joined_at is not null and m.role='viewer' and m.identity=ident and not m.media_suspended
   and pr.connected and pr.last_seen_at>clock_timestamp()-interval '15 seconds'
   and famo_private.broadcast_allowed(a,b)
   and not exists(select 1 from famo_private.broadcast_media_jobs j where j.broadcast_id=b.id and j.done_at is null)
  ))))
 and not exists(select 1 from famo_private.broadcasts where host_id=a and state<>'ended')
 and not exists(select 1 from famo_private.broadcast_members m join famo_private.broadcasts b on b.id=m.broadcast_id
  where m.user_id=a and m.admitted and b.state<>'ended' and (m.broadcast_id is distinct from source_id or m.role<>'viewer'))
 and not exists(select 1 from famo_private.broadcast_context_operations where actor_id=a and phase='retiring');
$function$
;

CREATE OR REPLACE FUNCTION famo_private.broadcast_preview_valid(a uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from famo_private.broadcast_preview_leases p join famo_private.broadcasts b on b.id=p.broadcast_id
 where p.actor_id=a and p.state='active' and p.expires_at>clock_timestamp()
 and famo_private.broadcast_classic_scope(b) and b.visibility='public' and b.state='live' and b.host_id<>a
 and b.id is distinct from p.source_broadcast_id
 and famo_private.broadcast_classic_allowed(a) and famo_private.broadcast_allowed(a,b)
 and not exists(select 1 from public.profiles where id=a and coalesce(is_blocked,false))
 and famo_private.broadcast_preview_source_valid(a,p.source_broadcast_id,p.source_generation,p.source_identity));
$function$
;

CREATE OR REPLACE FUNCTION famo_private.pre_live_pk_gift_request(p_request_id uuid, p_operation text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid=auth.uid(); b famo_private.broadcasts; m famo_private.broadcast_members;
 previous famo_private.gift_requests; recipient uuid; result jsonb; wallet_count int; quantity int; unit int;
begin
 if p_operation is distinct from 'broadcast' then return famo_private.legacy_gift_request(p_request_id,p_operation,p_payload);end if;
 if a is null then raise exception 'not_authorized' using errcode='42501';end if;
 if p_request_id is null or jsonb_typeof(p_payload) is distinct from 'object'
  or p_payload->>'p_broadcast_id' is null or p_payload->>'p_receiver_id' is null or p_payload->>'p_gift_id' is null
  or p_payload-array['p_broadcast_id','p_receiver_id','p_gift_id','p_message','p_quantity']<>'{}'::jsonb
  or length(coalesce(p_payload->>'p_message',''))>500 then raise exception 'invalid_gift_request';end if;
 if p_payload ? 'p_quantity' and (jsonb_typeof(p_payload->'p_quantity')<>'number' or (p_payload->>'p_quantity')!~'^[0-9]{1,4}$') then raise exception 'invalid_gift_request';end if;
 quantity=coalesce((p_payload->>'p_quantity')::int,1);
 if quantity<1 or quantity>9999 then raise exception 'invalid_gift_request';end if;
 -- Same lock used by End, Guest remove/leave, ban and all protected Live actions.
 select * into b from famo_private.broadcasts where id=(p_payload->>'p_broadcast_id')::uuid for update;
 if not found then raise exception 'broadcast_unavailable';end if;
 perform 1 from public.profiles where id=a for update;
 if not found then raise exception 'profile_not_found';end if;
 select * into previous from famo_private.gift_requests where actor_id=a and request_id=p_request_id;
 if found then
  if previous.operation<>p_operation or previous.payload<>p_payload then raise exception 'gift_request_conflict';end if;
  -- A receipt may be retrieved after End/removal; it cannot settle again.
  return jsonb_build_object('result',previous.result,'replayed',true);
 end if;
 if not famo_private.broadcast_classic_scope(b) or not famo_private.broadcast_classic_allowed(a) or not coalesce(famo_private.broadcast_allowed(a,b),false) then raise exception 'broadcast_unavailable';end if;
 if b.channel_id is null or b.state not in ('live','reconnecting') or (b.host_away and b.away_deadline<=clock_timestamp())
  or (b.state='reconnecting' and b.disconnect_deadline<=clock_timestamp() and not coalesce(b.host_navigation_until>clock_timestamp(),false)) then raise exception 'broadcast_not_started';end if;
 select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=a;
 if not coalesce(m.admitted,false) or (a<>b.host_id and m.joined_at is null) then raise exception 'broadcast_join_required';end if;
 recipient=(p_payload->>'p_receiver_id')::uuid;
 if not coalesce(famo_private.broadcast_allowed(recipient,b),false) then raise exception 'gift_recipient_unavailable';end if;
 if recipient<>b.host_id and not exists(
  select 1 from famo_private.broadcast_members gm join famo_private.broadcast_presence pr using(broadcast_id,user_id)
  where gm.broadcast_id=b.id and gm.user_id=recipient and gm.admitted and gm.role='guest' and gm.seat is not null and pr.connected and b.observed_at>clock_timestamp()-interval '30 seconds'
 ) then raise exception 'gift_recipient_unavailable';end if;
 perform 1 from public.wallets where user_id in(a,recipient) order by user_id for update;
 get diagnostics wallet_count=row_count;
 if wallet_count<>2 then raise exception 'gift_wallet_missing';end if;
 -- The extracted settlement retains catalog validation, VIP/exclusive checks,
 -- blocks, real recipient checks, Coins/Gems and the original audit triggers.
 for unit in 1..quantity loop
 result=famo_private.settle_stage_gift(null,recipient,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message',b.id,b.channel_id);
 if result is null or result->>'success' is distinct from 'true' then raise exception '%',coalesce(result->>'error','gift_delivery_failed');end if;
 end loop;
 result=result||jsonb_build_object('quantity',quantity,'broadcast_id',b.id,'channel_id',b.channel_id,'sender_id',a,'recipient_id',recipient);
 insert into famo_private.gift_requests(actor_id,request_id,operation,payload,result) values(a,p_request_id,p_operation,p_payload,result);
 return jsonb_build_object('result',result,'replayed',false);
end $function$
;

-- Ineligible actors get termination-only authority, never continued participation or credentials.
create function famo_private.broadcast_retirement_api(a uuid, action text, body jsonb)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare b famo_private.broadcasts; m famo_private.broadcast_members; c famo_private.broadcast_contexts;
begin
 if a is null then raise exception 'broadcast_auth_required';end if;
 perform pg_advisory_xact_lock(7220922,1);
 if action='context_read' then return jsonb_build_object('context',famo_private.broadcast_context(a),'retirementOnly',true);end if;
 select * into b from famo_private.broadcasts where id=(body->>'broadcastId')::uuid for update;
 if b.id is null then raise exception 'broadcast_unavailable';end if;
 select * into m from famo_private.broadcast_members where user_id=a and broadcast_id=b.id for update;
 if action='end' then
  if b.host_id<>a or m.role is distinct from 'host' then raise exception 'broadcast_host_required';end if;
  perform famo_private.broadcast_end(b.id,'host_ended');
 elsif action='leave' then
  if m.user_id is null or m.identity is distinct from body->>'identity' then raise exception 'broadcast_changed';end if;
  if a=b.host_id and b.state<>'ended' then raise exception 'broadcast_host_required';end if;
  if m.admitted then
   insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(b.id,'remove',jsonb_build_array(m.identity));
   update famo_private.broadcast_members set admitted=false,seat=null,role='viewer',moderator=false,identity=gen_random_uuid()::text where broadcast_id=b.id and user_id=a;
  end if;
 elsif action='read' then
  if b.host_id<>a and m.user_id is null then raise exception 'broadcast_unavailable';end if;
 else raise exception 'broadcast_invalid';end if;
 -- Minimal termination response: no private chat, audience, gift recipients or media self.
 select * into b from famo_private.broadcasts where id=b.id;
 return jsonb_build_object('broadcast',jsonb_build_object('id',b.id,'state',b.state,'host_id',b.host_id,'title',b.title),'retirementOnly',true,'retirementIdentity',m.identity,'context',famo_private.broadcast_context(a),'mediaCleanupPending',exists(select 1 from famo_private.broadcast_media_jobs j where j.broadcast_id=b.id and j.done_at is null));
end$$;
revoke all on function famo_private.broadcast_retirement_api(uuid,text,jsonb) from public,anon,authenticated,service_role;

create function famo_private.broadcast_beta_changed() returns trigger language plpgsql security definer set search_path='' as $$
declare m record;
begin
 if tg_op='UPDATE' and new.actor_id is distinct from old.actor_id then raise exception 'broadcast_invalid';end if;
 perform pg_advisory_xact_lock(7220922,1);
 perform 1 from public.profiles where id=new.actor_id for update;
 new.updated_at=clock_timestamp();
 if not new.enabled then new.revoked_at=coalesce(new.revoked_at,clock_timestamp());end if;
 insert into famo_private.broadcast_beta_audit(actor_id,enabled,provenance,approved_by) values(new.actor_id,new.enabled,new.provenance,new.approved_by);
 if tg_op='UPDATE' and old.enabled and not new.enabled then
  perform pg_advisory_xact_lock(7220922,1);
  perform famo_private.broadcast_preview_retire(new.actor_id);
  for m in select bm.broadcast_id,bm.identity from famo_private.broadcast_members bm join famo_private.broadcasts b on b.id=bm.broadcast_id
   where b.rollout_scope='friends_beta' and b.state<>'ended' and bm.admitted and (bm.user_id=new.actor_id or b.host_id=new.actor_id)
  loop
   insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(m.broadcast_id,'remove',jsonb_build_array(m.identity));
  end loop;
 end if;
 return new;
end$$;
revoke all on function famo_private.broadcast_beta_changed() from public,anon,authenticated,service_role;
create trigger broadcast_beta_provenance before insert or update on famo_private.broadcast_beta_accounts for each row execute function famo_private.broadcast_beta_changed();

