BEGIN;
SET LOCAL lock_timeout = '5s';

-- No existing entitlement or subscription rows are rewritten.
CREATE OR REPLACE FUNCTION public.guard_profile_vip_authority()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  IF (TG_OP = 'INSERT' AND (coalesce(NEW.is_vip,false) OR NEW.vip_number IS NOT NULL
      OR NEW.vip_until IS NOT NULL OR coalesce(NEW.plan,'free') <> 'free'))
    OR (TG_OP = 'UPDATE' AND (NEW.is_vip IS DISTINCT FROM OLD.is_vip
      OR NEW.vip_number IS DISTINCT FROM OLD.vip_number OR NEW.vip_until IS DISTINCT FROM OLD.vip_until
      OR NEW.plan IS DISTINCT FROM OLD.plan)) THEN
    IF auth.role() = 'service_role' OR (auth.uid() IS NULL AND current_setting('role',true) IN ('none','postgres','supabase_admin')) THEN
      RETURN NEW;
    END IF;
    IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN
      RAISE EXCEPTION 'vip_activation_requires_authorized_admin' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
CREATE TRIGGER guard_profile_vip_authority
BEFORE INSERT OR UPDATE OF is_vip,vip_number,vip_until,plan ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_profile_vip_authority();
REVOKE ALL ON FUNCTION public.guard_profile_vip_authority() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.set_vip_status(p_user_id uuid,p_vip_number integer,p_duration interval)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND
     (auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false)) THEN
    RAISE EXCEPTION 'online_activation_unavailable' USING ERRCODE = '42501';
  END IF;
  IF p_vip_number IS NULL OR p_vip_number NOT BETWEEN 1 AND 4 OR p_duration IS NULL OR p_duration <= interval '0 seconds' THEN
    RAISE EXCEPTION 'invalid_vip_activation';
  END IF;
  UPDATE public.profiles SET is_vip=true,vip_number=p_vip_number,
    vip_until=greatest(now(),vip_until)+p_duration WHERE id=p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found'; END IF;
END;
$function$;
CREATE OR REPLACE FUNCTION public.activate_vip_plan(p_user_id uuid,p_tier integer,p_duration_days integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND
     (auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false)) THEN
    RAISE EXCEPTION 'online_activation_unavailable' USING ERRCODE = '42501';
  END IF;
  IF p_tier IS NULL OR p_tier NOT BETWEEN 1 AND 4 OR p_duration_days IS NULL OR p_duration_days <= 0 THEN
    RAISE EXCEPTION 'invalid_vip_activation';
  END IF;
  UPDATE public.profiles SET is_vip=true,vip_number=p_tier,
    vip_until=(CASE WHEN is_vip=true AND vip_until>now() THEN vip_until ELSE now() END)
      +make_interval(days=>p_duration_days) WHERE id=p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found'; END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public.set_vip_status(uuid,integer,interval),public.activate_vip_plan(uuid,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_vip_status(uuid,integer,interval),public.activate_vip_plan(uuid,integer,integer) TO authenticated,service_role;

-- Preserve self-read and historical rows, replace self-insert with authorized Admin writes.
DROP POLICY IF EXISTS "Users can insert own subscriptions" ON public.subscriptions;
CREATE POLICY phase_a_admin_subscription_write ON public.subscriptions FOR ALL TO authenticated
USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));
REVOKE TRUNCATE,TRIGGER,REFERENCES ON public.subscriptions FROM PUBLIC,anon,authenticated;
COMMIT;
