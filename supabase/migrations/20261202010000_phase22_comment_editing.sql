-- =============================================================================
-- Phase 22: Safe Additive Comment Editing (`FAMO-000026`)
-- - Adds `edited_at` column to `public.post_comments`
-- - Updates `famo_private.p4_comment_json` with `edited_at` and `can_edit`
--   (preserving Phase 20 strict `can_delete`: author OR post owner)
-- - Creates `public.update_post_comment(bigint, text)` (author-only edit)
-- =============================================================================

ALTER TABLE public.post_comments
  ADD COLUMN IF NOT EXISTS edited_at timestamptz;

CREATE OR REPLACE FUNCTION famo_private.p4_comment_json(
  p_comment_id bigint,
  p_viewer uuid,
  p_post_owner uuid,
  p_staff boolean
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'id', c.id,
    'post_id', c.post_id,
    'user_id', c.user_id,
    'parent_id', c.parent_id,
    'content', c.content,
    'created_at', c.created_at,
    'edited_at', c.edited_at,
    'video_post_id', c.video_post_id,
    'video_post', CASE
      WHEN vp.id IS NOT NULL THEN jsonb_build_object(
        'id', vp.id,
        'media_url', vp.media_url,
        'thumbnail_url', vp.thumbnail_url,
        'content_kind', vp.content_kind,
        'duration_seconds', vp.duration_seconds
      )
      ELSE NULL
    END,
    'is_mine', (c.user_id = p_viewer),
    'can_edit', (c.user_id = p_viewer),
    'can_delete', (c.user_id = p_viewer OR p_post_owner = p_viewer),
    'author', famo_private.p4_author_json(c.user_id)
  )
  FROM public.post_comments c
  LEFT JOIN public.posts vp
    ON vp.id = c.video_post_id
   AND vp.is_active = true
  WHERE c.id = p_comment_id;
$function$;

CREATE OR REPLACE FUNCTION public.update_post_comment(
  p_comment_id bigint,
  p_content text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_text text := btrim(coalesce(p_content, ''));
  v_c public.post_comments;
  v_edited_at timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_text = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'content_required');
  END IF;

  IF char_length(v_text) > 1000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'content_too_long');
  END IF;

  SELECT * INTO v_c
  FROM public.post_comments
  WHERE id = p_comment_id
    AND is_active;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'comment_not_found');
  END IF;

  IF v_c.user_id IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF NOT famo_private.shared_post_visible(v_c.post_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_available');
  END IF;

  UPDATE public.post_comments
  SET content = v_text,
      edited_at = now()
  WHERE id = p_comment_id
    AND user_id = v_uid
    AND is_active
  RETURNING edited_at INTO v_edited_at;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'comment_not_found');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'comment_id', p_comment_id,
    'content', v_text,
    'edited_at', v_edited_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.update_post_comment(bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_post_comment(bigint, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
