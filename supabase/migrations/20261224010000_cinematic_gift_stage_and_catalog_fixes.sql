-- FAMO-000040: Fix Nile Crocodile (#142) display tier & missing Arabic names (#80, #81)

UPDATE public.gift_catalog
SET
  display_size = 'fullscreen',
  effect_level = 'global',
  animation_type = 'fullscreen',
  show_in_global_ticker = true,
  animation_duration_ms = 12000
WHERE id = 142 AND code = 'FAMO_NILE_CROCODILE';

UPDATE public.gift_catalog
SET name_ar = 'الوحش الأحمر'
WHERE id = 80 AND (name_ar IS NULL OR btrim(name_ar) = '');

UPDATE public.gift_catalog
SET name_ar = 'احتفال ملكي'
WHERE id = 81 AND (name_ar IS NULL OR btrim(name_ar) = '');
