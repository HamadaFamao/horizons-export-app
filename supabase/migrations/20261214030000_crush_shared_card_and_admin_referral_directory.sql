-- Famo Pulse Shared Card deep-linking (/crush?card=<player_id>) & Admin Referral Directory

CREATE OR REPLACE FUNCTION public.dating_get_shared_card(p_player_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_has_me boolean := false;
  v_target famo_private.dating_profiles;
  v_photo_bundle jsonb;
  v_my_dir text := NULL;
  v_match_id uuid := NULL;
  v_is_matched boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_player_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'card_not_found');
  END IF;

  SELECT * INTO v_target
  FROM famo_private.dating_profiles
  WHERE id = p_player_id
    AND is_banned = false
    AND is_paused = false;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'card_not_found');
  END IF;

  SELECT * INTO v_me
  FROM famo_private.dating_profiles
  WHERE user_id = v_uid;
  v_has_me := FOUND;

  IF v_has_me AND v_me.id <> v_target.id THEN
    IF famo_private.dating_pair_blocked(v_me.id, v_target.id) THEN
      RETURN jsonb_build_object('success', false, 'error', 'card_not_found');
    END IF;
  END IF;

  IF v_uid IS NOT NULL AND v_target.user_id IS NOT NULL AND v_target.user_id <> v_uid THEN
    IF EXISTS (
      SELECT 1 FROM public.blocks blk
      WHERE (blk.blocker = v_uid AND blk.blocked = v_target.user_id)
         OR (blk.blocker = v_target.user_id AND blk.blocked = v_uid)
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'card_not_found');
    END IF;
  END IF;

  v_photo_bundle := famo_private.dating_visible_photos_json(
    v_target.id,
    CASE WHEN v_has_me THEN v_me.id ELSE NULL END
  );

  IF v_has_me AND v_me.id <> v_target.id THEN
    SELECT sw.direction INTO v_my_dir
    FROM famo_private.dating_swipes sw
    WHERE sw.actor_player_id = v_me.id
      AND sw.target_player_id = v_target.id;

    SELECT m.id INTO v_match_id
    FROM famo_private.dating_matches m
    WHERE m.status = 'active'
      AND m.player_low = least(v_me.id, v_target.id)
      AND m.player_high = greatest(v_me.id, v_target.id);

    v_is_matched := (v_match_id IS NOT NULL);
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'enrolled', v_has_me,
    'card', jsonb_build_object(
      'player_id', v_target.id,
      'display_name', v_target.display_name,
      'gender', v_target.gender,
      'age', v_target.age,
      'country_code', v_target.country_code,
      'city', v_target.city,
      'bio', v_target.bio,
      'marital_status', v_target.marital_status,
      'looking_for', v_target.looking_for,
      'interests', to_jsonb(v_target.interests),
      'icebreaker_question', v_target.icebreaker_question,
      'icebreaker_answer', v_target.icebreaker_answer,
      'photos_hidden', COALESCE((v_photo_bundle->>'photos_hidden')::boolean, false),
      'photos', COALESCE(v_photo_bundle->'photos', '[]'::jsonb),
      'is_self', (v_has_me AND v_me.id = v_target.id),
      'my_swipe_direction', v_my_dir,
      'is_matched', v_is_matched,
      'match_id', v_match_id
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_user_referrals()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.can_manage_economy(v_uid) THEN
    RAISE EXCEPTION 'admin_or_plans_permission_required' USING ERRCODE = '42501';
  END IF;

  WITH agg AS (
    SELECT
      urs.user_id,
      urs.enabled,
      urs.referral_code,
      urs.commission_rate,
      urs.enabled_at,
      urs.updated_at,
      p.profile_id,
      COALESCE(NULLIF(btrim(p.name), ''), 'Famo User') AS display_name,
      p.avatar_url,
      (
        SELECT count(*)::integer
        FROM public.user_referrals ur
        WHERE ur.referrer_user_id = urs.user_id
          AND ur.is_active = true
      ) AS referred_count,
      (
        SELECT coalesce(sum(e.recharge_amount_coins), 0)::bigint
        FROM public.user_referral_earnings e
        WHERE e.referrer_user_id = urs.user_id
          AND e.status <> 'reversed'
      ) AS total_recharged_coins,
      (
        SELECT coalesce(sum(e.commission_gems), 0)::bigint
        FROM public.user_referral_earnings e
        WHERE e.referrer_user_id = urs.user_id
          AND e.status <> 'reversed'
      ) AS total_commission_gems
    FROM public.user_referral_settings urs
    LEFT JOIN public.profiles p ON p.id = urs.user_id
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'user_id', a.user_id,
        'profile_id', a.profile_id,
        'display_name', a.display_name,
        'avatar_url', a.avatar_url,
        'enabled', a.enabled,
        'referral_code', a.referral_code,
        'commission_rate', a.commission_rate,
        'enabled_at', a.enabled_at,
        'updated_at', a.updated_at,
        'referred_count', a.referred_count,
        'total_recharged_coins', a.total_recharged_coins,
        'total_commission_gems', a.total_commission_gems
      )
      ORDER BY a.enabled DESC, a.updated_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM agg a;

  RETURN jsonb_build_object(
    'success', true,
    'items', v_items
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.dating_get_shared_card(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_user_referrals() TO authenticated;

REVOKE ALL ON FUNCTION public.dating_get_shared_card(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.admin_list_user_referrals() FROM anon;
