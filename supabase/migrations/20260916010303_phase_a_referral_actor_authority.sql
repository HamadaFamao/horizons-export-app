-- Bind the existing self-registration flow to its authenticated caller.
-- Preserve the existing 5% Recharge referral rate, duration and duplicate policy.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.register_agency_referral(p_referred_user_id uuid,p_referral_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_agent_user_id uuid;
BEGIN
 IF auth.uid() IS NULL OR p_referred_user_id IS DISTINCT FROM auth.uid() THEN
  RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
 END IF;
 SELECT id INTO v_agent_user_id FROM public.profiles
 WHERE referral_code=p_referral_code AND id<>p_referred_user_id;
 IF v_agent_user_id IS NULL THEN
  RETURN jsonb_build_object('success',false,'error','invalid_referral_code');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.agencies WHERE owner_user_id=v_agent_user_id AND is_active=true) THEN
  RETURN jsonb_build_object('success',false,'error','not_an_agent');
 END IF;
 INSERT INTO public.agency_referrals(agent_user_id,referred_user_id,referral_code,commission_rate,expires_at)
 VALUES(v_agent_user_id,p_referred_user_id,p_referral_code,5.00,now()+interval '3 months')
 ON CONFLICT(agent_user_id,referred_user_id) DO NOTHING;
 RETURN jsonb_build_object('success',true,'agent_user_id',v_agent_user_id);
END $fn$;
REVOKE ALL ON FUNCTION public.register_agency_referral(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.register_agency_referral(uuid,text) TO authenticated;
COMMIT;
