-- Align approved Batch 3 cinematic gift durations (#4, #94, #119) to 12000ms
-- so the full 2.5s fade-out plays cleanly.

UPDATE public.gift_catalog
SET animation_duration_ms = 12000
WHERE id IN (4, 94, 119);

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261225020000', 'batch3_cinematic_gift_durations')
ON CONFLICT (version) DO NOTHING;
