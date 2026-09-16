begin;
set local lock_timeout='5s';

-- Existing operational Admin/Agent transfers remain untouched.
create or replace function public.purchase_recharge_package(p_package_id integer)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
begin
  return jsonb_build_object('success',false,'error','online_purchase_unavailable');
end;
$fn$;
revoke all on function public.purchase_recharge_package(integer) from public,anon;
grant execute on function public.purchase_recharge_package(integer) to authenticated;

create or replace function public.cancel_spin_session(p_session_id uuid,p_user_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare
  s public.room_spin_sessions%rowtype;
  p record;
begin
  if auth.uid() is null or auth.uid() is distinct from p_user_id then
    raise exception 'not_authorized' using errcode='42501';
  end if;
  select * into s from public.room_spin_sessions where id=p_session_id for update;
  if not found then return jsonb_build_object('success',false,'error','Session not found'); end if;
  if s.created_by is distinct from auth.uid() then raise exception 'not_authorized' using errcode='42501'; end if;
  if s.status='cancelled' then return jsonb_build_object('success',true,'replayed',true); end if;
  if s.status is distinct from 'waiting' then
    return jsonb_build_object('success',false,'error','Cannot cancel after start');
  end if;
  for p in select user_id from public.room_spin_players where session_id=s.id
    and refunded_at is null order by user_id for update loop
    update public.wallets set coins=coins+s.entry_cost,updated_at=clock_timestamp() where user_id=p.user_id;
    if not found then raise exception 'refund_wallet_missing'; end if;
    update public.room_spin_players set refunded_at=clock_timestamp() where session_id=s.id and user_id=p.user_id;
    insert into public.wallet_events(user_id,event_type,coins_delta,description,meta)
      values(p.user_id,'spin_refund',s.entry_cost,'Spin cancelled before start',jsonb_build_object('session_id',s.id,'actor_id',auth.uid()));
  end loop;
  update public.room_spin_sessions set status='cancelled',cancelled_at=clock_timestamp() where id=s.id;
  return jsonb_build_object('success',true,'replayed',false);
end;
$fn$;
revoke all on function public.cancel_spin_session(uuid,uuid) from public,anon;
grant execute on function public.cancel_spin_session(uuid,uuid) to authenticated;
commit;
