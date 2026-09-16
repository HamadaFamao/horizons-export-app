-- Phase A: one authenticated, atomic paid Community message operation.
-- Existing messages and Realtime delivery are retained. No System Event changes.
begin;
set local lock_timeout = '5s';

alter table public.global_messages add column if not exists request_id uuid;
create unique index if not exists global_messages_sender_request_key
  on public.global_messages(user_id, request_id) where request_id is not null;
create index if not exists global_messages_sender_created_idx
  on public.global_messages(user_id, created_at desc);

create or replace function public.send_community_global_message(
  p_room_id uuid, p_message text, p_request_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  v_actor uuid := auth.uid();
  v_text text := btrim(p_message);
  v_balance integer;
  v_previous public.global_messages%rowtype;
  v_message public.global_messages%rowtype;
  v_now timestamptz;
  v_last timestamptz;
begin
  if v_actor is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_request_id is null or p_room_id is null or v_text is null
     or char_length(v_text) not between 1 and 100 then
    raise exception 'invalid_message' using errcode = '22023';
  end if;
  -- Serialize all requests by this sender, including retries on another device.
  select coins into v_balance from public.wallets where user_id = v_actor for update;
  if not found then raise exception 'insufficient_coins' using errcode = 'P0001'; end if;
  select * into v_previous from public.global_messages
    where user_id = v_actor and request_id = p_request_id;
  if found then
    if v_previous.room_id is distinct from p_room_id or v_previous.message is distinct from v_text then
      raise exception 'request_conflict' using errcode = '22023';
    end if;
    return jsonb_build_object('success',true,'id',v_previous.id,'replayed',true,
      'next_allowed_at',v_previous.created_at + interval '5 minutes');
  end if;
  if public.room_voice_access(p_room_id) is distinct from true then
    raise exception 'room_access_denied' using errcode = '42501';
  end if;
  v_now := clock_timestamp();
  select max(created_at) into v_last from public.global_messages where user_id = v_actor;
  if v_last is not null and v_now < v_last + interval '5 minutes' then
    return jsonb_build_object('success',false,'error','cooldown',
      'next_allowed_at',v_last + interval '5 minutes');
  end if;
  if coalesce(v_balance,0) < 100 then raise exception 'insufficient_coins'; end if;
  update public.wallets set coins = coins - 100, updated_at = v_now where user_id = v_actor;
  insert into public.global_messages(user_id,room_id,message,coins_spent,created_at,request_id)
    values(v_actor,p_room_id,v_text,100,v_now,p_request_id) returning * into v_message;
  insert into public.wallet_events(user_id,event_type,coins_delta,description,meta)
    values(v_actor,'community_global_message',-100,'Community global message',
      jsonb_build_object('message_id',v_message.id,'request_id',p_request_id,'room_id',p_room_id));
  return jsonb_build_object('success',true,'id',v_message.id,'replayed',false,
    'next_allowed_at',v_now + interval '5 minutes');
end;
$fn$;
revoke all on function public.send_community_global_message(uuid,text,uuid) from public,anon;
grant execute on function public.send_community_global_message(uuid,text,uuid) to authenticated;

-- Close old INSERT/UPDATE/DELETE routes; retain the existing authenticated read policy.
drop policy if exists "Users can insert own global messages" on public.global_messages;
revoke insert,update,delete,truncate,references,trigger on public.global_messages from public,anon,authenticated;
do $acl$
declare c record;
begin
  for c in select attname from pg_attribute where attrelid='public.global_messages'::regclass
    and attnum>0 and not attisdropped loop
    execute format('revoke insert (%I), update (%I), references (%I) on public.global_messages from public,anon,authenticated',c.attname,c.attname,c.attname);
  end loop;
end;
$acl$;
commit;
