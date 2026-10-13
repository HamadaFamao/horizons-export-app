-- TEST FIXTURE ONLY: exact policy/helper excerpt of the Staff candidate. No production rollout.
create schema staff_fairness_lab;
revoke all on schema staff_fairness_lab from public;

create function staff_fairness_lab.staff_fields(p_staff_role text,p_admin_role text,p_isadmin boolean)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(p_staff_role in ('manager','admin','moderator'),false)
   or coalesce(p_admin_role in ('manager','admin'),false) or coalesce(p_isadmin,false)
$$;

create table staff_fairness_lab.staff_periods (
 user_id uuid not null,
 started_at timestamptz not null,
 ended_at timestamptz,
 primary key(user_id,started_at),
 check(ended_at is null or ended_at >= started_at)
);
alter table staff_fairness_lab.staff_periods enable row level security;
create unique index staff_one_open_period on staff_fairness_lab.staff_periods(user_id) where ended_at is null;

-- Conservative baseline: pre-existing staff activity is excluded, never recredited.
insert into staff_fairness_lab.staff_periods(user_id,started_at)
select id,'-infinity' from public.profiles
where staff_fairness_lab.staff_fields(staff_role,admin_role,isadmin);

create function staff_fairness_lab.track_staff_period() returns trigger
language plpgsql security definer set search_path='' as $$
declare was_staff boolean := false; is_staff boolean; changed_at timestamptz := clock_timestamp();
begin
 if tg_op='UPDATE' then
   was_staff := staff_fairness_lab.staff_fields(old.staff_role,old.admin_role,old.isadmin);
 end if;
 is_staff := staff_fairness_lab.staff_fields(new.staff_role,new.admin_role,new.isadmin);
 if is_staff and not was_staff then
   insert into staff_fairness_lab.staff_periods values(new.id,changed_at,null);
 elsif was_staff and not is_staff then
   update staff_fairness_lab.staff_periods set ended_at=changed_at where user_id=new.id and ended_at is null;
 end if;
 return new;
end $$;
create trigger staff_fairness_history after insert or update of staff_role,admin_role,isadmin
on public.profiles for each row execute function staff_fairness_lab.track_staff_period();

-- Caller must pass authoritative event settlement time, never a client timestamp.
-- NON-LEVEL competition only: never call from XP accrual or level calculation.
-- Current staff excluded. After leaving, competition starts at the latest exit,
-- including after repeated employment. Earlier ordinary-user points stay in
-- history but do not carry into the new competition period. XP is untouched.
-- Unknown subjects/timestamps fail closed.
create function staff_fairness_lab.non_level_competitive_eligible(p_user uuid,p_event_at timestamptz)
returns boolean language sql stable security invoker set search_path='' as $$
 select p_event_at is not null and exists (
   select 1 from public.profiles p where p.id=p_user
   and not staff_fairness_lab.staff_fields(p.staff_role,p.admin_role,p.isadmin)
   and p_event_at >= coalesce((select max(h.ended_at)
     from staff_fairness_lab.staff_periods h where h.user_id=p.id),'-infinity'::timestamptz)
   and not exists(select 1 from staff_fairness_lab.staff_periods h
     where h.user_id=p.id and h.started_at<=p_event_at
     and (h.ended_at is null or p_event_at<h.ended_at))
 )
$$;

-- Private policy inputs remain inaccessible to application roles. No new RPCs.
revoke all on all tables in schema staff_fairness_lab from public;
revoke execute on all functions in schema staff_fairness_lab from public;

-- LOCAL ONLY. Applied after policy-prototype.sql in an isolated test database.
-- Separate tool eligibility from identity, economic value and administrative powers.
create function staff_fairness_lab.current_staff(p_user uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select coalesce((select staff_fairness_lab.staff_fields(staff_role,admin_role,isadmin)
 from public.profiles where id=p_user),false)
$$;
create function staff_fairness_lab.staff_tool_access(p_user uuid,p_tool text) returns boolean
language sql stable security invoker set search_path='' as $$
 select p_tool in ('vip_gift_catalog','shared_chat','family_recording','room_customization')
 and staff_fairness_lab.current_staff(p_user)
$$;
-- A Level leaderboard has no exit cutoff: accumulated Level remains real.
create function staff_fairness_lab.level_rank_eligible(p_user uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.profiles where id=p_user)
 and not staff_fairness_lab.current_staff(p_user)
$$;
-- Both contributors are checked; excludes Staff gifts from ordinary-member scores.
create function staff_fairness_lab.gift_competitive_eligible(p_sender uuid,p_receiver uuid,p_time timestamptz)
returns boolean language sql stable security invoker set search_path='' as $$
 select staff_fairness_lab.non_level_competitive_eligible(p_sender,p_time)
 and staff_fairness_lab.non_level_competitive_eligible(p_receiver,p_time)
$$;
revoke execute on all functions in schema staff_fairness_lab from public;

