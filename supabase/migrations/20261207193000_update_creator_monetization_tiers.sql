-- Update 3-stage Creator Monetization thresholds to match Phase 1B policy:
-- Tier 1 (Post Gifts): 500 followers + 1,000 video views + voice room level 5
-- Tier 2 (View Rewards): 1,000 followers + 5,000 video views
-- Tier 3 (Profile Gifts): 10,000 followers + 300 broadcast hours

UPDATE public.phase6_platform_config
SET config = jsonb_set(
  COALESCE(config, '{}'::jsonb),
  '{creator_tiers}',
  '{
    "tier1_post_gifts": {
      "min_followers": 500,
      "min_video_views": 1000,
      "min_broadcast_hours": 0,
      "min_room_level": 5,
      "require_clean_standing": true,
      "require_verified": false
    },
    "tier2_view_rewards": {
      "min_followers": 1000,
      "min_video_views": 5000,
      "min_broadcast_hours": 0,
      "min_room_level": 0,
      "gems_per_1000_views": 200,
      "require_clean_standing": true,
      "require_verified": false
    },
    "tier3_profile_gifts": {
      "min_followers": 10000,
      "min_video_views": 0,
      "min_broadcast_hours": 300,
      "min_room_level": 0,
      "require_clean_standing": true,
      "require_verified": false
    }
  }'::jsonb,
  true
)
WHERE id = 1;

CREATE OR REPLACE FUNCTION public.get_creator_monetization_status(p_user_id uuid DEFAULT auth.uid())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := COALESCE(p_user_id, auth.uid());
  v_prof public.profiles%rowtype;
  v_cfg jsonb;
  v_t1 jsonb;
  v_t2 jsonb;
  v_t3 jsonb;
  v_ovr public.creator_monetization_overrides%rowtype;
  v_has_ovr boolean := false;
  v_followers bigint := 0;
  v_video_views bigint := 0;
  v_qualified_views bigint := 0;
  v_broadcast_hours numeric := 0;
  v_room_level integer := 0;
  v_clean boolean := true;
  v_verified boolean := false;
  v_t1_ok boolean := false;
  v_t2_ok boolean := false;
  v_t3_ok boolean := false;
  v_settled_views bigint := 0;
  v_total_view_gems bigint := 0;
  v_unclaimed bigint := 0;
  v_rate integer := 200;
  v_batches bigint := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  SELECT config->'creator_tiers' INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_t1 := v_cfg->'tier1_post_gifts';
  v_t2 := v_cfg->'tier2_view_rewards';
  v_t3 := v_cfg->'tier3_profile_gifts';
  v_rate := COALESCE((v_t2->>'gems_per_1000_views')::integer, 200);

  SELECT count(*)::bigint INTO v_followers
  FROM public.user_follows WHERE following_id = v_uid;

  SELECT COALESCE(sum(COALESCE(p.view_count, 0)), 0)::bigint INTO v_video_views
  FROM public.posts p
  WHERE p.user_id = v_uid AND p.type = 'video' AND p.is_active = true;

  SELECT count(*)::bigint INTO v_qualified_views
  FROM public.post_views pv
  JOIN public.posts p ON p.id = pv.post_id
  WHERE p.user_id = v_uid AND p.type = 'video' AND p.is_active = true
    AND pv.user_id IS DISTINCT FROM v_uid
    AND (pv.watch_ms >= 3000 OR pv.completed = true OR pv.view_count >= 1);

  SELECT round(COALESCE(sum(
    EXTRACT(EPOCH FROM (COALESCE(b.ended_at, now()) - b.started_at))
  ), 0)::numeric / 3600.0, 2)
  INTO v_broadcast_hours
  FROM famo_private.broadcasts b
  WHERE b.host_id = v_uid AND b.started_at IS NOT NULL;

  SELECT COALESCE(max(COALESCE(r.room_level, 1)), 0)::integer INTO v_room_level
  FROM public.live_rooms r WHERE r.owner_user_id = v_uid;

  v_clean := NOT COALESCE(v_prof.is_blocked, false) AND NOT EXISTS (
    SELECT 1 FROM public.post_posting_bans b
    WHERE b.user_id = v_uid AND (b.expires_at IS NULL OR b.expires_at > now())
  );
  v_verified := (COALESCE(v_prof.verified, false) AND (v_prof.verified_until IS NULL OR v_prof.verified_until > now()));

  v_t1_ok := (
    v_followers >= COALESCE((v_t1->>'min_followers')::bigint, 500)
    AND v_video_views >= COALESCE((v_t1->>'min_video_views')::bigint, 1000)
    AND v_broadcast_hours >= COALESCE((v_t1->>'min_broadcast_hours')::numeric, 0)
    AND v_room_level >= COALESCE((v_t1->>'min_room_level')::integer, 5)
    AND (NOT COALESCE((v_t1->>'require_clean_standing')::boolean, true) OR v_clean)
    AND (NOT COALESCE((v_t1->>'require_verified')::boolean, false) OR v_verified)
  );

  v_t2_ok := (
    v_followers >= COALESCE((v_t2->>'min_followers')::bigint, 1000)
    AND v_video_views >= COALESCE((v_t2->>'min_video_views')::bigint, 5000)
    AND v_broadcast_hours >= COALESCE((v_t2->>'min_broadcast_hours')::numeric, 0)
    AND v_room_level >= COALESCE((v_t2->>'min_room_level')::integer, 0)
    AND (NOT COALESCE((v_t2->>'require_clean_standing')::boolean, true) OR v_clean)
    AND (NOT COALESCE((v_t2->>'require_verified')::boolean, false) OR v_verified)
  );

  v_t3_ok := (
    v_followers >= COALESCE((v_t3->>'min_followers')::bigint, 10000)
    AND v_video_views >= COALESCE((v_t3->>'min_video_views')::bigint, 0)
    AND v_broadcast_hours >= COALESCE((v_t3->>'min_broadcast_hours')::numeric, 300)
    AND v_room_level >= COALESCE((v_t3->>'min_room_level')::integer, 0)
    AND (NOT COALESCE((v_t3->>'require_clean_standing')::boolean, true) OR v_clean)
    AND (NOT COALESCE((v_t3->>'require_verified')::boolean, false) OR v_verified)
  );

  SELECT * INTO v_ovr FROM public.creator_monetization_overrides WHERE user_id = v_uid;
  v_has_ovr := FOUND;
  IF v_has_ovr THEN
    IF v_ovr.force_tier1 IS NOT NULL THEN v_t1_ok := v_ovr.force_tier1; END IF;
    IF v_ovr.force_tier2 IS NOT NULL THEN v_t2_ok := v_ovr.force_tier2; END IF;
    IF v_ovr.force_tier3 IS NOT NULL THEN v_t3_ok := v_ovr.force_tier3; END IF;
  END IF;

  SELECT settled_qualified_views, total_view_gems_earned
  INTO v_settled_views, v_total_view_gems
  FROM public.creator_monetization_state WHERE user_id = v_uid;

  v_settled_views := COALESCE(v_settled_views, 0);
  v_total_view_gems := COALESCE(v_total_view_gems, 0);
  v_unclaimed := greatest(0, v_qualified_views - v_settled_views);
  v_batches := CASE WHEN v_t2_ok THEN floor(v_unclaimed / 1000)::bigint ELSE 0 END;

  RETURN jsonb_build_object(
    'success', true,
    'user_id', v_uid,
    'metrics', jsonb_build_object(
      'followers_count', v_followers,
      'video_views_count', v_video_views,
      'qualified_unique_views', v_qualified_views,
      'broadcast_hours', v_broadcast_hours,
      'max_room_level', v_room_level,
      'clean_standing', v_clean,
      'is_verified', v_verified
    ),
    'thresholds', v_cfg,
    'tier1_unlocked', v_t1_ok,
    'tier2_unlocked', v_t2_ok,
    'tier3_unlocked', v_t3_ok,
    'has_override', v_has_ovr,
    'view_rewards', jsonb_build_object(
      'settled_qualified_views', v_settled_views,
      'unclaimed_qualified_views', v_unclaimed,
      'gems_per_1000_views', v_rate,
      'claimable_batches_1000', v_batches,
      'claimable_gems', (v_batches * v_rate)::integer,
      'total_view_gems_earned', v_total_view_gems
    )
  );
END;
$function$;
