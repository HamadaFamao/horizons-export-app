-- Rename gift #5 from "Royal Golden Lion" / "الأسد الذهبي الملكي" to "Golden Lion" / "الأسد الذهبي"
-- and align flagship cinematic gift durations to 12000ms so the full 2.5s fade-out plays cleanly.

UPDATE public.gift_catalog
SET
  name_ar = 'الأسد الذهبي',
  name_en = 'Golden Lion',
  metadata = (COALESCE(metadata, '{}'::jsonb) - 'theme' - 'visual_style')
    || jsonb_build_object(
      'theme', 'wildlife cinema',
      'visual_style', 'photorealistic cinema'
    )
WHERE id = 5;

UPDATE public.gift_catalog
SET animation_duration_ms = 12000
WHERE id IN (5, 95, 124, 125, 142);

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261224024500', 'rename_golden_lion_and_flagship_durations')
ON CONFLICT (version) DO NOTHING;
