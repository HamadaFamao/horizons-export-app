-- Align Batch 2 cinematic gift durations to 12000ms so the full 2.5s fade-out plays cleanly.

UPDATE public.gift_catalog
SET animation_duration_ms = 12000
WHERE id IN (120, 121, 122, 123);

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261225010000', 'batch2_cinematic_gift_durations')
ON CONFLICT (version) DO NOTHING;
