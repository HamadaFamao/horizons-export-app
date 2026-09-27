begin;
set local lock_timeout='5s';
-- Same per-unit Room settlement and rounding, one atomic Broadcast intent.
create or replace function public.send_gift_request(p_request_id uuid,p_operation text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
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
 for unit in 1..quantity loop
 result=famo_private.settle_stage_gift(null,recipient,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message',b.id,b.channel_id);
 if result is null or result->>'success' is distinct from 'true' then raise exception '%',coalesce(result->>'error','gift_delivery_failed');end if;
 end loop;
 result=result||jsonb_build_object('quantity',quantity,'broadcast_id',b.id,'channel_id',b.channel_id,'sender_id',a,'recipient_id',recipient);
 insert into famo_private.gift_requests(actor_id,request_id,operation,payload,result) values(a,p_request_id,p_operation,p_payload,result);
 return jsonb_build_object('result',result,'replayed',false);
end $$;
revoke all on function public.send_gift_request(uuid,text,jsonb) from public,anon;
grant execute on function public.send_gift_request(uuid,text,jsonb) to authenticated;
commit;
