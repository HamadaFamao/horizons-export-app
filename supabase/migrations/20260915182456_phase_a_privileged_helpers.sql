-- Internal/arbitrary helpers are not user purchase or reward endpoints.
-- Known Admin recharge and daily reward RPCs are preserved.
begin;
set local lock_timeout='5s';
revoke all on function public.add_reward(uuid,integer,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.add_reward(uuid,integer,integer,text,jsonb) to service_role;
revoke all on function public.add_reward_points(uuid,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.add_reward_points(uuid,integer,text,jsonb) to service_role;
revoke all on function public.convert_gems_to_coins_test(uuid,integer) from public,anon,authenticated;
grant execute on function public.convert_gems_to_coins_test(uuid,integer) to service_role;
revoke all on function public.grant_user_reward(text,integer,boolean) from public,anon,authenticated;
grant execute on function public.grant_user_reward(text,integer,boolean) to service_role;
revoke all on function public.process_referral_commission_on_recharge(uuid,integer) from public,anon,authenticated;
grant execute on function public.process_referral_commission_on_recharge(uuid,integer) to service_role;
revoke all on function public.request_gem_withdrawal_test(uuid,integer) from public,anon,authenticated;
grant execute on function public.request_gem_withdrawal_test(uuid,integer) to service_role;
revoke all on function public.save_ludo_move(uuid,uuid,integer,integer,integer,integer,integer,uuid,integer,integer,boolean,uuid,integer) from public,anon,authenticated;
grant execute on function public.save_ludo_move(uuid,uuid,integer,integer,integer,integer,integer,uuid,integer,integer,boolean,uuid,integer) to service_role;
revoke all on function public.update_balance_with_audit(uuid,integer,text,text) from public,anon,authenticated;
grant execute on function public.update_balance_with_audit(uuid,integer,text,text) to service_role;
CREATE OR REPLACE FUNCTION public.guard_profile_staff_authority()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'UPDATE' and new.staff_role is not distinct from old.staff_role
    and new.isadmin is not distinct from old.isadmin
    and new.admin_role is not distinct from old.admin_role then return new; end if;
  if tg_op = 'INSERT' and new.admin_role is null and new.staff_role is null and coalesce(new.isadmin, false) = false then return new; end if;
  -- Trusted service operations and direct database maintenance retain access.
  if auth.role() = 'service_role' or (auth.uid() is null
    and coalesce(current_setting('role', true), 'none') in ('none', 'postgres', 'supabase_admin'))
  then return new; end if;
  if not exists (select 1 from public.profiles where id = auth.uid()
    and (staff_role = 'manager' or isadmin = true))
  then raise exception 'staff_authority_change_requires_manager' using errcode = '42501'; end if;
  return new;
end;
$function$;

drop trigger guard_profile_staff_authority on public.profiles;
create trigger guard_profile_staff_authority before insert or update of staff_role,isadmin,admin_role on public.profiles for each row execute function public.guard_profile_staff_authority();
commit;
