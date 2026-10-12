-- LOCAL CANDIDATE ONLY. No migration, public endpoint, role grants or app connection.
-- Install only through the owned loopback harness after predecessor checks.
do $$begin
 if session_user <> 'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet
 then raise exception 'competition_local_candidate_only';end if;
end $$;
alter table public.staff_user_permissions
 add column can_view_competitions boolean,
 add column can_manage_competitions boolean,
 add column can_publish_competitions boolean,
 add column can_review_competition_results boolean;
alter table public.admin_role_permissions
 add column can_view_competitions boolean not null default false,
 add column can_manage_competitions boolean not null default false,
 add column can_publish_competitions boolean not null default false,
 add column can_review_competition_results boolean not null default false;

create function famo_private.competition_actor_is_eligible() returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists (
  select 1 from public.profiles p join auth.users a on a.id=p.id
  where p.id=auth.uid() and not coalesce(p.is_blocked,false)
  and (a.banned_until is null or a.banned_until<=now())
  and not exists(select 1 from public.user_bans b where b.user_id=p.id
   and b.is_active and (b.banned_until is null or b.banned_until>now()))
  and (nullif(nullif(p.staff_role,''),'none') is not null or public.is_admin(p.id))
 )
$$;

create function famo_private.competition_permissions() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
 'can_view_competitions',coalesce((select coalesce(s.can_view_competitions,r.can_view_competitions,false)
  from public.profiles p left join public.staff_user_permissions s on s.user_id=p.id
  left join public.admin_role_permissions r on r.role=p.staff_role
  where p.id=auth.uid() and famo_private.competition_actor_is_eligible()),false),
 'can_manage_competitions',coalesce((select coalesce(s.can_manage_competitions,r.can_manage_competitions,false)
  from public.profiles p left join public.staff_user_permissions s on s.user_id=p.id
  left join public.admin_role_permissions r on r.role=p.staff_role
  where p.id=auth.uid() and famo_private.competition_actor_is_eligible()),false),
 'can_publish_competitions',coalesce((select coalesce(s.can_publish_competitions,r.can_publish_competitions,false)
  from public.profiles p left join public.staff_user_permissions s on s.user_id=p.id
  left join public.admin_role_permissions r on r.role=p.staff_role
  where p.id=auth.uid() and famo_private.competition_actor_is_eligible()),false),
 'can_review_competition_results',coalesce((select coalesce(s.can_review_competition_results,r.can_review_competition_results,false)
  from public.profiles p left join public.staff_user_permissions s on s.user_id=p.id
  left join public.admin_role_permissions r on r.role=p.staff_role
  where p.id=auth.uid() and famo_private.competition_actor_is_eligible()),false))
$$;
create function famo_private.require_competition_permission(p_permission text) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
 if p_permission is null or p_permission not in ('can_view_competitions','can_manage_competitions','can_publish_competitions','can_review_competition_results')
 or auth.uid() is null or not coalesce((famo_private.competition_permissions()->>p_permission)::boolean,false)
 then raise exception 'competition_not_authorized' using errcode='42501';end if;
 return true;
end $$;

-- A distinct name avoids making the existing overloaded setter resolution worse.
-- Authorization uses the existing Staff management authority, never a client actor/role.
create function famo_private.set_competition_staff_overrides(p_user_id uuid,p_overrides jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not famo_private.competition_actor_is_eligible() or not coalesce(public.is_admin(auth.uid()),false)
 then raise exception 'competition_staff_update_not_authorized' using errcode='42501';end if;
 if p_user_id is null or p_overrides is null or jsonb_typeof(p_overrides)<>'object'
 then raise exception 'competition_staff_overrides_invalid' using errcode='22023';end if;
 if exists(select 1 from jsonb_each(p_overrides) x where x.key not in ('can_view_competitions','can_manage_competitions','can_publish_competitions','can_review_competition_results')
 or jsonb_typeof(x.value) not in('boolean','null'))
 then raise exception 'competition_staff_overrides_invalid' using errcode='22023';end if;
 -- Serialize changes to this target without editing its profile or role.
 perform 1 from public.profiles p join auth.users a on a.id=p.id where p.id=p_user_id for update of p;
 if not found then raise exception 'competition_staff_target_missing' using errcode='22023';end if;
 insert into public.staff_user_permissions(user_id,can_view_competitions,can_manage_competitions,can_publish_competitions,can_review_competition_results,updated_at,updated_by)
 values(p_user_id,(p_overrides->>'can_view_competitions')::boolean,(p_overrides->>'can_manage_competitions')::boolean,(p_overrides->>'can_publish_competitions')::boolean,(p_overrides->>'can_review_competition_results')::boolean,clock_timestamp(),auth.uid())
 on conflict(user_id) do update set
 can_view_competitions=case when p_overrides?'can_view_competitions' then excluded.can_view_competitions else staff_user_permissions.can_view_competitions end,
 can_manage_competitions=case when p_overrides?'can_manage_competitions' then excluded.can_manage_competitions else staff_user_permissions.can_manage_competitions end,
 can_publish_competitions=case when p_overrides?'can_publish_competitions' then excluded.can_publish_competitions else staff_user_permissions.can_publish_competitions end,
 can_review_competition_results=case when p_overrides?'can_review_competition_results' then excluded.can_review_competition_results else staff_user_permissions.can_review_competition_results end,
 updated_at=excluded.updated_at,updated_by=excluded.updated_by;
 select jsonb_build_object('can_view_competitions',s.can_view_competitions,'can_manage_competitions',s.can_manage_competitions,'can_publish_competitions',s.can_publish_competitions,'can_review_competition_results',s.can_review_competition_results)
 into result from public.staff_user_permissions s where s.user_id=p_user_id;
 return jsonb_build_object('success',true,'user_id',p_user_id,'overrides',result);
end $$;
revoke all on function famo_private.competition_actor_is_eligible(),
 famo_private.competition_permissions(),famo_private.require_competition_permission(text),
 famo_private.set_competition_staff_overrides(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function famo_private.competition_permissions(),
 famo_private.require_competition_permission(text),
 famo_private.set_competition_staff_overrides(uuid,jsonb) to authenticated;
