-- Lock ownership transfer/sale on approved creative Spaces and support linking
-- a designed Space directly inside Digital Store items + auto-posting to creator feed.

-- ---------------------------------------------------------------------------
-- 1. Cancel any stale pending transfers on already-approved creator pages &
--    automatically cancel pending transfers upon future creator approval
-- ---------------------------------------------------------------------------
UPDATE public.business_page_ownership_transfers t
SET status = 'cancelled',
    responded_at = now()
FROM public.business_pages bp
WHERE t.page_id = bp.id
  AND t.status = 'pending'
  AND COALESCE(bp.digital_seller_status, 'none') = 'approved';

CREATE OR REPLACE FUNCTION public.cancel_pending_transfers_on_creator_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.digital_seller_status = 'approved'
     AND COALESCE(OLD.digital_seller_status, 'none') IS DISTINCT FROM 'approved' THEN
    UPDATE public.business_page_ownership_transfers
    SET status = 'cancelled',
        responded_at = now()
    WHERE page_id = NEW.id
      AND status = 'pending';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cancel_transfers_on_creator_approval ON public.business_pages;
CREATE TRIGGER trg_cancel_transfers_on_creator_approval
AFTER UPDATE OF digital_seller_status ON public.business_pages
FOR EACH ROW
WHEN (NEW.digital_seller_status = 'approved')
EXECUTE FUNCTION public.cancel_pending_transfers_on_creator_approval();

-- ---------------------------------------------------------------------------
-- 2. Block creating ownership transfer invites on approved creator pages
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_business_page_transfer_invite(
  p_page_id uuid,
  p_to_user_id uuid,
  p_price_coins integer DEFAULT 0,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_recipient record;
  v_price integer := COALESCE(p_price_coins, 0);
  v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 300), '');
  v_sender_name text;
  v_transfer public.business_page_ownership_transfers%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF p_page_id IS NULL OR p_to_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_arguments');
  END IF;
  IF v_price < 0 OR v_price > 50000000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_price_coins');
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;
  IF v_page.owner_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_only');
  END IF;
  IF COALESCE(v_page.digital_seller_status, 'none') = 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'approved_creator_page_non_transferable');
  END IF;
  IF p_to_user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_transfer_to_self');
  END IF;

  SELECT id, profile_id, name, COALESCE(is_blocked, false) AS is_blocked
  INTO v_recipient
  FROM public.profiles
  WHERE id = p_to_user_id;

  IF NOT FOUND OR v_recipient.is_blocked THEN
    RETURN jsonb_build_object('success', false, 'error', 'recipient_not_found');
  END IF;

  UPDATE public.business_page_ownership_transfers
  SET status = 'expired', responded_at = now()
  WHERE page_id = p_page_id AND status = 'pending' AND expires_at <= now();

  IF EXISTS (
    SELECT 1 FROM public.business_page_ownership_transfers
    WHERE page_id = p_page_id AND status = 'pending'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'pending_transfer_already_exists');
  END IF;

  INSERT INTO public.business_page_ownership_transfers (
    page_id, from_user_id, to_user_id, price_coins, note
  )
  VALUES (
    p_page_id, v_uid, p_to_user_id, v_price, v_note
  )
  RETURNING * INTO v_transfer;

  SELECT COALESCE(NULLIF(btrim(name), ''), 'Owner') INTO v_sender_name
  FROM public.profiles WHERE id = v_uid;

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    p_to_user_id,
    'system_notice',
    'business_page_transfer',
    'Ownership Transfer Invite: ' || v_page.name,
    v_sender_name || ' invited you to take ownership of "' || v_page.name || '" for ' ||
      CASE WHEN v_price = 0 THEN '0 Coins (Free)' ELSE v_price::text || ' Famo Coins' END ||
      '. Open Your Space (/business) to review and accept or decline.'
  );

  RETURN jsonb_build_object('success', true, 'transfer', to_jsonb(v_transfer));
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Block accepting ownership transfers on approved creator pages
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_business_page_transfer_invite(
  p_transfer_id uuid,
  p_keep_previous_owner boolean DEFAULT false,
  p_mod_role text DEFAULT 'editor',
  p_can_publish boolean DEFAULT true,
  p_can_reply_messages boolean DEFAULT true,
  p_can_view_analytics boolean DEFAULT true,
  p_can_edit_page boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tr public.business_page_ownership_transfers%rowtype;
  v_page public.business_pages%rowtype;
  v_buyer_wallet public.wallets%rowtype;
  v_role text := lower(btrim(COALESCE(p_mod_role, 'editor')));
  v_buyer_name text;
  v_coins_after integer := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_role NOT IN ('admin', 'editor', 'moderator') THEN
    v_role := 'editor';
  END IF;

  SELECT * INTO v_tr
  FROM public.business_page_ownership_transfers
  WHERE id = p_transfer_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'transfer_not_found');
  END IF;
  IF v_tr.to_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF v_tr.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'transfer_not_pending');
  END IF;
  IF v_tr.expires_at <= now() THEN
    UPDATE public.business_page_ownership_transfers
    SET status = 'expired', responded_at = now()
    WHERE id = p_transfer_id;
    RETURN jsonb_build_object('success', false, 'error', 'transfer_expired');
  END IF;

  SELECT * INTO v_page
  FROM public.business_pages
  WHERE id = v_tr.page_id FOR UPDATE;

  IF NOT FOUND OR v_page.owner_user_id <> v_tr.from_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'page_owner_changed');
  END IF;

  IF COALESCE(v_page.digital_seller_status, 'none') = 'approved' THEN
    UPDATE public.business_page_ownership_transfers
    SET status = 'cancelled', responded_at = now()
    WHERE id = p_transfer_id;
    RETURN jsonb_build_object('success', false, 'error', 'approved_creator_page_non_transferable');
  END IF;

  IF v_tr.price_coins > 0 THEN
    INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_uid, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;
    INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_tr.from_user_id, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;

    -- Deterministic lock ordering prevents deadlocks
    IF v_uid < v_tr.from_user_id THEN
      SELECT * INTO v_buyer_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
      PERFORM 1 FROM public.wallets WHERE user_id = v_tr.from_user_id FOR UPDATE;
    ELSE
      PERFORM 1 FROM public.wallets WHERE user_id = v_tr.from_user_id FOR UPDATE;
      SELECT * INTO v_buyer_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    END IF;

    IF COALESCE(v_buyer_wallet.coins, 0) < v_tr.price_coins THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'insufficient_coins',
        'required_coins', v_tr.price_coins,
        'current_coins', COALESCE(v_buyer_wallet.coins, 0)
      );
    END IF;

    -- Buyer pays in Coins
    UPDATE public.wallets
    SET coins = coins - v_tr.price_coins, updated_at = now()
    WHERE user_id = v_uid;

    -- Previous owner / designer receives Gems 1:1 (0% platform fee, directly withdrawable)
    UPDATE public.wallets
    SET gems = COALESCE(gems, 0) + v_tr.price_coins, updated_at = now()
    WHERE user_id = v_tr.from_user_id;

    v_coins_after := COALESCE(v_buyer_wallet.coins, 0) - v_tr.price_coins;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES
      (
        v_uid,
        'space_transfer_paid',
        -v_tr.price_coins,
        0,
        'Paid ' || v_tr.price_coins::text || ' Coins for Space ownership: ' || v_page.name,
        jsonb_build_object('page_id', v_page.id, 'page_name', v_page.name, 'seller_id', v_tr.from_user_id, 'transfer_id', v_tr.id, 'platform_fee_coins', 0)
      ),
      (
        v_tr.from_user_id,
        'space_transfer_received_gems',
        0,
        v_tr.price_coins,
        'Received ' || v_tr.price_coins::text || ' Gems (1 Coin = 1 Gem, 0% fee) from Space transfer: ' || v_page.name,
        jsonb_build_object('page_id', v_page.id, 'page_name', v_page.name, 'buyer_id', v_uid, 'transfer_id', v_tr.id, 'platform_fee_coins', 0)
      );
  END IF;

  -- Transfer ownership
  UPDATE public.business_pages
  SET owner_user_id = v_uid, updated_at = now()
  WHERE id = v_page.id;

  -- Remove new owner from moderators if present
  DELETE FROM public.business_page_moderators
  WHERE page_id = v_page.id AND user_id = v_uid;

  -- Buyer chooses whether previous designer stays as moderator or exits team
  IF COALESCE(p_keep_previous_owner, false) THEN
    INSERT INTO public.business_page_moderators (
      page_id, user_id, role, can_publish, can_reply_messages, can_view_analytics, can_edit_page, added_by
    )
    VALUES (
      v_page.id,
      v_tr.from_user_id,
      v_role,
      CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_publish, true) END,
      CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_reply_messages, true) END,
      CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_view_analytics, true) END,
      CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_edit_page, true) END,
      v_uid
    )
    ON CONFLICT (page_id, user_id) DO UPDATE SET
      role = EXCLUDED.role,
      can_publish = EXCLUDED.can_publish,
      can_reply_messages = EXCLUDED.can_reply_messages,
      can_view_analytics = EXCLUDED.can_view_analytics,
      can_edit_page = EXCLUDED.can_edit_page,
      added_by = v_uid,
      updated_at = now();
  ELSE
    DELETE FROM public.business_page_moderators
    WHERE page_id = v_page.id AND user_id = v_tr.from_user_id;
  END IF;

  UPDATE public.business_page_ownership_transfers
  SET
    status = 'accepted',
    keep_previous_owner_as_mod = COALESCE(p_keep_previous_owner, false),
    previous_owner_role = CASE WHEN COALESCE(p_keep_previous_owner, false) THEN v_role ELSE NULL END,
    responded_at = now()
  WHERE id = p_transfer_id;

  SELECT COALESCE(NULLIF(btrim(name), ''), 'New Owner') INTO v_buyer_name
  FROM public.profiles WHERE id = v_uid;

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    v_tr.from_user_id,
    'system_notice',
    'business_page_transfer',
    'Ownership Transferred: ' || v_page.name,
    v_buyer_name || ' accepted ownership of "' || v_page.name || '"' ||
      CASE WHEN v_tr.price_coins > 0 THEN ' and ' || v_tr.price_coins::text || ' withdrawable Gems (1:1, 0% fee) were credited to your wallet.' ELSE '.' END
  );

  RETURN jsonb_build_object(
    'success', true,
    'page_id', v_page.id,
    'page_slug', v_page.slug,
    'coins_paid', v_tr.price_coins,
    'gems_credited', v_tr.price_coins,
    'coins_after', v_coins_after
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_business_page_transfer_invite(uuid, uuid, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_business_page_transfer_invite(uuid, boolean, text, boolean, boolean, boolean, boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Digital Store Showcase Space Link & Creator Feed Auto-Post
-- ---------------------------------------------------------------------------
ALTER TABLE public.business_page_digital_products
  ADD COLUMN IF NOT EXISTS showcase_business_page_id uuid NULL REFERENCES public.business_pages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS linked_post_id bigint NULL REFERENCES public.posts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_bp_digital_products_showcase_page
  ON public.business_page_digital_products (showcase_business_page_id)
  WHERE showcase_business_page_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.list_business_page_digital_products(p_page_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_can_manage boolean := false;
  v_tier jsonb;
  v_products jsonb;
BEGIN
  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  IF v_uid IS NOT NULL THEN
    v_can_manage := public.business_page_can_manage(p_page_id, v_uid, 'any');
  END IF;

  v_tier := public.compute_creator_tier_commission(COALESCE(v_page.digital_sales_coins_total, 0));

  SELECT COALESCE(jsonb_agg(item_row ORDER BY is_custom DESC, created_at DESC), '[]'::jsonb)
  INTO v_products
  FROM (
    SELECT
      (dp.visibility = 'custom_client') AS is_custom,
      dp.created_at,
      (
        to_jsonb(dp)
        - 'file_storage_path'
        - 'delivery_link'
      ) || jsonb_build_object(
        'is_purchased', (
          v_uid IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.business_page_digital_orders o
            WHERE o.product_id = dp.id
              AND o.buyer_user_id = v_uid
              AND o.status = 'completed'
          )
        ),
        'has_file', (NULLIF(btrim(COALESCE(dp.file_storage_path, '')), '') IS NOT NULL),
        'has_link', (NULLIF(btrim(COALESCE(dp.delivery_link, '')), '') IS NOT NULL),
        'file_storage_path', CASE
          WHEN v_can_manage
            OR dp.price_coins = 0
            OR (v_uid IS NOT NULL AND EXISTS (
              SELECT 1 FROM public.business_page_digital_orders o
              WHERE o.product_id = dp.id AND o.buyer_user_id = v_uid AND o.status = 'completed'
            ))
          THEN dp.file_storage_path
          ELSE NULL
        END,
        'delivery_link', CASE
          WHEN v_can_manage
            OR dp.price_coins = 0
            OR (v_uid IS NOT NULL AND EXISTS (
              SELECT 1 FROM public.business_page_digital_orders o
              WHERE o.product_id = dp.id AND o.buyer_user_id = v_uid AND o.status = 'completed'
            ))
          THEN dp.delivery_link
          ELSE NULL
        END,
        'target_buyer', CASE
          WHEN dp.target_buyer_user_id IS NULL THEN NULL
          ELSE (
            SELECT jsonb_build_object(
              'id', pr.id,
              'profile_id', pr.profile_id,
              'name', pr.name,
              'avatar_url', pr.avatar_url
            )
            FROM public.profiles pr
            WHERE pr.id = dp.target_buyer_user_id
          )
        END,
        'showcase_page', CASE
          WHEN dp.showcase_business_page_id IS NULL THEN NULL
          ELSE (
            SELECT jsonb_build_object(
              'id', sp.id,
              'slug', sp.slug,
              'name', sp.name,
              'category', sp.category,
              'tagline', sp.tagline,
              'logo_url', sp.logo_url,
              'cover_url', sp.cover_url,
              'city', sp.city,
              'country_code', sp.country_code,
              'is_verified', (COALESCE(sp.is_verified, false) AND (sp.verified_until IS NULL OR sp.verified_until > now())),
              'is_unlisted', COALESCE(sp.is_unlisted, false),
              'followers_count', COALESCE(sp.followers_count, 0),
              'access_token', CASE
                WHEN COALESCE(sp.is_unlisted, false) THEN sp.private_access_token
                ELSE NULL
              END
            )
            FROM public.business_pages sp
            WHERE sp.id = dp.showcase_business_page_id
              AND COALESCE(sp.is_active, true) = true
          )
        END
      ) AS item_row
    FROM public.business_page_digital_products dp
    WHERE dp.page_id = p_page_id
      AND (
        v_can_manage
        OR (
          dp.is_active = true
          AND (
            dp.visibility = 'public'
            OR (v_uid IS NOT NULL AND dp.target_buyer_user_id = v_uid)
          )
        )
      )
  ) q;

  RETURN jsonb_build_object(
    'success', true,
    'sales_coins_total', COALESCE(v_page.digital_sales_coins_total, 0),
    'tier', v_tier,
    'can_manage', v_can_manage,
    'products', v_products
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_business_page_digital_product(p_page_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_prod_id uuid := NULLIF(btrim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_title text := btrim(COALESCE(p_payload->>'title', ''));
  v_desc text := NULLIF(btrim(COALESCE(p_payload->>'description', '')), '');
  v_type text := lower(btrim(COALESCE(p_payload->>'product_type', 'design')));
  v_vis text := lower(btrim(COALESCE(p_payload->>'visibility', 'public')));
  v_target_buyer uuid := NULLIF(btrim(COALESCE(p_payload->>'target_buyer_user_id', '')), '')::uuid;
  v_price integer := GREATEST(0, LEAST(50000000, COALESCE((NULLIF(btrim(COALESCE(p_payload->>'price_coins', '')), ''))::integer, 0)));
  v_preview text := NULLIF(btrim(COALESCE(p_payload->>'preview_url', '')), '');
  v_preview_gallery jsonb := '[]'::jsonb;
  v_preview_video text := NULLIF(btrim(COALESCE(p_payload->>'preview_video_url', '')), '');
  v_highlights text[] := '{}'::text[];
  v_storage text := NULLIF(btrim(COALESCE(p_payload->>'file_storage_path', '')), '');
  v_fname text := NULLIF(btrim(COALESCE(p_payload->>'file_name', '')), '');
  v_fsize bigint := CASE
    WHEN NULLIF(btrim(COALESCE(p_payload->>'file_size_bytes', '')), '') IS NULL THEN NULL
    ELSE GREATEST(0, (p_payload->>'file_size_bytes')::bigint)
  END;
  v_link text := NULLIF(btrim(COALESCE(p_payload->>'delivery_link', '')), '');
  v_active boolean := COALESCE((p_payload->>'is_active')::boolean, true);
  v_showcase_page_id uuid := NULLIF(btrim(COALESCE(p_payload->>'showcase_business_page_id', '')), '')::uuid;
  v_publish_post boolean := COALESCE((p_payload->>'publish_to_page_posts')::boolean, false);
  v_showcase_page public.business_pages%rowtype;
  v_showcase_url text;
  v_post_caption text;
  v_post_id bigint := NULL;
  v_saved public.business_page_digital_products%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  IF NOT public.business_page_can_manage(p_page_id, v_uid, 'edit') THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF COALESCE(v_page.digital_seller_status, 'none') <> 'approved'
     AND NOT COALESCE(public.is_admin(v_uid), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'digital_seller_approval_required');
  END IF;

  IF char_length(v_title) < 2 OR char_length(v_title) > 120 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_product_title');
  END IF;

  IF v_type NOT IN ('video', 'photo', 'space_template', 'design', 'audio', 'ebook', 'other') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_product_type');
  END IF;

  IF v_vis NOT IN ('public', 'custom_client') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_visibility');
  END IF;

  IF v_vis = 'custom_client' THEN
    IF v_target_buyer IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_target_buyer) THEN
      RETURN jsonb_build_object('success', false, 'error', 'target_buyer_required');
    END IF;
    IF v_target_buyer = v_page.owner_user_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'cannot_target_page_owner');
    END IF;
  ELSE
    v_target_buyer := NULL;
  END IF;

  IF v_showcase_page_id IS NOT NULL THEN
    IF v_showcase_page_id = p_page_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'cannot_showcase_same_page');
    END IF;

    SELECT * INTO v_showcase_page
    FROM public.business_pages
    WHERE id = v_showcase_page_id
      AND COALESCE(is_active, true) = true;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'showcase_page_not_found');
    END IF;

    IF v_showcase_page.owner_user_id NOT IN (v_uid, v_page.owner_user_id)
       AND NOT public.business_page_can_manage(v_showcase_page_id, v_uid, 'edit')
       AND NOT COALESCE(public.is_admin(v_uid), false) THEN
      RETURN jsonb_build_object('success', false, 'error', 'showcase_page_not_owned');
    END IF;

    IF v_preview IS NULL THEN
      v_preview := COALESCE(NULLIF(btrim(v_showcase_page.cover_url), ''), NULLIF(btrim(v_showcase_page.logo_url), ''));
    END IF;
  END IF;

  IF p_payload ? 'preview_gallery' AND jsonb_typeof(p_payload->'preview_gallery') = 'array' THEN
    SELECT COALESCE(jsonb_agg(val), '[]'::jsonb)
    INTO v_preview_gallery
    FROM (
      SELECT val
      FROM jsonb_array_elements_text(p_payload->'preview_gallery') AS val
      WHERE char_length(btrim(val)) > 0
      LIMIT 4
    ) pg;
  END IF;

  IF p_payload ? 'included_highlights' AND jsonb_typeof(p_payload->'included_highlights') = 'array' THEN
    SELECT COALESCE(array_agg(left(btrim(val), 120)), '{}'::text[])
    INTO v_highlights
    FROM (
      SELECT val
      FROM jsonb_array_elements_text(p_payload->'included_highlights') AS val
      WHERE char_length(btrim(val)) > 0
      LIMIT 8
    ) hl;
  END IF;

  IF v_prod_id IS NOT NULL THEN
    UPDATE public.business_page_digital_products SET
      title = v_title,
      description = v_desc,
      product_type = v_type,
      visibility = v_vis,
      target_buyer_user_id = v_target_buyer,
      price_coins = v_price,
      preview_url = COALESCE(v_preview, preview_url),
      preview_gallery = CASE WHEN p_payload ? 'preview_gallery' THEN v_preview_gallery ELSE preview_gallery END,
      preview_video_url = CASE WHEN p_payload ? 'preview_video_url' THEN v_preview_video ELSE preview_video_url END,
      included_highlights = CASE WHEN p_payload ? 'included_highlights' THEN v_highlights ELSE included_highlights END,
      file_storage_path = COALESCE(v_storage, file_storage_path),
      file_name = COALESCE(v_fname, file_name),
      file_size_bytes = COALESCE(v_fsize, file_size_bytes),
      delivery_link = v_link,
      is_active = v_active,
      showcase_business_page_id = CASE
        WHEN p_payload ? 'showcase_business_page_id' THEN v_showcase_page_id
        ELSE showcase_business_page_id
      END,
      updated_at = now()
    WHERE id = v_prod_id AND page_id = p_page_id
    RETURNING * INTO v_saved;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'product_not_found');
    END IF;
  ELSE
    INSERT INTO public.business_page_digital_products (
      page_id, creator_user_id, title, description, product_type, visibility,
      target_buyer_user_id, price_coins, preview_url, preview_gallery, preview_video_url,
      included_highlights, file_storage_path, file_name, file_size_bytes, delivery_link, is_active,
      showcase_business_page_id
    )
    VALUES (
      p_page_id, v_uid, v_title, v_desc, v_type, v_vis,
      v_target_buyer, v_price, v_preview, v_preview_gallery, v_preview_video,
      v_highlights, v_storage, v_fname, v_fsize, v_link, v_active,
      v_showcase_page_id
    )
    RETURNING * INTO v_saved;

    IF v_vis = 'custom_client' AND v_target_buyer IS NOT NULL AND v_active = true THEN
      PERFORM famo_private.send_official_system_notification(
        v_uid,
        v_target_buyer,
        'system_notice',
        'space_digital_custom_offer',
        'Custom Digital Delivery Ready: ' || v_title,
        v_page.name || ' prepared a custom digital item ("' || v_title || '") for you' ||
          CASE WHEN v_price > 0 THEN ' (' || v_price::text || ' Coins).' ELSE ' (Free delivery).' END
      );
    END IF;
  END IF;

  IF v_publish_post
     AND v_saved.showcase_business_page_id IS NOT NULL
     AND v_saved.visibility = 'public'
     AND v_saved.is_active = true
     AND v_saved.linked_post_id IS NULL THEN
    IF v_showcase_page.id IS NULL THEN
      SELECT * INTO v_showcase_page
      FROM public.business_pages
      WHERE id = v_saved.showcase_business_page_id
        AND COALESCE(is_active, true) = true;
    END IF;

    IF v_showcase_page.id IS NOT NULL THEN
      v_showcase_url := 'https://getfamo.com/business/' ||
        COALESCE(NULLIF(btrim(v_showcase_page.slug), ''), v_showcase_page.id::text) ||
        CASE
          WHEN COALESCE(v_showcase_page.is_unlisted, false)
               AND NULLIF(btrim(COALESCE(v_showcase_page.private_access_token, '')), '') IS NOT NULL
          THEN '?access=' || v_showcase_page.private_access_token
          ELSE ''
        END;

      v_post_caption := v_title ||
        CASE WHEN v_desc IS NOT NULL THEN E'\n' || left(v_desc, 500) ELSE '' END ||
        CASE WHEN v_price > 0 THEN E'\n💎 ' || v_price::text || ' Coins' ELSE '' END ||
        E'\n' || v_showcase_url;

      INSERT INTO public.posts (
        user_id,
        type,
        caption,
        visibility,
        moderation_status,
        business_page_id
      )
      VALUES (
        v_uid,
        'text',
        left(v_post_caption, 2200),
        'public',
        'approved',
        p_page_id
      )
      RETURNING id INTO v_post_id;

      UPDATE public.business_page_digital_products
      SET linked_post_id = v_post_id,
          updated_at = now()
      WHERE id = v_saved.id
      RETURNING * INTO v_saved;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'product', to_jsonb(v_saved),
    'published_post_id', v_post_id
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.list_business_page_digital_products(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_business_page_digital_product(uuid, jsonb) TO authenticated;
