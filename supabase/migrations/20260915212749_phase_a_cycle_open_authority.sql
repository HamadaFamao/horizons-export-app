-- Preserve existing Cycle formulas; require authority and serialize source wallets.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.admin_open_withdrawal_cycle(p_agency_user_id uuid, p_opened_by uuid, p_cycle_month date DEFAULT (date_trunc('month'::text, now()))::date, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cycle_id bigint;
  v_total_locked int := 0;
  v_snapshot jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 IF NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 IF p_opened_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'forged_cycle_actor' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM public.profiles WHERE id=p_agency_user_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found';END IF;
 PERFORM 1 FROM public.wallets w WHERE w.user_id=p_agency_user_id OR EXISTS(SELECT 1 FROM public.v_agent_clients c WHERE c.agent_id=p_agency_user_id AND c.client_id=w.user_id) OR EXISTS(SELECT 1 FROM public.agency_memberships m JOIN public.agencies a ON a.id=m.agency_id WHERE a.owner_user_id=p_agency_user_id AND m.user_id=w.user_id AND m.left_at IS NULL) ORDER BY w.user_id FOR UPDATE;

  -- 1) منع التكرار
  SELECT id
  INTO v_cycle_id
  FROM public.agency_withdrawal_cycles
  WHERE agency_user_id = p_agency_user_id
    AND cycle_month = p_cycle_month
  LIMIT 1;

  IF v_cycle_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'cycle_already_exists',
      'cycle_id', v_cycle_id
    );
  END IF;

  -- 2) كل المستخدمين (عملاء الوكالة + الوكيل)
  WITH users_to_lock AS (
    SELECT client_id AS user_id
    FROM public.v_agent_clients
    WHERE agent_id = p_agency_user_id

    UNION
    SELECT p_agency_user_id
  ),

  wallets_locked AS (
    SELECT w.user_id,
           w.gems,
           w.gems_on_hold
    FROM public.wallets w
    JOIN users_to_lock u ON u.user_id = w.user_id
    FOR UPDATE
  ),

  moved AS (
    SELECT
      user_id,
      gems AS gems_before,
      gems_on_hold AS on_hold_before,
      GREATEST(gems, 0) AS locked_gems
    FROM wallets_locked
  ),

  updated AS (
    UPDATE public.wallets w
    SET
      gems_on_hold = w.gems_on_hold + m.locked_gems,
      gems = 0,
      updated_at = now()
    FROM moved m
    WHERE w.user_id = m.user_id
    RETURNING w.user_id
  )

  SELECT
    COALESCE(SUM(m.locked_gems), 0)::int,
    jsonb_build_object(
      'cycle_month', p_cycle_month,
      'agency_user_id', p_agency_user_id,
      'opened_by', p_opened_by,
      'opened_at', now(),
      'total_locked_gems', COALESCE(SUM(m.locked_gems), 0),
      'by_user', jsonb_agg(
        jsonb_build_object(
          'user_id', m.user_id,
          'gems_before', m.gems_before,
          'gems_on_hold_before', m.on_hold_before,
          'locked_gems', m.locked_gems
        )
        ORDER BY m.locked_gems DESC
      )
    )
  INTO v_total_locked, v_snapshot
  FROM moved m;

  -- 3) إنشاء دورة السحب
  INSERT INTO public.agency_withdrawal_cycles (
    agency_user_id,
    cycle_month,
    locked_gems,
    opened_by,
    opened_at,
    note,
    status
  )
  VALUES (
    p_agency_user_id,
    p_cycle_month,
    v_total_locked,
    p_opened_by,
    now(),
    p_note,
    'open'
  )
  RETURNING id INTO v_cycle_id;

  -- 4) حفظ كشف الحساب
  INSERT INTO public.agency_earnings_snapshots (
    agency_user_id,
    cycle_month,
    snapshot_json,
    created_at,
    created_by
  )
  VALUES (
    p_agency_user_id,
    p_cycle_month,
    v_snapshot,
    now(),
    p_opened_by
  );

  RETURN jsonb_build_object(
    'success', true,
    'cycle_id', v_cycle_id,
    'locked_total_gems', v_total_locked
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.agent_open_withdrawal_cycle(p_cycle_month date DEFAULT (date_trunc('month'::text, now()))::date, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_agency_user_id uuid := auth.uid();
  v_cycle_month date := date_trunc('month', p_cycle_month)::date;
  v_cycle_id bigint;
  v_total_locked int := 0;
  v_snapshot jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM public.profiles WHERE id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found';END IF;
 PERFORM 1 FROM public.wallets w WHERE w.user_id=auth.uid() OR EXISTS(SELECT 1 FROM public.v_agent_clients c WHERE c.agent_id=auth.uid() AND c.client_id=w.user_id) OR EXISTS(SELECT 1 FROM public.agency_memberships m JOIN public.agencies a ON a.id=m.agency_id WHERE a.owner_user_id=auth.uid() AND m.user_id=w.user_id AND m.left_at IS NULL) ORDER BY w.user_id FOR UPDATE;

  IF v_agency_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  -- تأكد إن عنده عملاء أو على الأقل هو وكيل (وجوده كـ agent_id في view)
  IF NOT EXISTS (
    SELECT 1 FROM public.v_agent_clients
    WHERE agent_id = v_agency_user_id
  ) THEN
    -- (اختياري) لو تحب تسمح للوكيل يفتح الدورة حتى لو مفيش عملاء، شيل الشرط ده
    RETURN jsonb_build_object('success', false, 'error', 'not_an_agent_or_no_clients');
  END IF;

  -- لو الدورة موجودة لنفس الشهر
  SELECT id INTO v_cycle_id
  FROM public.agency_withdrawal_cycles
  WHERE agency_user_id = v_agency_user_id
    AND cycle_month = v_cycle_month
  LIMIT 1;

  IF v_cycle_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'message', 'cycle_already_exists',
      'cycle_id', v_cycle_id,
      'cycle_month', v_cycle_month
    );
  END IF;

  -- تأكد إن محفظة الوكيل موجودة
  PERFORM public.ensure_wallet(v_agency_user_id);

  /*
    1) نجيب كل عملاء الوكالة من v_agent_clients + الوكيل نفسه
    2) نقفل rows بتاعت wallets FOR UPDATE
    3) نسحب gems من كل واحد (gems -> 0)
    4) نجمع الإجمالي في gems_on_hold عند الوكيل فقط
    5) Snapshot تقرير مفصل
  */
  WITH users_to_collect AS (
    SELECT DISTINCT client_id AS user_id
    FROM public.v_agent_clients
    WHERE agent_id = v_agency_user_id

    UNION
    SELECT v_agency_user_id
  ),
  lock_wallets AS (
    SELECT w.user_id, COALESCE(w.gems,0) AS gems_before
    FROM public.wallets w
    JOIN users_to_collect u ON u.user_id = w.user_id
    FOR UPDATE
  ),
  moved AS (
    SELECT
      user_id,
      gems_before,
      GREATEST(gems_before, 0) AS moved_gems
    FROM lock_wallets
  ),
  totals AS (
    SELECT COALESCE(SUM(moved_gems),0)::int AS total_locked
    FROM moved
  ),
  collect_once AS (
    UPDATE public.wallets w
    SET gems = w.gems - m.moved_gems,
        gems_on_hold = COALESCE(w.gems_on_hold,0) + CASE WHEN w.user_id=v_agency_user_id THEN (SELECT total_locked FROM totals) ELSE 0 END,
        updated_at = now()
    FROM moved m
    WHERE w.user_id = m.user_id
    RETURNING w.user_id
  )
  SELECT
    (SELECT total_locked FROM totals),
    jsonb_build_object(
      'cycle_month', v_cycle_month,
      'agency_user_id', v_agency_user_id,
      'opened_at', now(),
      'note', p_note,
      'totals', jsonb_build_object(
        'locked_total_gems', (SELECT total_locked FROM totals),
        'users_count', (SELECT COUNT(*) FROM moved)
      ),
      'by_user', COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'user_id', m.user_id,
            'gems_before', m.gems_before,
            'locked_gems', m.moved_gems
          )
          ORDER BY m.moved_gems DESC
        ),
        '[]'::jsonb
      )
    )
  INTO v_total_locked, v_snapshot
  FROM moved m;

  IF v_total_locked <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_gems_to_collect');
  END IF;

  -- إنشاء دورة السحب
  INSERT INTO public.agency_withdrawal_cycles (
    agency_user_id,
    cycle_month,
    locked_gems,
    opened_by,
    opened_at,
    note,
    status
  )
  VALUES (
    v_agency_user_id,
    v_cycle_month,
    v_total_locked,
    v_agency_user_id,
    now(),
    p_note,
    'open'
  )
  RETURNING id INTO v_cycle_id;

  -- حفظ كشف الحساب Snapshot (مهم جدًا للتوزيع على العملاء)
  INSERT INTO public.agency_earnings_snapshots (
    agency_user_id, cycle_month, snapshot_json, created_at, created_by
  )
  VALUES (
    v_agency_user_id, v_cycle_month, v_snapshot, now(), v_agency_user_id
  );

  -- Event
  INSERT INTO public.wallet_events(user_id, event_type, gems_delta, description, meta)
  VALUES (
    v_agency_user_id,
    'cycle_opened_and_collected',
    0,
    'Collected all agency client gems into agency hold',
    jsonb_build_object('cycle_id', v_cycle_id, 'cycle_month', v_cycle_month, 'locked_total_gems', v_total_locked)
  );

  RETURN jsonb_build_object(
    'success', true,
    'cycle_id', v_cycle_id,
    'cycle_month', v_cycle_month,
    'locked_total_gems', v_total_locked
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.open_agency_cycle_for(p_agency_user_id uuid, p_cycle_month date DEFAULT (date_trunc('month'::text, now()))::date, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cycle_month date := date_trunc('month', p_cycle_month)::date;
  v_agency_id uuid;
  v_cycle_id bigint;
  v_member record;
  v_bd record;
  v_members_locked int := 0;   -- مجموع المعلّق لأعضاء Via Agent (غير الوكيل)
  v_agent_commission int := 0; -- نسبة الوكيل (20% من after الأعضاء التانيين)
  v_agent_member_gems int := 0;-- gems الوكيل في محفظته (كعضو)
  v_agent_total_base int := 0; -- إجمالي ما يخص الوكيل (عضو + عمولة) قبل الـ tier
  v_agent_locked int := 0;     -- المعلّق للوكيل بعد الـ tier
  v_agent_carry int := 0;
  v_total_locked int := 0;
  v_carry int;
  v_wd record;
  v_snapshot jsonb := '[]'::jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 IF NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM public.profiles WHERE id=p_agency_user_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found';END IF;
 PERFORM 1 FROM public.wallets w WHERE w.user_id=p_agency_user_id OR EXISTS(SELECT 1 FROM public.v_agent_clients c WHERE c.agent_id=p_agency_user_id AND c.client_id=w.user_id) OR EXISTS(SELECT 1 FROM public.agency_memberships m JOIN public.agencies a ON a.id=m.agency_id WHERE a.owner_user_id=p_agency_user_id AND m.user_id=w.user_id AND m.left_at IS NULL) ORDER BY w.user_id FOR UPDATE;

  -- تحقق: المنادي لازم يكون أدمن
  IF NOT public.is_admin(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF p_agency_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_agency_user');
  END IF;

  SELECT id INTO v_agency_id
  FROM agencies WHERE owner_user_id = p_agency_user_id
  LIMIT 1;

  IF v_agency_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_not_found');
  END IF;

  SELECT id INTO v_cycle_id
  FROM agency_withdrawal_cycles
  WHERE agency_user_id = p_agency_user_id
    AND cycle_month = v_cycle_month
    AND status = 'open'
  LIMIT 1;

  IF v_cycle_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'cycle_already_open', 'cycle_id', v_cycle_id);
  END IF;

  PERFORM public.ensure_wallet(p_agency_user_id);

  -- (1) الأعضاء العاديين (Via Agent، غير الوكيل)
  FOR v_member IN
    SELECT m.user_id
    FROM agency_memberships m
    WHERE m.agency_id = v_agency_id
      AND m.left_at IS NULL
      AND m.user_id <> p_agency_user_id
      AND coalesce(m.withdrawal_method,'agent') = 'agent'
  LOOP
    SELECT * INTO v_bd FROM get_member_gems_breakdown(v_member.user_id, v_agency_id) LIMIT 1;

    -- نجمع نسبة الوكيل من أرباح العضو ده (تروح للوكيل)
    v_agent_commission := v_agent_commission + coalesce(v_bd.agent_share_gems, 0);

    IF v_bd.withdrawable_gems > 0 THEN
      v_carry := GREATEST(v_bd.total_gems - v_bd.withdrawable_gems, 0);

      UPDATE wallets
      SET gems = GREATEST(coalesce(gems,0) - v_bd.withdrawable_gems, 0),
          gems_on_hold = coalesce(gems_on_hold,0) + v_bd.withdrawable_gems,
          updated_at = now()
      WHERE user_id = v_member.user_id;

      UPDATE agency_memberships
      SET carried_over_gems = v_carry,
          gems_at_join = 0
      WHERE user_id = v_member.user_id
        AND agency_id = v_agency_id
        AND left_at IS NULL;

      v_members_locked := v_members_locked + v_bd.withdrawable_gems;

      v_snapshot := v_snapshot || jsonb_build_object(
        'user_id', v_member.user_id,
        'role', 'member',
        'withdrawable_gems', v_bd.withdrawable_gems,
        'agent_share_gems', v_bd.agent_share_gems,
        'carried_over', v_carry
      );
    END IF;
  END LOOP;

  -- (2) الوكيل نفسه: gems محفظته (كعضو) + عمولته كوكيل، ثم tier على المجموع
  SELECT coalesce(gems,0) INTO v_agent_member_gems
  FROM wallets WHERE user_id = p_agency_user_id;

  v_agent_total_base := coalesce(v_agent_member_gems,0) + coalesce(v_agent_commission,0);

  SELECT * INTO v_wd FROM get_withdrawable_gems(v_agent_total_base) LIMIT 1;
  v_agent_locked := coalesce(v_wd.withdrawable_gems, 0);
  v_agent_carry := GREATEST(v_agent_total_base - v_agent_locked, 0);

  IF v_agent_locked > 0 THEN
    -- نعلّق: ننقص من gems الوكيل (بحد أقصى رصيده)، والباقي من العمولة بيتعلّق مباشرة
    UPDATE wallets
    SET gems = GREATEST(coalesce(gems,0) - LEAST(v_agent_member_gems, v_agent_locked), 0),
        gems_on_hold = coalesce(gems_on_hold,0) + v_agent_locked,
        updated_at = now()
    WHERE user_id = p_agency_user_id;

    -- نرحّل الباقي الخاص بالوكيل
    UPDATE agency_memberships
    SET carried_over_gems = v_agent_carry,
        gems_at_join = 0
    WHERE user_id = p_agency_user_id
      AND agency_id = v_agency_id
      AND left_at IS NULL;

    v_snapshot := v_snapshot || jsonb_build_object(
      'user_id', p_agency_user_id,
      'role', 'agent',
      'member_gems', v_agent_member_gems,
      'commission_gems', v_agent_commission,
      'withdrawable_gems', v_agent_locked,
      'carried_over', v_agent_carry
    );
  END IF;

  v_total_locked := v_members_locked + v_agent_locked;

  IF v_total_locked <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_gems_to_collect');
  END IF;

  INSERT INTO agency_withdrawal_cycles (
    agency_user_id, cycle_month, locked_gems, locked_usd,
    agent_earned_gems, agent_earned_usd, members_gems,
    opened_by, opened_at, note, status
  )
  VALUES (
    p_agency_user_id, v_cycle_month, v_total_locked, v_total_locked * 0.0005,
    v_agent_locked, v_agent_locked * 0.0005, v_members_locked,
    auth.uid(), now(), p_note, 'open'
  )
  RETURNING id INTO v_cycle_id;

  INSERT INTO agency_earnings_snapshots (agency_user_id, cycle_month, snapshot_json, created_at, created_by)
  VALUES (
    p_agency_user_id, v_cycle_month,
    jsonb_build_object(
      'by_user', v_snapshot,
      'agent_locked', v_agent_locked,
      'members_locked', v_members_locked,
      'agent_commission', v_agent_commission
    ),
    now(), auth.uid()
  );

  RETURN jsonb_build_object(
    'success', true,
    'cycle_id', v_cycle_id,
    'locked_total_gems', v_total_locked,
    'agent_locked', v_agent_locked,
    'members_locked', v_members_locked
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.open_agency_cycle_for(p_agency_user_id uuid, p_cycle_month date DEFAULT (date_trunc('month'::text, now()))::date, p_note text DEFAULT NULL::text, p_deadline timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cycle_month date := date_trunc('month', p_cycle_month)::date;
  v_agency_id uuid;
  v_cycle_id bigint;
  v_member record;
  v_bd record;
  v_members_locked int := 0;
  v_agent_commission int := 0;
  v_agent_member_gems int := 0;
  v_agent_total_base int := 0;
  v_agent_locked int := 0;
  v_agent_carry int := 0;
  v_total_locked int := 0;
  v_carry int;
  v_wd record;
  v_snapshot jsonb := '[]'::jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 IF NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM public.profiles WHERE id=p_agency_user_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found';END IF;
 PERFORM 1 FROM public.wallets w WHERE w.user_id=p_agency_user_id OR EXISTS(SELECT 1 FROM public.v_agent_clients c WHERE c.agent_id=p_agency_user_id AND c.client_id=w.user_id) OR EXISTS(SELECT 1 FROM public.agency_memberships m JOIN public.agencies a ON a.id=m.agency_id WHERE a.owner_user_id=p_agency_user_id AND m.user_id=w.user_id AND m.left_at IS NULL) ORDER BY w.user_id FOR UPDATE;

  IF NOT public.is_admin(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF p_agency_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_agency_user');
  END IF;

  SELECT id INTO v_agency_id
  FROM agencies WHERE owner_user_id = p_agency_user_id LIMIT 1;

  IF v_agency_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_not_found');
  END IF;

  SELECT id INTO v_cycle_id
  FROM agency_withdrawal_cycles
  WHERE agency_user_id = p_agency_user_id
    AND cycle_month = v_cycle_month AND status = 'open' LIMIT 1;

  IF v_cycle_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'cycle_already_open', 'cycle_id', v_cycle_id);
  END IF;

  PERFORM public.ensure_wallet(p_agency_user_id);

  FOR v_member IN
    SELECT m.user_id
    FROM agency_memberships m
    WHERE m.agency_id = v_agency_id
      AND m.left_at IS NULL
      AND m.user_id <> p_agency_user_id
      AND coalesce(m.withdrawal_method,'agent') = 'agent'
  LOOP
    SELECT * INTO v_bd FROM get_member_gems_breakdown(v_member.user_id, v_agency_id) LIMIT 1;
    v_agent_commission := v_agent_commission + coalesce(v_bd.agent_share_gems, 0);

    IF v_bd.withdrawable_gems > 0 THEN
      v_carry := GREATEST(v_bd.total_gems - v_bd.withdrawable_gems, 0);
      UPDATE wallets
      SET gems = GREATEST(coalesce(gems,0) - v_bd.withdrawable_gems, 0),
          gems_on_hold = coalesce(gems_on_hold,0) + v_bd.withdrawable_gems,
          updated_at = now()
      WHERE user_id = v_member.user_id;
      UPDATE agency_memberships
      SET carried_over_gems = v_carry, gems_at_join = 0
      WHERE user_id = v_member.user_id AND agency_id = v_agency_id AND left_at IS NULL;
      v_members_locked := v_members_locked + v_bd.withdrawable_gems;
      v_snapshot := v_snapshot || jsonb_build_object(
        'user_id', v_member.user_id, 'role', 'member',
        'withdrawable_gems', v_bd.withdrawable_gems,
        'agent_share_gems', v_bd.agent_share_gems, 'carried_over', v_carry);
    END IF;
  END LOOP;

  SELECT coalesce(gems,0) INTO v_agent_member_gems FROM wallets WHERE user_id = p_agency_user_id;
  v_agent_total_base := coalesce(v_agent_member_gems,0) + coalesce(v_agent_commission,0);
  SELECT * INTO v_wd FROM get_withdrawable_gems(v_agent_total_base) LIMIT 1;
  v_agent_locked := coalesce(v_wd.withdrawable_gems, 0);
  v_agent_carry := GREATEST(v_agent_total_base - v_agent_locked, 0);

  IF v_agent_locked > 0 THEN
    UPDATE wallets
    SET gems = GREATEST(coalesce(gems,0) - LEAST(v_agent_member_gems, v_agent_locked), 0),
        gems_on_hold = coalesce(gems_on_hold,0) + v_agent_locked, updated_at = now()
    WHERE user_id = p_agency_user_id;
    UPDATE agency_memberships
    SET carried_over_gems = v_agent_carry, gems_at_join = 0
    WHERE user_id = p_agency_user_id AND agency_id = v_agency_id AND left_at IS NULL;
    v_snapshot := v_snapshot || jsonb_build_object(
      'user_id', p_agency_user_id, 'role', 'agent',
      'member_gems', v_agent_member_gems, 'commission_gems', v_agent_commission,
      'withdrawable_gems', v_agent_locked, 'carried_over', v_agent_carry);
  END IF;

  v_total_locked := v_members_locked + v_agent_locked;
  IF v_total_locked <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_gems_to_collect');
  END IF;

  INSERT INTO agency_withdrawal_cycles (
    agency_user_id, cycle_month, locked_gems, locked_usd,
    agent_earned_gems, agent_earned_usd, members_gems,
    opened_by, opened_at, note, status, deadline
  )
  VALUES (
    p_agency_user_id, v_cycle_month, v_total_locked, v_total_locked * 0.0005,
    v_agent_locked, v_agent_locked * 0.0005, v_members_locked,
    auth.uid(), now(), p_note, 'open', p_deadline
  )
  RETURNING id INTO v_cycle_id;

  INSERT INTO agency_earnings_snapshots (agency_user_id, cycle_month, snapshot_json, created_at, created_by)
  VALUES (p_agency_user_id, v_cycle_month,
    jsonb_build_object('by_user', v_snapshot, 'agent_locked', v_agent_locked,
      'members_locked', v_members_locked, 'agent_commission', v_agent_commission),
    now(), auth.uid());

  RETURN jsonb_build_object(
    'success', true, 'cycle_id', v_cycle_id,
    'locked_total_gems', v_total_locked,
    'agent_locked', v_agent_locked,
    'members_locked', v_members_locked
  );
END;
$function$
;
REVOKE ALL ON FUNCTION public.admin_open_withdrawal_cycle(uuid,uuid,date,text),public.agent_open_withdrawal_cycle(date,text),public.open_agency_cycle_for(uuid,date,text),public.open_agency_cycle_for(uuid,date,text,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_open_withdrawal_cycle(uuid,uuid,date,text),public.agent_open_withdrawal_cycle(date,text),public.open_agency_cycle_for(uuid,date,text),public.open_agency_cycle_for(uuid,date,text,timestamptz) TO authenticated;
COMMIT;
