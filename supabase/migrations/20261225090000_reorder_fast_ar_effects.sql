-- Reorder built-in DeepAR 3D effects so lightweight, fast-loading effects (< 700 KB) appear first

UPDATE public.studio_ar_effects AS e
SET sort_order = v.new_order,
    updated_at = now()
FROM (VALUES
  ('aviators_3d', 10),
  ('wayfarer_3d', 20),
  ('neon_horns_3d', 30),
  ('vendetta_mask_3d', 40),
  ('fire_aura_3d', 50),
  ('pixel_hearts_3d', 60),
  ('lion_3d', 70),
  ('koala_3d', 80),
  ('dalmatian_3d', 90),
  ('flower_crown_3d', 100),
  ('cartoon_exaggerator_3d', 110),
  ('humanoid_3d', 120),
  ('galaxy_scene_3d', 130),
  ('viking_helmet_3d', 140)
) AS v(slug, new_order)
WHERE e.slug = v.slug
  AND e.is_builtin = true;
