-- Restore FAMO_UNIVERSE_GALAXY (Famo Sovereign Galaxy) reward_level back to 30
-- after AdminGiftsPage previously overwrote reward_level during media upload.

BEGIN;

UPDATE public.gift_catalog
SET reward_level = 30
WHERE code = 'FAMO_UNIVERSE_GALAXY'
  AND reward_level <> 30;

DO $$
DECLARE
  v_row public.gift_catalog%ROWTYPE;
  v_high_phase8_count integer;
BEGIN
  SELECT *
  INTO v_row
  FROM public.gift_catalog
  WHERE code = 'FAMO_UNIVERSE_GALAXY';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FAMO_UNIVERSE_GALAXY not found in public.gift_catalog';
  END IF;

  IF v_row.cost <> 30000 THEN
    RAISE EXCEPTION 'Unexpected cost for FAMO_UNIVERSE_GALAXY: %', v_row.cost;
  END IF;

  IF v_row.gems_awarded <> 30000 THEN
    RAISE EXCEPTION 'Unexpected gems_awarded for FAMO_UNIVERSE_GALAXY: %', v_row.gems_awarded;
  END IF;

  IF v_row.reward_level <> 30 THEN
    RAISE EXCEPTION 'Expected reward_level=30 for FAMO_UNIVERSE_GALAXY, got %', v_row.reward_level;
  END IF;

  IF NULLIF(btrim(COALESCE(v_row.icon_url, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Expected non-empty icon_url for FAMO_UNIVERSE_GALAXY';
  END IF;

  IF NULLIF(btrim(COALESCE(v_row.animation_asset_url, '')), '') IS NULL
     OR v_row.animation_asset_type IS DISTINCT FROM 'video/mp4' THEN
    RAISE EXCEPTION 'Expected intact video/mp4 animation_asset_url for FAMO_UNIVERSE_GALAXY';
  END IF;

  SELECT COUNT(*)
  INTO v_high_phase8_count
  FROM public.gift_catalog
  WHERE sort_order BETWEEN 201 AND 240
    AND reward_level > 30;

  IF v_high_phase8_count > 0 THEN
    RAISE EXCEPTION 'Found % Phase 8 gift rows with reward_level > 30', v_high_phase8_count;
  END IF;
END $$;

COMMIT;
