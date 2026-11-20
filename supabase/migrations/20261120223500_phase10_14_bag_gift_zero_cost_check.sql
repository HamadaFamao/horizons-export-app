-- Phase 10.14: Allow cost = 0 for Bag gifts (bag_only = true OR category = 'slot')
-- while strictly enforcing cost > 0 for all regular/paid gifts.
ALTER TABLE public.gift_catalog
  DROP CONSTRAINT IF EXISTS gift_catalog_cost_positive_chk;

ALTER TABLE public.gift_catalog
  ADD CONSTRAINT gift_catalog_cost_positive_chk
  CHECK (
    ((COALESCE(bag_only, false) = true OR category = 'slot') AND cost >= 0)
    OR (COALESCE(bag_only, false) = false AND COALESCE(category, 'general') <> 'slot' AND cost > 0)
  ) NOT VALID;
