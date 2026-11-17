-- Phase 9.2 Hotfix: Fix deferred trigger record "old" has no field "admitted_at",
-- enable NULL seat auto-selection in take_mic_seat_mod_or_owner, align approved-request
-- guard in bauth1_guard_assignment, and keep live_room_mic_sessions synced.

CREATE OR REPLACE FUNCTION famo_private.invalidate_voice_media()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  r uuid;
BEGIN
  IF TG_TABLE_NAME = 'live_room_participants' THEN
    IF TG_OP = 'UPDATE' THEN
      IF (pg_catalog.to_jsonb(OLD) - 'last_seen_at' - 'updated_at')
         IS NOT DISTINCT FROM
         (pg_catalog.to_jsonb(NEW) - 'last_seen_at' - 'updated_at') THEN
        RETURN NULL;
      END IF;
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'live_rooms' THEN
    IF TG_OP = 'DELETE' THEN
      r := OLD.id;
    ELSE
      r := NEW.id;
    END IF;
  ELSE
    IF TG_OP = 'DELETE' THEN
      r := OLD.room_id;
    ELSE
      r := NEW.room_id;
    END IF;

    IF TG_OP = 'UPDATE' THEN
      IF OLD.room_id IS DISTINCT FROM NEW.room_id THEN
        PERFORM famo_private.reconcile_voice_media(OLD.room_id);
      END IF;
    END IF;
  END IF;

  PERFORM famo_private.reconcile_voice_media(r);
  RETURN NULL;
END;
$function$;

ALTER FUNCTION famo_private.invalidate_voice_media() OWNER TO postgres;

CREATE OR REPLACE FUNCTION famo_private.bauth1_guard_assignment()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  actor uuid := auth.uid();
BEGIN
  IF current_user NOT IN ('postgres', 'service_role') THEN
    RAISE EXCEPTION 'trusted_mic_operation_required' USING ERRCODE = '42501';
  END IF;

  IF NEW.user_id IS NULL OR (
    TG_OP = 'UPDATE'
    AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id
    AND NEW.room_id = OLD.room_id
    AND NEW.seat_no = OLD.seat_no
  ) THEN
    RETURN NEW;
  END IF;

  IF NOT famo_private.bauth1_admitted(NEW.room_id, NEW.user_id) THEN
    RAISE EXCEPTION 'mic_target_admission_required' USING ERRCODE = '42501';
  END IF;

  IF actor IS NULL OR famo_private.bauth1_controller(NEW.room_id, actor) THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id = actor AND (
    EXISTS (SELECT 1 FROM public.live_rooms WHERE id = NEW.room_id AND mic_mode = 'open')
    OR EXISTS (SELECT 1 FROM public.live_room_mic_seats WHERE room_id = NEW.room_id AND user_id = actor)
    OR EXISTS (
      SELECT 1
        FROM famo_private.bauth1_mic_transition
       WHERE room_id = NEW.room_id
         AND actor_id = actor
         AND transaction_id = txid_current()
    )
    OR EXISTS (
      SELECT 1
        FROM famo_private.bauth1_mic_invites a
       WHERE famo_private.bauth1_valid_invite(a.request_id, NEW.room_id, actor, NEW.seat_no)
    )
    OR EXISTS (
      SELECT 1
        FROM public.live_room_mic_requests r
       WHERE r.room_id = NEW.room_id
         AND r.user_id = actor
         AND lower(r.status) = 'approved'
    )
  ) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'mic_assignment_authority_required' USING ERRCODE = '42501';
END;
$function$;

ALTER FUNCTION famo_private.bauth1_guard_assignment() OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.take_mic_seat_mod_or_owner(
  p_room_id uuid,
  p_seat_no integer DEFAULT NULL::integer,
  p_target_user_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_target uuid := COALESCE(p_target_user_id, v_actor);
  v_seat_no integer := p_seat_no;
  v_existing_seat integer;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (public.is_live_room_admin_or_owner(p_room_id) OR COALESCE(famo_private.can_manage_rooms(), false)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  IF v_target IS NULL OR famo_private.is_demo_visitor_account(v_target) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_room');
  END IF;

  IF NOT famo_private.bauth1_admitted(p_room_id, v_target) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_room');
  END IF;

  SELECT seat_no INTO v_existing_seat
    FROM public.live_room_mic_seats
   WHERE room_id = p_room_id AND user_id = v_target
   FOR UPDATE;

  IF v_seat_no IS NULL THEN
    IF v_existing_seat IS NOT NULL THEN
      RETURN jsonb_build_object(
        'success', true,
        'seat_no', v_existing_seat,
        'seat_index', v_existing_seat,
        'user_id', v_target,
        'already_on_seat', true
      );
    END IF;

    SELECT seat_no INTO v_seat_no
      FROM public.live_room_mic_seats
     WHERE room_id = p_room_id
       AND user_id IS NULL
       AND COALESCE(locked, false) = false
     ORDER BY seat_no
     LIMIT 1
     FOR UPDATE SKIP LOCKED;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'seat_not_available');
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.live_room_mic_seats WHERE room_id = p_room_id AND seat_no = v_seat_no) THEN
      RETURN jsonb_build_object('success', false, 'error', 'seat_not_found');
    END IF;

    IF v_existing_seat = v_seat_no THEN
      RETURN jsonb_build_object(
        'success', true,
        'seat_no', v_seat_no,
        'seat_index', v_seat_no,
        'user_id', v_target,
        'already_on_seat', true
      );
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.live_room_mic_seats
       WHERE room_id = p_room_id
         AND seat_no = v_seat_no
         AND (user_id IS NOT NULL OR COALESCE(locked, false) = true)
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'seat_not_available');
    END IF;
  END IF;

  IF v_existing_seat IS NOT NULL THEN
    UPDATE public.live_room_mic_seats
       SET user_id = NULL, occupied_at = NULL, updated_at = clock_timestamp()
     WHERE room_id = p_room_id AND seat_no = v_existing_seat AND user_id = v_target;

    UPDATE public.live_room_mic_sessions
       SET ended_at = clock_timestamp()
     WHERE room_id = p_room_id AND user_id = v_target AND ended_at IS NULL;
  END IF;

  UPDATE public.live_room_mic_seats
     SET user_id = v_target,
         occupied_at = clock_timestamp(),
         updated_at = clock_timestamp()
   WHERE room_id = p_room_id
     AND seat_no = v_seat_no
     AND user_id IS NULL
     AND COALESCE(locked, false) = false;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'seat_not_available');
  END IF;

  INSERT INTO public.live_room_mic_sessions (room_id, seat_no, user_id, started_at)
  SELECT p_room_id, v_seat_no, v_target, clock_timestamp()
   WHERE NOT EXISTS (
     SELECT 1 FROM public.live_room_mic_sessions
      WHERE room_id = p_room_id AND user_id = v_target AND ended_at IS NULL
   );

  RETURN jsonb_build_object(
    'success', true,
    'seat_no', v_seat_no,
    'seat_index', v_seat_no,
    'user_id', v_target
  );
END;
$function$;

ALTER FUNCTION public.take_mic_seat_mod_or_owner(uuid, integer, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.take_mic_seat_mod_or_owner(uuid, integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.take_mic_seat_mod_or_owner(uuid, integer, uuid) TO authenticated, postgres, service_role;

CREATE OR REPLACE FUNCTION public.approve_mic_request(
  p_room_id uuid,
  p_request_id bigint,
  p_seat_no integer DEFAULT NULL::integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_admin uuid := auth.uid();
  v_req public.live_room_mic_requests;
  v_seat integer;
  v_existing integer;
  v_target uuid;
  v_constraint text;
  v_already boolean := false;
BEGIN
  IF v_admin IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.live_rooms WHERE id = p_room_id AND is_active = true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_not_found');
  END IF;

  IF NOT public.is_live_room_admin_or_owner(p_room_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_allowed');
  END IF;

  SELECT * INTO v_req
    FROM public.live_room_mic_requests
   WHERE id = p_request_id AND room_id = p_room_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'request_not_found');
  END IF;

  IF coalesce(v_req.status, '') NOT IN ('pending', 'approved') THEN
    RETURN jsonb_build_object('success', false, 'error', 'request_not_pending', 'status', v_req.status);
  END IF;

  IF NOT famo_private.bauth1_admitted(p_room_id, v_req.user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_room');
  END IF;

  SELECT seat_no INTO v_existing
    FROM public.live_room_mic_seats
   WHERE room_id = p_room_id AND user_id = v_req.user_id
   FOR UPDATE;

  IF v_req.status = 'approved' THEN
    IF v_existing IS NOT NULL THEN
      RETURN jsonb_build_object('success', true, 'seat_no', v_existing, 'user_id', v_req.user_id, 'already_on_mic', true);
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'request_not_pending', 'status', v_req.status);
  END IF;

  IF v_existing IS NOT NULL THEN
    v_seat := v_existing;
    v_already := true;
  ELSE
    IF p_seat_no IS NULL THEN
      SELECT seat_no, user_id INTO v_seat, v_target
        FROM public.live_room_mic_seats
       WHERE room_id = p_room_id AND user_id IS NULL AND NOT coalesce(locked, false)
       ORDER BY seat_no
       LIMIT 1
       FOR UPDATE SKIP LOCKED;
      IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'no_empty_seat');
      END IF;
    ELSE
      SELECT seat_no, user_id INTO v_seat, v_target
        FROM public.live_room_mic_seats
       WHERE room_id = p_room_id AND seat_no = p_seat_no
       FOR UPDATE;
      IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'seat_not_found');
      END IF;
      IF v_target IS NOT NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'seat_occupied', 'seat_no', v_seat);
      END IF;
    END IF;

    BEGIN
      UPDATE public.live_room_mic_seats
         SET user_id = v_req.user_id,
             occupied_at = clock_timestamp(),
             updated_at = clock_timestamp()
       WHERE room_id = p_room_id AND seat_no = v_seat AND user_id IS NULL;

      IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'seat_not_available', 'seat_no', v_seat);
      END IF;
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      IF v_constraint <> 'live_room_mic_seats_one_seat_per_user' THEN
        RAISE;
      END IF;
      SELECT seat_no INTO v_existing
        FROM public.live_room_mic_seats
       WHERE room_id = p_room_id AND user_id = v_req.user_id
       FOR UPDATE;
      IF v_existing IS NULL THEN
        RAISE;
      END IF;
      v_seat := v_existing;
      v_already := true;
    END;
  END IF;

  IF NOT v_already THEN
    INSERT INTO public.live_room_mic_sessions (room_id, seat_no, user_id, started_at)
    SELECT p_room_id, v_seat, v_req.user_id, clock_timestamp()
     WHERE NOT EXISTS (
       SELECT 1 FROM public.live_room_mic_sessions
        WHERE room_id = p_room_id AND user_id = v_req.user_id AND ended_at IS NULL
     );
  END IF;

  UPDATE public.live_room_mic_requests
     SET status = 'approved',
         decided_at = clock_timestamp(),
         decided_by = v_admin
   WHERE id = p_request_id;

  RETURN jsonb_build_object('success', true, 'seat_no', v_seat, 'user_id', v_req.user_id, 'already_on_mic', v_already);
END;
$function$;

ALTER FUNCTION public.approve_mic_request(uuid, bigint, integer) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.accept_mic_invite(p_room_id uuid, p_invite_request_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor uuid := auth.uid();
  req public.live_room_mic_requests;
  seat integer;
BEGIN
  IF actor IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF public.room_admission_access(p_room_id) IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_room');
  END IF;

  SELECT * INTO req
    FROM public.live_room_mic_requests
   WHERE id = p_invite_request_id AND room_id = p_room_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'request_not_found');
  END IF;

  IF req.user_id IS DISTINCT FROM actor THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_receiver');
  END IF;

  IF req.status IS DISTINCT FROM 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_pending');
  END IF;

  SELECT seat_no INTO seat
    FROM famo_private.bauth1_mic_invites
   WHERE request_id = req.id;

  IF seat IS NULL OR NOT famo_private.bauth1_valid_invite(req.id, p_room_id, actor, seat) THEN
    RETURN jsonb_build_object('success', false, 'error', 'untrusted_or_stale_invitation');
  END IF;

  UPDATE public.live_room_mic_seats
     SET user_id = actor,
         occupied_at = clock_timestamp(),
         updated_at = clock_timestamp()
   WHERE room_id = p_room_id
     AND seat_no = seat
     AND user_id IS NULL
     AND NOT coalesce(locked, false);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'seat_not_available', 'seat_no', seat);
  END IF;

  INSERT INTO public.live_room_mic_sessions (room_id, seat_no, user_id, started_at)
  SELECT p_room_id, seat, actor, clock_timestamp()
   WHERE NOT EXISTS (
     SELECT 1 FROM public.live_room_mic_sessions
      WHERE room_id = p_room_id AND user_id = actor AND ended_at IS NULL
   );

  UPDATE public.live_room_mic_requests
     SET status = 'approved',
         decided_at = clock_timestamp(),
         decided_by = actor
   WHERE id = req.id;

  RETURN jsonb_build_object('success', true, 'seat_no', seat, 'user_id', actor);
END;
$function$;

ALTER FUNCTION public.accept_mic_invite(uuid, bigint) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.leave_mic_seat(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  UPDATE public.live_room_mic_seats
     SET user_id = NULL,
         occupied_at = NULL,
         updated_at = clock_timestamp()
   WHERE room_id = p_room_id
     AND user_id = v_uid;

  UPDATE public.live_room_mic_sessions
     SET ended_at = clock_timestamp()
   WHERE room_id = p_room_id
     AND user_id = v_uid
     AND ended_at IS NULL;

  UPDATE public.live_room_mic_requests
     SET status = 'canceled',
         decided_at = clock_timestamp(),
         decided_by = v_uid
   WHERE room_id = p_room_id
     AND user_id = v_uid
     AND status = 'pending';

  RETURN jsonb_build_object('success', true);
END;
$function$;

ALTER FUNCTION public.leave_mic_seat(uuid) OWNER TO postgres;
