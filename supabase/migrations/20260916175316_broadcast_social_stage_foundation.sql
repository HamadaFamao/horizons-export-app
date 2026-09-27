-- Phase B LOCAL ONLY. Additive social state; no wallet, rooms, or ownership changes.
-- Apply only after drain of active Phase A broadcasts and explicit deployment approval.
-- QA isolation is server-owned and defaults closed. It grants no application role.
alter table famo_private.broadcast_config add column phase_b_qa_enabled boolean not null default false;
alter table famo_private.broadcasts add column qa_test boolean not null default false;
create table famo_private.broadcast_qa_accounts(user_id uuid primary key references public.profiles(id),expires_at timestamptz not null);
alter table famo_private.broadcast_qa_accounts enable row level security;
revoke all on famo_private.broadcast_qa_accounts from public,anon,authenticated,service_role;
create function famo_private.broadcast_qa_allowed(a uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from famo_private.broadcast_config where singleton=true and phase_b_qa_enabled)
 and exists(select 1 from famo_private.broadcast_qa_accounts where user_id=a and expires_at>now());
$$;
revoke all on function famo_private.broadcast_qa_allowed(uuid) from public,anon,authenticated,service_role;
alter table famo_private.broadcast_members
 add column joined_at timestamptz,
 add column moderator boolean not null default false,
 add column seat smallint check(seat between 1 and 4),
 add column chat_muted boolean not null default false,
 add column mic_blocked boolean not null default false;
create unique index broadcast_guest_seat on famo_private.broadcast_members(broadcast_id,seat) where seat is not null and admitted;
alter table famo_private.broadcasts add column main_stage_user_id uuid references public.profiles(id), add column host_connected boolean not null default false;
create table famo_private.broadcast_bans(broadcast_id uuid references famo_private.broadcasts(id),user_id uuid references public.profiles(id),actor_id uuid references public.profiles(id),created_at timestamptz not null default now(),primary key(broadcast_id,user_id));
create table famo_private.broadcast_guest_requests(
 id uuid primary key default gen_random_uuid(),broadcast_id uuid not null references famo_private.broadcasts(id),user_id uuid not null references public.profiles(id),
 kind text not null check(kind in ('request','invite')),status text not null default 'pending' check(status in ('pending','accepted','declined','cancelled','expired')),
 created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '5 minutes',answered_at timestamptz);
create unique index broadcast_one_guest_request on famo_private.broadcast_guest_requests(broadcast_id,user_id) where status='pending';
create table famo_private.broadcast_chat(
 id bigint generated always as identity primary key,broadcast_id uuid not null references famo_private.broadcasts(id),sender_id uuid not null references public.profiles(id),
 request_id uuid not null,body text not null check(length(btrim(body)) between 1 and 500),created_at timestamptz not null default clock_timestamp(),
 deleted_at timestamptz,deleted_by uuid references public.profiles(id),unique(broadcast_id,sender_id,request_id));
create index broadcast_chat_page on famo_private.broadcast_chat(broadcast_id,id);
create index broadcast_chat_rate on famo_private.broadcast_chat(broadcast_id,sender_id,created_at);
create table famo_private.broadcast_social_audit(id bigint generated always as identity primary key,broadcast_id uuid not null references famo_private.broadcasts(id),actor_id uuid references public.profiles(id),target_id uuid references public.profiles(id),action text not null,created_at timestamptz not null default clock_timestamp());
create table public.broadcast_signals(broadcast_id uuid primary key references famo_private.broadcasts(id),revision uuid not null default gen_random_uuid());
do $$declare t text;begin
 foreach t in array array['broadcast_bans','broadcast_guest_requests','broadcast_chat','broadcast_social_audit'] loop
 execute format('alter table famo_private.%I enable row level security',t);
 execute format('revoke all on famo_private.%I from public,anon,authenticated',t);
 end loop;
end$$;
alter table public.broadcast_signals enable row level security;
revoke all on public.broadcast_signals from public,anon,authenticated;
grant select on public.broadcast_signals to authenticated;
-- Existing authorization + broadcast-local bans; no grant based on UI position.
create or replace function famo_private.broadcast_allowed(a uuid,b famo_private.broadcasts) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.profiles where id=a and not coalesce(is_blocked,false))
 and (not b.qa_test or famo_private.broadcast_qa_allowed(a))
 and famo_private.collaboration_allowed(a,b.host_id)
 and not exists(select 1 from famo_private.broadcast_bans where broadcast_id=b.id and user_id=a)
 and (a=b.host_id or b.visibility in ('public','unlisted') or exists(select 1 from famo_private.broadcast_access where broadcast_id=b.id and user_id=a and revoked_at is null));
$$;
create function famo_private.broadcast_signal_allowed(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from famo_private.broadcasts b where b.id=p_id and famo_private.broadcast_allowed(auth.uid(),b));
$$;
revoke all on function famo_private.broadcast_signal_allowed(uuid) from public,anon;
grant execute on function famo_private.broadcast_signal_allowed(uuid) to authenticated;
create policy broadcast_signal_read on public.broadcast_signals for select to authenticated using(famo_private.broadcast_signal_allowed(broadcast_id));
alter publication supabase_realtime add table public.broadcast_signals;
create function famo_private.broadcast_signal() returns trigger language plpgsql security definer set search_path='' as $$
declare bid uuid; recipient uuid;begin
 if tg_table_name='broadcasts' then bid=new.id;else bid=new.broadcast_id;end if;
 insert into public.broadcast_signals(broadcast_id) values(bid) on conflict(broadcast_id) do update set revision=gen_random_uuid();
 if tg_table_name='broadcast_guest_requests' then
  for recipient in select host_id from famo_private.broadcasts where id=bid union select new.user_id order by 1 loop
   insert into public.creator_invitation_signals(user_id) values(recipient) on conflict(user_id) do update set revision=gen_random_uuid(),updated_at=now();
  end loop;
 end if;
 return new;
end$$;
revoke all on function famo_private.broadcast_signal() from public,anon,authenticated;
create trigger broadcast_social_signal after update on famo_private.broadcasts for each row execute function famo_private.broadcast_signal();
create trigger broadcast_member_signal after insert or update on famo_private.broadcast_members for each row execute function famo_private.broadcast_signal();
create trigger broadcast_chat_signal after insert or update on famo_private.broadcast_chat for each row execute function famo_private.broadcast_signal();
create trigger broadcast_guest_signal after insert or update on famo_private.broadcast_guest_requests for each row execute function famo_private.broadcast_signal();
-- Keep the approved core for unchanged create/start/end/access flows. Browser cannot call it.
alter function famo_private.broadcast_api(uuid,text,jsonb) rename to broadcast_core_api;
revoke all on function famo_private.broadcast_core_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function famo_private.broadcast_audience(a uuid,b famo_private.broadcasts,p_offset int default 0) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(x order by x.level desc,x.rank_join_at,x.user_id),'[]') from (
 select m.user_id,m.identity,m.role,m.moderator,m.seat,m.joined_at,m.chat_muted,m.mic_blocked,pr.first_seen_at,coalesce(m.joined_at,pr.first_seen_at) rank_join_at,
 q.name,q.avatar_url,q.profile_id,coalesce(w.level,0) level,0::bigint confirmed_gift_value
 from famo_private.broadcast_members m join famo_private.broadcast_presence pr using(broadcast_id,user_id) join public.profiles q on q.id=m.user_id left join public.wallets w on w.user_id=m.user_id
 where m.broadcast_id=b.id and m.admitted and pr.connected and famo_private.broadcast_allowed(m.user_id,b) and famo_private.collaboration_allowed(a,m.user_id)
 and b.state<>'ended' and b.observed_at>clock_timestamp()-interval '30 seconds' order by level desc,rank_join_at,m.user_id limit 100 offset greatest(0,p_offset))x;
$$;
revoke all on function famo_private.broadcast_audience(uuid,famo_private.broadcasts,int) from public,anon,authenticated,service_role;
create or replace function famo_private.broadcast_state(a uuid,p_id uuid) returns jsonb language plpgsql set search_path='' as $$
declare b famo_private.broadcasts; result jsonb;begin
 select * into b from famo_private.broadcasts where id=p_id;
 if not found or not famo_private.broadcast_allowed(a,b) then raise exception 'broadcast_unavailable';end if;
 select jsonb_build_object('broadcast',to_jsonb(b)-array['request_id','lease_id','lease_until'],
 'host',jsonb_build_object('id',p.id,'name',p.name,'avatar_url',p.avatar_url,'profile_id',p.profile_id),
 'self',(select to_jsonb(m)-'issued_at' from famo_private.broadcast_members m where m.broadcast_id=b.id and m.user_id=a),
 'hostIdentity',(select identity from famo_private.broadcast_members where broadcast_id=b.id and role='host'),
 'mediaCleanupPending',exists(select 1 from famo_private.broadcast_media_jobs where broadcast_id=b.id and done_at is null),
 'watching',(select count(*) from famo_private.broadcast_presence pr join famo_private.broadcast_members m using(broadcast_id,user_id) where pr.broadcast_id=b.id and pr.connected and m.admitted and m.role='viewer' and m.joined_at is null and b.state<>'ended' and b.observed_at>clock_timestamp()-interval '30 seconds'),
 'joined',(select count(*) from famo_private.broadcast_presence pr join famo_private.broadcast_members m using(broadcast_id,user_id) where pr.broadcast_id=b.id and pr.connected and m.admitted and m.role='viewer' and m.joined_at is not null and b.state<>'ended' and b.observed_at>clock_timestamp()-interval '30 seconds'),
 'audience',famo_private.broadcast_audience(a,b),
 'guests',(select coalesce(jsonb_agg(jsonb_build_object('user_id',m.user_id,'identity',m.identity,'seat',m.seat,'name',q.name,'avatar_url',q.avatar_url,'moderator',m.moderator,'mic_blocked',m.mic_blocked,'connected',coalesce(pr.connected,false)) order by m.seat),'[]') from famo_private.broadcast_members m join public.profiles q on q.id=m.user_id left join famo_private.broadcast_presence pr using(broadcast_id,user_id) where m.broadcast_id=b.id and m.admitted and m.role='guest' and famo_private.collaboration_allowed(a,m.user_id)),
 'giftRecipients',(select coalesce(jsonb_agg(x),'[]') from (select b.host_id user_id,'host'::text role where b.state<>'ended'
 union all select gm.user_id,'guest' from famo_private.broadcast_members gm join famo_private.broadcast_presence gp using(broadcast_id,user_id) where gm.broadcast_id=b.id and gm.role='guest' and gm.admitted and gm.seat is not null and gp.connected and b.state<>'ended' and b.observed_at>clock_timestamp()-interval '30 seconds' and famo_private.broadcast_allowed(gm.user_id,b))x),
 'requests',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (select r.id,r.user_id,r.kind,r.expires_at,q.name,case when r.status='pending' and (r.expires_at<=clock_timestamp() or b.state='ended') then 'expired' else r.status end status from famo_private.broadcast_guest_requests r join public.profiles q on q.id=r.user_id where r.broadcast_id=b.id and (a=b.host_id or r.user_id=a or exists(select 1 from famo_private.broadcast_members mm where mm.broadcast_id=b.id and mm.user_id=a and mm.admitted and mm.moderator)) order by r.created_at desc limit 50)x),
 'access',case when a=b.host_id then (select coalesce(jsonb_agg(jsonb_build_object('user_id',x.user_id,'name',pr.name)),'[]') from famo_private.broadcast_access x join public.profiles pr on pr.id=x.user_id where x.broadcast_id=b.id and x.revoked_at is null) else '[]'::jsonb end)
 into result from public.profiles p where p.id=b.host_id;
 return result;
end$$;
-- Rotate media identities on every publishing-rights transition. Old grants are
-- revoked through durable cleanup before any replacement credential is issued.
create function famo_private.broadcast_change_media(bid uuid,target uuid,next_role text,next_seat int,next_muted boolean default false) returns void language plpgsql set search_path='' as $$
declare m famo_private.broadcast_members;begin
 select * into m from famo_private.broadcast_members where broadcast_id=bid and user_id=target for update;
 if not found or m.role='host' then raise exception 'broadcast_invalid';end if;
 insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(bid,'remove',jsonb_build_array(m.identity));
 update famo_private.broadcast_members set role=next_role,seat=next_seat,mic_blocked=next_muted,identity=gen_random_uuid()::text where broadcast_id=bid and user_id=target;
 update famo_private.broadcast_presence set connected=false where broadcast_id=bid and user_id=target;
 update famo_private.broadcasts set main_stage_user_id=null where id=bid and main_stage_user_id=target and next_role<>'guest';
end$$;
revoke all on function famo_private.broadcast_change_media(uuid,uuid,text,int,boolean) from public,anon,authenticated,service_role;
create function famo_private.broadcast_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare b famo_private.broadcasts;m famo_private.broadcast_members;t famo_private.broadcast_members;r famo_private.broadcast_guest_requests;target uuid;is_mod boolean;seat_no int;result jsonb;msg famo_private.broadcast_chat;
begin
 if p_actor is null or not exists(select 1 from public.profiles where id=p_actor and not coalesce(is_blocked,false)) then raise exception 'broadcast_auth_required';end if;
 perform famo_private.broadcast_expire();
 if p_action='invitations' then
 return jsonb_build_object('invitations',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
 select ri.id,ri.broadcast_id as session_id,'live'::text kind,bi.title,p.name,p.avatar_url,ri.created_at,ri.expires_at,ri.expires_at valid_until,
 case when ri.status='pending' and bi.state='ended' then 'cancelled' when ri.status='pending' and ri.expires_at<=clock_timestamp() then 'expired' else ri.status end status
 from famo_private.broadcast_guest_requests ri join famo_private.broadcasts bi on bi.id=ri.broadcast_id join public.profiles p on p.id=bi.host_id
 where ri.kind='invite' and ri.user_id=p_actor and famo_private.broadcast_allowed(p_actor,bi) order by ri.created_at desc limit 100)x));
 end if;
 if p_action='mine' then return jsonb_build_object('broadcasts',(select coalesce(jsonb_agg(x),'[]') from (select id,title,state,visibility,created_at,started_at,ended_at from famo_private.broadcasts d where host_id=p_actor and famo_private.broadcast_allowed(p_actor,d) order by created_at desc limit 20)x));end if;
 if p_action in ('discover','create') then return famo_private.broadcast_core_api(p_actor,p_action,p_body);end if;
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
 if not found or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
 if not b.qa_test then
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
 if p_action in ('start','allow','revoke','leave') then
 result=famo_private.broadcast_core_api(p_actor,p_action,p_body);
 if p_action in ('leave','revoke') then
 target=case when p_action='leave' then p_actor else (p_body->>'userId')::uuid end;
 if target<>b.host_id then
 update famo_private.broadcast_members set joined_at=null,moderator=false,role='viewer',seat=null,mic_blocked=false where broadcast_id=b.id and user_id=target;
 update famo_private.broadcasts set main_stage_user_id=null where id=b.id and main_stage_user_id=target;
 end if;
 end if;
 return famo_private.broadcast_state(p_actor,b.id);
 end if;
 if p_action='join' then
 if p_actor=b.host_id then return famo_private.broadcast_core_api(p_actor,'join',p_body);end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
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
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 if not b.host_connected or b.observed_at<clock_timestamp()-interval '15 seconds' then raise exception 'broadcast_host_disconnected';end if;
 target=(p_body->>'userId')::uuid;
 if target=b.host_id or not famo_private.collaboration_allowed(p_actor,target) then raise exception 'broadcast_unavailable';end if;
 if b.visibility='private' then perform famo_private.broadcast_core_api(p_actor,'allow',p_body);end if;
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
 elsif p_action in ('stage_delegate','stage_reclaim') then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 if not b.host_connected or b.state<>'live' or b.observed_at<clock_timestamp()-interval '15 seconds' then raise exception 'broadcast_host_disconnected';end if;
 target=case when p_action='stage_reclaim' then null else (p_body->>'userId')::uuid end;
 if target is not null and not exists(select 1 from famo_private.broadcast_members mm join famo_private.broadcast_presence pr using(broadcast_id,user_id) where mm.broadcast_id=b.id and mm.user_id=target and mm.role='guest' and mm.admitted and pr.connected) then raise exception 'broadcast_invalid';end if;
 update famo_private.broadcasts set main_stage_user_id=target where id=b.id;
 else raise exception 'broadcast_invalid';end if;
 insert into famo_private.broadcast_social_audit(broadcast_id,actor_id,target_id,action) values(b.id,p_actor,coalesce(target,r.user_id),p_action);
 return famo_private.broadcast_state(p_actor,b.id);
end$$;
revoke all on function famo_private.broadcast_api(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function famo_private.broadcast_api(uuid,text,jsonb) to service_role;
create or replace function public.broadcast_gateway(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb language sql set search_path='' as $$select famo_private.broadcast_api(p_actor,p_action,p_body);$$;

create or replace function famo_private.broadcast_worker(p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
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
  select coalesce(jsonb_agg(jsonb_build_object('identity',m.identity,'role',m.role,'micBlocked',m.mic_blocked)),'[]') into permitted from famo_private.broadcast_members m
   where m.broadcast_id=b.id and m.admitted and m.role in ('host','viewer','guest') and b.state<>'ended' and famo_private.broadcast_allowed(m.user_id,b);
  select coalesce(jsonb_agg(x->>'identity'),'[]') into invalid from jsonb_array_elements(coalesce(p_body->'participants','[]'))x
   where not exists(select 1 from jsonb_array_elements(permitted)p where p->>'identity'=x->>'identity');
  if b.state='ended' then return jsonb_build_object('remove',invalid,'permissions','[]'::jsonb,'ended',true);end if;
  select exists(select 1 from jsonb_array_elements(p_body->'participants')x join famo_private.broadcast_members m on m.identity=x->>'identity'
   where m.broadcast_id=b.id and m.role='host' and x->>'active'='true'),
   exists(select 1 from jsonb_array_elements(p_body->'participants')x join famo_private.broadcast_members m on m.identity=x->>'identity'
   where m.broadcast_id=b.id and m.role='host' and x->>'active'='true' and x->>'media'='true') into host_connected_value,host_media;
  if not host_connected_value and b.main_stage_user_id is not null then
   insert into famo_private.broadcast_social_audit(broadcast_id,action,target_id) values(b.id,'stage_suspended_host_absent',b.main_stage_user_id);
  end if;
  update famo_private.broadcasts set host_connected=host_connected_value,main_stage_user_id=case when host_connected_value then main_stage_user_id else null end where id=b.id;
  if b.state='preparing' and b.start_requested_at is not null and host_connected_value and host_media then
   update famo_private.broadcasts set state='live',started_at=clock_timestamp() where id=b.id;
  elsif b.state='live' and not host_connected_value then
   update famo_private.broadcasts set state='reconnecting',disconnect_deadline=clock_timestamp()+interval '90 seconds' where id=b.id;
  elsif b.state='reconnecting' and host_connected_value and b.disconnect_deadline>clock_timestamp() then
   update famo_private.broadcasts set state='live',disconnect_deadline=null where id=b.id;
  end if;
  update famo_private.broadcast_presence set connected=false where broadcast_id=b.id;
  insert into famo_private.broadcast_presence(broadcast_id,user_id)
  select distinct b.id,m.user_id from jsonb_array_elements(p_body->'participants')x join famo_private.broadcast_members m on m.identity=x->>'identity'
  where m.broadcast_id=b.id and m.admitted and m.role in ('viewer','guest') and x->>'active'='true' and famo_private.broadcast_allowed(m.user_id,b)
  on conflict(broadcast_id,user_id) do update set connected=true,last_seen_at=clock_timestamp();
  select count(*) into count_now from famo_private.broadcast_presence p join famo_private.broadcast_members m using(broadcast_id,user_id) where p.broadcast_id=b.id and p.connected and m.role='viewer';
  update famo_private.broadcasts set viewer_count=count_now,peak_viewers=greatest(peak_viewers,count_now),
   unique_viewers=(select count(*) from famo_private.broadcast_presence where broadcast_id=b.id),observed_at=clock_timestamp(),lease_id=null,lease_until=null where id=b.id;
  return jsonb_build_object('remove',invalid,'permissions',permitted);
 end if;
 raise exception 'broadcast_invalid';
end$$;


create or replace function famo_private.broadcast_end(p_id uuid,p_reason text) returns void
language plpgsql set search_path='' as $$
declare b famo_private.broadcasts;begin
 select * into b from famo_private.broadcasts where id=p_id for update;
 if not found or b.state='ended' then return;end if;
 update famo_private.broadcasts set state='ended',ended_at=case when p_reason='host_timeout' then disconnect_deadline else clock_timestamp() end,
 end_reason=p_reason,viewer_count=0,main_stage_user_id=null,host_connected=false,lease_id=null,lease_until=null where id=b.id;
 update famo_private.broadcast_presence set connected=false where broadcast_id=b.id;
 insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities)
 select b.id,'end',coalesce(jsonb_agg(identity),'[]') from famo_private.broadcast_members where broadcast_id=b.id
 on conflict do nothing;
 update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=b.id and status='pending';
 update famo_private.broadcast_members set admitted=false where broadcast_id=b.id;
end$$;


