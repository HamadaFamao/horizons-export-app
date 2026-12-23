-- FAMO-000042: Real VIP XP Bonus (max 50% cap) & catalog specification alignment

-- 1) Add xp_bonus_pct column on public.vip_plan_catalog with strict 0..50 cap
ALTER TABLE public.vip_plan_catalog
  ADD COLUMN IF NOT EXISTS xp_bonus_pct integer NOT NULL DEFAULT 0;

ALTER TABLE public.vip_plan_catalog
  DROP CONSTRAINT IF EXISTS vip_plan_catalog_xp_bonus_pct_check;

ALTER TABLE public.vip_plan_catalog
  ADD CONSTRAINT vip_plan_catalog_xp_bonus_pct_check
  CHECK (xp_bonus_pct >= 0 AND xp_bonus_pct <= 50);

-- 2) Set approved tier XP bonuses (Spark +10%, Silver +15%, Gold +25%, Platinum +35%, Diamond Elite +50%)
UPDATE public.vip_plan_catalog
SET
  xp_bonus_pct = CASE
    WHEN tier_number >= 5 THEN 50
    WHEN tier_number = 4 THEN 35
    WHEN tier_number = 3 THEN 25
    WHEN tier_number = 2 THEN 15
    WHEN tier_number = 1 THEN 10
    ELSE 0
  END,
  updated_at = now();

-- 3) Helper RPC for frontend/SQL reuse
CREATE OR REPLACE FUNCTION public.vip_xp_bonus_pct(p_vip_tier integer)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN COALESCE(p_vip_tier, 0) >= 5 THEN 50
    WHEN p_vip_tier = 4 THEN 35
    WHEN p_vip_tier = 3 THEN 25
    WHEN p_vip_tier = 2 THEN 15
    WHEN p_vip_tier = 1 THEN 10
    ELSE 0
  END;
$function$;

GRANT EXECUTE ON FUNCTION public.vip_xp_bonus_pct(integer) TO anon, authenticated;

-- 4) Apply real VIP XP bonus automatically whenever wallet XP increases
CREATE OR REPLACE FUNCTION famo_private.sync_wallet_level_from_xp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_new_xp bigint := GREATEST(COALESCE(NEW.xp, 0)::bigint, 0);
  v_old_xp bigint := 0;
  v_delta bigint := 0;
  v_vip_tier integer := 0;
  v_bonus_pct integer := 0;
  v_bonus_xp bigint := 0;
BEGIN
  IF TG_OP = 'UPDATE' AND COALESCE(current_setting('famo.skip_vip_xp_bonus', true), '') <> 'true' THEN
    v_old_xp := GREATEST(COALESCE(OLD.xp, 0)::bigint, 0);
    v_delta := v_new_xp - v_old_xp;

    IF v_delta > 0 AND NEW.user_id IS NOT NULL THEN
      SELECT p.vip_number
      INTO v_vip_tier
      FROM public.profiles p
      WHERE p.id = NEW.user_id
        AND COALESCE(p.is_vip, false) = true
        AND p.vip_until IS NOT NULL
        AND p.vip_until > now()
        AND COALESCE(p.vip_number, 0) > 0;

      IF COALESCE(v_vip_tier, 0) > 0 THEN
        SELECT MAX(c.xp_bonus_pct)
        INTO v_bonus_pct
        FROM public.vip_plan_catalog c
        WHERE c.tier_number = LEAST(v_vip_tier, 5)
          AND COALESCE(c.is_active, true) = true;

        IF v_bonus_pct IS NULL THEN
          v_bonus_pct := public.vip_xp_bonus_pct(v_vip_tier);
        END IF;

        v_bonus_pct := LEAST(GREATEST(COALESCE(v_bonus_pct, 0), 0), 50);

        IF v_bonus_pct > 0 THEN
          v_bonus_xp := ROUND((v_delta::numeric * v_bonus_pct::numeric) / 100.0)::bigint;
          IF v_bonus_xp = 0 AND v_delta >= 2 THEN
            v_bonus_xp := 1;
          END IF;
          v_new_xp := LEAST(2147483647::bigint, v_new_xp + v_bonus_xp);
        END IF;
      END IF;
    END IF;
  END IF;

  NEW.xp := LEAST(2147483647::bigint, v_new_xp)::integer;
  NEW.level := public.calculate_level_from_xp(NEW.xp);
  RETURN NEW;
END;
$function$;
