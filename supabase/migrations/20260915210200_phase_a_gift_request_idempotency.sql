-- One operation ID per user intent; existing gift formulas/trigger effects are unchanged.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE famo_private.gift_requests (
 actor_id uuid NOT NULL,request_id uuid NOT NULL,operation text NOT NULL,payload jsonb NOT NULL,
 result jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(actor_id,request_id)
);
ALTER TABLE famo_private.gift_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON famo_private.gift_requests FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.send_gift_request(p_request_id uuid,p_operation text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_actor uuid:=auth.uid();v_previous famo_private.gift_requests%rowtype;v_result jsonb;
 v_receiver uuid;v_wallet_count integer;
BEGIN
 IF v_actor IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 IF p_request_id IS NULL OR p_operation IS NULL OR p_operation NOT IN ('chat','profile','post','room','bag','legacy','legacy_id') OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid_gift_request';END IF;
 IF p_payload ? 'p_sender_id' AND (p_payload->>'p_sender_id')::uuid IS DISTINCT FROM v_actor
  OR p_payload ? 'p_sender' AND (p_payload->>'p_sender')::uuid IS DISTINCT FROM v_actor
  OR p_payload ? 'p_user_id' AND (p_payload->>'p_user_id')::uuid IS DISTINCT FROM v_actor THEN
  RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
 END IF;
 -- This durable actor lock serializes same-key retries before any financial work.
 PERFORM 1 FROM public.profiles WHERE id=v_actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found';END IF;
 SELECT * INTO v_previous FROM famo_private.gift_requests WHERE actor_id=v_actor AND request_id=p_request_id;
 IF FOUND THEN
  IF v_previous.operation<>p_operation OR v_previous.payload<>p_payload THEN RAISE EXCEPTION 'gift_request_conflict';END IF;
  RETURN jsonb_build_object('result',v_previous.result,'replayed',true);
 END IF;
 IF p_operation='post' THEN
  SELECT user_id INTO v_receiver FROM public.posts WHERE id=(p_payload->>'p_post_id')::bigint;
 ELSE v_receiver:=coalesce(p_payload->>'p_recipient_id',p_payload->>'p_receiver_id',p_payload->>'p_receiver')::uuid;
 END IF;
 IF v_receiver IS NULL OR v_receiver=v_actor THEN RAISE EXCEPTION 'invalid_gift_recipient';END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=v_receiver) THEN RAISE EXCEPTION 'gift_recipient_unavailable';END IF;
 -- Avoid cross-gift A->B / B->A wallet lock inversions; existing guards still check access.
 PERFORM 1 FROM public.wallets WHERE user_id IN (v_actor,v_receiver) ORDER BY user_id FOR UPDATE;
 GET DIAGNOSTICS v_wallet_count=ROW_COUNT;
 IF v_wallet_count<>2 THEN RAISE EXCEPTION 'gift_wallet_missing';END IF;
 CASE p_operation
 WHEN 'chat' THEN v_result:=public.send_gift_secure((p_payload->>'p_gift_id')::bigint,v_receiver,v_actor);
 WHEN 'profile' THEN v_result:=public.send_profile_gift(v_receiver,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message');
 WHEN 'post' THEN v_result:=public.send_post_gift((p_payload->>'p_post_id')::bigint,(p_payload->>'p_gift_id')::bigint);
 WHEN 'room' THEN v_result:=public.frontend_send_live_room_gift((p_payload->>'p_room_id')::uuid,v_receiver,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message',coalesce((p_payload->>'p_quantity')::integer,1));
 WHEN 'bag' THEN v_result:=public.use_bag_gift(v_actor,(p_payload->>'p_gift_id')::bigint,v_receiver,(p_payload->>'p_room_id')::uuid);
 WHEN 'legacy' THEN
  PERFORM public.send_gift(v_actor,v_receiver,p_payload->>'p_gift_type',(p_payload->>'p_coins_spent')::integer);
  v_result:=jsonb_build_object('success',true);
 WHEN 'legacy_id' THEN v_result:=public.send_gift(v_actor,v_receiver,(p_payload->>'p_gift_id')::bigint,p_payload->>'p_message');
 END CASE;
 IF v_result IS NULL OR v_result->>'success'='false' THEN RAISE EXCEPTION '%',coalesce(v_result->>'error','gift_delivery_failed');END IF;
 INSERT INTO famo_private.gift_requests(actor_id,request_id,operation,payload,result) VALUES(v_actor,p_request_id,p_operation,p_payload,v_result);
 RETURN jsonb_build_object('result',v_result,'replayed',false);
END $fn$;
REVOKE ALL ON FUNCTION public.send_gift_request(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.send_gift_request(uuid,text,jsonb) TO authenticated;
-- Trusted nested SQL calls keep the existing engine. Clients use the retry-safe entry only.
REVOKE ALL ON FUNCTION public.send_gift_secure(bigint,uuid,uuid),public.send_profile_gift(uuid,bigint,text),public.send_post_gift(bigint,bigint),public.send_live_room_gift(uuid,uuid,bigint,text),public.use_bag_gift(uuid,bigint,uuid,uuid),public.send_gift(uuid,uuid,text,integer),public.send_gift(uuid,uuid,bigint,text),public.frontend_send_live_room_gift(uuid,uuid,bigint,text),public.frontend_send_live_room_gift(uuid,uuid,bigint,text,integer) FROM PUBLIC,anon,authenticated;
COMMIT;
