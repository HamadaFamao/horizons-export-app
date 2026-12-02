-- ============================================================================
-- Phase 4.2: Famo Crush Realtime Message Signals & Notification Preferences
-- ============================================================================

-- 1. Notification mute/unmute preference on Famo Crush profiles
ALTER TABLE famo_private.dating_profiles
  ADD COLUMN IF NOT EXISTS notifications_enabled boolean NOT NULL DEFAULT true;

-- 2. Privacy-preserving Realtime signal table in public schema
--    Only exposes recipient_user_id + match_id + signal_type (no message body or alias).
CREATE TABLE IF NOT EXISTS public.crush_message_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL,
  match_id uuid,
  signal_type text NOT NULL DEFAULT 'message',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crush_message_signals_recipient
  ON public.crush_message_signals (recipient_user_id, created_at DESC);

ALTER TABLE public.crush_message_signals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS crush_signals_read_own ON public.crush_message_signals;
CREATE POLICY crush_signals_read_own
  ON public.crush_message_signals
  FOR SELECT
  TO authenticated
  USING (auth.uid() = recipient_user_id);

REVOKE INSERT, UPDATE, DELETE ON TABLE public.crush_message_signals FROM authenticated, anon;
GRANT SELECT ON TABLE public.crush_message_signals TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'crush_message_signals'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.crush_message_signals;
  END IF;
END $$;

-- 3. Trigger functions emitting signals on new Crush message / match
CREATE OR REPLACE FUNCTION famo_private.emit_crush_message_signal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_match famo_private.dating_matches%ROWTYPE;
  v_recipient_player_id uuid;
  v_recipient_user_id uuid;
BEGIN
  SELECT * INTO v_match
  FROM famo_private.dating_matches
  WHERE id = NEW.match_id
    AND status = 'active';

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  v_recipient_player_id := CASE
    WHEN v_match.player_low = NEW.sender_player_id THEN v_match.player_high
    ELSE v_match.player_low
  END;

  SELECT dp.user_id INTO v_recipient_user_id
  FROM famo_private.dating_profiles dp
  WHERE dp.id = v_recipient_player_id
    AND dp.is_banned = false;

  IF v_recipient_user_id IS NOT NULL THEN
    INSERT INTO public.crush_message_signals (recipient_user_id, match_id, signal_type)
    VALUES (v_recipient_user_id, NEW.match_id, 'message');

    DELETE FROM public.crush_message_signals
    WHERE recipient_user_id = v_recipient_user_id
      AND created_at < now() - interval '24 hours';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_dating_messages_emit_signal ON famo_private.dating_messages;
CREATE TRIGGER trg_dating_messages_emit_signal
  AFTER INSERT ON famo_private.dating_messages
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.emit_crush_message_signal();

CREATE OR REPLACE FUNCTION famo_private.emit_crush_match_signal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
BEGIN
  FOR v_uid IN
    SELECT DISTINCT dp.user_id
    FROM famo_private.dating_profiles dp
    WHERE dp.id IN (NEW.player_low, NEW.player_high)
      AND dp.user_id IS NOT NULL
      AND dp.is_banned = false
  LOOP
    INSERT INTO public.crush_message_signals (recipient_user_id, match_id, signal_type)
    VALUES (v_uid, NEW.id, 'match');
  END LOOP;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_dating_matches_emit_signal ON famo_private.dating_matches;
CREATE TRIGGER trg_dating_matches_emit_signal
  AFTER INSERT ON famo_private.dating_matches
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.emit_crush_match_signal();

-- 4. Lightweight RPC for global Crush unread & notification preference check
CREATE OR REPLACE FUNCTION public.dating_get_unread_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles%ROWTYPE;
  v_unread integer := 0;
  v_likes_received integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'enrolled', false,
      'unread_messages', 0,
      'likes_received', 0,
      'notifications_enabled', true
    );
  END IF;

  SELECT * INTO v_me
  FROM famo_private.dating_profiles
  WHERE user_id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'enrolled', false,
      'unread_messages', 0,
      'likes_received', 0,
      'notifications_enabled', true
    );
  END IF;

  SELECT count(*)::integer INTO v_unread
  FROM famo_private.dating_messages msg
  JOIN famo_private.dating_matches m ON m.id = msg.match_id
  WHERE m.status = 'active'
    AND (m.player_low = v_me.id OR m.player_high = v_me.id)
    AND msg.sender_player_id <> v_me.id
    AND msg.read_at IS NULL;

  SELECT count(*)::integer INTO v_likes_received
  FROM famo_private.dating_swipes sw
  JOIN famo_private.dating_profiles src ON src.id = sw.actor_player_id
  WHERE sw.target_player_id = v_me.id
    AND sw.direction IN ('like', 'super_like')
    AND src.is_paused = false
    AND src.is_banned = false
    AND src.gender <> v_me.gender
    AND NOT famo_private.dating_pair_blocked(v_me.id, src.id)
    AND NOT EXISTS (
      SELECT 1 FROM famo_private.dating_swipes mine
      WHERE mine.actor_player_id = v_me.id
        AND mine.target_player_id = sw.actor_player_id
    );

  RETURN jsonb_build_object(
    'success', true,
    'enrolled', true,
    'unread_messages', coalesce(v_unread, 0),
    'likes_received', coalesce(v_likes_received, 0),
    'notifications_enabled', coalesce(v_me.notifications_enabled, true)
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.dating_get_unread_summary() TO authenticated;

-- 5. RPC to mute / unmute Famo Crush notifications
CREATE OR REPLACE FUNCTION public.dating_set_notifications_enabled(p_enabled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_next boolean := coalesce(p_enabled, true);
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  UPDATE famo_private.dating_profiles
     SET notifications_enabled = v_next,
         updated_at = now()
   WHERE user_id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_enrolled');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'notifications_enabled', v_next
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.dating_set_notifications_enabled(boolean) TO authenticated;

-- 6. Include notifications_enabled in dating_get_my_state card object
CREATE OR REPLACE FUNCTION public.dating_get_my_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_me famo_private.dating_profiles;
  v_photos jsonb;
  v_unread integer := 0;
  v_likes_received integer := 0;
  v_matches_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_me
  FROM famo_private.dating_profiles
  WHERE user_id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'enrolled', false,
      'onboarding', public.dating_prepare_onboarding(),
      'entitlements', famo_private.dating_quotas_for_user(v_uid)
    );
  END IF;

  UPDATE famo_private.dating_profiles
  SET last_active_at = now()
  WHERE id = v_me.id
    AND last_active_at < now() - interval '2 minutes';

  SELECT famo_private.dating_visible_photos_json(v_me.id, v_me.id) INTO v_photos;

  SELECT count(*)::integer INTO v_unread
  FROM famo_private.dating_messages msg
  JOIN famo_private.dating_matches m ON m.id = msg.match_id
  WHERE m.status = 'active'
    AND (m.player_low = v_me.id OR m.player_high = v_me.id)
    AND msg.sender_player_id <> v_me.id
    AND msg.read_at IS NULL;

  SELECT count(*)::integer INTO v_matches_count
  FROM famo_private.dating_matches m
  WHERE m.status = 'active'
    AND (m.player_low = v_me.id OR m.player_high = v_me.id);

  SELECT count(*)::integer INTO v_likes_received
  FROM famo_private.dating_swipes sw
  JOIN famo_private.dating_profiles src ON src.id = sw.actor_player_id
  WHERE sw.target_player_id = v_me.id
    AND sw.direction IN ('like', 'super_like')
    AND src.is_paused = false
    AND src.is_banned = false
    AND src.gender <> v_me.gender
    AND NOT famo_private.dating_pair_blocked(v_me.id, src.id)
    AND NOT EXISTS (
      SELECT 1 FROM famo_private.dating_swipes mine
      WHERE mine.actor_player_id = v_me.id
        AND mine.target_player_id = sw.actor_player_id
    );

  RETURN jsonb_build_object(
    'success', true,
    'enrolled', true,
    'card', jsonb_build_object(
      'player_id', v_me.id,
      'display_name', v_me.display_name,
      'gender', v_me.gender,
      'age', v_me.age,
      'country_code', v_me.country_code,
      'city', v_me.city,
      'bio', v_me.bio,
      'marital_status', v_me.marital_status,
      'looking_for', v_me.looking_for,
      'interests', to_jsonb(v_me.interests),
      'icebreaker_question', v_me.icebreaker_question,
      'icebreaker_answer', v_me.icebreaker_answer,
      'lock_extra_photos_by_default', v_me.lock_extra_photos_by_default,
      'notifications_enabled', coalesce(v_me.notifications_enabled, true),
      'is_paused', v_me.is_paused,
      'is_banned', v_me.is_banned,
      'boosted_until', v_me.boosted_until,
      'photos', coalesce(v_photos->'photos', '[]'::jsonb),
      'photo_count', coalesce((v_photos->>'total_count')::integer, 0)
    ),
    'counters', jsonb_build_object(
      'unread_messages', v_unread,
      'likes_received', v_likes_received,
      'matches', v_matches_count
    ),
    'entitlements', famo_private.dating_quotas_for_user(v_uid)
  );
END;
$function$;
