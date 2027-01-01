-- =============================================================================
-- Migration: 20270101040000_enable_realtime_for_agency_requests.sql
-- Purpose:
--   1. Enable Supabase Realtime publication for `partner_onboarding_offers` and
--      `family_creation_requests` so HQ Admin outer sidebar/mobile badges update live.
--   2. Allow staff with `can_manage_agencies` permission to read
--      `family_creation_requests` so badge counts stay accurate for agency managers.
-- Language rule: Canonical English only.
-- =============================================================================

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'partner_onboarding_offers'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.partner_onboarding_offers;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'family_creation_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.family_creation_requests;
  END IF;
END $$;

DROP POLICY IF EXISTS family_requests_select_own_or_admin ON public.family_creation_requests;
CREATE POLICY family_requests_select_own_or_admin
  ON public.family_creation_requests
  FOR SELECT
  TO authenticated
  USING (
    requester_user_id = auth.uid()
    OR COALESCE(public.is_admin(auth.uid()), false)
    OR public.has_staff_permission(auth.uid(), 'can_manage_agencies')
  );

COMMIT;
