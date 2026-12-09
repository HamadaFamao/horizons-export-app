-- Per-side 2x PK score boost (20s windows at 5k, 20k, 50k, 100k, 200k, 400k...),
-- isolated strictly to PK scores without altering sent_gifts, coins_spent, gems, or earnings.

ALTER TABLE famo_private.live_pk_gifts
  ADD COLUMN IF NOT EXISTS pk_points bigint,
  ADD COLUMN IF NOT EXISTS multiplier smallint NOT NULL DEFAULT 1;

ALTER TABLE famo_private.live_pk_team_gifts
  ADD COLUMN IF NOT EXISTS pk_points bigint,
  ADD COLUMN IF NOT EXISTS multiplier smallint NOT NULL DEFAULT 1;

ALTER TABLE famo_private.live_pk_sessions
  ADD COLUMN IF NOT EXISTS boost_a_until timestamptz,
  ADD COLUMN IF NOT EXISTS boost_a_step int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS boost_b_until timestamptz,
  ADD COLUMN IF NOT EXISTS boost_b_step int NOT NULL DEFAULT 0;

ALTER TABLE famo_private.live_pk_team_battles
  ADD COLUMN IF NOT EXISTS boost_a_until timestamptz,
  ADD COLUMN IF NOT EXISTS boost_a_step int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS boost_b_until timestamptz,
  ADD COLUMN IF NOT EXISTS boost_b_step int NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION famo_private.pk_boost_milestone(step int)
 RETURNS bigint
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 SELECT CASE
  WHEN step <= 0 THEN 5000::bigint
  WHEN step = 1 THEN 20000::bigint
  ELSE 50000::bigint * (1::bigint << LEAST(step - 2, 40))
 END;
$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_record_broadcast_gift()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare candidate uuid;s famo_private.live_pk_sessions;side_name text;accepted timestamptz;
 v_boost_until timestamptz;v_boost_step int;v_mult smallint;v_points bigint;v_total bigint;v_crossed int;v_base timestamptz;
begin
 if new.broadcast_id is null or new.coins_spent<0
 or not coalesce((select enabled from famo_private.live_pk_config where singleton),false) then return new;end if;
 if famo_private.is_demo_visitor_account(new.sender_id)
 or famo_private.is_demo_visitor_account(new.recipient_id) then return new;end if;
 select q.pk_id,q.side into candidate,side_name
 from famo_private.live_pk_sides q join famo_private.live_pk_reservations r on r.pk_id=q.pk_id and r.broadcast_id=q.broadcast_id
 join famo_private.live_pk_sessions m on m.id=q.pk_id and m.mode='1v1'
 where q.broadcast_id=new.broadcast_id and q.host_id=new.recipient_id;
 if candidate is null then perform famo_private.live_pk_team_record_gift(new.id);return new;end if;
 select * into s from famo_private.live_pk_sessions where id=candidate for update;
 accepted=clock_timestamp();
 -- Round participation includes Staff; rewarded standings and leaderboards retain their separate fairness policy.
 if s.state in('countdown','battle') and s.result is null and accepted>=s.starts_at and accepted<s.ends_at then
  v_boost_until=case when side_name='A' then s.boost_a_until else s.boost_b_until end;
  v_boost_step=coalesce(case when side_name='A' then s.boost_a_step else s.boost_b_step end,0);
  v_mult=case when v_boost_until is not null and accepted<v_boost_until then 2 else 1 end;
  v_points=new.coins_spent*v_mult;
  insert into famo_private.live_pk_gifts(pk_id,sent_gift_id,side,sender_id,coins_spent,pk_points,multiplier,accepted_at)
  values(candidate,new.id,side_name,new.sender_id,new.coins_spent,v_points,v_mult,accepted)
  on conflict(pk_id,sent_gift_id) do nothing;
  if found then
   select coalesce(sum(coalesce(pk_points,coins_spent)),0) into v_total from famo_private.live_pk_gifts where pk_id=candidate and side=side_name;
   v_crossed=0;
   while v_total>=famo_private.pk_boost_milestone(v_boost_step) loop
    v_boost_step=v_boost_step+1;
    v_crossed=v_crossed+1;
   end loop;
   if v_crossed>0 then
    v_base=case when v_boost_until is not null and v_boost_until>accepted then v_boost_until else accepted end;
    v_boost_until=v_base+make_interval(secs=>v_crossed*20);
    if side_name='A' then
     update famo_private.live_pk_sessions set boost_a_until=v_boost_until,boost_a_step=v_boost_step where id=candidate;
    else
     update famo_private.live_pk_sessions set boost_b_until=v_boost_until,boost_b_step=v_boost_step where id=candidate;
    end if;
   end if;
  end if;
 end if;
 return new;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_record_gift(gift bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare g public.sent_gifts;s famo_private.live_pk_sessions;c famo_private.live_pk_team_battles;
 p uuid;q famo_private.live_pk_team_slots;t timestamptz;
 v_side text;v_boost_until timestamptz;v_boost_step int;v_mult smallint;v_points bigint;v_total bigint;v_crossed int;v_base timestamptz;
begin
 -- Never retroactively score an old financial row through a repair/retry call.
 if pg_trigger_depth()=0 then raise exception 'pk_scoring_trigger_required';end if;
 select * into g from public.sent_gifts where id=gift;
 if g.id is null or g.broadcast_id is null or g.coins_spent<0 then return;end if;
 select r.pk_id into p from famo_private.live_pk_reservations r
 join famo_private.live_pk_team_slots x on x.pk_id=r.pk_id and x.broadcast_id=r.broadcast_id
 join famo_private.live_pk_sessions z on z.id=r.pk_id and z.mode='team2v2'
 where r.broadcast_id=g.broadcast_id and x.host_id=g.recipient_id and x.status='accepted';
 if p is null then return;end if;
 select * into s from famo_private.live_pk_sessions where id=p for update;
 select * into c from famo_private.live_pk_team_battles where pk_id=p and state='active' order by battle_revision desc limit 1 for update;
 t=clock_timestamp();
 -- Round participation includes Staff; rewarded standings retain their separate fairness policy.
 if c.pk_id is null or c.state<>'active' or not ((s.state='battle' and s.result is null) or (s.state='result' and s.result is not null and exists(select 1 from famo_private.live_pk_team_runtime where pk_id=p and gathering)))
 or not coalesce((select enabled from famo_private.live_pk_config where singleton),false)
 or not(t>=c.starts_at and t<c.ends_at)
 or c.config_revision<>s.team_config_revision
 or c.roster is distinct from famo_private.live_pk_team_competitive_roster(p)
 or exists(select 1 from famo_private.live_pk_team_slots x join famo_private.broadcasts b on b.id=x.broadcast_id
 where x.pk_id=p and (b.host_id<>x.host_id or not famo_private.live_pk_team_enabled(x.host_id)
 or not famo_private.live_pk_eligible(x.host_id,b,false)
 or exists(select 1 from famo_private.live_pk_team_slots z join famo_private.broadcasts other on other.id=z.broadcast_id
 where z.pk_id=p and not coalesce(famo_private.broadcast_allowed(x.host_id,other),false))
 or not exists(select 1 from famo_private.live_pk_reservations r where r.pk_id=p and r.broadcast_id=x.broadcast_id)))
 then return;end if;
 select * into q from famo_private.live_pk_team_slots where pk_id=p and broadcast_id=g.broadcast_id and host_id=g.recipient_id and status='accepted';
 v_side=left(q.slot,1);
 v_boost_until=case when v_side='A' then c.boost_a_until else c.boost_b_until end;
 v_boost_step=coalesce(case when v_side='A' then c.boost_a_step else c.boost_b_step end,0);
 v_mult=case when v_boost_until is not null and t<v_boost_until then 2 else 1 end;
 v_points=g.coins_spent*v_mult;
 insert into famo_private.live_pk_team_gifts(sent_gift_id,pk_id,battle_id,recipient_id,broadcast_id,slot,side,sender_id,coins_spent,pk_points,multiplier,accepted_at)
 values(g.id,p,c.battle_id,g.recipient_id,g.broadcast_id,q.slot,v_side,g.sender_id,g.coins_spent,v_points,v_mult,t)
 on conflict(sent_gift_id) do nothing;
 if found then
  select coalesce(sum(coalesce(pk_points,coins_spent)),0) into v_total from famo_private.live_pk_team_gifts where pk_id=p and battle_id=c.battle_id and side=v_side;
  v_crossed=0;
  while v_total>=famo_private.pk_boost_milestone(v_boost_step) loop
   v_boost_step=v_boost_step+1;
   v_crossed=v_crossed+1;
  end loop;
  if v_crossed>0 then
   v_base=case when v_boost_until is not null and v_boost_until>t then v_boost_until else t end;
   v_boost_until=v_base+make_interval(secs=>v_crossed*20);
   if v_side='A' then
    update famo_private.live_pk_team_battles set boost_a_until=v_boost_until,boost_a_step=v_boost_step where pk_id=p and battle_id=c.battle_id;
   else
    update famo_private.live_pk_team_battles set boost_b_until=v_boost_until,boost_b_step=v_boost_step where pk_id=p and battle_id=c.battle_id;
   end if;
  end if;
 end if;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_finish(p uuid, outcome text, why text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s famo_private.live_pk_sessions; scores jsonb; ca bigint;cb bigint; r jsonb;
begin
 select * into s from famo_private.live_pk_sessions where id=p for update;
 if not found then raise exception 'pk_unavailable';end if;
 if s.result is not null then return s.result;end if;
 perform staff_fairness_lab.lock_pk_identities(p,false);
 if outcome not in('result','cancelled') then raise exception 'pk_invalid';end if;
 if outcome='result' and (s.ends_at is null or clock_timestamp()<s.ends_at) then raise exception 'pk_not_finished';end if;
 select coalesce(sum(coalesce(pk_points,coins_spent)) filter(where side='A'),0),coalesce(sum(coalesce(pk_points,coins_spent)) filter(where side='B'),0) into ca,cb from famo_private.live_pk_gifts where pk_id=p;
 select jsonb_agg(jsonb_build_object('side',t.side,'host_id',t.host_id,'broadcast_id',t.broadcast_id,'score',case when t.side='A' then ca else cb end,'supporters',
 coalesce((select jsonb_agg(to_jsonb(x) order by x.contribution desc,x.sender_id) from (select sender_id,sum(coalesce(pk_points,coins_spent)) contribution from famo_private.live_pk_gifts where pk_id=p and side=t.side group by sender_id)x),'[]'::jsonb)) order by t.side)
 into scores from famo_private.live_pk_sides t where t.pk_id=p;
 r=jsonb_build_object('version',1,'pk_id',p,'outcome',outcome,'reason',why,'winner',case when outcome='cancelled' then null when ca=cb then 'tie' when ca>cb then 'A' else 'B' end,'sides',scores,'starts_at',s.starts_at,'ends_at',s.ends_at,'finished_at',clock_timestamp());
 update famo_private.live_pk_sessions set state=outcome,reason=why,result=r,closed_at=clock_timestamp(),revision=revision+1 where id=p;
 delete from famo_private.live_pk_reservations where pk_id=p;
 delete from famo_private.live_pk_queue where broadcast_id in(select broadcast_id from famo_private.live_pk_sides where pk_id=p);
 return r;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_lobby_base_snapshot(a uuid, bid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p uuid;s famo_private.live_pk_sessions; b famo_private.broadcasts;begin
 select * into b from famo_private.broadcasts where id=bid;
 if not found or not famo_private.live_pk_enabled(a) or not famo_private.broadcast_allowed(a,b) then raise exception 'pk_unavailable';end if;
 select q.pk_id into p from famo_private.live_pk_sides q join famo_private.live_pk_sessions x on x.id=q.pk_id where q.broadcast_id=bid order by (x.result is null) desc,x.created_at desc limit 1;
 if p is not null and exists(select 1 from famo_private.live_pk_sides q join famo_private.broadcasts x on x.id=q.broadcast_id where q.pk_id=p and not coalesce(famo_private.broadcast_allowed(a,x),false)) then p=null;end if;
 select * into s from famo_private.live_pk_sessions where id=p;
 return jsonb_build_object('server_time',clock_timestamp(),'enabled',true,'accept_challenges',coalesce((select accept_challenges from famo_private.live_pk_preferences where host_id=b.host_id),false),
 'queue_until',(select expires_at from famo_private.live_pk_queue where broadcast_id=bid and host_id=a),
 'session',case when p is null then null else to_jsonb(s) end,
 'recent_gifts',coalesce((select jsonb_agg(to_jsonb(e) order by e.sent_gift_id) from (select g.sent_gift_id,g.side,g.accepted_at,g.multiplier,coalesce(g.pk_points,g.coins_spent) pk_points,c.name_en,c.icon_url,c.animation_asset_url from famo_private.live_pk_gifts g join public.sent_gifts sg on sg.id=g.sent_gift_id join public.gift_catalog c on c.id=sg.gift_id where g.pk_id=p and g.accepted_at>clock_timestamp()-interval '20 seconds' order by g.sent_gift_id desc limit 10)e),'[]'::jsonb),
 'sides',coalesce((select jsonb_agg(to_jsonb(x) order by x.side) from (select q.*,h.name,h.avatar_url,h.profile_id,case when s.result is not null then coalesce((select (z->>'score')::bigint from jsonb_array_elements(s.result->'sides') z where z->>'side'=q.side),0) else coalesce((select sum(coalesce(pk_points,coins_spent)) from famo_private.live_pk_gifts where pk_id=p and side=q.side),0) end score,
 case when q.side='A' then s.boost_a_until else s.boost_b_until end boost_until,
 coalesce(case when q.side='A' then s.boost_a_step else s.boost_b_step end,0) boost_step,
 famo_private.pk_boost_milestone(coalesce(case when q.side='A' then s.boost_a_step else s.boost_b_step end,0)) next_boost_target,
 coalesce((select jsonb_agg(to_jsonb(g)||jsonb_build_object('name',case when famo_private.collaboration_allowed(a,hp.id) then hp.name else 'Supporter' end,'avatar_url',case when famo_private.collaboration_allowed(a,hp.id) then hp.avatar_url end) order by g.contribution desc,g.sender_id) from (select sender_id,sum(coalesce(pk_points,coins_spent)) contribution from famo_private.live_pk_gifts where pk_id=p and side=q.side and s.result is null group by sender_id
 union all select z.sender_id,z.contribution from jsonb_array_elements(s.result->'sides') saved
 cross join lateral jsonb_to_recordset(saved->'supporters') z(sender_id uuid,contribution bigint) where saved->>'side'=q.side)g join public.profiles hp on hp.id=g.sender_id),'[]'::jsonb) supporters
 from famo_private.live_pk_sides q join public.profiles h on h.id=q.host_id where q.pk_id=p)x),'[]'::jsonb));
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_score_snapshot(p uuid, battle uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select case when c.result is not null then c.result else jsonb_build_object('pk_id',c.pk_id,'battle_id',c.battle_id,'battle_revision',c.battle_revision,
 'roster_revision',c.roster_revision,'config_revision',c.config_revision,'starts_at',c.starts_at,'ends_at',c.ends_at,
 'team_a',coalesce((select sum(coalesce(g.pk_points,g.coins_spent)) from famo_private.live_pk_team_gifts g where g.pk_id=p and g.battle_id=battle and g.side='A'),0),
 'team_b',coalesce((select sum(coalesce(g.pk_points,g.coins_spent)) from famo_private.live_pk_team_gifts g where g.pk_id=p and g.battle_id=battle and g.side='B'),0),
 'boost',jsonb_build_object(
  'A',jsonb_build_object('until',c.boost_a_until,'step',c.boost_a_step,'next_target',famo_private.pk_boost_milestone(c.boost_a_step)),
  'B',jsonb_build_object('until',c.boost_b_until,'step',c.boost_b_step,'next_target',famo_private.pk_boost_milestone(c.boost_b_step))
 ),
 'hosts',(select jsonb_agg(x||jsonb_build_object('contribution',coalesce((select sum(coalesce(g.pk_points,g.coins_spent)) from famo_private.live_pk_team_gifts g where g.pk_id=p and g.battle_id=battle and g.recipient_id=(x->>'actor_id')::uuid),0),
 'supporters',coalesce((select jsonb_agg(to_jsonb(v) order by v.contribution desc,v.sender_id) from (select sender_id,sum(coalesce(pk_points,coins_spent)) contribution from famo_private.live_pk_team_gifts where pk_id=p and battle_id=battle and recipient_id=(x->>'actor_id')::uuid group by sender_id)v),'[]'::jsonb)) order by x->>'slot') from jsonb_array_elements(c.roster)x),
 'team_supporters',coalesce((select jsonb_agg(to_jsonb(v) order by v.side,v.contribution desc,v.sender_id) from (select side,sender_id,sum(coalesce(pk_points,coins_spent)) contribution from famo_private.live_pk_team_gifts where pk_id=p and battle_id=battle group by side,sender_id)v),'[]'::jsonb),
 'recent_gifts',coalesce((select jsonb_agg(to_jsonb(v) order by v.accepted_at desc,v.sent_gift_id desc) from (select g.*,f.gift_id from famo_private.live_pk_team_gifts g join public.sent_gifts f on f.id=g.sent_gift_id where g.pk_id=p and g.battle_id=battle order by g.accepted_at desc,g.sent_gift_id desc limit 10)v),'[]'::jsonb))
 end from famo_private.live_pk_team_battles c where c.pk_id=p and c.battle_id=battle;
$function$;
