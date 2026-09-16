-- Wallet cutover prerequisite: preserve current Room Lock packages and paid-plan reuse.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE famo_private.room_lock_requests (
  actor_id uuid NOT NULL, request_id uuid NOT NULL, room_id uuid NOT NULL,
  locked boolean NOT NULL, duration_hours integer NOT NULL, pin_digest text,
  coins_spent integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(actor_id,request_id)
);
ALTER TABLE famo_private.room_lock_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON famo_private.room_lock_requests FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.set_room_lock_secure(p_room_id uuid,p_locked boolean,p_duration_hours integer,p_pin text,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 v_actor uuid:=auth.uid(); v_room public.live_rooms%rowtype;
 v_old famo_private.room_lock_requests%rowtype; v_cost integer:=0; v_coins integer; v_expiry timestamptz;
BEGIN
 IF v_actor IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR p_locked IS NULL OR p_duration_hours IS NULL THEN RAISE EXCEPTION 'invalid_lock_request'; END IF;
 -- Serialize retries by actor, including the same key submitted for another room.
 PERFORM 1 FROM public.profiles WHERE id=v_actor FOR UPDATE;
 SELECT * INTO v_room FROM public.live_rooms WHERE id=p_room_id FOR UPDATE;
 IF NOT FOUND OR NOT coalesce(public.can_manage_live_room(p_room_id,v_actor),false) THEN RAISE EXCEPTION 'room_management_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_old FROM famo_private.room_lock_requests WHERE actor_id=v_actor AND request_id=p_request_id;
 IF FOUND THEN
  IF v_old.room_id IS DISTINCT FROM p_room_id OR v_old.locked IS DISTINCT FROM p_locked OR v_old.duration_hours IS DISTINCT FROM p_duration_hours OR v_old.pin_digest IS DISTINCT FROM md5(p_pin) THEN RAISE EXCEPTION 'request_conflict'; END IF;
  RETURN jsonb_build_object('success',true,'replayed',true,'coins_spent',v_old.coins_spent,'is_locked',v_room.is_locked,'lock_expires_at',v_room.lock_expires_at);
 END IF;
 v_expiry:=v_room.lock_expires_at;
 IF p_locked THEN
  IF p_pin IS NULL OR p_pin !~ '^[0-9]{4}$' THEN RAISE EXCEPTION 'invalid_lock_pin'; END IF;
  CASE p_duration_hours
   WHEN 0 THEN IF v_expiry IS NULL OR v_expiry<=clock_timestamp() THEN RAISE EXCEPTION 'active_lock_plan_required'; END IF;
   WHEN 24 THEN v_cost:=500;
   WHEN 168 THEN v_cost:=3000;
   WHEN 720 THEN v_cost:=10000;
   ELSE RAISE EXCEPTION 'invalid_lock_plan';
  END CASE;
  IF v_cost>0 THEN
   SELECT coins INTO v_coins FROM public.wallets WHERE user_id=v_actor FOR UPDATE;
   IF NOT FOUND OR coalesce(v_coins,0)<v_cost THEN RAISE EXCEPTION 'insufficient_coins'; END IF;
   UPDATE public.wallets SET coins=coins-v_cost,updated_at=now() WHERE user_id=v_actor;
   -- Preserve the existing renewal rule: duration starts now, not after prior expiry.
   v_expiry:=clock_timestamp()+make_interval(hours=>p_duration_hours);
  END IF;
 ELSE
  IF p_duration_hours<>0 OR p_pin IS NOT NULL THEN RAISE EXCEPTION 'invalid_unlock_request'; END IF;
 END IF;
 UPDATE public.live_rooms SET is_locked=p_locked,lock_expires_at=v_expiry,
  lock_pin=CASE WHEN p_locked THEN p_pin ELSE lock_pin END WHERE id=p_room_id;
 INSERT INTO famo_private.room_lock_requests(actor_id,request_id,room_id,locked,duration_hours,pin_digest,coins_spent)
 VALUES(v_actor,p_request_id,p_room_id,p_locked,p_duration_hours,md5(p_pin),v_cost);
 IF v_cost>0 THEN
  INSERT INTO public.wallet_events(user_id,event_type,coins_delta,description,meta)
  VALUES(v_actor,'room_lock_purchase',-v_cost,'Room lock package',jsonb_build_object('room_id',p_room_id,'request_id',p_request_id,'duration_hours',p_duration_hours));
 END IF;
 RETURN jsonb_build_object('success',true,'replayed',false,'coins_spent',v_cost,'is_locked',p_locked,'lock_expires_at',v_expiry);
END $fn$;
REVOKE ALL ON FUNCTION public.set_room_lock_secure(uuid,boolean,integer,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_room_lock_secure(uuid,boolean,integer,text,uuid) TO authenticated;

CREATE FUNCTION public.expire_room_lock(p_room_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE='42501'; END IF;
 UPDATE public.live_rooms SET is_locked=false,lock_pin=null,lock_expires_at=null
 WHERE id=p_room_id AND lock_expires_at IS NOT NULL AND lock_expires_at<=clock_timestamp();
 RETURN FOUND;
END $fn$;
REVOKE ALL ON FUNCTION public.expire_room_lock(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.expire_room_lock(uuid) TO authenticated;

-- Invoker trigger distinguishes direct API writes from authorized server operations.
-- A caller-controlled GUC is deliberately not used as an authorization bypass.
CREATE FUNCTION famo_private.guard_room_lock_purchase() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF current_user IN ('postgres','supabase_admin','service_role') THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
  IF coalesce(NEW.is_locked,false) OR NEW.lock_pin IS NOT NULL OR NEW.lock_expires_at IS NOT NULL THEN RAISE EXCEPTION 'use_authorized_room_lock' USING ERRCODE='42501'; END IF;
 ELSIF NEW.is_locked IS DISTINCT FROM OLD.is_locked OR NEW.lock_pin IS DISTINCT FROM OLD.lock_pin OR NEW.lock_expires_at IS DISTINCT FROM OLD.lock_expires_at THEN
  RAISE EXCEPTION 'use_authorized_room_lock' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION famo_private.guard_room_lock_purchase() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER phase_a_room_lock_guard BEFORE INSERT OR UPDATE OF is_locked,lock_pin,lock_expires_at ON public.live_rooms
FOR EACH ROW EXECUTE FUNCTION famo_private.guard_room_lock_purchase();
COMMIT;
