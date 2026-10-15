-- LOCAL CANDIDATE ONLY. Requires approved catalog and existing live-session/Staff authority.
-- No price, purchase, wallet, VIP, Gift or active-cycle mutation.
begin;
create table famo_private.cosmetic_slots(
 item_id uuid not null,revision integer not null,slot text not null check(slot in('frame','badge','chat_bubble')),
 primary key(item_id,revision),foreign key(item_id,revision) references famo_private.virtual_item_revisions
);
create table famo_private.cosmetic_awards(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
 competition_id uuid not null,mode text not null,rule_id uuid not null,reward_ordinal integer not null,
 item_id uuid not null,revision integer not null,context jsonb not null,
 granted_at timestamptz not null,expires_at timestamptz,revoked_at timestamptz,
 unique(competition_id,mode,user_id,rule_id,reward_ordinal),
 foreign key(item_id,revision) references famo_private.cosmetic_slots,
 check(expires_at is null or expires_at>granted_at)
);
create function famo_private.cosmetic_award_immutable() returns trigger language plpgsql set search_path='' as $$
begin
 if (to_jsonb(new)-'revoked_at') is distinct from (to_jsonb(old)-'revoked_at') or (old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at)
 then raise exception 'cosmetic_award_immutable';end if;return new;
end$$;
revoke all on function famo_private.cosmetic_award_immutable() from public,anon,authenticated,service_role;
create trigger cosmetic_award_immutable before update on famo_private.cosmetic_awards for each row execute function famo_private.cosmetic_award_immutable();
create index cosmetic_awards_owner on famo_private.cosmetic_awards(user_id);
create table famo_private.cosmetic_loadouts(
 user_id uuid primary key references auth.users(id) on delete cascade,revision bigint not null default 0,
 slots jsonb not null default '{}'
);
alter table famo_private.cosmetic_slots enable row level security;
alter table famo_private.cosmetic_awards enable row level security;
alter table famo_private.cosmetic_loadouts enable row level security;
revoke all on famo_private.cosmetic_slots,famo_private.cosmetic_awards,famo_private.cosmetic_loadouts from public,anon,authenticated,service_role;
-- Explicit pinned mapping: family=accessory alone is not proof an item is a frame.
insert into famo_private.cosmetic_slots(item_id,revision,slot) values

('7f29be12-fbdf-44c9-a08b-8b00f29fbed8',1,'frame'),
('0ea2e1b0-1667-4f72-ad68-00725de9af20',1,'frame'),
('d07d2391-223d-422e-a3a9-ea12fd6a46fb',1,'frame'),
('9155a104-f8f9-425a-a9da-285fed5a5a1a',1,'frame'),
('771c1c14-7386-435b-a245-f9187fcd7550',1,'frame'),
('96744659-9bae-48d4-a6de-00a7b01086b8',1,'frame'),
('6ec9af37-c7e1-4751-a4fe-95c92dd7f654',1,'frame'),
('9e0d4aa2-9774-487a-a905-ea1120564fb3',1,'badge'),
('d11c7a0f-ef52-420f-a2f4-652f061c1a20',1,'badge'),
('93dc9c30-5372-482c-a8af-cf240273add7',1,'badge'),
('d26f476d-15f8-4730-a0b7-3276494c8225',1,'chat_bubble'),
('7c446677-7253-4bd2-a057-a65e2162dcd6',1,'chat_bubble'),
('7aed0949-d652-4341-a222-a8e3ab329c12',1,'chat_bubble');

create function famo_private.grant_competition_cosmetic(p_context jsonb) returns jsonb
language plpgsql volatile set search_path='' as $$
declare prior famo_private.cosmetic_awards;r jsonb;g famo_private.cosmetic_awards;u uuid;stamp timestamptz;days integer;
begin
 perform famo_competition_admin.require_settings_access();
 if not coalesce(public.is_admin(auth.uid()),false) then raise exception 'cosmetic_grant_forbidden' using errcode='42501';end if;
 u=(p_context->>'user_id')::uuid;
 -- Read the frozen result and reward. A browser cannot supply a recipient or invent a reward.
 select t.rewards->((p_context->>'reward_ordinal')::integer-1) into r
 from famo_competitions.accepted_results a join famo_competitions.reward_tiers t on t.id=a.rule_id and t.competition_id=a.competition_id and t.mode=a.mode
 join famo_competitions.acceptance_windows w on w.competition_id=a.competition_id
 where a.competition_id=(p_context->>'competition_id')::uuid and a.user_id=u and a.mode=p_context->>'mode'
 and a.rule_id=(p_context->>'rule_id')::uuid and a.rank::text=p_context->>'rank' and a.score::text=p_context->>'score'
 and w.closed_at=(p_context->>'closed_at')::timestamptz and w.closed_at is not null
 and staff_fairness_lab.non_level_competitive_eligible(u,a.last_accepted_at);
 if r is null or r is distinct from p_context->'reward' or p_context->>'contract_version' is distinct from 'gift_acceptance_v1'
 then raise exception 'cosmetic_frozen_context_invalid' using errcode='22023';end if;
 perform 1 from auth.users where id=u and deleted_at is null for share;
 if not found then raise exception 'cosmetic_recipient_unavailable';end if;
 -- Serialize grant and equip for this owner. Distinct awards stay distinct; no implicit duration stacking.
 insert into famo_private.cosmetic_loadouts(user_id) values(u) on conflict do nothing;
 perform 1 from famo_private.cosmetic_loadouts where user_id=u for update;
 select * into prior from famo_private.cosmetic_awards where competition_id=(p_context->>'competition_id')::uuid
 and mode=p_context->>'mode' and user_id=u and rule_id=(p_context->>'rule_id')::uuid and reward_ordinal=(p_context->>'reward_ordinal')::integer;
 if found then
  if prior.context is distinct from p_context then raise exception 'cosmetic_grant_conflict' using errcode='PT409';end if;
  return jsonb_build_object('kind',r->>'kind','inventory_award_id',prior.id,'expires_at',prior.expires_at);
 end if;
 perform famo_competition_admin.validate_catalog(jsonb_build_array(r));
 perform 1 from famo_private.cosmetic_slots where item_id=(r->>'item_id')::uuid and revision=(r->>'revision')::integer;
 if not found then raise exception 'cosmetic_adapter_unavailable';end if;
 if r ? 'duration_days' then
  if coalesce(r->>'duration_days','')!~'^[1-9][0-9]{0,3}$' then raise exception 'cosmetic_duration_invalid';end if;
  days=(r->>'duration_days')::integer;
 end if;
 stamp=clock_timestamp();
 insert into famo_private.cosmetic_awards(user_id,competition_id,mode,rule_id,reward_ordinal,item_id,revision,context,granted_at,expires_at)
 values(u,(p_context->>'competition_id')::uuid,p_context->>'mode',(p_context->>'rule_id')::uuid,(p_context->>'reward_ordinal')::integer,
 (r->>'item_id')::uuid,(r->>'revision')::integer,p_context,stamp,case when days is not null then stamp+days*interval '24 hours' end) returning * into g;
 return jsonb_build_object('kind',r->>'kind','inventory_award_id',g.id,'expires_at',g.expires_at);
end$$;
revoke all on function famo_private.grant_competition_cosmetic(jsonb) from public,anon,authenticated,service_role;

create function public.cosmetic_inventory_read() returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare actor uuid;result jsonb;stamp timestamptz;
begin
 actor=famo_competitions.require_viewer();stamp=clock_timestamp();
 perform set_config('response.headers','[{"Cache-Control":"no-store"}]',true);
 select jsonb_build_object('user_id',actor,'revision',coalesce(l.revision,0)::text,'server_time',stamp,'purchase_enabled',false,
 'items',coalesce((select jsonb_agg(jsonb_build_object('award_id',g.id,'item_id',g.item_id,'revision',g.revision,'slot',s.slot,
 'name',r.display_name,'image_url',(select x->>'uri' from jsonb_array_elements(r.asset_manifest->'assets') x where x->>'role'='thumbnail' limit 1),
 'granted_at',g.granted_at,'expires_at',g.expires_at,
 'available',g.revoked_at is null and i.status='active' and (g.expires_at is null or g.expires_at>stamp),
 'equipped',l.slots->>s.slot=g.id::text and g.revoked_at is null and i.status='active' and (g.expires_at is null or g.expires_at>stamp)) order by g.granted_at,g.id)
 from famo_private.cosmetic_awards g join famo_private.cosmetic_slots s using(item_id,revision)
 join famo_private.virtual_items i on i.id=g.item_id join famo_private.virtual_item_revisions r using(item_id,revision)
 where g.user_id=actor),'[]')) into result
 from (select 1) seed left join famo_private.cosmetic_loadouts l on l.user_id=actor;
 return result;
end$$;
revoke all on function public.cosmetic_inventory_read() from public,anon,authenticated,service_role;
grant execute on function public.cosmetic_inventory_read() to authenticated;

create function public.cosmetic_inventory_equip(p_slot text,p_award uuid,p_expected_revision text) returns jsonb
language plpgsql volatile security definer set search_path='' set lock_timeout='3s' as $$
declare actor uuid;l famo_private.cosmetic_loadouts;
begin
 actor=famo_competitions.require_viewer();
 if p_slot is null or p_slot not in('frame','badge','chat_bubble') or p_expected_revision is null or p_expected_revision!~'^[0-9]{1,18}$'
 then raise exception 'cosmetic_request_invalid' using errcode='22023';end if;
 insert into famo_private.cosmetic_loadouts(user_id) values(actor) on conflict do nothing;
 select * into l from famo_private.cosmetic_loadouts where user_id=actor for update;
 if p_award is not null then
  perform 1 from famo_private.cosmetic_awards g join famo_private.cosmetic_slots s using(item_id,revision) join famo_private.virtual_items i on i.id=g.item_id
  where g.id=p_award and g.user_id=actor and s.slot=p_slot and g.revoked_at is null and i.status='active'
  and (g.expires_at is null or g.expires_at>clock_timestamp()) for share of g,i;
  if not found then raise exception 'cosmetic_not_owned_or_unavailable' using errcode='42501';end if;
 end if;
 if (l.slots->>p_slot) is not distinct from p_award::text then return public.cosmetic_inventory_read();end if;
 if l.revision<>p_expected_revision::bigint then raise exception 'cosmetic_loadout_conflict' using errcode='PT409';end if;
 update famo_private.cosmetic_loadouts set slots=case when p_award is null then slots-p_slot else slots||jsonb_build_object(p_slot,p_award) end,revision=revision+1 where user_id=actor;
 return public.cosmetic_inventory_read();
end$$;
revoke all on function public.cosmetic_inventory_equip(text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.cosmetic_inventory_equip(text,uuid,text) to authenticated;
commit;
