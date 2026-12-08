-- Allow Staff/Admin accounts to experience full live 1v1 PK round scoring while
-- preserving strict exclusion from all leaderboards, championships, and rewards.

CREATE OR REPLACE FUNCTION famo_private.live_pk_record_broadcast_gift()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare candidate uuid;s famo_private.live_pk_sessions;side_name text;accepted timestamptz;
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
  insert into famo_private.live_pk_gifts(pk_id,sent_gift_id,side,sender_id,coins_spent,accepted_at)
  values(candidate,new.id,side_name,new.sender_id,new.coins_spent,accepted)
  on conflict(pk_id,sent_gift_id) do nothing;
 end if;
 return new;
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
 'recent_gifts',coalesce((select jsonb_agg(to_jsonb(e) order by e.sent_gift_id) from (select g.sent_gift_id,g.side,g.accepted_at,c.name_en,c.icon_url,c.animation_asset_url from famo_private.live_pk_gifts g join public.sent_gifts sg on sg.id=g.sent_gift_id join public.gift_catalog c on c.id=sg.gift_id where g.pk_id=p and g.accepted_at>clock_timestamp()-interval '20 seconds' order by g.sent_gift_id desc limit 10)e),'[]'::jsonb),
 'sides',coalesce((select jsonb_agg(to_jsonb(x) order by x.side) from (select q.*,h.name,h.avatar_url,h.profile_id,case when s.result is not null then coalesce((select (z->>'score')::bigint from jsonb_array_elements(s.result->'sides') z where z->>'side'=q.side),0) else coalesce((select sum(coins_spent) from famo_private.live_pk_gifts where pk_id=p and side=q.side),0) end score,
 coalesce((select jsonb_agg(to_jsonb(g)||jsonb_build_object('name',case when famo_private.collaboration_allowed(a,hp.id) then hp.name else 'Supporter' end,'avatar_url',case when famo_private.collaboration_allowed(a,hp.id) then hp.avatar_url end) order by g.contribution desc,g.sender_id) from (select sender_id,sum(coins_spent) contribution from famo_private.live_pk_gifts where pk_id=p and side=q.side and s.result is null group by sender_id
 union all select z.sender_id,z.contribution from jsonb_array_elements(s.result->'sides') saved
 cross join lateral jsonb_to_recordset(saved->'supporters') z(sender_id uuid,contribution bigint) where saved->>'side'=q.side)g join public.profiles hp on hp.id=g.sender_id),'[]'::jsonb) supporters
 from famo_private.live_pk_sides q join public.profiles h on h.id=q.host_id where q.pk_id=p)x),'[]'::jsonb));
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
 select coalesce(sum(coins_spent) filter(where side='A'),0),coalesce(sum(coins_spent) filter(where side='B'),0) into ca,cb from famo_private.live_pk_gifts where pk_id=p;
 select jsonb_agg(jsonb_build_object('side',t.side,'host_id',t.host_id,'broadcast_id',t.broadcast_id,'score',case when t.side='A' then ca else cb end,'supporters',
 coalesce((select jsonb_agg(to_jsonb(x) order by x.contribution desc,x.sender_id) from (select sender_id,sum(coins_spent) contribution from famo_private.live_pk_gifts where pk_id=p and side=t.side group by sender_id)x),'[]'::jsonb)) order by t.side)
 into scores from famo_private.live_pk_sides t where t.pk_id=p;
 r=jsonb_build_object('version',1,'pk_id',p,'outcome',outcome,'reason',why,'winner',case when outcome='cancelled' then null when ca=cb then 'tie' when ca>cb then 'A' else 'B' end,'sides',scores,'starts_at',s.starts_at,'ends_at',s.ends_at,'finished_at',clock_timestamp());
 update famo_private.live_pk_sessions set state=outcome,reason=why,result=r,closed_at=clock_timestamp(),revision=revision+1 where id=p;
 delete from famo_private.live_pk_reservations where pk_id=p;
 delete from famo_private.live_pk_queue where broadcast_id in(select broadcast_id from famo_private.live_pk_sides where pk_id=p);
 return r;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_lobby_reseat(p uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not exists(select 1 from famo_private.live_pk_sessions where id=p and unified_lobby and mode='team2v2' and state in('assembling','assembled','team_countdown') and result is null)
 or exists(select 1 from famo_private.live_pk_gifts where pk_id=p) then raise exception 'pk_changed';end if;
 delete from famo_private.live_pk_sides where pk_id=p;
 insert into famo_private.live_pk_sides(pk_id,side,broadcast_id,host_id)
 select p,case n when 1 then 'A' else 'B' end,broadcast_id,host_id from
 (select broadcast_id,host_id,row_number() over(order by accepted_at,slot) n from famo_private.live_pk_team_slots where pk_id=p and status='accepted') q where n<=2;
end $function$;

CREATE OR REPLACE FUNCTION famo_competitions.broadcaster_activity_ranking(p_id uuid)
 RETURNS TABLE(host_id uuid, score bigint, rank bigint, is_qualified boolean, broadcast_minutes integer, broadcasts_count integer, unique_viewers integer, verified_viewers integer, chatters_count integer, emoji_reactors integer, new_followers integer, pk_wins integer, gift_coins bigint, gift_points bigint, min_broadcast_minutes integer, min_unique_viewers integer, top_supporter_id uuid, top_supporter_coins bigint, last_broadcast_id uuid, last_channel_id uuid, last_broadcast_title text, last_activity_at timestamp with time zone, rule_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_rules jsonb := '{}'::jsonb;
  v_min_minutes integer := 15;
  v_min_viewers integer := 5;
  v_min_viewer_seconds integer := 120;
  v_viewer_pts integer := 10;
  v_viewer_cap integer := 40;
  v_chatter_pts integer := 8;
  v_chatter_cap integer := 50;
  v_emoji_pts integer := 3;
  v_emoji_cap integer := 60;
  v_follower_pts integer := 20;
  v_follower_cap integer := 40;
  v_pk_pts integer := 100;
  v_pk_cap integer := 20;
  v_gift_weight integer := 20;
  v_gift_cap integer := 500;
  v_eval_at timestamptz;
BEGIN
  PERFORM famo_competitions.require_staff_policy();

  SELECT * INTO STRICT v_cycle FROM famo_competitions.cycles WHERE id = p_id;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;

  IF v_series.competition_type NOT IN ('broadcaster_daily', 'broadcaster_weekly', 'broadcaster_monthly', 'broadcaster_yearly') THEN
    RETURN;
  END IF;

  SELECT COALESCE(d.configuration->'broadcast_rules', '{}'::jsonb)
  INTO v_rules
  FROM famo_competitions.weekly_defaults d
  WHERE d.series_id = v_series.id;

  v_min_minutes := GREATEST(1, COALESCE((v_rules->>'min_broadcast_minutes')::integer,
    CASE v_series.competition_type
      WHEN 'broadcaster_daily' THEN 15
      WHEN 'broadcaster_weekly' THEN 60
      WHEN 'broadcaster_monthly' THEN 240
      ELSE 1200
    END));
  v_min_viewers := GREATEST(1, COALESCE((v_rules->>'min_unique_viewers')::integer,
    CASE v_series.competition_type
      WHEN 'broadcaster_daily' THEN 5
      WHEN 'broadcaster_weekly' THEN 15
      WHEN 'broadcaster_monthly' THEN 40
      ELSE 120
    END));
  v_min_viewer_seconds := GREATEST(30, COALESCE((v_rules->>'min_viewer_seconds')::integer, 120));
  v_viewer_pts := GREATEST(0, COALESCE((v_rules->>'viewer_points')::integer, 10));
  v_viewer_cap := GREATEST(0, COALESCE((v_rules->>'viewer_cap_per_broadcast')::integer, 40));
  v_chatter_pts := GREATEST(0, COALESCE((v_rules->>'chatter_points')::integer, 8));
  v_chatter_cap := GREATEST(0, COALESCE((v_rules->>'chatter_cap_per_broadcast')::integer, 50));
  v_emoji_pts := GREATEST(0, COALESCE((v_rules->>'emoji_points')::integer, 3));
  v_emoji_cap := GREATEST(0, COALESCE((v_rules->>'emoji_cap_per_broadcast')::integer, 60));
  v_follower_pts := GREATEST(0, COALESCE((v_rules->>'follower_points')::integer, 20));
  v_follower_cap := GREATEST(0, COALESCE((v_rules->>'follower_cap_per_cycle')::integer,
    CASE v_series.competition_type
      WHEN 'broadcaster_daily' THEN 40
      WHEN 'broadcaster_weekly' THEN 150
      WHEN 'broadcaster_monthly' THEN 500
      ELSE 2000
    END));
  v_pk_pts := GREATEST(0, COALESCE((v_rules->>'pk_win_points')::integer, 100));
  v_pk_cap := GREATEST(0, COALESCE((v_rules->>'pk_win_cap_per_cycle')::integer,
    CASE v_series.competition_type
      WHEN 'broadcaster_daily' THEN 20
      WHEN 'broadcaster_weekly' THEN 60
      WHEN 'broadcaster_monthly' THEN 150
      ELSE 500
    END));
  v_gift_weight := LEAST(200, GREATEST(0, COALESCE((v_rules->>'gift_coin_weight_pct')::integer, 20)));
  v_gift_cap := GREATEST(0, COALESCE((v_rules->>'gift_points_cap_per_cycle')::integer,
    CASE v_series.competition_type
      WHEN 'broadcaster_daily' THEN 500
      WHEN 'broadcaster_weekly' THEN 2000
      WHEN 'broadcaster_monthly' THEN 6000
      ELSE 20000
    END));

  v_eval_at := LEAST(clock_timestamp(), v_cycle.ends_at);

  RETURN QUERY
  WITH eligible_broadcasts AS MATERIALIZED (
    SELECT
      b.id AS broadcast_id,
      b.host_id,
      b.channel_id,
      b.title,
      GREATEST(b.started_at, v_cycle.starts_at) AS win_start,
      LEAST(COALESCE(b.ended_at, v_eval_at), v_eval_at) AS win_end,
      GREATEST(0, floor(extract(epoch FROM (LEAST(COALESCE(b.ended_at, v_eval_at), v_eval_at) - GREATEST(b.started_at, v_cycle.starts_at))) / 60.0))::integer AS clip_minutes,
      COALESCE(b.observed_at, b.ended_at, b.started_at) AS act_at
    FROM famo_private.broadcasts b
    WHERE b.visibility = 'public'
      AND NOT COALESCE(b.qa_test, false)
      AND b.started_at IS NOT NULL
      AND b.started_at < v_eval_at
      AND COALESCE(b.ended_at, v_eval_at) > v_cycle.starts_at
      AND staff_fairness_lab.non_level_competitive_eligible(b.host_id, GREATEST(b.started_at, v_cycle.starts_at))
  ),
  host_summary AS MATERIALIZED (
    SELECT
      eb.host_id,
      sum(GREATEST(1, eb.clip_minutes))::integer AS broadcast_minutes,
      count(*)::integer AS broadcasts_count,
      max(eb.act_at) AS last_bcast_at
    FROM eligible_broadcasts eb
    GROUP BY eb.host_id
  ),
  latest_broadcast AS (
    SELECT DISTINCT ON (eb.host_id)
      eb.host_id,
      eb.broadcast_id,
      eb.channel_id,
      eb.title
    FROM eligible_broadcasts eb
    ORDER BY eb.host_id, eb.win_start DESC, eb.broadcast_id DESC
  ),
  presence_stays AS MATERIALIZED (
    SELECT
      bp.broadcast_id,
      eb.host_id,
      bp.user_id,
      max(LEAST(bp.last_seen_at, eb.win_end)) AS last_seen_at,
      sum(
        GREATEST(0, extract(epoch FROM (
          LEAST(bp.last_seen_at, eb.win_end) - GREATEST(bp.first_seen_at, eb.win_start)
        )))
      ) AS stay_seconds
    FROM famo_private.broadcast_presence bp
    JOIN eligible_broadcasts eb ON eb.broadcast_id = bp.broadcast_id
    WHERE bp.user_id <> eb.host_id
      AND bp.last_seen_at >= eb.win_start
      AND bp.first_seen_at < eb.win_end
      AND staff_fairness_lab.non_level_competitive_eligible(bp.user_id, LEAST(bp.last_seen_at, eb.win_end))
    GROUP BY bp.broadcast_id, eb.host_id, bp.user_id
  ),
  presence_per_bcast AS (
    SELECT
      ps.broadcast_id,
      ps.host_id,
      LEAST(v_viewer_cap, count(*) FILTER (WHERE ps.stay_seconds >= v_min_viewer_seconds)::integer) AS verified_viewers,
      max(ps.last_seen_at) AS last_seen_at
    FROM presence_stays ps
    GROUP BY ps.broadcast_id, ps.host_id
  ),
  presence_host AS (
    SELECT
      ps.host_id,
      count(DISTINCT ps.user_id)::integer AS unique_viewers,
      max(ps.last_seen_at) AS last_visit_at
    FROM presence_stays ps
    GROUP BY ps.host_id
  ),
  verified_host AS (
    SELECT
      pb.host_id,
      coalesce(sum(pb.verified_viewers), 0)::integer AS verified_viewers
    FROM presence_per_bcast pb
    GROUP BY pb.host_id
  ),
  chat_per_bcast AS (
    SELECT
      bc.broadcast_id,
      eb.host_id,
      LEAST(v_chatter_cap, count(DISTINCT bc.sender_id)::integer) AS chatters,
      max(bc.created_at) AS last_chat_at
    FROM famo_private.broadcast_chat bc
    JOIN eligible_broadcasts eb ON eb.broadcast_id = bc.broadcast_id
    WHERE bc.deleted_at IS NULL
      AND bc.sender_id <> eb.host_id
      AND bc.created_at >= eb.win_start
      AND bc.created_at < eb.win_end
      AND staff_fairness_lab.non_level_competitive_eligible(bc.sender_id, bc.created_at)
    GROUP BY bc.broadcast_id, eb.host_id
  ),
  chat_host AS (
    SELECT
      cpb.host_id,
      coalesce(sum(cpb.chatters), 0)::integer AS chatters_count,
      max(cpb.last_chat_at) AS last_chat_at
    FROM chat_per_bcast cpb
    GROUP BY cpb.host_id
  ),
  emoji_per_bcast AS (
    SELECT
      be.broadcast_id,
      eb.host_id,
      LEAST(v_emoji_cap, count(DISTINCT be.user_id)::integer) AS reactors,
      max(be.created_at) AS last_emoji_at
    FROM famo_private.broadcast_emoji_events be
    JOIN eligible_broadcasts eb ON eb.broadcast_id = be.broadcast_id
    WHERE be.user_id <> eb.host_id
      AND be.created_at >= eb.win_start
      AND be.created_at < eb.win_end
      AND staff_fairness_lab.non_level_competitive_eligible(be.user_id, be.created_at)
    GROUP BY be.broadcast_id, eb.host_id
  ),
  emoji_host AS (
    SELECT
      epb.host_id,
      coalesce(sum(epb.reactors), 0)::integer AS emoji_reactors,
      max(epb.last_emoji_at) AS last_emoji_at
    FROM emoji_per_bcast epb
    GROUP BY epb.host_id
  ),
  follower_host AS (
    SELECT
      ch.owner_id AS host_id,
      LEAST(v_follower_cap, count(DISTINCT bcf.user_id)::integer) AS new_followers,
      max(bcf.created_at) AS last_follow_at
    FROM famo_private.broadcast_channel_follows bcf
    JOIN famo_private.broadcast_channels ch ON ch.id = bcf.channel_id
    JOIN host_summary hs ON hs.host_id = ch.owner_id
    WHERE bcf.user_id <> ch.owner_id
      AND bcf.created_at >= v_cycle.starts_at
      AND bcf.created_at < v_eval_at
      AND staff_fairness_lab.non_level_competitive_eligible(bcf.user_id, bcf.created_at)
    GROUP BY ch.owner_id
  ),
  pk_host AS (
    SELECT
      (side_obj->>'host_id')::uuid AS host_id,
      LEAST(v_pk_cap, count(DISTINCT pk.id)::integer) AS pk_wins,
      max(COALESCE(NULLIF(pk.result->>'finished_at', '')::timestamptz, pk.closed_at, pk.ends_at)) AS last_pk_at
    FROM famo_private.live_pk_sessions pk
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(pk.result->'sides') = 'array' THEN pk.result->'sides' ELSE '[]'::jsonb END
    ) side_obj
    JOIN host_summary hs ON (side_obj->>'host_id') ~ '^[0-9a-fA-F-]{36}$' AND hs.host_id = (side_obj->>'host_id')::uuid
    WHERE pk.result IS NOT NULL
      AND pk.result->>'outcome' = 'result'
      AND pk.result->>'winner' IS NOT NULL
      AND side_obj->>'side' = pk.result->>'winner'
      AND COALESCE(NULLIF(pk.result->>'finished_at', '')::timestamptz, pk.closed_at, pk.ends_at) >= v_cycle.starts_at
      AND COALESCE(NULLIF(pk.result->>'finished_at', '')::timestamptz, pk.closed_at, pk.ends_at) < v_eval_at
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(pk.result->'sides') = 'array' THEN pk.result->'sides' ELSE '[]'::jsonb END
        ) all_side
        WHERE (all_side->>'host_id') ~ '^[0-9a-fA-F-]{36}$'
          AND NOT staff_fairness_lab.non_level_competitive_eligible(
            (all_side->>'host_id')::uuid,
            COALESCE(NULLIF(pk.result->>'finished_at', '')::timestamptz, pk.closed_at, pk.ends_at)
          )
      )
      AND (
        pk.mode <> '1v1'
        OR (
          SELECT
            COALESCE(sum(pg.coins_spent) FILTER (WHERE pg.side = (pk.result->>'winner')), 0)
            > COALESCE(sum(pg.coins_spent) FILTER (WHERE pg.side <> (pk.result->>'winner')), 0)
          FROM staff_fairness_lab.pk_gifts pg
          WHERE pg.pk_id = pk.id
        )
      )
    GROUP BY (side_obj->>'host_id')::uuid
  ),
  gift_events AS MATERIALIZED (
    SELECT
      eb.host_id,
      bge.sender_id,
      COALESCE(sg.coins_spent, 0)::bigint AS coins_spent,
      bge.created_at
    FROM famo_private.broadcast_gift_events bge
    JOIN eligible_broadcasts eb ON eb.broadcast_id = bge.broadcast_id
    JOIN public.sent_gifts sg ON sg.id = bge.sent_gift_id
    WHERE bge.sender_id <> eb.host_id
      AND COALESCE(sg.coins_spent, 0) > 0
      AND bge.created_at >= eb.win_start
      AND bge.created_at < eb.win_end
      AND staff_fairness_lab.gift_competitive_eligible(bge.sender_id, eb.host_id, bge.created_at)
  ),
  gift_host AS (
    SELECT
      ge.host_id,
      sum(ge.coins_spent)::bigint AS gift_coins,
      max(ge.created_at) AS last_gift_at
    FROM gift_events ge
    GROUP BY ge.host_id
  ),
  supporter_totals AS (
    SELECT
      ge.host_id,
      ge.sender_id,
      sum(ge.coins_spent)::bigint AS total_coins,
      max(ge.created_at) AS last_at
    FROM gift_events ge
    GROUP BY ge.host_id, ge.sender_id
  ),
  top_supporter AS (
    SELECT DISTINCT ON (st.host_id)
      st.host_id,
      st.sender_id AS top_supporter_id,
      st.total_coins AS top_supporter_coins
    FROM supporter_totals st
    ORDER BY st.host_id, st.total_coins DESC, st.last_at ASC, st.sender_id ASC
  ),
  combined AS (
    SELECT
      hs.host_id,
      hs.broadcast_minutes,
      hs.broadcasts_count,
      COALESCE(ph.unique_viewers, 0) AS unique_viewers,
      COALESCE(vh.verified_viewers, 0) AS verified_viewers,
      COALESCE(ch.chatters_count, 0) AS chatters_count,
      COALESCE(eh.emoji_reactors, 0) AS emoji_reactors,
      COALESCE(fh.new_followers, 0) AS new_followers,
      COALESCE(pkh.pk_wins, 0) AS pk_wins,
      COALESCE(gh.gift_coins, 0)::bigint AS gift_coins,
      LEAST(v_gift_cap::bigint, floor(COALESCE(gh.gift_coins, 0)::numeric * v_gift_weight / 100.0)::bigint) AS gift_points,
      ts.top_supporter_id,
      COALESCE(ts.top_supporter_coins, 0)::bigint AS top_supporter_coins,
      lb.broadcast_id AS last_broadcast_id,
      lb.channel_id AS last_channel_id,
      lb.title AS last_broadcast_title,
      GREATEST(
        hs.last_bcast_at,
        COALESCE(ph.last_visit_at, hs.last_bcast_at),
        COALESCE(ch.last_chat_at, hs.last_bcast_at),
        COALESCE(eh.last_emoji_at, hs.last_bcast_at),
        COALESCE(fh.last_follow_at, hs.last_bcast_at),
        COALESCE(pkh.last_pk_at, hs.last_bcast_at),
        COALESCE(gh.last_gift_at, hs.last_bcast_at)
      ) AS last_activity_at,
      (hs.broadcast_minutes >= v_min_minutes AND COALESCE(ph.unique_viewers, 0) >= v_min_viewers) AS is_qualified,
      (
        COALESCE(vh.verified_viewers, 0)::bigint * v_viewer_pts
        + COALESCE(ch.chatters_count, 0)::bigint * v_chatter_pts
        + COALESCE(eh.emoji_reactors, 0)::bigint * v_emoji_pts
        + COALESCE(fh.new_followers, 0)::bigint * v_follower_pts
        + COALESCE(pkh.pk_wins, 0)::bigint * v_pk_pts
        + LEAST(v_gift_cap::bigint, floor(COALESCE(gh.gift_coins, 0)::numeric * v_gift_weight / 100.0)::bigint)
        + LEAST(hs.broadcast_minutes, 600)::bigint
      ) AS total_score
    FROM host_summary hs
    LEFT JOIN latest_broadcast lb ON lb.host_id = hs.host_id
    LEFT JOIN presence_host ph ON ph.host_id = hs.host_id
    LEFT JOIN verified_host vh ON vh.host_id = hs.host_id
    LEFT JOIN chat_host ch ON ch.host_id = hs.host_id
    LEFT JOIN emoji_host eh ON eh.host_id = hs.host_id
    LEFT JOIN follower_host fh ON fh.host_id = hs.host_id
    LEFT JOIN pk_host pkh ON pkh.host_id = hs.host_id
    LEFT JOIN gift_host gh ON gh.host_id = hs.host_id
    LEFT JOIN top_supporter ts ON ts.host_id = hs.host_id
  ),
  ranked AS (
    SELECT
      c.*,
      row_number() OVER (
        ORDER BY c.is_qualified DESC, c.total_score DESC, c.broadcast_minutes DESC, c.last_activity_at ASC, c.host_id ASC
      )::bigint AS rnk
    FROM combined c
    WHERE c.total_score > 0
  )
  SELECT
    rk.host_id,
    rk.total_score AS score,
    rk.rnk AS rank,
    rk.is_qualified,
    rk.broadcast_minutes,
    rk.broadcasts_count,
    rk.unique_viewers,
    rk.verified_viewers,
    rk.chatters_count,
    rk.emoji_reactors,
    rk.new_followers,
    rk.pk_wins,
    rk.gift_coins,
    rk.gift_points,
    v_min_minutes AS min_broadcast_minutes,
    v_min_viewers AS min_unique_viewers,
    rk.top_supporter_id,
    rk.top_supporter_coins,
    rk.last_broadcast_id,
    rk.last_channel_id,
    rk.last_broadcast_title,
    rk.last_activity_at,
    CASE
      WHEN rk.is_qualified THEN (
        SELECT t.id
        FROM famo_competitions.reward_tiers t
        WHERE t.competition_id = p_id
          AND t.mode = 'broadcaster'
          AND rk.rnk BETWEEN t.rank_from AND t.rank_to
        LIMIT 1
      )
      ELSE NULL
    END AS rule_id
  FROM ranked rk
  ORDER BY rk.rnk;
END
$function$;
