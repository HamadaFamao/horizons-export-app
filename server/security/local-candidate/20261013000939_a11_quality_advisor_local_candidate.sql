-- LOCAL CANDIDATE ONLY. Apply using install-a11-advisor.mjs with predecessor guards.
-- Preserves Staff predicate, profile allocation sequence, function bodies, and reward semantics.
ALTER FUNCTION public.auto_generate_agent_code_on_update() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.block_referred_by_changes() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.give_referral_rewards() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.profiles_tsv_update() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.set_referral_code() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.is_staff_member() SET search_path = pg_catalog, public, pg_temp;
ALTER TABLE public.counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.counters FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.next_profile_id() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE VIEW public.v_staff_users WITH (security_barrier=true) AS
 SELECT p.id,
    p.name,
    p.avatar_url,
    p.staff_role,
    p.profile_id,
    COALESCE(sup.can_manage_agencies, rp.can_manage_agencies, false) AS can_manage_agencies,
    COALESCE(sup.can_manage_withdrawals, rp.can_manage_withdrawals, false) AS can_manage_withdrawals,
    COALESCE(sup.can_manage_rooms, rp.can_manage_rooms, false) AS can_manage_rooms,
    COALESCE(sup.can_manage_users, rp.can_manage_users, false) AS can_manage_users,
    COALESCE(sup.can_manage_banners, rp.can_manage_banners, false) AS can_manage_banners,
    COALESCE(sup.can_send_notifications, rp.can_send_notifications, false) AS can_send_notifications,
    COALESCE(sup.can_manage_finance, rp.can_manage_finance, false) AS can_manage_finance,
    COALESCE(sup.can_manage_gifts, rp.can_manage_gifts, false) AS can_manage_gifts,
    COALESCE(sup.can_manage_rewards, rp.can_manage_rewards, false) AS can_manage_rewards,
    COALESCE(sup.can_manage_plans, rp.can_manage_plans, false) AS can_manage_plans,
    COALESCE(sup.can_manage_coins, rp.can_manage_coins, false) AS can_manage_coins,
    COALESCE(sup.can_manage_reports, rp.can_manage_reports, false) AS can_manage_reports,
    COALESCE(sup.can_manage_settings, rp.can_manage_settings, false) AS can_manage_settings,
    COALESCE(sup.can_manage_seed, rp.can_manage_seed, false) AS can_manage_seed,
    COALESCE(sup.can_manage_tools, rp.can_manage_tools, false) AS can_manage_tools,
    COALESCE(sup.can_manage_staff, rp.can_manage_staff, false) AS can_manage_staff,
    sup.user_id IS NOT NULL AS has_individual_permissions
   FROM profiles p
     LEFT JOIN admin_role_permissions rp ON rp.role = p.staff_role
     LEFT JOIN staff_user_permissions sup ON sup.user_id = p.id
  WHERE p.staff_role IS NOT NULL AND auth.uid() IS NOT NULL AND (p.id = auth.uid() OR public.is_staff_member());
REVOKE ALL ON public.v_staff_users FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_staff_users TO authenticated;
