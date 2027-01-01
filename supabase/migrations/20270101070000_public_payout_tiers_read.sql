-- Allow anonymous (logged-out) visitors to read active agency payout tiers
-- so public partner presentations (/presentations/*) display live payout tables.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'agency_payout_tiers'
      AND policyname = 'Anon can view active payout tiers'
  ) THEN
    CREATE POLICY "Anon can view active payout tiers"
      ON public.agency_payout_tiers
      FOR SELECT
      TO anon
      USING (is_active = true);
  END IF;
END $$;
