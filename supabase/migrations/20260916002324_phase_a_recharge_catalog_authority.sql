-- Trusted settlement prices must not come from an anonymously editable catalog.
-- Preserve every package, price, tier and formula; this only changes authority.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.recharge_packages ENABLE ROW LEVEL SECURITY;
CREATE POLICY phase_a_recharge_packages_read ON public.recharge_packages
 FOR SELECT TO anon,authenticated USING(true);
CREATE POLICY phase_a_recharge_packages_admin ON public.recharge_packages
 FOR ALL TO authenticated USING(coalesce(public.is_admin(auth.uid()),false))
 WITH CHECK(coalesce(public.is_admin(auth.uid()),false));
-- Keep the existing public catalog / authorized Admin editor contract.
GRANT SELECT ON public.recharge_packages TO anon,authenticated;
GRANT INSERT,UPDATE,DELETE ON public.recharge_packages TO authenticated;
DO $sequence$ DECLARE s text:=pg_get_serial_sequence('public.recharge_packages','id');BEGIN
 IF s IS NOT NULL THEN EXECUTE format('GRANT USAGE ON SEQUENCE %s TO authenticated',s);END IF;
END $sequence$;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.recharge_packages FROM PUBLIC,anon;
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.recharge_packages FROM authenticated;
-- Tier writes already have no API RLS policy. Remove table-level destructive
-- privileges too: TRUNCATE does not consult row policies. Trusted SQL stays intact.
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.recharge_agent_discount_tiers FROM PUBLIC,anon,authenticated;
DO $acl$ DECLARE c record;BEGIN
 FOR c IN SELECT table_name,column_name FROM information_schema.columns
 WHERE table_schema='public' AND table_name IN('recharge_packages','recharge_agent_discount_tiers') LOOP
  EXECUTE format('REVOKE INSERT (%I), UPDATE (%I), REFERENCES (%I) ON public.%I FROM PUBLIC,anon',c.column_name,c.column_name,c.column_name,c.table_name);
  IF c.table_name='recharge_agent_discount_tiers' THEN
   EXECUTE format('REVOKE INSERT (%I), UPDATE (%I), REFERENCES (%I) ON public.%I FROM authenticated',c.column_name,c.column_name,c.column_name,c.table_name);
  ELSE
   EXECUTE format('REVOKE REFERENCES (%I) ON public.%I FROM authenticated',c.column_name,c.table_name);
  END IF;
 END LOOP;
END $acl$;
COMMIT;
