-- LOCAL integration candidate: combines deployed Staff eligibility with accepted-room disclosure.
-- No Staff source/history change, no Gift mutation, no direct access to Staff history.
do $$begin if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet then raise exception 'competition_local_candidate_only';end if;end$$;
create function famo_private.room_competitive_gift_visible(p_event bigint) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare e public.live_room_gift_events;
begin
 if not famo_activity.session_ok() then return false;end if;
 select * into e from public.live_room_gift_events where id=p_event;
 if not found or not coalesce(public.room_admission_access(e.room_id),false) then return false;end if;
 perform famo_competitions.require_staff_policy();
 return staff_fairness_lab.gift_competitive_eligible(e.sender_id,e.receiver_id,e.created_at);
end$$;
create function famo_private.room_competitive_owner_visible(p_room uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare owner_id uuid;
begin
 if not famo_activity.session_ok() or not coalesce(public.room_admission_access(p_room),false) then return false;end if;
 select owner_user_id into owner_id from public.live_rooms where id=p_room;
 if not found then return false;end if;
 perform famo_competitions.require_staff_policy();
 return staff_fairness_lab.non_level_competitive_eligible(owner_id,clock_timestamp());
end$$;
revoke all on function famo_private.room_competitive_gift_visible(bigint),famo_private.room_competitive_owner_visible(uuid) from public,anon,authenticated,service_role;
grant execute on function famo_private.room_competitive_gift_visible(bigint),famo_private.room_competitive_owner_visible(uuid) to authenticated;

CREATE OR REPLACE VIEW public.v_live_rooms_rank_1h WITH (security_barrier=true, security_invoker=true) AS
SELECT r.id AS room_id,
    r.title,
    r.avatar_url,
    r.owner_user_id,
    r.is_locked,
    r.max_mics,
    r.is_active,
    COALESCE(sum(e.coins_spent), 0::bigint) AS coins_1h,
    COALESCE(sum(e.gems_awarded), 0::bigint) AS gems_1h,
    max(e.created_at) AS last_gift_at
   FROM live_rooms r
     LEFT JOIN live_room_gift_events e ON famo_private.room_competitive_gift_visible(e.id) AND e.room_id = r.id AND e.created_at >= (now() - '01:00:00'::interval)
  WHERE r.is_active = true AND r.visibility = 'public'::text AND public.room_admission_access(r.id) AND famo_private.room_competitive_owner_visible(r.id)
  GROUP BY r.id;
REVOKE ALL ON public.v_live_rooms_rank_1h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_rooms_rank_1h TO authenticated;

CREATE OR REPLACE VIEW public.v_live_rooms_rank_24h WITH (security_barrier=true, security_invoker=true) AS
SELECT r.id AS room_id,
    r.title,
    r.avatar_url,
    r.owner_user_id,
    r.is_locked,
    r.max_mics,
    r.is_active,
    COALESCE(sum(e.coins_spent), 0::bigint) AS coins_24h,
    COALESCE(sum(e.gems_awarded), 0::bigint) AS gems_24h,
    max(e.created_at) AS last_gift_at
   FROM live_rooms r
     LEFT JOIN live_room_gift_events e ON famo_private.room_competitive_gift_visible(e.id) AND e.room_id = r.id AND e.created_at >= (now() - '24:00:00'::interval)
  WHERE r.is_active = true AND r.visibility = 'public'::text AND public.room_admission_access(r.id) AND famo_private.room_competitive_owner_visible(r.id)
  GROUP BY r.id;
REVOKE ALL ON public.v_live_rooms_rank_24h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_rooms_rank_24h TO authenticated;

CREATE OR REPLACE VIEW public.v_room_top_receivers_24h WITH (security_barrier=true, security_invoker=true) AS
SELECT room_id,
    receiver_id AS user_id,
    sum(COALESCE(gems_awarded, 0)) AS gems_received_24h,
    sum(COALESCE(coins_spent, 0)) AS coins_caused_24h,
    max(created_at) AS last_at
   FROM live_room_gift_events e
  WHERE famo_private.room_competitive_gift_visible(e.id) AND created_at >= (now() - '24:00:00'::interval)
  GROUP BY room_id, receiver_id;
REVOKE ALL ON public.v_room_top_receivers_24h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_room_top_receivers_24h TO authenticated;

CREATE OR REPLACE VIEW public.v_room_top_receivers_alltime WITH (security_barrier=true, security_invoker=true) AS
SELECT room_id,
    receiver_id,
    COALESCE(sum(gems_awarded), 0::bigint) AS total_gems,
    count(*) AS gifts_count,
    max(created_at) AS last_at
   FROM live_room_gift_events e
  WHERE famo_private.room_competitive_gift_visible(e.id)
  GROUP BY room_id, receiver_id;
REVOKE ALL ON public.v_room_top_receivers_alltime FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_room_top_receivers_alltime TO authenticated;

CREATE OR REPLACE VIEW public.v_room_top_senders_24h WITH (security_barrier=true, security_invoker=true) AS
SELECT room_id,
    sender_id AS user_id,
    sum(COALESCE(coins_spent, 0)) AS coins_sent_24h,
    sum(COALESCE(gems_awarded, 0)) AS gems_generated_24h,
    max(created_at) AS last_at
   FROM live_room_gift_events e
  WHERE famo_private.room_competitive_gift_visible(e.id) AND created_at >= (now() - '24:00:00'::interval)
  GROUP BY room_id, sender_id;
REVOKE ALL ON public.v_room_top_senders_24h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_room_top_senders_24h TO authenticated;

CREATE OR REPLACE VIEW public.v_room_top_senders_alltime WITH (security_barrier=true, security_invoker=true) AS
SELECT room_id,
    sender_id,
    COALESCE(sum(coins_spent), 0::bigint) AS total_coins,
    count(*) AS gifts_count,
    max(created_at) AS last_at
   FROM live_room_gift_events e
  WHERE famo_private.room_competitive_gift_visible(e.id)
  GROUP BY room_id, sender_id;
REVOKE ALL ON public.v_room_top_senders_alltime FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_room_top_senders_alltime TO authenticated;
