-- ============================================================================
-- Migration: 20261115023000_phase5_crush_v4_fixes.sql
-- Purpose:   1. Fix admin prepare_card error on demo cards ("v_prof" record)
--               and restrict admin profile creation/editing strictly to
--               demo & no-email test accounts (real users protected).
--            2. Bind persona welcome language strictly to persona identity
--               and delay instant bot welcome generation by >= 12s.
--            3. Add superseded protection on AI reply commits & welcome turn
--               support for crush-ai-reply.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Normalize No-Email Test Account Game Profiles as Demo Personas
-- ----------------------------------------------------------------------------
UPDATE famo_private.dating_profiles dp
SET
  is_demo = true,
  ai_reply_enabled = true,
  updated_at = now()
FROM auth.users au
WHERE dp.user_id = au.id
  AND (au.email IS NULL OR btrim(au.email) = '')
  AND dp.is_demo = false;

-- ----------------------------------------------------------------------------
-- 2. Persona-Authentic Welcome Generator (Never Breaks Persona Language)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.generate_persona_welcome_message(
  p_demo famo_private.dating_profiles,
  p_user famo_private.dating_profiles
)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v_seed integer := abs(hashtext(coalesce(p_demo.id::text, '') || ':' || coalesce(p_user.id::text, '')));
  v_slot integer := v_seed % 6;
  v_is_fem boolean := (lower(coalesce(p_demo.gender, 'female')) = 'female');
  v_arab_codes text[] := ARRAY['EG','SA','AE','KW','QA','BH','OM','JO','LB','PS','SY','IQ','MA','DZ','TN','LY','SD','YE'];
  v_demo_is_arab boolean := (
    (coalesce(p_demo.display_name, '') || ' ' || coalesce(p_demo.bio, '')) ~ U&'[\0600-\06FF]'
    OR upper(coalesce(p_demo.country_code, '')) = ANY(v_arab_codes)
    OR coalesce(p_demo.display_name, '') ~* '\m(al-|el-|mansour|mansoor|harbi|haddad|idrissi|khoury|nouri|masri|sayed|qahtani|benali|nassar|tarek|hana|laila|reem|yasmin|salma|maya|dina|omar|faisal|zaid|youssef|karim)\M'
  );
  v_user_is_arab boolean := (
    upper(coalesce(p_user.country_code, '')) = ANY(v_arab_codes)
    OR coalesce(p_user.display_name, '') ~ U&'[\0600-\06FF]'
  );
  v_user_name text := left(coalesce(NULLIF(btrim(p_user.display_name), ''), 'friend'), 30);
  v_city text := NULLIF(btrim(coalesce(p_demo.city, '')), '');
  v_interest text := CASE
    WHEN array_length(p_demo.interests, 1) >= 1 THEN NULLIF(btrim(p_demo.interests[1]), '')
    ELSE NULL
  END;
  v_iq text := NULLIF(btrim(coalesce(p_demo.icebreaker_question, '')), '');
BEGIN
  IF v_demo_is_arab AND v_user_is_arab THEN
    RETURN CASE v_slot
      WHEN 0 THEN
        CASE WHEN v_city IS NOT NULL
          THEN 'أهلاً يا ' || v_user_name || ' 😊 مبسوط' || CASE WHEN v_is_fem THEN 'ة' ELSE '' END || ' بالتطابق معك، أنا من ' || v_city || ' — يومك عامل إيه؟'
          ELSE 'أهلاً يا ' || v_user_name || ' 😊 مبسوط' || CASE WHEN v_is_fem THEN 'ة' ELSE '' END || ' بالتطابق معك — أخبار يومك إيه؟'
        END
      WHEN 1 THEN
        'يا هلا ' || v_user_name || '، لفتني ملفك وحبيت أسلم عليك — إيه أكثر حاجة بتشغل وقتك الأيام دي؟'
      WHEN 2 THEN
        CASE WHEN v_iq IS NOT NULL
          THEN 'سعيد' || CASE WHEN v_is_fem THEN 'ة' ELSE '' END || ' بالتطابق معك يا ' || v_user_name || '! خطر ببالي أسألك: ' || v_iq
          ELSE 'سعيد' || CASE WHEN v_is_fem THEN 'ة' ELSE '' END || ' بالتطابق معك يا ' || v_user_name || '! بتحب تقضي الويك إند إزاي عادة؟'
        END
      WHEN 3 THEN
        CASE WHEN v_interest IS NOT NULL
          THEN 'أهلاً ' || v_user_name || ' ✨ منور الدنيا، شكلك بتحب ' || v_interest || ' زيي كمان!'
          ELSE 'أهلاً ' || v_user_name || ' ✨ من أي مدينة بتكلمني النهاردة؟'
        END
      WHEN 4 THEN
        'مساء الخير يا ' || v_user_name || '، أنا ' || p_demo.display_name ||
        CASE WHEN v_city IS NOT NULL THEN ' من ' || v_city ELSE '' END ||
        ' — بتفضل القهوة والهدوء ولا الخروجات والسفر؟'
      ELSE
        'أهلاً بك يا ' || v_user_name || ' 😊 مبسوط' || CASE WHEN v_is_fem THEN 'ة' ELSE '' END || ' نتعرف على بعض، يومك ماشي إزاي؟'
    END;
  ELSIF NOT v_demo_is_arab
    AND upper(coalesce(p_demo.country_code, '')) = 'NO'
    AND upper(coalesce(p_user.country_code, '')) IN ('NO', 'SE', 'DK') THEN
    RETURN CASE (v_seed % 5)
      WHEN 0 THEN 'Hei ' || v_user_name || '! Hyggelig å matche med deg' || CASE WHEN v_city IS NOT NULL THEN ' fra ' || v_city ELSE '' END || ' — hvordan går dagen?'
      WHEN 1 THEN 'Hallo ' || v_user_name || ' 😊 Koselig å hilse på! Hva liker du å finne på i fritiden?'
      WHEN 2 THEN
        CASE WHEN v_iq IS NOT NULL
          THEN 'Hei ' || v_user_name || '! Lurer litt på hva du svarer på denne: ' || v_iq
          ELSE 'Hei ' || v_user_name || '! Kjekt at vi matchet. Hvordan ser en fin helg ut for deg?'
        END
      WHEN 3 THEN 'God dag ' || v_user_name || ' 🌟 Her i ' || coalesce(v_city, 'byen') || ' er det rolig i dag — hvordan har du det?'
      ELSE 'Hei ' || v_user_name || ', hyggelig å bli kjent! Liker du best kaffe på kafé eller tur ute?'
    END;
  ELSE
    RETURN CASE v_slot
      WHEN 0 THEN 'Hey ' || v_user_name || '! Nice matching with you' || CASE WHEN v_city IS NOT NULL THEN ' from ' || v_city ELSE '' END || ' — how is your day going?'
      WHEN 1 THEN 'Hi ' || v_user_name || ' 😊 Saw your profile and wanted to say hello. How is your week going?'
      WHEN 2 THEN
        CASE WHEN v_iq IS NOT NULL
          THEN 'Hey ' || v_user_name || '! Quick question for you: ' || v_iq
          ELSE 'Hey ' || v_user_name || '! Glad we matched — how do you usually spend a free weekend?'
        END
      WHEN 3 THEN
        CASE WHEN v_interest IS NOT NULL
          THEN 'Hi ' || v_user_name || '! I am ' || p_demo.display_name || ' — noticed we might both enjoy ' || v_interest || '.'
          ELSE 'Hi ' || v_user_name || '! Where are you chatting from today?'
        END
      WHEN 4 THEN 'Hey there ' || v_user_name || ' ✨ Happy to connect! Coffee person or tea person?'
      ELSE 'Hi ' || v_user_name || ', great to match with you! Up to anything fun today?'
    END;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Delayed Welcome Materializer & Match/Swipe Updates (No Instant 0ms Msg)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.materialize_due_ai_welcomes(
  p_me_id uuid,
  p_match_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row record;
  v_me famo_private.dating_profiles;
  v_peer famo_private.dating_profiles;
  v_welcome text;
BEGIN
  IF p_me_id IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE id = p_me_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  FOR v_row IN
    SELECT
      m.id AS match_id,
      CASE WHEN m.player_low = p_me_id THEN m.player_high ELSE m.player_low END AS peer_id
    FROM famo_private.dating_matches m
    WHERE m.status = 'active'
      AND (m.player_low = p_me_id OR m.player_high = p_me_id)
      AND (p_match_id IS NULL OR m.id = p_match_id)
      AND now() - m.created_at >= interval '12 seconds'
      AND NOT EXISTS (
        SELECT 1 FROM famo_private.dating_messages dm WHERE dm.match_id = m.id
      )
    LIMIT 10
  LOOP
    SELECT * INTO v_peer FROM famo_private.dating_profiles WHERE id = v_row.peer_id;
    IF FOUND
       AND v_peer.ai_reply_enabled = true
       AND v_peer.is_paused = false
       AND v_peer.is_banned = false
       AND NOT famo_private.dating_pair_blocked(v_me.id, v_peer.id) THEN
      PERFORM pg_advisory_xact_lock(hashtext('dating_ai:' || v_row.match_id::text));
      IF NOT EXISTS (
        SELECT 1 FROM famo_private.dating_messages dm WHERE dm.match_id = v_row.match_id
      ) THEN
        v_welcome := famo_private.generate_persona_welcome_message(v_peer, v_me);
        INSERT INTO famo_private.dating_messages (match_id, sender_player_id, body, kind, coins_charged)
        VALUES (v_row.match_id, v_peer.id, v_welcome, 'icebreaker', 0);
        UPDATE famo_private.dating_matches
        SET last_message_at = now()
        WHERE id = v_row.match_id;
      END IF;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.dating_swipe_card(
  p_target_player_id uuid,
  p_direction text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_me famo_private.dating_profiles;
  v_target famo_private.dating_profiles;
  v_quotas jsonb;
  v_is_unlimited boolean := false;
  v_vip_tier integer := 0;
  v_likes_rem integer := 0;
  v_super_cost integer := 25;
  v_wallet record;
  v_low uuid;
  v_high uuid;
  v_match_id uuid;
  v_matched boolean := false;
  v_needs_welcome_ai boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_direction NOT IN ('like', 'pass', 'super_like') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_direction');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dating_swipe:' || v_uid::text));

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT * INTO v_target FROM famo_private.dating_profiles WHERE id = p_target_player_id;
  IF NOT FOUND OR v_target.is_banned OR v_target.gender = v_me.gender THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_unavailable');
  END IF;

  IF famo_private.dating_pair_blocked(v_me.id, v_target.id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'target_unavailable');
  END IF;

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_is_unlimited := coalesce((v_quotas->>'is_unlimited')::boolean, false);
  v_vip_tier := coalesce((v_quotas->>'vip_tier')::integer, 0);
  v_likes_rem := coalesce((v_quotas->>'likes_remaining')::integer, 0);

  IF p_direction IN ('like', 'super_like') THEN
    IF NOT v_is_unlimited AND v_likes_rem <= 0 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'daily_likes_limit_reached',
        'entitlements', v_quotas
      );
    END IF;

    IF p_direction = 'super_like' AND NOT v_is_unlimited AND v_vip_tier < 3 THEN
      INSERT INTO public.wallets (user_id, coins, gems, level, xp)
      VALUES (v_uid, 0, 0, 1, 0)
      ON CONFLICT (user_id) DO NOTHING;

      SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
      IF coalesce(v_wallet.coins, 0) < v_super_cost THEN
        RETURN jsonb_build_object(
          'success', false,
          'error', 'insufficient_coins',
          'required_coins', v_super_cost,
          'entitlements', v_quotas
        );
      END IF;

      UPDATE public.wallets
      SET coins = coins - v_super_cost,
          xp = coalesce(xp, 0) + v_super_cost,
          updated_at = now()
      WHERE user_id = v_uid;
    END IF;

    IF NOT v_is_unlimited THEN
      UPDATE famo_private.dating_daily_usage
      SET likes_used = likes_used + 1
      WHERE user_id = v_uid AND usage_date = v_today;
    END IF;
  END IF;

  INSERT INTO famo_private.dating_swipes (actor_player_id, target_player_id, direction)
  VALUES (v_me.id, v_target.id, p_direction)
  ON CONFLICT (actor_player_id, target_player_id) DO UPDATE
    SET direction = EXCLUDED.direction,
        created_at = now();

  IF p_direction IN ('like', 'super_like') THEN
    IF v_target.is_demo THEN
      INSERT INTO famo_private.dating_swipes (actor_player_id, target_player_id, direction)
      VALUES (v_target.id, v_me.id, 'like')
      ON CONFLICT (actor_player_id, target_player_id) DO NOTHING;
      v_matched := true;
    ELSE
      SELECT EXISTS (
        SELECT 1 FROM famo_private.dating_swipes rev
        WHERE rev.actor_player_id = v_target.id
          AND rev.target_player_id = v_me.id
          AND rev.direction IN ('like', 'super_like')
      ) INTO v_matched;
    END IF;

    IF v_matched THEN
      v_low := least(v_me.id, v_target.id);
      v_high := greatest(v_me.id, v_target.id);

      INSERT INTO famo_private.dating_matches (player_low, player_high, status, created_at, last_message_at)
      VALUES (v_low, v_high, 'active', now(), now())
      ON CONFLICT (player_low, player_high) DO UPDATE
        SET status = 'active',
            last_message_at = now()
      RETURNING id INTO v_match_id;

      IF v_target.ai_reply_enabled AND NOT v_target.is_paused AND NOT EXISTS (
        SELECT 1 FROM famo_private.dating_messages dm WHERE dm.match_id = v_match_id
      ) THEN
        v_needs_welcome_ai := true;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'matched', v_matched,
    'match_id', v_match_id,
    'needs_welcome_ai', v_needs_welcome_ai,
    'peer', CASE WHEN v_matched THEN jsonb_build_object(
      'player_id', v_target.id,
      'display_name', v_target.display_name,
      'age', v_target.age,
      'country_code', v_target.country_code,
      'city', v_target.city,
      'photos', famo_private.dating_visible_photos_json(v_target.id, v_me.id)->'photos'
    ) ELSE NULL END,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.dating_list_matches_and_likes()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_quotas jsonb;
  v_clear_likes boolean := false;
  v_matches jsonb := '[]'::jsonb;
  v_likes jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  PERFORM famo_private.materialize_due_ai_welcomes(v_me.id, NULL);

  v_quotas := famo_private.dating_quotas_for_user(v_uid);
  v_clear_likes := coalesce((v_quotas->>'can_see_likes_clear')::boolean, false);

  WITH my_matches AS (
    SELECT
      m.id AS match_id,
      m.last_message_at,
      m.created_at,
      CASE WHEN m.player_low = v_me.id THEN m.player_high ELSE m.player_low END AS peer_id
    FROM famo_private.dating_matches m
    WHERE m.status = 'active'
      AND (m.player_low = v_me.id OR m.player_high = v_me.id)
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'match_id', mm.match_id,
        'last_message_at', mm.last_message_at,
        'created_at', mm.created_at,
        'thread_unlocked', EXISTS (
          SELECT 1 FROM famo_private.dating_thread_unlocks tu
          WHERE tu.user_id = v_uid AND tu.match_id = mm.match_id
        ),
        'unread_count', (
          SELECT count(*)::integer FROM famo_private.dating_messages dm
          WHERE dm.match_id = mm.match_id
            AND dm.sender_player_id <> v_me.id
            AND dm.read_at IS NULL
        ),
        'last_message', (
          SELECT jsonb_build_object(
            'body', dm.body,
            'is_mine', dm.sender_player_id = v_me.id,
            'created_at', dm.created_at
          )
          FROM famo_private.dating_messages dm
          WHERE dm.match_id = mm.match_id
          ORDER BY dm.created_at DESC, dm.id DESC
          LIMIT 1
        ),
        'my_photo_access_for_peer', coalesce(
          (
            SELECT pm.access_state
            FROM famo_private.dating_photo_permissions pm
            WHERE pm.owner_player_id = v_me.id AND pm.viewer_player_id = p.id
          ),
          'default'
        ),
        'peer', jsonb_build_object(
          'player_id', p.id,
          'display_name', p.display_name,
          'gender', p.gender,
          'age', p.age,
          'country_code', p.country_code,
          'city', p.city,
          'bio', p.bio,
          'marital_status', p.marital_status,
          'looking_for', p.looking_for,
          'interests', to_jsonb(p.interests),
          'icebreaker_question', p.icebreaker_question,
          'icebreaker_answer', p.icebreaker_answer,
          'is_demo', p.is_demo,
          'ai_reply_enabled', p.ai_reply_enabled,
          'last_active_at', p.last_active_at,
          'photo_bundle', famo_private.dating_visible_photos_json(p.id, v_me.id)
        )
      )
      ORDER BY mm.last_message_at DESC, mm.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_matches
  FROM my_matches mm
  JOIN famo_private.dating_profiles p ON p.id = mm.peer_id
  WHERE p.is_banned = false
    AND NOT famo_private.dating_pair_blocked(v_me.id, p.id);

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'player_id', p.id,
        'display_name', CASE WHEN v_clear_likes OR sw.direction = 'super_like' THEN p.display_name ELSE left(p.display_name, 1) || '***' END,
        'age', p.age,
        'country_code', p.country_code,
        'city', CASE WHEN v_clear_likes OR sw.direction = 'super_like' THEN p.city ELSE '' END,
        'direction', sw.direction,
        'blurred', NOT (v_clear_likes OR sw.direction = 'super_like'),
        'photo_url', CASE
          WHEN v_clear_likes OR sw.direction = 'super_like'
            THEN (famo_private.dating_visible_photos_json(p.id, v_me.id)->'photos'->0->>'url')
          ELSE NULL
        END,
        'liked_at', sw.created_at
      )
      ORDER BY sw.direction = 'super_like' DESC, sw.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_likes
  FROM famo_private.dating_swipes sw
  JOIN famo_private.dating_profiles p ON p.id = sw.actor_player_id
  WHERE sw.target_player_id = v_me.id
    AND sw.direction IN ('like', 'super_like')
    AND p.is_paused = false
    AND p.is_banned = false
    AND p.gender <> v_me.gender
    AND NOT famo_private.dating_pair_blocked(v_me.id, p.id)
    AND NOT EXISTS (
      SELECT 1 FROM famo_private.dating_swipes mine
      WHERE mine.actor_player_id = v_me.id
        AND mine.target_player_id = p.id
    );

  RETURN jsonb_build_object(
    'success', true,
    'matches', v_matches,
    'likes_you', v_likes,
    'entitlements', v_quotas
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.dating_get_messages(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_match famo_private.dating_matches;
  v_peer_id uuid;
  v_peer famo_private.dating_profiles;
  v_msgs jsonb := '[]'::jsonb;
  v_my_access text := 'default';
  v_unlocked boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  SELECT * INTO v_match FROM famo_private.dating_matches
  WHERE id = p_match_id
    AND status = 'active'
    AND (player_low = v_me.id OR player_high = v_me.id);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
  END IF;

  v_peer_id := CASE WHEN v_match.player_low = v_me.id THEN v_match.player_high ELSE v_match.player_low END;

  IF famo_private.dating_pair_blocked(v_me.id, v_peer_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'match_blocked');
  END IF;

  PERFORM famo_private.materialize_due_ai_welcomes(v_me.id, v_match.id);

  SELECT * INTO v_peer FROM famo_private.dating_profiles WHERE id = v_peer_id;

  UPDATE famo_private.dating_messages
  SET read_at = now()
  WHERE match_id = v_match.id
    AND sender_player_id = v_peer_id
    AND read_at IS NULL;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', dm.id,
        'body', dm.body,
        'kind', dm.kind,
        'is_mine', (dm.sender_player_id = v_me.id),
        'created_at', dm.created_at
      )
      ORDER BY dm.created_at ASC, dm.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_msgs
  FROM (
    SELECT * FROM famo_private.dating_messages
    WHERE match_id = v_match.id
    ORDER BY created_at DESC, id DESC
    LIMIT 120
  ) dm;

  SELECT coalesce(pm.access_state, 'default')
  INTO v_my_access
  FROM famo_private.dating_photo_permissions pm
  WHERE pm.owner_player_id = v_me.id AND pm.viewer_player_id = v_peer_id;

  SELECT EXISTS (
    SELECT 1 FROM famo_private.dating_thread_unlocks tu
    WHERE tu.user_id = v_uid AND tu.match_id = v_match.id
  ) INTO v_unlocked;

  RETURN jsonb_build_object(
    'success', true,
    'match_id', v_match.id,
    'thread_unlocked', v_unlocked,
    'my_photo_access_for_peer', coalesce(v_my_access, 'default'),
    'peer', jsonb_build_object(
      'player_id', v_peer.id,
      'display_name', v_peer.display_name,
      'gender', v_peer.gender,
      'age', v_peer.age,
      'country_code', v_peer.country_code,
      'city', v_peer.city,
      'bio', v_peer.bio,
      'marital_status', v_peer.marital_status,
      'looking_for', v_peer.looking_for,
      'interests', to_jsonb(v_peer.interests),
      'icebreaker_question', v_peer.icebreaker_question,
      'icebreaker_answer', v_peer.icebreaker_answer,
      'is_demo', v_peer.is_demo,
      'ai_reply_enabled', (v_peer.ai_reply_enabled AND NOT v_peer.is_paused AND NOT v_peer.is_banned),
      'last_active_at', v_peer.last_active_at,
      'photo_bundle', famo_private.dating_visible_photos_json(v_peer.id, v_me.id)
    ),
    'messages', v_msgs,
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Upgrade Service-Role AI Context & Superseded-Safe Commit RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dating_ai_prepare_context(
  p_match_id uuid,
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_me famo_private.dating_profiles;
  v_match famo_private.dating_matches;
  v_peer famo_private.dating_profiles;
  v_peer_id uuid;
  v_last_msg_id bigint;
  v_last_sender uuid;
  v_peer_text_replies integer := 0;
  v_is_welcome_turn boolean := false;
  v_msgs jsonb := '[]'::jsonb;
BEGIN
  IF p_match_id IS NULL OR p_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'skipped', 'invalid_args');
  END IF;

  SELECT * INTO v_me FROM famo_private.dating_profiles WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'skipped', 'not_enrolled');
  END IF;

  SELECT * INTO v_match
  FROM famo_private.dating_matches
  WHERE id = p_match_id
    AND status = 'active'
    AND (player_low = v_me.id OR player_high = v_me.id);
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'skipped', 'match_not_found');
  END IF;

  v_peer_id := CASE WHEN v_match.player_low = v_me.id THEN v_match.player_high ELSE v_match.player_low END;

  IF famo_private.dating_pair_blocked(v_me.id, v_peer_id) THEN
    RETURN jsonb_build_object('ok', true, 'skipped', 'blocked');
  END IF;

  SELECT * INTO v_peer FROM famo_private.dating_profiles WHERE id = v_peer_id;
  IF NOT FOUND OR NOT v_peer.ai_reply_enabled OR v_peer.is_paused OR v_peer.is_banned THEN
    RETURN jsonb_build_object('ok', true, 'skipped', 'ai_disabled');
  END IF;

  SELECT dm.id, dm.sender_player_id
  INTO v_last_msg_id, v_last_sender
  FROM famo_private.dating_messages dm
  WHERE dm.match_id = v_match.id
  ORDER BY dm.created_at DESC, dm.id DESC
  LIMIT 1;

  IF v_last_msg_id IS NULL THEN
    v_is_welcome_turn := true;
  ELSIF v_last_sender = v_peer.id THEN
    RETURN jsonb_build_object('ok', true, 'skipped', 'already_replied');
  END IF;

  SELECT count(*)::integer
  INTO v_peer_text_replies
  FROM famo_private.dating_messages dm
  WHERE dm.match_id = v_match.id
    AND dm.sender_player_id = v_peer.id
    AND dm.kind = 'text';

  IF NOT v_is_welcome_turn AND v_peer_text_replies >= 12 THEN
    RETURN jsonb_build_object('ok', true, 'skipped', 'cap_reached');
  END IF;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'sender', CASE WHEN m.sender_player_id = v_peer.id THEN 'peer' ELSE 'user' END,
        'body', m.body,
        'kind', m.kind
      )
      ORDER BY m.created_at ASC, m.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_msgs
  FROM (
    SELECT *
    FROM famo_private.dating_messages dm
    WHERE dm.match_id = v_match.id
    ORDER BY dm.created_at DESC, dm.id DESC
    LIMIT 16
  ) m;

  RETURN jsonb_build_object(
    'ok', true,
    'skipped', NULL,
    'is_welcome_turn', v_is_welcome_turn,
    'latest_message_id', v_last_msg_id,
    'peer_reply_count', v_peer_text_replies,
    'wrap_up_turn', (NOT v_is_welcome_turn AND v_peer_text_replies = 11),
    'peer', jsonb_build_object(
      'player_id', v_peer.id,
      'display_name', v_peer.display_name,
      'gender', v_peer.gender,
      'age', v_peer.age,
      'country_code', v_peer.country_code,
      'city', v_peer.city,
      'marital_status', v_peer.marital_status,
      'looking_for', v_peer.looking_for,
      'bio', v_peer.bio,
      'interests', to_jsonb(coalesce(v_peer.interests, '{}'::text[])),
      'icebreaker_question', v_peer.icebreaker_question,
      'icebreaker_answer', v_peer.icebreaker_answer
    ),
    'user_card', jsonb_build_object(
      'display_name', v_me.display_name,
      'gender', v_me.gender,
      'age', v_me.age,
      'country_code', v_me.country_code,
      'city', v_me.city,
      'bio', v_me.bio,
      'interests', to_jsonb(coalesce(v_me.interests, '{}'::text[]))
    ),
    'messages', v_msgs
  );
END;
$$;

DROP FUNCTION IF EXISTS public.dating_ai_commit_reply(uuid, uuid, text);

CREATE OR REPLACE FUNCTION public.dating_ai_commit_reply(
  p_match_id uuid,
  p_sender_player_id uuid,
  p_body text,
  p_expected_last_msg_id bigint DEFAULT NULL,
  p_kind text DEFAULT 'text'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean text := left(btrim(coalesce(p_body, '')), 1000);
  v_kind text := CASE WHEN lower(coalesce(p_kind, 'text')) = 'icebreaker' THEN 'icebreaker' ELSE 'text' END;
  v_last_msg_id bigint;
  v_last_sender uuid;
  v_msg_id bigint;
BEGIN
  IF p_match_id IS NULL OR p_sender_player_id IS NULL OR char_length(v_clean) < 1 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_reply');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dating_ai:' || p_match_id::text));

  IF NOT EXISTS (
    SELECT 1 FROM famo_private.dating_matches m
    WHERE m.id = p_match_id
      AND m.status = 'active'
      AND (m.player_low = p_sender_player_id OR m.player_high = p_sender_player_id)
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'match_not_active');
  END IF;

  SELECT dm.id, dm.sender_player_id
  INTO v_last_msg_id, v_last_sender
  FROM famo_private.dating_messages dm
  WHERE dm.match_id = p_match_id
  ORDER BY dm.created_at DESC, dm.id DESC
  LIMIT 1;

  IF v_last_sender = p_sender_player_id THEN
    RETURN jsonb_build_object('ok', true, 'duplicate', true);
  END IF;

  IF p_expected_last_msg_id IS NOT NULL AND v_last_msg_id IS DISTINCT FROM p_expected_last_msg_id THEN
    RETURN jsonb_build_object('ok', true, 'superseded', true);
  END IF;

  IF p_expected_last_msg_id IS NULL AND v_last_msg_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'superseded', true);
  END IF;

  INSERT INTO famo_private.dating_messages (match_id, sender_player_id, body, kind, coins_charged)
  VALUES (p_match_id, p_sender_player_id, v_clean, v_kind, 0)
  RETURNING id INTO v_msg_id;

  UPDATE famo_private.dating_matches
  SET last_message_at = now()
  WHERE id = p_match_id;

  RETURN jsonb_build_object('ok', true, 'message_id', v_msg_id);
END;
$$;

REVOKE ALL ON FUNCTION public.dating_ai_prepare_context(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dating_ai_prepare_context(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.dating_ai_commit_reply(uuid, uuid, text, bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dating_ai_commit_reply(uuid, uuid, text, bigint, text) TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Fix admin_dating_game_manage ("v_prof" Bug + Demo-Only Profile Editing)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_dating_game_manage(
  p_action text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_search text := btrim(coalesce(p_payload->>'search', ''));
  v_report_status_filter text := lower(btrim(coalesce(p_payload->>'status', 'all')));
  v_target_uid uuid;
  v_player_id uuid;
  v_card famo_private.dating_profiles%ROWTYPE;
  v_acc_name text;
  v_acc_profile_id bigint;
  v_acc_avatar_url text;
  v_acc_email text;
  v_acc_has_email boolean := false;
  v_acc_gender text;
  v_acc_age integer;
  v_acc_cc text;
  v_reserved_id uuid;
  v_display_name text;
  v_gender text;
  v_age integer;
  v_cc text;
  v_city text;
  v_marital text;
  v_goal text;
  v_bio text;
  v_interests text[];
  v_iq text;
  v_ia text;
  v_lock_extra boolean;
  v_ai_reply boolean;
  v_clean_photos jsonb := '[]'::jsonb;
  v_photo_count integer := 0;
  v_card_photos jsonb := '[]'::jsonb;
  v_report_id bigint;
  v_status text;
  v_note text;
  v_enforcement text;
  v_reported_pid uuid;
  v_reported_uid uuid;
  v_stats jsonb;
  v_cards jsonb;
  v_reports jsonb;
  v_accounts_with_email jsonb;
  v_accounts_without_email jsonb;
BEGIN
  IF v_uid IS NULL OR NOT famo_private.is_ai_staff_unlimited(v_uid) THEN
    RAISE EXCEPTION 'staff_access_required' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'seed_demos' THEN
    RETURN famo_private.seed_famo_crush_demo_players();

  ELSIF p_action = 'prepare_card' THEN
    v_target_uid := NULLIF(btrim(coalesce(p_payload->>'user_id', '')), '')::uuid;
    v_player_id := NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid;

    IF v_player_id IS NOT NULL THEN
      SELECT dp.*
      INTO v_card
      FROM famo_private.dating_profiles dp
      WHERE dp.id = v_player_id;
    ELSIF v_target_uid IS NOT NULL THEN
      SELECT dp.*
      INTO v_card
      FROM famo_private.dating_profiles dp
      WHERE dp.user_id = v_target_uid;
    END IF;

    IF v_card.id IS NOT NULL THEN
      IF v_card.user_id IS NOT NULL THEN
        SELECT
          p.name,
          p.profile_id,
          p.avatar_url,
          NULLIF(btrim(au.email), ''),
          (au.email IS NOT NULL AND btrim(au.email) <> '')
        INTO
          v_acc_name,
          v_acc_profile_id,
          v_acc_avatar_url,
          v_acc_email,
          v_acc_has_email
        FROM public.profiles p
        LEFT JOIN auth.users au ON au.id = p.id
        WHERE p.id = v_card.user_id;
      END IF;

      -- Real registered Famo user cards (non-demo with email) are protected from staff edits
      IF coalesce(v_card.is_demo, false) = false AND coalesce(v_acc_has_email, false) = true THEN
        RETURN jsonb_build_object('success', false, 'error', 'real_account_profile_protected');
      END IF;

      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', ph.id,
            'photo_url', ph.photo_url,
            'storage_path', ph.storage_path,
            'is_primary', ph.is_primary,
            'sort_order', ph.sort_order
          )
          ORDER BY ph.is_primary DESC, ph.sort_order ASC, ph.created_at ASC
        ),
        '[]'::jsonb
      )
      INTO v_card_photos
      FROM famo_private.dating_photos ph
      WHERE ph.player_id = v_card.id;

      RETURN jsonb_build_object(
        'success', true,
        'enrolled', true,
        'player_id', v_card.id,
        'user_id', v_card.user_id,
        'is_demo', v_card.is_demo,
        'account_name', coalesce(v_acc_name, v_card.display_name),
        'account_profile_id', v_acc_profile_id,
        'account_avatar_url', v_acc_avatar_url,
        'account_email', v_acc_email,
        'card', jsonb_build_object(
          'player_id', v_card.id,
          'display_name', v_card.display_name,
          'gender', v_card.gender,
          'age', v_card.age,
          'country_code', v_card.country_code,
          'city', v_card.city,
          'marital_status', v_card.marital_status,
          'looking_for', v_card.looking_for,
          'bio', v_card.bio,
          'interests', to_jsonb(coalesce(v_card.interests, '{}'::text[])),
          'icebreaker_question', v_card.icebreaker_question,
          'icebreaker_answer', v_card.icebreaker_answer,
          'lock_extra_photos_by_default', v_card.lock_extra_photos_by_default,
          'ai_reply_enabled', v_card.ai_reply_enabled,
          'is_banned', v_card.is_banned,
          'photos', v_card_photos
        )
      );
    END IF;

    -- Case 2: Brand-new standalone demo persona created from Admin
    IF v_target_uid IS NULL AND coalesce((p_payload->>'create_standalone_demo')::boolean, false) = true THEN
      RETURN jsonb_build_object(
        'success', true,
        'enrolled', false,
        'player_id', gen_random_uuid(),
        'user_id', NULL,
        'is_demo', true,
        'account_name', NULL,
        'account_profile_id', NULL,
        'account_avatar_url', NULL,
        'account_email', NULL,
        'suggested_gender', 'female',
        'suggested_age', 26,
        'suggested_country', 'NO'
      );
    END IF;

    IF v_target_uid IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'user_id_or_player_id_required');
    END IF;

    -- Case 3: Enrolling an existing No-Email test account
    SELECT
      p.name,
      p.profile_id,
      p.avatar_url,
      NULLIF(btrim(au.email), ''),
      (au.email IS NOT NULL AND btrim(au.email) <> ''),
      lower(coalesce(NULLIF(btrim(p.gender), ''), '')),
      p.age,
      upper(coalesce(NULLIF(btrim(p.living_in_code), ''), NULLIF(btrim(p.living_in_country_code), ''), 'NO'))
    INTO
      v_acc_name,
      v_acc_profile_id,
      v_acc_avatar_url,
      v_acc_email,
      v_acc_has_email,
      v_acc_gender,
      v_acc_age,
      v_acc_cc
    FROM public.profiles p
    LEFT JOIN auth.users au ON au.id = p.id
    WHERE p.id = v_target_uid;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
    END IF;

    IF coalesce(v_acc_has_email, false) = true THEN
      RETURN jsonb_build_object('success', false, 'error', 'real_account_profile_protected');
    END IF;

    INSERT INTO famo_private.dating_reserved_ids (user_id)
    VALUES (v_target_uid)
    ON CONFLICT (user_id) DO UPDATE
      SET created_at = famo_private.dating_reserved_ids.created_at
    RETURNING player_id INTO v_player_id;

    RETURN jsonb_build_object(
      'success', true,
      'enrolled', false,
      'player_id', v_player_id,
      'user_id', v_target_uid,
      'is_demo', true,
      'account_name', v_acc_name,
      'account_profile_id', v_acc_profile_id,
      'account_avatar_url', v_acc_avatar_url,
      'account_email', v_acc_email,
      'suggested_gender', CASE WHEN v_acc_gender IN ('male', 'female') THEN v_acc_gender ELSE 'male' END,
      'suggested_age', CASE WHEN coalesce(v_acc_age, 0) BETWEEN 18 AND 80 THEN v_acc_age ELSE 26 END,
      'suggested_country', CASE WHEN char_length(coalesce(v_acc_cc, '')) = 2 THEN v_acc_cc ELSE 'NO' END
    );

  ELSIF p_action IN ('save_game_profile', 'enroll_user') THEN
    v_target_uid := NULLIF(btrim(coalesce(p_payload->>'user_id', '')), '')::uuid;
    v_player_id := NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid;

    v_display_name := left(btrim(coalesce(p_payload->>'display_name', '')), 40);
    IF char_length(v_display_name) < 2 THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_display_name');
    END IF;

    v_gender := lower(btrim(coalesce(p_payload->>'gender', 'male')));
    IF v_gender NOT IN ('male', 'female') THEN
      v_gender := 'male';
    END IF;

    v_age := coalesce(NULLIF(btrim(coalesce(p_payload->>'age', '')), '')::integer, 26);
    v_age := greatest(18, least(80, v_age));

    v_cc := upper(btrim(coalesce(p_payload->>'country_code', 'NO')));
    IF char_length(v_cc) <> 2 THEN
      v_cc := 'NO';
    END IF;

    v_city := left(btrim(coalesce(p_payload->>'city', '')), 80);

    v_marital := lower(btrim(coalesce(p_payload->>'marital_status', 'single')));
    IF v_marital NOT IN ('single', 'divorced', 'widowed', 'separated') THEN
      v_marital := 'single';
    END IF;

    v_goal := lower(btrim(coalesce(p_payload->>'looking_for', 'serious')));
    IF v_goal NOT IN ('marriage', 'serious', 'friendship', 'chat') THEN
      v_goal := 'serious';
    END IF;

    v_bio := left(btrim(coalesce(p_payload->>'bio', '')), 500);
    v_iq := left(btrim(coalesce(p_payload->>'icebreaker_question', '')), 160);
    v_ia := left(btrim(coalesce(p_payload->>'icebreaker_answer', '')), 240);
    v_lock_extra := coalesce((p_payload->>'lock_extra_photos_by_default')::boolean, true);

    IF p_payload ? 'ai_reply_enabled' THEN
      v_ai_reply := coalesce((p_payload->>'ai_reply_enabled')::boolean, true);
    ELSE
      v_ai_reply := NULL;
    END IF;

    IF jsonb_typeof(p_payload->'interests') = 'array' THEN
      SELECT coalesce(array_agg(left(btrim(val), 32)), '{}'::text[])
      INTO v_interests
      FROM (
        SELECT val
        FROM jsonb_array_elements_text(p_payload->'interests') AS val
        WHERE char_length(btrim(val)) > 0
        LIMIT 8
      ) i;
    ELSE
      v_interests := '{}'::text[];
    END IF;

    IF jsonb_typeof(p_payload->'photos') = 'array' THEN
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object(
            'photo_url', btrim(elem->>'photo_url'),
            'storage_path', NULLIF(btrim(coalesce(elem->>'storage_path', '')), '')
          )
          ORDER BY ord ASC
        ),
        '[]'::jsonb
      )
      INTO v_clean_photos
      FROM (
        SELECT elem, ord
        FROM jsonb_array_elements(p_payload->'photos') WITH ORDINALITY AS t(elem, ord)
        WHERE char_length(btrim(coalesce(elem->>'photo_url', ''))) > 0
        LIMIT 6
      ) clean;
    END IF;

    v_photo_count := jsonb_array_length(v_clean_photos);
    IF v_photo_count < 1 THEN
      RETURN jsonb_build_object('success', false, 'error', 'min_one_photo_required');
    END IF;

    IF v_target_uid IS NOT NULL THEN
      SELECT (au.email IS NOT NULL AND btrim(au.email) <> '')
      INTO v_acc_has_email
      FROM public.profiles p
      LEFT JOIN auth.users au ON au.id = p.id
      WHERE p.id = v_target_uid;

      IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
      END IF;

      IF coalesce(v_acc_has_email, false) = true THEN
        RETURN jsonb_build_object('success', false, 'error', 'real_account_profile_protected');
      END IF;

      SELECT dp.id INTO v_player_id
      FROM famo_private.dating_profiles dp
      WHERE dp.user_id = v_target_uid;

      IF v_player_id IS NULL THEN
        SELECT dr.player_id INTO v_reserved_id
        FROM famo_private.dating_reserved_ids dr
        WHERE dr.user_id = v_target_uid;

        v_player_id := coalesce(v_reserved_id, NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid, gen_random_uuid());
      END IF;

      INSERT INTO famo_private.dating_profiles (
        id, user_id, is_demo, display_name, gender, age, country_code, city,
        marital_status, looking_for, bio, interests,
        icebreaker_question, icebreaker_answer,
        lock_extra_photos_by_default, ai_reply_enabled, is_paused, is_banned,
        last_active_at, updated_at
      )
      VALUES (
        v_player_id, v_target_uid, true, v_display_name, v_gender, v_age, v_cc, v_city,
        v_marital, v_goal, v_bio, v_interests,
        v_iq, v_ia,
        v_lock_extra, coalesce(v_ai_reply, true), false, false,
        now(), now()
      )
      ON CONFLICT (user_id) DO UPDATE SET
        is_demo = true,
        display_name = EXCLUDED.display_name,
        gender = EXCLUDED.gender,
        age = EXCLUDED.age,
        country_code = EXCLUDED.country_code,
        city = EXCLUDED.city,
        marital_status = EXCLUDED.marital_status,
        looking_for = EXCLUDED.looking_for,
        bio = EXCLUDED.bio,
        interests = EXCLUDED.interests,
        icebreaker_question = EXCLUDED.icebreaker_question,
        icebreaker_answer = EXCLUDED.icebreaker_answer,
        lock_extra_photos_by_default = EXCLUDED.lock_extra_photos_by_default,
        ai_reply_enabled = CASE WHEN v_ai_reply IS NULL THEN famo_private.dating_profiles.ai_reply_enabled ELSE v_ai_reply END,
        is_paused = false,
        is_banned = false,
        last_active_at = now(),
        updated_at = now()
      RETURNING id INTO v_player_id;

      DELETE FROM famo_private.dating_reserved_ids WHERE user_id = v_target_uid;

    ELSIF v_player_id IS NOT NULL THEN
      IF EXISTS (
        SELECT 1
        FROM famo_private.dating_profiles dp
        JOIN auth.users au ON au.id = dp.user_id
        WHERE dp.id = v_player_id
          AND dp.is_demo = false
          AND btrim(coalesce(au.email, '')) <> ''
      ) THEN
        RETURN jsonb_build_object('success', false, 'error', 'real_account_profile_protected');
      END IF;

      INSERT INTO famo_private.dating_profiles (
        id, user_id, is_demo, display_name, gender, age, country_code, city,
        marital_status, looking_for, bio, interests,
        icebreaker_question, icebreaker_answer,
        lock_extra_photos_by_default, ai_reply_enabled, is_paused, is_banned,
        last_active_at, updated_at
      )
      VALUES (
        v_player_id, NULL, true, v_display_name, v_gender, v_age, v_cc, v_city,
        v_marital, v_goal, v_bio, v_interests,
        v_iq, v_ia,
        v_lock_extra, coalesce(v_ai_reply, true), false, false,
        now(), now()
      )
      ON CONFLICT (id) DO UPDATE SET
        display_name = EXCLUDED.display_name,
        gender = EXCLUDED.gender,
        age = EXCLUDED.age,
        country_code = EXCLUDED.country_code,
        city = EXCLUDED.city,
        marital_status = EXCLUDED.marital_status,
        looking_for = EXCLUDED.looking_for,
        bio = EXCLUDED.bio,
        interests = EXCLUDED.interests,
        icebreaker_question = EXCLUDED.icebreaker_question,
        icebreaker_answer = EXCLUDED.icebreaker_answer,
        lock_extra_photos_by_default = EXCLUDED.lock_extra_photos_by_default,
        ai_reply_enabled = CASE WHEN v_ai_reply IS NULL THEN famo_private.dating_profiles.ai_reply_enabled ELSE v_ai_reply END,
        is_paused = false,
        is_banned = false,
        last_active_at = now(),
        updated_at = now()
      RETURNING id INTO v_player_id;
    ELSE
      RETURN jsonb_build_object('success', false, 'error', 'user_id_or_player_id_required');
    END IF;

    PERFORM pg_catalog.set_config('app.allow_dating_wipe', '1', true);
    DELETE FROM famo_private.dating_photos WHERE player_id = v_player_id;
    PERFORM pg_catalog.set_config('app.allow_dating_wipe', '0', true);

    INSERT INTO famo_private.dating_photos (player_id, photo_url, storage_path, sort_order, is_primary)
    SELECT
      v_player_id,
      elem->>'photo_url',
      NULLIF(elem->>'storage_path', ''),
      (ord - 1)::integer,
      (ord = 1)
    FROM jsonb_array_elements(v_clean_photos) WITH ORDINALITY AS t(elem, ord);

    RETURN jsonb_build_object('success', true, 'player_id', v_player_id);

  ELSIF p_action = 'toggle_pause' THEN
    v_player_id := NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid;
    UPDATE famo_private.dating_profiles
    SET is_paused = NOT is_paused, updated_at = now()
    WHERE id = v_player_id;
    RETURN jsonb_build_object('success', true);

  ELSIF p_action = 'toggle_ai_reply' THEN
    v_player_id := NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid;
    UPDATE famo_private.dating_profiles
    SET ai_reply_enabled = NOT ai_reply_enabled, updated_at = now()
    WHERE id = v_player_id
    RETURNING ai_reply_enabled INTO v_ai_reply;
    RETURN jsonb_build_object('success', true, 'ai_reply_enabled', v_ai_reply);

  ELSIF p_action = 'toggle_ban_card' THEN
    v_player_id := NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid;
    UPDATE famo_private.dating_profiles
    SET
      is_banned = NOT is_banned,
      is_paused = CASE WHEN NOT is_banned THEN true ELSE is_paused END,
      updated_at = now()
    WHERE id = v_player_id;
    RETURN jsonb_build_object('success', true);

  ELSIF p_action = 'remove_player' THEN
    v_player_id := NULLIF(btrim(coalesce(p_payload->>'player_id', '')), '')::uuid;
    PERFORM pg_catalog.set_config('app.allow_dating_wipe', '1', true);
    DELETE FROM famo_private.dating_profiles WHERE id = v_player_id;
    PERFORM pg_catalog.set_config('app.allow_dating_wipe', '0', true);
    RETURN jsonb_build_object('success', true);

  ELSIF p_action = 'reset_demo_swipes' THEN
    DELETE FROM famo_private.dating_swipes sw
    USING famo_private.dating_profiles me
    WHERE sw.actor_player_id = me.id
      AND me.user_id IS NOT NULL
      AND (p_payload->>'only_mine' IS DISTINCT FROM 'true' OR me.user_id = v_uid);
    RETURN jsonb_build_object('success', true);

  ELSIF p_action = 'moderate_report' THEN
    v_report_id := NULLIF(btrim(coalesce(p_payload->>'report_id', '')), '')::bigint;
    IF v_report_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'report_id_required');
    END IF;

    v_status := lower(btrim(coalesce(p_payload->>'status', 'resolved')));
    IF v_status NOT IN ('pending', 'reviewed', 'resolved', 'dismissed') THEN
      v_status := 'resolved';
    END IF;
    v_note := left(btrim(coalesce(p_payload->>'admin_note', '')), 500);
    v_enforcement := lower(btrim(coalesce(p_payload->>'enforcement', 'none')));

    UPDATE famo_private.dating_reports
    SET
      status = v_status,
      admin_note = v_note,
      reviewed_by = v_uid,
      reviewed_at = now()
    WHERE id = v_report_id
    RETURNING reported_player_id INTO v_reported_pid;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'report_not_found');
    END IF;

    IF v_reported_pid IS NOT NULL THEN
      IF v_enforcement = 'pause_card' THEN
        UPDATE famo_private.dating_profiles
        SET is_paused = true, updated_at = now()
        WHERE id = v_reported_pid;
      ELSIF v_enforcement IN ('ban_game_card', 'ban_famo_account') THEN
        UPDATE famo_private.dating_profiles
        SET is_banned = true, is_paused = true, updated_at = now()
        WHERE id = v_reported_pid
        RETURNING user_id INTO v_reported_uid;

        UPDATE famo_private.dating_matches
        SET status = 'unmatched'
        WHERE player_low = v_reported_pid OR player_high = v_reported_pid;

        IF v_enforcement = 'ban_famo_account' AND v_reported_uid IS NOT NULL THEN
          INSERT INTO public.user_bans (user_id, banned_until, reason, is_active, banned_by)
          VALUES (
            v_reported_uid,
            NULL,
            coalesce(NULLIF(v_note, ''), 'Famo Crush moderation ban'),
            true,
            v_uid
          )
          ON CONFLICT (user_id) DO UPDATE SET
            banned_until = NULL,
            reason = EXCLUDED.reason,
            is_active = true,
            banned_by = EXCLUDED.banned_by;
        END IF;
      END IF;
    END IF;

    RETURN jsonb_build_object('success', true, 'report_id', v_report_id, 'status', v_status, 'enforcement', v_enforcement);
  END IF;

  -- Build Crush Reports List (shared by 'list_reports' and 'dashboard')
  SELECT coalesce(jsonb_agg(rep), '[]'::jsonb)
  INTO v_reports
  FROM (
    SELECT
      r.id,
      r.reason,
      r.details,
      r.status,
      r.admin_note,
      r.created_at,
      r.reviewed_at,
      CASE WHEN rep_dp.id IS NOT NULL THEN jsonb_build_object(
        'player_id', rep_dp.id,
        'display_name', rep_dp.display_name,
        'gender', rep_dp.gender,
        'age', rep_dp.age,
        'is_demo', rep_dp.is_demo,
        'primary_photo_url', (SELECT ph.photo_url FROM famo_private.dating_photos ph WHERE ph.player_id = rep_dp.id ORDER BY ph.is_primary DESC, ph.sort_order ASC LIMIT 1),
        'user_id', rep_dp.user_id,
        'account_name', rep_prof.name,
        'account_profile_id', rep_prof.profile_id,
        'account_avatar_url', rep_prof.avatar_url,
        'account_email', NULLIF(btrim(rep_au.email), ''),
        'has_email', (rep_au.email IS NOT NULL AND btrim(rep_au.email) <> '')
      ) ELSE NULL END AS reporter,
      CASE WHEN tgt_dp.id IS NOT NULL THEN jsonb_build_object(
        'player_id', tgt_dp.id,
        'display_name', tgt_dp.display_name,
        'gender', tgt_dp.gender,
        'age', tgt_dp.age,
        'is_demo', tgt_dp.is_demo,
        'is_paused', tgt_dp.is_paused,
        'is_banned', tgt_dp.is_banned,
        'primary_photo_url', (SELECT ph.photo_url FROM famo_private.dating_photos ph WHERE ph.player_id = tgt_dp.id ORDER BY ph.is_primary DESC, ph.sort_order ASC LIMIT 1),
        'user_id', tgt_dp.user_id,
        'account_name', tgt_prof.name,
        'account_profile_id', tgt_prof.profile_id,
        'account_avatar_url', tgt_prof.avatar_url,
        'account_email', NULLIF(btrim(tgt_au.email), ''),
        'has_email', (tgt_au.email IS NOT NULL AND btrim(tgt_au.email) <> ''),
        'account_is_banned', EXISTS (
          SELECT 1 FROM public.user_bans ub
          WHERE ub.user_id = tgt_dp.user_id
            AND ub.is_active = true
            AND (ub.banned_until IS NULL OR ub.banned_until > now())
        )
      ) ELSE NULL END AS reported,
      coalesce(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', msg.id,
              'sender_player_id', msg.sender_player_id,
              'sender_name', CASE
                WHEN msg.sender_player_id = r.reporter_player_id THEN coalesce(rep_dp.display_name, 'Reporter')
                ELSE coalesce(tgt_dp.display_name, 'Reported')
              END,
              'is_reported_sender', (msg.sender_player_id = r.reported_player_id),
              'body', msg.body,
              'kind', msg.kind,
              'created_at', msg.created_at
            )
            ORDER BY msg.created_at ASC, msg.id ASC
          )
          FROM (
            SELECT dm.*
            FROM famo_private.dating_messages dm
            JOIN famo_private.dating_matches mt ON mt.id = dm.match_id
            WHERE r.reporter_player_id IS NOT NULL
              AND r.reported_player_id IS NOT NULL
              AND mt.player_low = least(r.reporter_player_id, r.reported_player_id)
              AND mt.player_high = greatest(r.reporter_player_id, r.reported_player_id)
            ORDER BY dm.created_at DESC, dm.id DESC
            LIMIT 25
          ) msg
        ),
        '[]'::jsonb
      ) AS recent_messages
    FROM famo_private.dating_reports r
    LEFT JOIN famo_private.dating_profiles rep_dp ON rep_dp.id = r.reporter_player_id
    LEFT JOIN public.profiles rep_prof ON rep_prof.id = rep_dp.user_id
    LEFT JOIN auth.users rep_au ON rep_au.id = rep_dp.user_id
    LEFT JOIN famo_private.dating_profiles tgt_dp ON tgt_dp.id = r.reported_player_id
    LEFT JOIN public.profiles tgt_prof ON tgt_prof.id = tgt_dp.user_id
    LEFT JOIN auth.users tgt_au ON tgt_au.id = tgt_dp.user_id
    WHERE (v_report_status_filter = 'all' OR v_report_status_filter = '' OR lower(r.status) = v_report_status_filter)
      AND (
        v_search = ''
        OR coalesce(r.reason, '') ILIKE '%' || v_search || '%'
        OR coalesce(r.details, '') ILIKE '%' || v_search || '%'
        OR coalesce(rep_dp.display_name, '') ILIKE '%' || v_search || '%'
        OR coalesce(rep_prof.name, '') ILIKE '%' || v_search || '%'
        OR coalesce(rep_au.email, '') ILIKE '%' || v_search || '%'
        OR coalesce(tgt_dp.display_name, '') ILIKE '%' || v_search || '%'
        OR coalesce(tgt_prof.name, '') ILIKE '%' || v_search || '%'
        OR coalesce(tgt_au.email, '') ILIKE '%' || v_search || '%'
        OR rep_prof.profile_id::text = v_search
        OR tgt_prof.profile_id::text = v_search
      )
    ORDER BY (r.status = 'pending') DESC, r.created_at DESC
    LIMIT 100
  ) rep;

  IF p_action = 'list_reports' THEN
    RETURN jsonb_build_object(
      'success', true,
      'reports', v_reports,
      'pending_count', (SELECT count(*)::integer FROM famo_private.dating_reports WHERE status = 'pending')
    );
  END IF;

  -- Default: 'dashboard'
  SELECT jsonb_build_object(
    'total_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE is_banned = false),
    'male_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE gender = 'male' AND is_paused = false AND is_banned = false),
    'female_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE gender = 'female' AND is_paused = false AND is_banned = false),
    'demo_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE is_demo = true),
    'real_players', (SELECT count(*) FROM famo_private.dating_profiles WHERE is_demo = false),
    'total_matches', (SELECT count(*) FROM famo_private.dating_matches WHERE status = 'active'),
    'total_messages', (SELECT count(*) FROM famo_private.dating_messages),
    'pending_reports', (SELECT count(*) FROM famo_private.dating_reports WHERE status = 'pending'),
    'accounts_with_email', (
      SELECT count(*)
      FROM public.profiles p
      JOIN auth.users au ON au.id = p.id
      WHERE au.email IS NOT NULL AND btrim(au.email) <> ''
    ),
    'accounts_without_email', (
      SELECT count(*)
      FROM public.profiles p
      LEFT JOIN auth.users au ON au.id = p.id
      WHERE au.email IS NULL OR btrim(au.email) = ''
    )
  ) INTO v_stats;

  SELECT coalesce(jsonb_agg(t), '[]'::jsonb)
  INTO v_cards
  FROM (
    SELECT
      dp.id AS player_id,
      dp.user_id,
      p.name AS account_name,
      p.profile_id AS account_profile_id,
      p.avatar_url AS account_avatar_url,
      p.living_in AS account_living_in,
      coalesce(p.is_vip, false) AS account_is_vip,
      coalesce(p.vip_number, 0) AS account_vip_number,
      NULLIF(btrim(au.email), '') AS account_email,
      (au.email IS NOT NULL AND btrim(au.email) <> '') AS has_email,
      EXISTS (
        SELECT 1 FROM public.user_bans ub
        WHERE ub.user_id = dp.user_id
          AND ub.is_active = true
          AND (ub.banned_until IS NULL OR ub.banned_until > now())
      ) AS account_is_banned,
      dp.display_name,
      dp.gender,
      dp.age,
      dp.country_code,
      dp.city,
      dp.marital_status,
      dp.looking_for,
      dp.bio,
      to_jsonb(coalesce(dp.interests, '{}'::text[])) AS interests,
      dp.icebreaker_question,
      dp.icebreaker_answer,
      dp.lock_extra_photos_by_default,
      dp.ai_reply_enabled,
      dp.is_demo,
      dp.is_paused,
      dp.is_banned,
      dp.last_active_at,
      (SELECT count(*)::integer FROM famo_private.dating_photos ph WHERE ph.player_id = dp.id) AS photo_count,
      (SELECT ph.photo_url FROM famo_private.dating_photos ph WHERE ph.player_id = dp.id ORDER BY ph.is_primary DESC, ph.sort_order ASC, ph.created_at ASC LIMIT 1) AS primary_photo_url,
      (SELECT count(*)::integer FROM famo_private.dating_reports rp WHERE rp.reported_player_id = dp.id) AS report_count,
      (SELECT count(*)::integer FROM famo_private.dating_reports rp WHERE rp.reported_player_id = dp.id AND rp.status = 'pending') AS pending_report_count
    FROM famo_private.dating_profiles dp
    LEFT JOIN public.profiles p ON p.id = dp.user_id
    LEFT JOIN auth.users au ON au.id = dp.user_id
    WHERE (
      v_search = ''
      OR coalesce(dp.display_name, '') ILIKE '%' || v_search || '%'
      OR coalesce(p.name, '') ILIKE '%' || v_search || '%'
      OR coalesce(au.email, '') ILIKE '%' || v_search || '%'
      OR p.profile_id::text = v_search
    )
    ORDER BY dp.is_demo ASC, dp.updated_at DESC, dp.created_at DESC
    LIMIT 120
  ) t;

  SELECT coalesce(jsonb_agg(u), '[]'::jsonb)
  INTO v_accounts_with_email
  FROM (
    SELECT
      p.id AS user_id,
      p.profile_id,
      coalesce(NULLIF(btrim(p.name), ''), 'Famo Member') AS name,
      NULLIF(btrim(au.email), '') AS email,
      true AS has_email,
      p.avatar_url,
      lower(coalesce(p.gender, '')) AS gender,
      p.age,
      upper(coalesce(NULLIF(p.living_in_code, ''), NULLIF(p.living_in_country_code, ''), '')) AS country_code,
      coalesce(p.is_vip, false) AS is_vip,
      coalesce(p.vip_number, 0) AS vip_number,
      (dp.id IS NOT NULL) AS is_enrolled,
      dp.id AS game_player_id,
      dp.display_name AS game_display_name,
      dp.gender AS game_gender,
      coalesce(dp.is_demo, false) AS game_is_demo,
      (SELECT ph.photo_url FROM famo_private.dating_photos ph WHERE ph.player_id = dp.id ORDER BY ph.is_primary DESC, ph.sort_order ASC LIMIT 1) AS game_photo_url
    FROM public.profiles p
    JOIN auth.users au ON au.id = p.id
    LEFT JOIN famo_private.dating_profiles dp ON dp.user_id = p.id
    WHERE au.email IS NOT NULL AND btrim(au.email) <> ''
      AND (
        v_search = ''
        OR coalesce(p.name, '') ILIKE '%' || v_search || '%'
        OR coalesce(au.email, '') ILIKE '%' || v_search || '%'
        OR coalesce(dp.display_name, '') ILIKE '%' || v_search || '%'
        OR p.profile_id::text = v_search
      )
    ORDER BY (dp.id IS NOT NULL) DESC, coalesce(p.last_seen, p.created_at) DESC NULLS LAST
    LIMIT 80
  ) u;

  SELECT coalesce(jsonb_agg(u), '[]'::jsonb)
  INTO v_accounts_without_email
  FROM (
    SELECT
      p.id AS user_id,
      p.profile_id,
      coalesce(NULLIF(btrim(p.name), ''), 'Famo Member') AS name,
      NULL::text AS email,
      false AS has_email,
      p.avatar_url,
      lower(coalesce(p.gender, '')) AS gender,
      p.age,
      upper(coalesce(NULLIF(p.living_in_code, ''), NULLIF(p.living_in_country_code, ''), '')) AS country_code,
      coalesce(p.is_vip, false) AS is_vip,
      coalesce(p.vip_number, 0) AS vip_number,
      (dp.id IS NOT NULL) AS is_enrolled,
      dp.id AS game_player_id,
      dp.display_name AS game_display_name,
      dp.gender AS game_gender,
      coalesce(dp.is_demo, true) AS game_is_demo,
      (SELECT ph.photo_url FROM famo_private.dating_photos ph WHERE ph.player_id = dp.id ORDER BY ph.is_primary DESC, ph.sort_order ASC LIMIT 1) AS game_photo_url
    FROM public.profiles p
    LEFT JOIN auth.users au ON au.id = p.id
    LEFT JOIN famo_private.dating_profiles dp ON dp.user_id = p.id
    WHERE (au.email IS NULL OR btrim(au.email) = '')
      AND (
        v_search = ''
        OR coalesce(p.name, '') ILIKE '%' || v_search || '%'
        OR coalesce(dp.display_name, '') ILIKE '%' || v_search || '%'
        OR p.profile_id::text = v_search
      )
    ORDER BY (dp.id IS NOT NULL) DESC, coalesce(p.last_seen, p.created_at) DESC NULLS LAST
    LIMIT 80
  ) u;

  RETURN jsonb_build_object(
    'success', true,
    'stats', v_stats,
    'cards', v_cards,
    'reports', v_reports,
    'accounts', v_accounts_without_email,
    'accounts_with_email', v_accounts_with_email,
    'accounts_without_email', v_accounts_without_email
  );
END;
$$;

COMMIT;
