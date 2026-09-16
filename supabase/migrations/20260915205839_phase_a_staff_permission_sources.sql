-- UI reads permissions; legitimate changes already use Admin-authorized RPCs.
BEGIN;
SET LOCAL lock_timeout='5s';
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.staff_user_permissions,public.admin_role_permissions FROM PUBLIC,anon,authenticated;
DO $acl$ DECLARE r record;BEGIN
 FOR r IN SELECT table_schema,table_name,column_name FROM information_schema.columns
 WHERE table_schema='public' AND table_name IN ('staff_user_permissions','admin_role_permissions') LOOP
  EXECUTE format('REVOKE INSERT (%I), UPDATE (%I), REFERENCES (%I) ON %I.%I FROM PUBLIC,anon,authenticated',r.column_name,r.column_name,r.column_name,r.table_schema,r.table_name);
 END LOOP;
END $acl$;

CREATE OR REPLACE FUNCTION public.update_user_staff_role(p_profile_id bigint,p_staff_role text)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 -- Preserve the existing manager/isadmin rule, but NULL must never authorize.
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND (staff_role='manager' OR isadmin=true)) THEN
  RETURN json_build_object('success',false,'error','Not authorized');
 END IF;
 IF p_staff_role IS NOT NULL AND p_staff_role NOT IN ('none','','moderator','manager','admin') THEN
  RETURN json_build_object('success',false,'error','invalid_role');
 END IF;
 UPDATE public.profiles SET staff_role=CASE WHEN p_staff_role IN ('none','') THEN NULL ELSE p_staff_role END WHERE profile_id=p_profile_id;
 RETURN json_build_object('success',true);
END $fn$;
REVOKE ALL ON FUNCTION public.update_user_staff_role(bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.update_user_staff_role(bigint,text) TO authenticated;

-- No frontend or Edge caller invokes this initializer; trusted SQL routines keep access.
-- It returns the complete wallet row, so it must not be a public lookup by arbitrary UUID.
REVOKE ALL ON FUNCTION public.ensure_wallet(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_wallet(uuid) TO service_role;
COMMIT;
