-- Narrow new ingress. Existing settlement/debit/reward/commission is untouched.
begin;
set local lock_timeout='5s';
alter function public.send_gift_request(uuid,text,jsonb) set schema famo_private;
alter function famo_private.send_gift_request(uuid,text,jsonb) rename to pre_live_pk_gift_request;
revoke all on function famo_private.pre_live_pk_gift_request(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.send_gift_request(p_request_id uuid,p_operation text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid=auth.uid();p uuid;bid uuid;recipient uuid;quantity int;unit int;gid bigint;
 s famo_private.live_pk_sessions;b famo_private.broadcasts;r famo_private.broadcasts;side_name text;
 prior famo_private.gift_requests;receipt jsonb;answer jsonb;receipts jsonb='[]';g public.sent_gifts;accepted timestamptz;scored bigint=0;
begin
 if p_operation is distinct from 'live_pk' then return famo_private.pre_live_pk_gift_request(p_request_id,p_operation,p_payload);end if;
 if a is null or not famo_private.live_pk_enabled(a) then raise exception 'pk_unavailable' using errcode='42501';end if;
 if p_request_id is null or jsonb_typeof(p_payload) is distinct from 'object'
 or p_payload-array['p_pk_id','p_broadcast_id','p_receiver_id','p_gift_id','p_quantity','p_message']<>'{}'::jsonb
 or length(coalesce(p_payload->>'p_message',''))>500
 or (p_payload ? 'p_quantity' and (jsonb_typeof(p_payload->'p_quantity')<>'number' or (p_payload->>'p_quantity')!~'^[0-9]{1,4}$')) then raise exception 'invalid_gift_request';end if;
 p=(p_payload->>'p_pk_id')::uuid;bid=(p_payload->>'p_broadcast_id')::uuid;recipient=(p_payload->>'p_receiver_id')::uuid;gid=(p_payload->>'p_gift_id')::bigint;quantity=coalesce((p_payload->>'p_quantity')::int,1);
 if p is null or bid is null or recipient is null or gid is null or quantity not between 1 and 9999 or recipient=a then raise exception 'invalid_gift_request';end if;
 perform pg_advisory_xact_lock(7220922,1);
 -- Deterministic broadcast ordering also serializes against ordinary End/ban.
 perform 1 from famo_private.broadcasts where id in(select broadcast_id from famo_private.live_pk_sides where pk_id=p) order by id for update;
 select * into s from famo_private.live_pk_sessions where id=p for update;
 if not found then raise exception 'pk_unavailable';end if;
 perform 1 from public.profiles where id=a for update;
 select * into prior from famo_private.gift_requests where actor_id=a and request_id=p_request_id;
 if found then
 if prior.operation<>p_operation or prior.payload<>p_payload then raise exception 'gift_request_conflict';end if;
 return jsonb_build_object('result',prior.result,'replayed',true);end if;
 if s.state not in('countdown','battle') or s.starts_at>clock_timestamp() or s.ends_at<=clock_timestamp() or not famo_private.live_pk_access(a,p,false) then raise exception 'pk_scoring_closed';end if;
 select x.* into b from famo_private.broadcasts x join famo_private.live_pk_sides q on q.broadcast_id=x.id where q.pk_id=p and x.id=bid;
 if not found or not exists(select 1 from famo_private.broadcast_members m where m.broadcast_id=bid and m.user_id=a and m.admitted and (a=b.host_id or m.joined_at is not null)) then raise exception 'broadcast_join_required';end if;
 select x.* into r from famo_private.live_pk_sides q join famo_private.broadcasts x on x.id=q.broadcast_id where q.pk_id=p and q.host_id=recipient;
 select side into side_name from famo_private.live_pk_sides where pk_id=p and host_id=recipient;
 if r.id is null or not famo_private.live_pk_eligible(recipient,r,false) then raise exception 'gift_recipient_unavailable';end if;
 if exists(select 1 from famo_private.live_pk_sides where pk_id=p and unavailable_since+interval '30 seconds'<=clock_timestamp()) then raise exception 'pk_unavailable';end if;
 perform 1 from public.wallets where user_id in(a,recipient) order by user_id for update;
 if (select count(*) from public.wallets where user_id in(a,recipient))<>2 then raise exception 'gift_wallet_missing';end if;
 for unit in 1..quantity loop
 receipt=famo_private.settle_stage_gift(null,recipient,gid,p_payload->>'p_message',r.id,r.channel_id);
 if receipt is null or receipt->>'success' is distinct from 'true' then raise exception '%',coalesce(receipt->>'error','gift_delivery_failed');end if;
 select * into strict g from public.sent_gifts where id=(receipt->>'sent_gift_id')::bigint;
 if g.sender_id<>a or g.recipient_id<>recipient or g.broadcast_id<>r.id then raise exception 'gift_provenance_invalid';end if;
 accepted=clock_timestamp();
 if accepted>=s.starts_at and accepted<s.ends_at then
 insert into famo_private.live_pk_gifts(pk_id,sent_gift_id,side,sender_id,coins_spent,accepted_at) values(p,g.id,side_name,a,g.coins_spent,accepted);
 scored=scored+g.coins_spent;
 end if;
 receipts=receipts||jsonb_build_array(receipt);
 end loop;
 answer=receipt||jsonb_build_object('pk_id',p,'side',side_name,'recipient_id',recipient,'broadcast_id',r.id,'quantity',quantity,'score_applied',scored,'receipts',receipts);
 insert into famo_private.gift_requests(actor_id,request_id,operation,payload,result) values(a,p_request_id,p_operation,p_payload,answer);
 return jsonb_build_object('result',answer,'replayed',false);
end$$;
revoke all on function public.send_gift_request(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.send_gift_request(uuid,text,jsonb) to authenticated;
commit;
