-- Migration: Family redesign — Member gems wallet ledger, cycle leaderboard,
-- Family achievements, in-meeting live chat, raise hand, and leader unmute RPCs
-- Date: 2026-12-26

-- 1) In-Meeting Live Chat messages
CREATE TABLE IF NOT EXISTS public.family_meeting_messages (
  id bigserial PRIMARY KEY,
  family_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  meeting_id uuid NOT NULL,
  sender_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_profile_id bigint NULL,
  sender_name text NOT NULL DEFAULT 'Member',
  sender_avatar_url text NULL,
  sender_role text NOT NULL DEFAULT 'member',
  content text NOT NULL CHECK (length(trim(content)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_family_meeting_messages_meeting_created
  ON public.family_meeting_messages (meeting_id, created_at ASC);

ALTER TABLE public.family_meeting_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "family_meeting_messages_select" ON public.family_meeting_messages;
CREATE POLICY "family_meeting_messages_select"
  ON public.family_meeting_messages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.agencies a
      WHERE a.id = family_id AND a.owner_user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = family_id
        AND m.user_id = auth.uid()
        AND m.left_at IS NULL
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'family_meeting_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.family_meeting_messages;
  END IF;
END $$;

-- 2) Raise Hand state inside active meetings
CREATE TABLE IF NOT EXISTS public.family_meeting_hands (
  meeting_id uuid NOT NULL,
  family_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  raised_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (meeting_id, user_id)
);

ALTER TABLE public.family_meeting_hands ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "family_meeting_hands_select" ON public.family_meeting_hands;
CREATE POLICY "family_meeting_hands_select"
  ON public.family_meeting_hands
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.agencies a
      WHERE a.id = family_id AND a.owner_user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.agency_memberships m
      WHERE m.agency_id = family_id
        AND m.user_id = auth.uid()
        AND m.left_at IS NULL
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'family_meeting_hands'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.family_meeting_hands;
  END IF;
END $$;

-- 3) Send in-meeting live chat message
CREATE OR REPLACE FUNCTION public.send_family_meeting_message(
  p_family_id uuid,
  p_meeting_id uuid,
  p_content text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_is_member boolean := false;
  v_meeting_ok boolean := false;
  v_clean text := trim(COALESCE(p_content, ''));
  v_profile_id bigint;
  v_name text;
  v_avatar text;
  v_role text := 'member';
  v_row public.family_meeting_messages%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_family_id IS NULL OR p_meeting_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_arguments');
  END IF;

  IF length(v_clean) < 1 OR length(v_clean) > 2000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_message_length');
  END IF;

  SELECT a.owner_user_id INTO v_owner
  FROM public.agencies a
  WHERE a.id = p_family_id;

  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_not_found');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_family_id
      AND m.user_id = v_uid
      AND m.left_at IS NULL
  ) INTO v_is_member;

  IF v_uid <> v_owner AND NOT v_is_member THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_membership_required');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM famo_private.family_meetings fm
    WHERE fm.id = p_meeting_id
      AND fm.family_id = p_family_id
      AND fm.ended_at IS NULL
  ) INTO v_meeting_ok;

  IF NOT v_meeting_ok THEN
    RETURN jsonb_build_object('success', false, 'error', 'meeting_not_active');
  END IF;

  IF v_uid = v_owner THEN
    v_role := 'leader';
  ELSIF EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_family_id
      AND m.user_id = v_uid
      AND m.left_at IS NULL
      AND lower(COALESCE(m.role, '')) IN ('admin', 'moderator')
  ) THEN
    v_role := 'moderator';
  END IF;

  SELECT p.profile_id, COALESCE(NULLIF(trim(p.name), ''), 'Member'), p.avatar_url
  INTO v_profile_id, v_name, v_avatar
  FROM public.profiles p
  WHERE p.id = v_uid;

  INSERT INTO public.family_meeting_messages(
    family_id,
    meeting_id,
    sender_user_id,
    sender_profile_id,
    sender_name,
    sender_avatar_url,
    sender_role,
    content
  )
  VALUES (
    p_family_id,
    p_meeting_id,
    v_uid,
    v_profile_id,
    COALESCE(v_name, 'Member'),
    v_avatar,
    v_role,
    v_clean
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('success', true, 'message', to_jsonb(v_row));
END;
$function$;

REVOKE ALL ON FUNCTION public.send_family_meeting_message(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_family_meeting_message(uuid, uuid, text) TO authenticated;

-- 4) List in-meeting live chat messages
CREATE OR REPLACE FUNCTION public.list_family_meeting_messages(
  p_family_id uuid,
  p_meeting_id uuid,
  p_limit integer DEFAULT 200
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_allowed boolean := false;
  v_cap integer := LEAST(GREATEST(COALESCE(p_limit, 200), 1), 400);
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT a.owner_user_id INTO v_owner
  FROM public.agencies a
  WHERE a.id = p_family_id;

  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_not_found');
  END IF;

  v_allowed := (v_uid = v_owner) OR EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_family_id
      AND m.user_id = v_uid
      AND m.left_at IS NULL
  );

  IF NOT v_allowed THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_membership_required');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'messages', COALESCE((
      SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at ASC, x.id ASC)
      FROM (
        SELECT *
        FROM public.family_meeting_messages m
        WHERE m.family_id = p_family_id
          AND m.meeting_id = p_meeting_id
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT v_cap
      ) x
    ), '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.list_family_meeting_messages(uuid, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_family_meeting_messages(uuid, uuid, integer) TO authenticated;

-- 5) Toggle Raise Hand (self or leader lowering a participant's hand)
CREATE OR REPLACE FUNCTION public.toggle_family_meeting_hand(
  p_family_id uuid,
  p_meeting_id uuid,
  p_raised boolean,
  p_target_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_target uuid := COALESCE(p_target_user_id, auth.uid());
  v_is_member boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT a.owner_user_id INTO v_owner
  FROM public.agencies a
  WHERE a.id = p_family_id;

  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_not_found');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_family_id
      AND m.user_id = v_uid
      AND m.left_at IS NULL
  ) INTO v_is_member;

  IF v_uid <> v_owner AND NOT v_is_member THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_membership_required');
  END IF;

  IF v_target <> v_uid AND v_uid <> v_owner THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF p_raised THEN
    INSERT INTO public.family_meeting_hands(meeting_id, family_id, user_id, raised_at)
    VALUES (p_meeting_id, p_family_id, v_target, now())
    ON CONFLICT (meeting_id, user_id)
    DO UPDATE SET raised_at = now();
  ELSE
    DELETE FROM public.family_meeting_hands
    WHERE meeting_id = p_meeting_id
      AND family_id = p_family_id
      AND user_id = v_target;
  END IF;

  RETURN jsonb_build_object('success', true, 'user_id', v_target, 'raised', COALESCE(p_raised, false));
END;
$function$;

REVOKE ALL ON FUNCTION public.toggle_family_meeting_hand(uuid, uuid, boolean, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.toggle_family_meeting_hand(uuid, uuid, boolean, uuid) TO authenticated;

-- 6) Leader / Moderator unmute participant in meeting
CREATE OR REPLACE FUNCTION public.family_meeting_unmute_member(
  p_family_id uuid,
  p_meeting_id uuid,
  p_target_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_can_mod boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT a.owner_user_id INTO v_owner
  FROM public.agencies a
  WHERE a.id = p_family_id;

  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_not_found');
  END IF;

  v_can_mod := (v_uid = v_owner) OR EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_family_id
      AND m.user_id = v_uid
      AND m.left_at IS NULL
      AND lower(COALESCE(m.role, '')) IN ('admin', 'moderator')
  );

  IF NOT v_can_mod THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  UPDATE famo_private.family_meeting_participants p
  SET muted_by_leader = false
  WHERE p.meeting_id = p_meeting_id
    AND p.user_id = p_target_user_id
    AND EXISTS (
      SELECT 1 FROM famo_private.family_meetings fm
      WHERE fm.id = p_meeting_id
        AND fm.family_id = p_family_id
        AND fm.ended_at IS NULL
    );

  RETURN jsonb_build_object('success', true, 'user_id', p_target_user_id, 'muted_by_leader', false);
END;
$function$;

REVOKE ALL ON FUNCTION public.family_meeting_unmute_member(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.family_meeting_unmute_member(uuid, uuid, uuid) TO authenticated;

-- 7) Detailed Member Gems Wallet Ledger (NEVER exposes payout_details)
CREATE OR REPLACE FUNCTION public.get_family_member_gems_ledger(
  p_agency_id uuid,
  p_member_user_id uuid,
  p_cycle_month date DEFAULT NULL,
  p_limit integer DEFAULT 60
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_allowed boolean := false;
  v_is_in_family boolean := false;
  v_cap integer := LEAST(GREATEST(COALESCE(p_limit, 60), 1), 150);
  v_cycle_start timestamptz := CASE
    WHEN p_cycle_month IS NOT NULL THEN date_trunc('month', p_cycle_month::timestamptz)
    ELSE NULL
  END;
  v_cycle_end timestamptz := CASE
    WHEN p_cycle_month IS NOT NULL THEN date_trunc('month', p_cycle_month::timestamptz) + interval '1 month'
    ELSE NULL
  END;
  v_target_month_start timestamptz := date_trunc('month', COALESCE(p_cycle_month::timestamptz, now()));
  v_target_month_end timestamptz := date_trunc('month', COALESCE(p_cycle_month::timestamptz, now())) + interval '1 month';
  v_member record;
  v_wallet record;
  v_bd record;
  v_cycle_earned bigint := 0;
  v_total_withdrawn bigint := 0;
  v_pending_withdrawn bigint := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT a.owner_user_id INTO v_owner
  FROM public.agencies a
  WHERE a.id = p_agency_id;

  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_not_found');
  END IF;

  v_allowed := (v_uid = v_owner) OR (v_uid = p_member_user_id) OR COALESCE(public.is_admin(v_uid), false);
  IF NOT v_allowed THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  v_is_in_family := (p_member_user_id = v_owner) OR EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_agency_id
      AND m.user_id = p_member_user_id
      AND m.left_at IS NULL
  );

  IF NOT v_is_in_family THEN
    RETURN jsonb_build_object('success', false, 'error', 'member_not_in_family');
  END IF;

  SELECT p.id, p.profile_id, COALESCE(NULLIF(trim(p.name), ''), 'Member') AS name, p.avatar_url,
         m.joined_at, m.withdrawal_method, m.withdrawal_note
  INTO v_member
  FROM public.profiles p
  LEFT JOIN public.agency_memberships m
    ON m.agency_id = p_agency_id AND m.user_id = p.id AND m.left_at IS NULL
  WHERE p.id = p_member_user_id;

  IF v_member.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'member_not_found');
  END IF;

  SELECT COALESCE(w.gems, 0) AS gems, COALESCE(w.gems_on_hold, 0) AS gems_on_hold
  INTO v_wallet
  FROM public.wallets w
  WHERE w.user_id = p_member_user_id;

  SELECT * INTO v_bd
  FROM public.get_member_gems_breakdown(p_member_user_id, p_agency_id)
  LIMIT 1;

  SELECT COALESCE(SUM(CASE WHEN e.gems_delta > 0 THEN e.gems_delta ELSE 0 END), 0)::bigint
  INTO v_cycle_earned
  FROM public.wallet_events e
  WHERE e.user_id = p_member_user_id
    AND e.gems_delta <> 0
    AND e.created_at >= v_target_month_start
    AND e.created_at < v_target_month_end;

  SELECT
    COALESCE(SUM(CASE WHEN r.status = 'paid' THEN r.gems_requested ELSE 0 END), 0)::bigint,
    COALESCE(SUM(CASE WHEN r.status IN ('pending', 'approved', 'processing') THEN r.gems_requested ELSE 0 END), 0)::bigint
  INTO v_total_withdrawn, v_pending_withdrawn
  FROM public.gem_withdrawal_requests r
  WHERE r.user_id = p_member_user_id;

  RETURN jsonb_build_object(
    'success', true,
    'member', jsonb_build_object(
      'user_id', v_member.id,
      'profile_id', v_member.profile_id,
      'name', v_member.name,
      'avatar_url', v_member.avatar_url,
      'joined_at', v_member.joined_at,
      'withdrawal_method', v_member.withdrawal_method,
      'withdrawal_note', v_member.withdrawal_note
    ),
    'summary', jsonb_build_object(
      'current_gems', COALESCE(v_wallet.gems, v_bd.total_gems, 0),
      'gems_on_hold', COALESCE(v_wallet.gems_on_hold, 0),
      'gems_before_join', COALESCE(v_bd.gems_before_join, 0),
      'carried_over_gems', COALESCE(v_bd.carried_over_gems, 0),
      'gems_after_join', COALESCE(v_bd.gems_after_join, 0),
      'agent_share_gems', COALESCE(v_bd.agent_share_gems, 0),
      'withdrawable_gems', COALESCE(v_bd.withdrawable_gems, 0),
      'payout_usd', COALESCE(v_bd.payout_usd, 0),
      'cycle_earned_gems', COALESCE(v_cycle_earned, 0),
      'total_withdrawn_gems', COALESCE(v_total_withdrawn, 0),
      'pending_withdrawn_gems', COALESCE(v_pending_withdrawn, 0)
    ),
    'events', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'event_type', e.event_type,
          'gems_delta', e.gems_delta,
          'coins_delta', e.coins_delta,
          'description', e.description,
          'created_at', e.created_at
        )
        ORDER BY e.created_at DESC, e.id DESC
      )
      FROM (
        SELECT id, event_type, gems_delta, coins_delta, description, created_at
        FROM public.wallet_events
        WHERE user_id = p_member_user_id
          AND gems_delta <> 0
          AND (v_cycle_start IS NULL OR (created_at >= v_cycle_start AND created_at < v_cycle_end))
        ORDER BY created_at DESC, id DESC
        LIMIT v_cap
      ) e
    ), '[]'::jsonb),
    'withdrawals', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'gems_requested', r.gems_requested,
          'payout_usd', r.payout_usd,
          'status', r.status,
          'payout_method', r.payout_method,
          'cycle_month', r.cycle_month,
          'created_at', r.created_at,
          'paid_at', r.paid_at
        )
        ORDER BY r.created_at DESC
      )
      FROM (
        SELECT id, gems_requested, payout_usd, status, payout_method, cycle_month, created_at, paid_at
        FROM public.gem_withdrawal_requests
        WHERE user_id = p_member_user_id
        ORDER BY created_at DESC
        LIMIT 20
      ) r
    ), '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_family_member_gems_ledger(uuid, uuid, date, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_family_member_gems_ledger(uuid, uuid, date, integer) TO authenticated;

-- 8) Family Hub Insights: cycle-ranked members & Family Achievements
CREATE OR REPLACE FUNCTION public.get_family_hub_insights(
  p_agency_id uuid,
  p_cycle_month date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_created_at timestamptz;
  v_is_owner boolean := false;
  v_is_member boolean := false;
  v_cycle_start timestamptz := date_trunc('month', COALESCE(p_cycle_month::timestamptz, now()));
  v_cycle_end timestamptz := date_trunc('month', COALESCE(p_cycle_month::timestamptz, now())) + interval '1 month';
  v_members_count integer := 0;
  v_total_family_gems bigint := 0;
  v_cycle_total_gems bigint := 0;
  v_meetings_count integer := 0;
  v_honors_count integer := 0;
  v_total_stars bigint := 0;
  v_available_cycles jsonb;
  v_leaderboard jsonb;
  v_honors jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT a.owner_user_id, a.created_at
  INTO v_owner, v_created_at
  FROM public.agencies a
  WHERE a.id = p_agency_id;

  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_not_found');
  END IF;

  v_is_owner := (v_uid = v_owner);
  SELECT EXISTS (
    SELECT 1 FROM public.agency_memberships m
    WHERE m.agency_id = p_agency_id
      AND m.user_id = v_uid
      AND m.left_at IS NULL
  ) INTO v_is_member;

  IF NOT v_is_owner AND NOT v_is_member AND NOT COALESCE(public.is_admin(v_uid), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_membership_required');
  END IF;

  -- Last 6 cycle months (YYYY-MM-01)
  SELECT COALESCE(jsonb_agg(to_char(gs, 'YYYY-MM-01') ORDER BY gs DESC), '[]'::jsonb)
  INTO v_available_cycles
  FROM generate_series(
    date_trunc('month', now()) - interval '5 months',
    date_trunc('month', now()),
    interval '1 month'
  ) AS gs;

  -- Active members count (including owner only if counted in roster? Count non-owner + 1 or distinct active)
  SELECT count(*)::integer, COALESCE(SUM(COALESCE(w.gems, 0)), 0)::bigint
  INTO v_members_count, v_total_family_gems
  FROM (
    SELECT m.user_id FROM public.agency_memberships m WHERE m.agency_id = p_agency_id AND m.left_at IS NULL
    UNION
    SELECT v_owner
  ) fm
  LEFT JOIN public.wallets w ON w.user_id = fm.user_id;

  -- Meetings held count
  SELECT count(*)::integer
  INTO v_meetings_count
  FROM famo_private.family_meetings fm
  WHERE fm.family_id = p_agency_id;

  -- Championship honors count & stars across family members (including owner)
  SELECT count(*)::integer, COALESCE(SUM(COALESCE(h.total_stars, 0)), 0)::bigint
  INTO v_honors_count, v_total_stars
  FROM public.championship_honor_ledger h
  WHERE h.user_id IN (
    SELECT m.user_id FROM public.agency_memberships m WHERE m.agency_id = p_agency_id AND m.left_at IS NULL
    UNION
    SELECT v_owner
  );

  -- Total cycle gems earned by non-owner members (or whole family)
  SELECT COALESCE(SUM(CASE WHEN e.gems_delta > 0 THEN e.gems_delta ELSE 0 END), 0)::bigint
  INTO v_cycle_total_gems
  FROM public.wallet_events e
  WHERE e.created_at >= v_cycle_start
    AND e.created_at < v_cycle_end
    AND e.user_id IN (
      SELECT m.user_id FROM public.agency_memberships m WHERE m.agency_id = p_agency_id AND m.left_at IS NULL
      UNION
      SELECT v_owner
    );

  -- Cycle leaderboard (all active non-owner members ranked by cycle gem earnings)
  WITH member_stats AS (
    SELECT
      m.user_id,
      p.profile_id,
      COALESCE(NULLIF(trim(p.name), ''), 'Member') AS name,
      p.avatar_url,
      m.joined_at,
      COALESCE(w.gems, 0)::bigint AS raw_total_gems,
      COALESCE((
        SELECT SUM(CASE WHEN e.gems_delta > 0 THEN e.gems_delta ELSE 0 END)::bigint
        FROM public.wallet_events e
        WHERE e.user_id = m.user_id
          AND e.created_at >= v_cycle_start
          AND e.created_at < v_cycle_end
      ), 0)::bigint AS cycle_gems,
      (
        SELECT bd.agent_share_gems
        FROM public.get_member_gems_breakdown(m.user_id, p_agency_id) bd
        LIMIT 1
      ) AS agent_share_gems
    FROM public.agency_memberships m
    JOIN public.profiles p ON p.id = m.user_id
    LEFT JOIN public.wallets w ON w.user_id = m.user_id
    WHERE m.agency_id = p_agency_id
      AND m.left_at IS NULL
      AND m.user_id <> v_owner
  ),
  ranked AS (
    SELECT
      ms.*,
      ROW_NUMBER() OVER (ORDER BY ms.cycle_gems DESC, ms.raw_total_gems DESC, ms.joined_at ASC)::integer AS rank
    FROM member_stats ms
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'rank', r.rank,
      'user_id', r.user_id,
      'profile_id', r.profile_id,
      'name', r.name,
      'avatar_url', r.avatar_url,
      'joined_at', r.joined_at,
      'cycle_gems', r.cycle_gems,
      'total_gems', CASE WHEN v_is_owner OR r.user_id = v_uid THEN r.raw_total_gems ELSE NULL END,
      'agent_share_gems', CASE WHEN v_is_owner THEN COALESCE(r.agent_share_gems, 0) ELSE NULL END
    )
    ORDER BY r.rank ASC
  ), '[]'::jsonb)
  INTO v_leaderboard
  FROM ranked r;

  -- Recent championship honors
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', h.id,
      'user_id', h.user_id,
      'profile_id', p.profile_id,
      'name', COALESCE(NULLIF(trim(p.name), ''), 'Member'),
      'avatar_url', p.avatar_url,
      'track', h.track,
      'horizon', h.horizon,
      'rank', h.rank,
      'total_stars', COALESCE(h.total_stars, 0),
      'awarded_at', h.awarded_at
    )
    ORDER BY h.awarded_at DESC
  ), '[]'::jsonb)
  INTO v_honors
  FROM (
    SELECT *
    FROM public.championship_honor_ledger
    WHERE user_id IN (
      SELECT m.user_id FROM public.agency_memberships m WHERE m.agency_id = p_agency_id AND m.left_at IS NULL
      UNION
      SELECT v_owner
    )
    ORDER BY awarded_at DESC
    LIMIT 20
  ) h
  LEFT JOIN public.profiles p ON p.id = h.user_id;

  RETURN jsonb_build_object(
    'success', true,
    'is_owner', v_is_owner,
    'cycle_month', to_char(v_cycle_start, 'YYYY-MM-01'),
    'available_cycles', v_available_cycles,
    'cycle_leaderboard', v_leaderboard,
    'achievements', jsonb_build_object(
      'stats', jsonb_build_object(
        'members_count', v_members_count,
        'total_family_gems', CASE WHEN v_is_owner THEN v_total_family_gems ELSE NULL END,
        'cycle_total_gems', v_cycle_total_gems,
        'meetings_held_count', v_meetings_count,
        'honors_count', v_honors_count,
        'total_honor_stars', v_total_stars,
        'family_created_at', v_created_at
      ),
      'honors', v_honors,
      'milestones', jsonb_build_array(
        jsonb_build_object('id', 'squad_5', 'progress', LEAST(v_members_count, 5), 'target', 5, 'unlocked', v_members_count >= 5),
        jsonb_build_object('id', 'squad_20', 'progress', LEAST(v_members_count, 20), 'target', 20, 'unlocked', v_members_count >= 20),
        jsonb_build_object('id', 'gems_50k', 'progress', LEAST(v_total_family_gems, 50000), 'target', 50000, 'unlocked', v_total_family_gems >= 50000),
        jsonb_build_object('id', 'gems_250k', 'progress', LEAST(v_total_family_gems, 250000), 'target', 250000, 'unlocked', v_total_family_gems >= 250000),
        jsonb_build_object('id', 'studio_meetings_5', 'progress', LEAST(v_meetings_count, 5), 'target', 5, 'unlocked', v_meetings_count >= 5),
        jsonb_build_object('id', 'championship_honors_1', 'progress', LEAST(v_honors_count, 1), 'target', 1, 'unlocked', v_honors_count >= 1)
      )
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_family_hub_insights(uuid, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_family_hub_insights(uuid, date) TO authenticated;
