-- Approved Broadcast extension of the existing Room Gift economy. No backfill.
begin;
set local lock_timeout='5s';
alter table public.sent_gifts add column broadcast_id uuid references famo_private.broadcasts(id),
 add column channel_id uuid references famo_private.broadcast_channels(id);
create index sent_gifts_broadcast_recipient on public.sent_gifts(broadcast_id,recipient_id,created_at) where broadcast_id is not null;
create index sent_gifts_channel_supporter on public.sent_gifts(channel_id,sender_id,created_at) where channel_id is not null;

create table famo_private.broadcast_gift_events(
 id bigint generated always as identity primary key,
 broadcast_id uuid not null references famo_private.broadcasts(id),
 channel_id uuid not null references famo_private.broadcast_channels(id),
 sender_id uuid not null references public.profiles(id),
 recipient_id uuid not null references public.profiles(id),
 sent_gift_id bigint not null unique references public.sent_gifts(id),
 created_at timestamptz not null default clock_timestamp()
);
alter table famo_private.broadcast_gift_events enable row level security;
revoke all on famo_private.broadcast_gift_events from public,anon,authenticated,service_role;
create index broadcast_gift_events_session on famo_private.broadcast_gift_events(broadcast_id,id);
create trigger broadcast_gift_signal after insert on famo_private.broadcast_gift_events for each row execute function famo_private.broadcast_signal();

-- Broadcast delivery must not create/unlock a private Chat. All other sent_gifts
-- triggers (including the existing 20% Agency commission) remain unchanged.
do $$ declare d text; begin
 d=pg_get_functiondef('public.create_gift_message_from_sent_gift()'::regprocedure);
 if strpos(d,'begin')=0 then raise exception 'gift_message_baseline_changed';end if;
 d=regexp_replace(d,'begin','begin if NEW.broadcast_id is not null then return NEW; end if;');
 execute d;
end $$;

-- Extract the actual installed Room settlement implementation rather than copy
-- its money formulas into an independent Live engine. Fail closed on drift.
do $$ declare d text; original text; old_event text; new_event text; begin
 original=pg_get_functiondef('public.send_live_room_gift(uuid,uuid,bigint,text)'::regprocedure);
 d=replace(original,'public.send_live_room_gift(p_room_id uuid, p_receiver_id uuid, p_gift_id bigint, p_message text DEFAULT NULL::text)',
 'famo_private.settle_stage_gift(p_room_id uuid, p_receiver_id uuid, p_gift_id bigint, p_message text DEFAULT NULL::text, p_broadcast_id uuid DEFAULT NULL::uuid, p_channel_id uuid DEFAULT NULL::uuid)');
 if d=original then raise exception 'gift_settlement_signature_changed';end if;
 if strpos(d,'message, created_at')=0 or strpos(d,'p_message, now()')=0 then raise exception 'gift_settlement_insert_changed';end if;
 d=replace(d,'message, created_at','message, created_at, broadcast_id, channel_id');
 d=replace(d,'p_message, now()','p_message, now(), p_broadcast_id, p_channel_id');
 old_event=substring(d from 'INSERT INTO live_room_gift_events[\s\S]*?RETURNING id INTO v_event_id;');
 if old_event is null then raise exception 'gift_settlement_event_changed';end if;
 new_event='IF p_broadcast_id IS NULL THEN '||old_event||'
 ELSE
 INSERT INTO famo_private.broadcast_gift_events(broadcast_id,channel_id,sender_id,recipient_id,sent_gift_id)
 VALUES(p_broadcast_id,p_channel_id,v_sender_id,p_receiver_id,v_sent_gift_id) RETURNING id INTO v_event_id;
 END IF;';
 d=replace(d,old_event,new_event);execute d;
end $$;
revoke all on function famo_private.settle_stage_gift(uuid,uuid,bigint,text,uuid,uuid) from public,anon,authenticated,service_role;
create or replace function public.send_live_room_gift(p_room_id uuid,p_receiver_id uuid,p_gift_id bigint,p_message text default null)
returns jsonb language sql security definer set search_path='' as $$
 select famo_private.settle_stage_gift(p_room_id,p_receiver_id,p_gift_id,p_message);
$$;
revoke all on function public.send_live_room_gift(uuid,uuid,bigint,text) from public,anon,authenticated;

-- Preserve all existing request paths behind the same public ingress.
alter function public.send_gift_request(uuid,text,jsonb) set schema famo_private;
alter function famo_private.send_gift_request(uuid,text,jsonb) rename to legacy_gift_request;
revoke all on function famo_private.legacy_gift_request(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.send_gift_request(p_request_id uuid,p_operation text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid=auth.uid(); b famo_private.broadcasts; m famo_private.broadcast_members;
 previous famo_private.gift_requests; recipient uuid; result jsonb; wallet_count int;
begin
 if p_operation is distinct from 'broadcast' then return famo_private.legacy_gift_request(p_request_id,p_operation,p_payload);end if;
 if a is null then raise exception 'not_authorized' using errcode='42501';end if;
 if p_request_id is null or jsonb_typeof(p_payload) is distinct from 'object'
  or p_payload->>'p_broadcast_id' is null or p_payload->>'p_receiver_id' is null or p_payload->>'p_gift_id' is null
  or p_payload-array['p_broadcast_id','p_receiver_id','p_gift_id','p_message']<>'{}'::jsonb
  or length(coalesce(p_payload->>'p_message',''))>500 then raise exception 'invalid_gift_request';end if;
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
 if not b.qa_test or not famo_private.broadcast_qa_allowed(a) or not coalesce(famo_private.broadcast_allowed(a,b),false) then raise exception 'broadcast_unavailable';end if;
 if b.channel_id is null or b.state not in ('live','reconnecting') or (b.host_away and b.away_deadline<=clock_timestamp())
  or (b.state='reconnecting' and b.disconnect_deadline<=clock_timestamp()) then raise exception 'broadcast_not_started';end if;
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
 result=famo_private.settle_stage_gift(null,recipient,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message',b.id,b.channel_id);
 if result is null or result->>'success' is distinct from 'true' then raise exception '%',coalesce(result->>'error','gift_delivery_failed');end if;
 result=result||jsonb_build_object('broadcast_id',b.id,'channel_id',b.channel_id,'sender_id',a,'recipient_id',recipient);
 insert into famo_private.gift_requests(actor_id,request_id,operation,payload,result) values(a,p_request_id,p_operation,p_payload,result);
 return jsonb_build_object('result',result,'replayed',false);
end $$;
revoke all on function public.send_gift_request(uuid,text,jsonb) from public,anon;
grant execute on function public.send_gift_request(uuid,text,jsonb) to authenticated;
commit;
