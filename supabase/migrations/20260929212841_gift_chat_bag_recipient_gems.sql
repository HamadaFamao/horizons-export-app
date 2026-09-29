-- Local candidate only. NO BLIND db push; Cloud application requires separate approval.
-- Explicit recipient credit in Chat/Bag only. No historical compensation or trigger changes.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $guard$
BEGIN
  IF encode(sha256(convert_to(replace(pg_get_functiondef('public.send_gift_secure(bigint,uuid,uuid)'::regprocedure), E'\r\n', E'\n'), 'UTF8')), 'hex') <> 'f96fce833060d17cde6bcfa2d34ac628be803fc61ebf9b6c12c7f2088584dfb1' THEN
    RAISE EXCEPTION 'gift_recipient_credit_predecessor_mismatch: public.send_gift_secure(bigint,uuid,uuid)';
  END IF;
  IF encode(sha256(convert_to(replace(pg_get_functiondef('public.use_bag_gift(uuid,bigint,uuid,uuid)'::regprocedure), E'\r\n', E'\n'), 'UTF8')), 'hex') <> '09c206494a989e5fc6e84968687f349132c03004b0275c63e32d4bd4c2933830' THEN
    RAISE EXCEPTION 'gift_recipient_credit_predecessor_mismatch: public.use_bag_gift(uuid,bigint,uuid,uuid)';
  END IF;
  IF encode(sha256(convert_to(replace(pg_get_functiondef('famo_private.assert_gift_ingress(uuid,uuid,bigint,uuid,boolean)'::regprocedure), E'\r\n', E'\n'), 'UTF8')), 'hex') <> '5007ab3d18c8962cf8dfed6d9844f5b791dd422ba5fc286eba1fae17fbd52955' THEN
    RAISE EXCEPTION 'gift_recipient_credit_predecessor_mismatch: famo_private.assert_gift_ingress(uuid,uuid,bigint,uuid,boolean)';
  END IF;
  IF encode(sha256(convert_to(replace(pg_get_functiondef('famo_private.legacy_gift_request(uuid,text,jsonb)'::regprocedure), E'\r\n', E'\n'), 'UTF8')), 'hex') <> 'e61434917bc9382e57c81f8498a83a1d54f63a449530ce5a92c7e20fecf8bb60' THEN
    RAISE EXCEPTION 'gift_recipient_credit_predecessor_mismatch: famo_private.legacy_gift_request(uuid,text,jsonb)';
  END IF;
  IF encode(sha256(convert_to(replace(pg_get_functiondef('public.ensure_wallet(uuid)'::regprocedure), E'\r\n', E'\n'), 'UTF8')), 'hex') <> 'ccc22f6a91625a9912cf92c0e9629eaec20a1be559f067d1b961be9056c30b72' THEN
    RAISE EXCEPTION 'gift_recipient_credit_predecessor_mismatch: public.ensure_wallet(uuid)';
  END IF;
END $guard$;

DO $patch$
DECLARE definition text;
BEGIN
  definition := pg_get_functiondef('public.send_gift_secure(bigint,uuid,uuid)'::regprocedure);
  EXECUTE replace(definition, $old$  -- 4) Insert sent_gifts (this will trigger recipient gems + agent commission)$old$, $new$  -- Recipient credit is part of this same transaction; receipt replay stays upstream.
  IF coalesce(v_gems_awarded, 0) > 0 THEN
    PERFORM public.ensure_wallet(p_recipient_id);
    UPDATE public.wallets
    SET gems = gems + v_gems_awarded, updated_at = now()
    WHERE user_id = p_recipient_id;
  END IF;

  -- 4) Insert sent_gifts (preserves Gift message and agency commission triggers)$new$);
END $patch$;

DO $patch$
DECLARE definition text;
BEGIN
  definition := pg_get_functiondef('public.use_bag_gift(uuid,bigint,uuid,uuid)'::regprocedure);
  EXECUTE replace(definition, $old$  -- سجل حدث الإرسال (زي هدية عادية)$old$, $new$  -- Bag changes acquisition/payment, not the recipient's catalog Gems value.
  IF coalesce(v_gift.gems_awarded, 0) > 0 THEN
    PERFORM public.ensure_wallet(p_receiver_id);
    UPDATE public.wallets
    SET gems = gems + v_gift.gems_awarded, updated_at = now()
    WHERE user_id = p_receiver_id;
  END IF;

  -- سجل حدث الإرسال (زي هدية عادية)$new$);
END $patch$;

COMMIT;
