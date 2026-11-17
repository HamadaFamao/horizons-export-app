-- Phase 8: Upgrade all active static gifts (SVG/PNG/CSS) to 60fps Bodymovin Lottie JSON
-- and assign tasteful Web Audio SFX presets where sound_key is NULL.
-- Leaves bag-only slot_* gifts, AR live-face gifts, and existing .gif/.mp4/.mp3 gifts untouched.

BEGIN;

WITH lottie_pack (code, slug, duration_ms, sound_preset) AS (
  VALUES
    -- Small gifts (<100 coins)
    ('ROSE',                    'rose',                   3000, 'chime_soft'),
    ('FAMO_ESPRESSO',           'famo-espresso',          3000, 'chime_soft'),
    ('FAMO_VELVET_TULIP',       'famo-velvet-tulip',      3000, 'chime_soft'),
    ('FAMO_SPARKLE_HEART',      'famo-sparkle-heart',     3000, 'chime_soft'),
    ('FAMO_GOLD_BUTTERFLY',     'famo-gold-butterfly',    3000, 'chime_soft'),
    ('FAMO_SWISS_CHOC',         'famo-swiss-choc',        3000, 'chime_soft'),
    ('FAMO_STAR_WAND',          'famo-star-wand',         3000, 'chime_soft'),
    ('FAMO_OUD_PERFUME',        'famo-oud-perfume',       3000, 'chime_soft'),
    ('FAMO_LOVE_LETTER',        'famo-love-letter',       3000, 'chime_soft'),
    ('FAMO_CRYSTAL_FEATHER',    'famo-crystal-feather',   3000, 'chime_soft'),
    ('FAMO_MOON_LANTERN',       'famo-moon-lantern',      3000, 'chime_soft'),

    -- Medium gifts (100-999 coins)
    ('VIP_VELVET_BOUQUET',      'vip-velvet-bouquet',     3500, 'sparkle_magic'),
    ('FAMO_ROYAL_BOUQUET',      'famo-royal-bouquet',     3500, 'sparkle_magic'),
    ('FAMO_NEON_HEADPHONES',    'famo-neon-headphones',   3500, 'chime_mid'),
    ('FAMO_LUCKY_CHEST',        'famo-lucky-chest',       3500, 'sparkle_magic'),
    ('FAMO_MUSIC_BOX',          'famo-music-box',         3500, 'chime_mid'),
    ('FAMO_SHOOTING_STAR',      'famo-shooting-star',     3500, 'sparkle_magic'),
    ('FAMO_GOLDEN_MIC',         'famo-golden-mic',        3800, 'chime_high'),
    ('FAMO_SAPPHIRE_NECKLACE',  'famo-sapphire-necklace', 3800, 'chime_high'),
    ('FAMO_FIREWORKS_SYMPH',    'famo-fireworks-symph',   4000, 'chime_high'),
    ('FAMO_LUCKY_LAMP',         'famo-lucky-lamp',        4000, 'chime_high'),
    ('FAMO_PLATINUM_RING',      'famo-platinum-ring',     4000, 'chime_high'),

    -- Grand / VIP fallback Lottie animations (>=1000 coins) until Veo 3.1 MP4 videos are uploaded
    ('تورته',                   'royal-cake',             4500, 'fanfare'),
    ('غزال',                    'golden-gazelle',         4500, 'royal_horn'),
    ('VIP_GOLDEN_CROWN',        'vip-golden-crown',       4500, 'royal_horn'),
    ('VIP_EMERALD_YACHT',       'vip-emerald-yacht',      4500, 'royal_horn'),
    ('VIP_CELESTIAL_PALACE',    'vip-celestial-palace',   4500, 'fanfare'),
    ('FAMO_GOLD_BUGATTI',       'famo-gold-bugatti',      4500, 'royal_horn'),
    ('FAMO_GOLDEN_PHOENIX',     'famo-golden-phoenix',    4500, 'fanfare'),
    ('FAMO_CYBER_DRAGON',       'famo-cyber-dragon',      4500, 'royal_horn'),
    ('FAMO_EMPEROR_JET',        'famo-emperor-jet',       4500, 'royal_horn'),
    ('FAMO_DIAMOND_PEGASUS',    'famo-diamond-pegasus',   4500, 'fanfare'),
    ('FAMO_SUPER_YACHT',        'famo-super-yacht',       4500, 'royal_horn'),
    ('FAMO_GALAXY_METEOR',      'famo-galaxy-meteor',     4500, 'fanfare'),
    ('FAMO_ROYAL_PALACE',       'famo-royal-palace',      4500, 'royal_horn'),
    ('FAMO_IMPERIAL_THRONE',    'famo-imperial-throne',   4500, 'fanfare'),
    ('FAMO_UNIVERSE_GALAXY',    'famo-universe-galaxy',   4500, 'fanfare')
)
UPDATE public.gift_catalog AS g
SET
  icon_url = CASE
    WHEN NULLIF(BTRIM(g.icon_url), '') IS NOT NULL
      AND BTRIM(g.icon_url) !~ '^(🎁|👑|💎|🏆|🍀|🌹|🎂|🦌)$'
      THEN g.icon_url
    WHEN g.animation_asset_url ~* '\.(svg|png)([?#]|$)'
      THEN g.animation_asset_url
    WHEN g.code = 'تورته'
      THEN 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/Gifts/icons/1788700767321_8mtil8rgpvx.png'
    WHEN g.code = 'غزال'
      THEN '/gifts/vip-gazelle.svg'
    WHEN g.code = 'VIP_VELVET_BOUQUET'
      THEN '/gifts/vip-bouquet.svg'
    WHEN g.code = 'VIP_GOLDEN_CROWN'
      THEN '/gifts/vip-crown.svg'
    WHEN g.code = 'VIP_EMERALD_YACHT'
      THEN '/gifts/vip-yacht.svg'
    WHEN g.code = 'VIP_CELESTIAL_PALACE'
      THEN '/gifts/vip-palace.svg'
    ELSE g.icon_url
  END,
  animation_asset_url   = '/gifts/lottie/' || lp.slug || '.json',
  animation_asset_type  = 'application/json',
  animation_duration_ms = lp.duration_ms,
  sound_key             = COALESCE(NULLIF(BTRIM(g.sound_key), ''), lp.sound_preset)
FROM lottie_pack AS lp
WHERE g.code = lp.code
  AND g.is_active = true
  AND COALESCE((g.metadata->'live_ar'->>'enabled')::boolean, false) = false
  AND g.bag_only = false
  AND (
    NULLIF(BTRIM(g.animation_asset_url), '') IS NULL
    OR g.animation_asset_url ~* '\.(svg|png)([?#]|$)'
  );

COMMIT;
