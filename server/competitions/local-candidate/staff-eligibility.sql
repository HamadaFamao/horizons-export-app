-- LOCAL Competition bridge only. Does not install or modify Staff policy/history.
do $$begin if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet then raise exception 'competition_local_candidate_only';end if;end$$;
create function famo_competitions.require_staff_policy() returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from pg_namespace where nspname='staff_fairness_lab' and nspowner='postgres'::regrole)
 or exists(select 1 from (values ('staff_fields','691f819b668fe03e288f71898d596447'),('track_staff_period','2adc8cd230c4c1521a71e39ec8623478'),('non_level_competitive_eligible','cba7e146099c01c88a420a0bf0c27659'),('gift_competitive_eligible','3df188df3a0b6ac2e1bb313c70db9528')) expected(name,hash)
 left join pg_namespace n on n.nspname='staff_fairness_lab'
 left join pg_proc p on p.pronamespace=n.oid and p.proname=expected.name
 where p.oid is null or p.proowner<>'postgres'::regrole or p.prokind<>'f' or p.proconfig is distinct from array['search_path=""']::text[] or p.prosecdef<>(expected.name='track_staff_period') or md5(replace(p.prosrc,chr(13),''))<>expected.hash)
 then raise exception 'competition_staff_policy_unavailable' using errcode='55000';end if;
 if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='staff_fairness_lab' and c.relname='staff_periods' and c.relowner='postgres'::regrole and c.relrowsecurity)
 or not exists(select 1 from pg_trigger t join pg_proc p on p.oid=t.tgfoid join pg_namespace n on n.oid=p.pronamespace
 where t.tgrelid='public.profiles'::regclass and t.tgname='staff_fairness_history' and t.tgenabled in('O','A')
 and n.nspname='staff_fairness_lab' and p.proname='track_staff_period')
 then raise exception 'competition_staff_policy_unavailable' using errcode='55000';end if;
end$$;

create or replace function famo_competitions.accepted_ranking(p_id uuid,p_mode text)
returns table(user_id uuid,score bigint,rank bigint,last_accepted_at timestamptz,rule_id uuid)
language plpgsql stable set search_path='' as $$
begin
 if p_mode not in('sender','receiver') or p_mode is null then raise exception 'competition_mode_invalid';end if;
 perform famo_competitions.require_staff_policy();
 return query with totals as(
 select case when p_mode='sender' then e.sender_id else e.recipient_id end participant,
 sum(e.quantity)::bigint units,max(e.accepted_at) reached
 from famo_competitions.accepted_gift_entries e where e.competition_id=p_id
 and staff_fairness_lab.gift_competitive_eligible(e.sender_id,e.recipient_id,e.accepted_at) group by 1
 ),ranked as(select *,row_number() over(order by units desc,reached,participant) position from totals)
 select r.participant,r.units,r.position,r.reached,t.id from ranked r left join famo_competitions.reward_tiers t
 on t.competition_id=p_id and t.mode=p_mode and r.position between t.rank_from and t.rank_to order by r.position;
end$$;

alter function famo_competitions.freeze_accepted(uuid) rename to freeze_before_staff;
create function famo_competitions.freeze_accepted(p_id uuid) returns jsonb
language plpgsql set search_path='' as $$
begin
 perform famo_competitions.require_staff_policy();
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'competition_freeze_requires_read_committed';end if;
 perform pg_advisory_xact_lock(famo_competitions.acceptance_lock_key(p_id));
 perform 1 from public.profiles p where p.id in (
 select sender_id from famo_competitions.accepted_gift_entries where competition_id=p_id
 union select recipient_id from famo_competitions.accepted_gift_entries where competition_id=p_id) order by p.id for share;
 return famo_competitions.freeze_before_staff(p_id);
end$$;

-- Runs inside each grant transaction. A failed check rolls back its economic mutation too.
-- Replaying an existing receipt is still immutable and does not create another award.
create function famo_competition_rewards.guard_staff_receipt() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient uuid; event_at timestamptz;
begin
 perform famo_competitions.require_staff_policy();
 select g.user_id,r.last_accepted_at into strict recipient,event_at from famo_competition_rewards.grants g
 join famo_competitions.accepted_results r on r.competition_id=g.competition_id and r.mode=g.mode and r.user_id=g.user_id where g.id=new.grant_id;
 perform 1 from public.profiles where id=recipient for share;
 if not staff_fairness_lab.non_level_competitive_eligible(recipient,event_at)
 then raise exception 'competition_reward_recipient_ineligible' using errcode='42501';end if;
 return new;
end$$;
create trigger reward_staff_eligibility before insert on famo_competition_rewards.receipts for each row execute function famo_competition_rewards.guard_staff_receipt();

create function famo_competitions.guard_staff_activation() returns trigger language plpgsql set search_path='' as $$
begin
 if new.state in('scheduled','active') and new.state is distinct from old.state then perform famo_competitions.require_staff_policy();end if;
 return new;
end$$;
create trigger competition_z_staff_activation before update of state on famo_competitions.cycles for each row execute function famo_competitions.guard_staff_activation();
revoke all on function famo_competitions.require_staff_policy(),famo_competitions.accepted_ranking(uuid,text),famo_competitions.freeze_accepted(uuid),famo_competitions.freeze_before_staff(uuid),famo_competitions.guard_staff_activation(),famo_competition_rewards.guard_staff_receipt() from public,anon,authenticated,service_role;
