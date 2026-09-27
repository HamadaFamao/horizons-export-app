begin;
set local lock_timeout='5s';
alter table public.global_messages add column broadcast_id uuid references famo_private.broadcasts(id);
alter table public.global_messages add constraint global_message_one_context check(not(room_id is not null and broadcast_id is not null)) not valid;

-- Extract the currently deployed paid operation rather than inventing another
-- charging path. Room callers retain their signature and access checks. Both
-- contexts share wallet serialization, price, cooldown and request identity.
do $$declare original text; definition text; marker text;begin
 original:=pg_get_functiondef('public.send_community_global_message(uuid,text,uuid)'::regprocedure);
 if position('coins - 100' in original)=0 or position('interval ''5 minutes''' in original)=0
 or position('public.room_voice_access(p_room_id)' in original)=0 then
  raise exception 'community_message_contract_drift';end if;
 foreach marker in array array[
  'p_request_id is null or p_room_id is null or v_text is null',
  'v_previous.room_id is distinct from p_room_id or v_previous.message',
  'select coins into v_balance from public.wallets',
  'if public.room_voice_access(p_room_id) is distinct from true then',
  'global_messages(user_id,room_id,message,coins_spent,created_at,request_id)',
  'values(v_actor,p_room_id,v_text,100,v_now,p_request_id)',
  '''room_id'',p_room_id)'
 ] loop
  if position(marker in original)=0 then raise exception 'community_message_definition_drift';end if;
 end loop;
 definition:=replace(original,'public.send_community_global_message(p_room_id uuid, p_message text, p_request_id uuid)',
 'famo_private.send_context_global_message(p_room_id uuid, p_message text, p_request_id uuid, p_broadcast_id uuid)');
 if definition=original then raise exception 'community_message_signature_drift';end if;
 definition:=replace(definition,'p_request_id is null or p_room_id is null or v_text is null',
 'p_request_id is null or (p_room_id is null) = (p_broadcast_id is null) or v_text is null');
 definition:=replace(definition,'v_previous.room_id is distinct from p_room_id or v_previous.message',
 'v_previous.room_id is distinct from p_room_id or v_previous.broadcast_id is distinct from p_broadcast_id or v_previous.message');
 -- Broadcast mutation paths lock Session before wallet; use the same order.
 definition:=replace(definition,'select coins into v_balance from public.wallets',
 'if p_broadcast_id is not null then perform famo_private.assert_global_broadcast_access(v_actor,p_broadcast_id);end if;
  select coins into v_balance from public.wallets');
 definition:=replace(definition,'if public.room_voice_access(p_room_id) is distinct from true then',
 'if p_broadcast_id is null and public.room_voice_access(p_room_id) is distinct from true then');
 definition:=replace(definition,'global_messages(user_id,room_id,message,coins_spent,created_at,request_id)',
 'global_messages(user_id,room_id,message,coins_spent,created_at,request_id,broadcast_id)');
 definition:=replace(definition,'values(v_actor,p_room_id,v_text,100,v_now,p_request_id)',
 'values(v_actor,p_room_id,v_text,100,v_now,p_request_id,p_broadcast_id)');
 definition:=replace(definition,'''room_id'',p_room_id)',
 '''room_id'',p_room_id,''broadcast_id'',p_broadcast_id)');
 execute definition;
end$$;

create function famo_private.assert_global_broadcast_access(actor uuid,session_id uuid)
returns void language plpgsql set search_path='' as $$
declare b famo_private.broadcasts;
begin
 select * into b from famo_private.broadcasts where id=session_id for update;
 if not found or b.state not in ('live','reconnecting') or not famo_private.broadcast_allowed(actor,b)
 or not exists(select 1 from auth.users where id=actor and deleted_at is null and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=now()))
 or (actor<>b.host_id and not exists(select 1 from famo_private.broadcast_members
  where broadcast_id=b.id and user_id=actor and admitted and joined_at is not null and not chat_muted)) then
  raise exception 'broadcast_access_denied' using errcode='42501';
 end if;
end$$;
revoke all on function famo_private.assert_global_broadcast_access(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function famo_private.send_context_global_message(uuid,text,uuid,uuid) from public,anon,authenticated,service_role;

create or replace function public.send_community_global_message(p_room_id uuid,p_message text,p_request_id uuid)
returns jsonb language sql security definer set search_path='' as $$
 select famo_private.send_context_global_message(p_room_id,p_message,p_request_id,null);
$$;
create function public.send_broadcast_global_message(p_broadcast_id uuid,p_message text,p_request_id uuid)
returns jsonb language sql security definer set search_path='' as $$
 select famo_private.send_context_global_message(null,p_message,p_request_id,p_broadcast_id);
$$;
revoke all on function public.send_broadcast_global_message(uuid,text,uuid) from public,anon;
grant execute on function public.send_broadcast_global_message(uuid,text,uuid) to authenticated;
commit;
