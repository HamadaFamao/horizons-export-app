-- =====================================================================
-- PHASE 4 BACKEND: posts / ranked feed / audio-licensed posts / moderation
-- Idempotent. Only ADDS objects or CREATE OR REPLACE with IDENTICAL signatures
-- (toggle_post_like, toggle_post_save, famo_private.shared_post_visible).
-- Reuses: user_follows(follower_id, following_id), blocks(blocker, blocked),
-- storage bucket `posts`, platform_audio_tracks, admin_audit_log,
-- famo_private.connections_* helpers.
-- =====================================================================

-- ---------------------------------------------------------------------
-- A. Columns / indexes
-- ---------------------------------------------------------------------
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS audio_track_id uuid REFERENCES public.platform_audio_tracks(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS audio_volume numeric DEFAULT 1,
  ADD COLUMN IF NOT EXISTS original_audio boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS language text,
  ADD COLUMN IF NOT EXISTS country_code text,
  ADD COLUMN IF NOT EXISTS hashtags text[],
  ADD COLUMN IF NOT EXISTS moderation_status text NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS hidden_reason text,
  ADD COLUMN IF NOT EXISTS filter_preset text,
  ADD COLUMN IF NOT EXISTS text_overlays jsonb,
  ADD COLUMN IF NOT EXISTS trim_start_sec numeric,
  ADD COLUMN IF NOT EXISTS trim_end_sec numeric,
  ADD COLUMN IF NOT EXISTS is_promoted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS request_id text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.posts'::regclass AND conname='posts_moderation_status_check') THEN
    ALTER TABLE public.posts ADD CONSTRAINT posts_moderation_status_check
      CHECK (moderation_status IN ('approved','pending_review','hidden','removed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.posts'::regclass AND conname='posts_audio_volume_check') THEN
    ALTER TABLE public.posts ADD CONSTRAINT posts_audio_volume_check
      CHECK (audio_volume IS NULL OR (audio_volume >= 0 AND audio_volume <= 1));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.posts'::regclass AND conname='posts_trim_check') THEN
    ALTER TABLE public.posts ADD CONSTRAINT posts_trim_check
      CHECK ((trim_start_sec IS NULL OR trim_start_sec >= 0)
         AND (trim_end_sec IS NULL OR trim_end_sec >= 0)
         AND (trim_start_sec IS NULL OR trim_end_sec IS NULL OR trim_end_sec > trim_start_sec));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.posts'::regclass AND conname='posts_caption_len_check') THEN
    ALTER TABLE public.posts ADD CONSTRAINT posts_caption_len_check
      CHECK (caption IS NULL OR char_length(caption) <= 2200) NOT VALID;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_posts_created_at_desc ON public.posts (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_posts_user_created ON public.posts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_visibility ON public.posts (visibility);
CREATE INDEX IF NOT EXISTS idx_posts_audio_track ON public.posts (audio_track_id) WHERE audio_track_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_posts_feed_live ON public.posts (created_at DESC, id DESC) WHERE is_active AND moderation_status = 'approved';
CREATE INDEX IF NOT EXISTS idx_posts_type_created ON public.posts (type, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_posts_user_request ON public.posts (user_id, request_id) WHERE request_id IS NOT NULL;

ALTER TABLE public.post_views
  ADD COLUMN IF NOT EXISTS watch_ms integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS duration_ms integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completion_ratio numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completed boolean NOT NULL DEFAULT false;

ALTER TABLE public.post_reports
  ADD COLUMN IF NOT EXISTS details text,
  ADD COLUMN IF NOT EXISTS resolved_action text;

CREATE INDEX IF NOT EXISTS idx_post_views_user_recent ON public.post_views (user_id, last_viewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_post_gifts_post ON public.post_gifts (post_id);
CREATE INDEX IF NOT EXISTS idx_post_shares_post ON public.post_shares (post_id, user_id);
CREATE INDEX IF NOT EXISTS idx_post_comments_post ON public.post_comments (post_id, created_at DESC) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_post_comments_parent ON public.post_comments (parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_post_reports_post_status ON public.post_reports (post_id, status);

-- ---------------------------------------------------------------------
-- B. Tables: feed weights + posting bans
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feed_algorithm_weights (
  key         text PRIMARY KEY,
  value       numeric NOT NULL,
  description text,
  min_value   numeric NOT NULL DEFAULT 0,
  max_value   numeric NOT NULL DEFAULT 20,
  updated_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.feed_algorithm_weights (key, value, description, min_value, max_value) VALUES
  ('w_completion', 3.0, 'Weight of average watch completion rate (0..1)', 0, 20),
  ('w_likes', 1.0, 'Weight of ln(1+likes)', 0, 20),
  ('w_comments', 1.5, 'Weight of ln(1+comments)', 0, 20),
  ('w_gifts', 2.0, 'Weight of ln(1+gifts received)', 0, 20),
  ('w_shares', 1.5, 'Weight of ln(1+shares)', 0, 20),
  ('w_saves', 1.2, 'Weight of ln(1+saves)', 0, 20),
  ('w_recency_half_life_hours', 48, 'Hours for the recency score to halve (exponential decay)', 1, 720),
  ('w_same_country', 0.6, 'Bonus when post country equals viewer country', 0, 20),
  ('w_same_language', 0.4, 'Bonus when post language equals viewer language', 0, 20),
  ('w_following', 1.5, 'Bonus when viewer follows the author', 0, 20),
  ('w_business_boost', 0.3, 'Bonus for business accounts', 0, 20),
  ('w_vip_boost', 0.3, 'Bonus for active VIP accounts', 0, 20),
  ('w_promoted_boost', 2.0, 'Bonus for promoted posts', 0, 20),
  ('w_seen_penalty', 2.5, 'Penalty when viewer already viewed the post', 0, 20),
  ('w_report_penalty', 1.5, 'Penalty per open report', 0, 20),
  ('w_author_diversity_penalty', 0.8, 'Penalty per earlier post of the same author in the candidate list', 0, 20)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.feed_algorithm_weights ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS feed_weights_staff_read ON public.feed_algorithm_weights;
CREATE POLICY feed_weights_staff_read ON public.feed_algorithm_weights
  FOR SELECT TO authenticated USING (public.is_staff_member());
REVOKE ALL ON TABLE public.feed_algorithm_weights FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.feed_algorithm_weights TO authenticated;

CREATE TABLE IF NOT EXISTS public.post_posting_bans (
  user_id    uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason     text,
  banned_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz
);
ALTER TABLE public.post_posting_bans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.post_posting_bans FROM PUBLIC, anon, authenticated;

INSERT INTO public.app_settings (key, value, description) VALUES
  ('post_auto_hide_report_threshold', '5', 'Distinct pending reports that auto-hide a post pending review'),
  ('post_storage_public_host', 'wymywyrdahtahkfxxkkt.supabase.co', 'Allowed host for post media URLs')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------
-- C. Internal helpers (famo_private)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.p4_is_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (p.isadmin = true OR p.staff_role IN ('moderator','manager','admin') OR coalesce(p.admin_role,'') IN ('admin','manager','moderator')));
$$;

CREATE OR REPLACE FUNCTION famo_private.p4_is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (p.isadmin = true OR p.staff_role IN ('manager','admin') OR coalesce(p.admin_role,'') IN ('admin','manager')));
$$;

CREATE OR REPLACE FUNCTION famo_private.p4_require_staff()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT famo_private.p4_is_staff() THEN
    RAISE EXCEPTION 'staff_required' USING ERRCODE = '42501';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION famo_private.p4_require_admin()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT famo_private.p4_is_admin() THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION famo_private.p4_audit(p_action text, p_target uuid, p_details jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.admin_audit_log (action, performed_by, old_user_id, new_user_id, result, details)
  VALUES (p_action, auth.uid(), coalesce(p_target, auth.uid()), coalesce(p_target, auth.uid()), 'success', coalesce(p_details, '{}'::jsonb));
$$;

CREATE OR REPLACE FUNCTION famo_private.p4_is_business(p_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT (p.settings->>'is_business') IN ('true','t','1') FROM public.profiles p WHERE p.id = p_uid), false);
$$;

CREATE OR REPLACE FUNCTION famo_private.p4_track_postable(p_track uuid, p_commercial boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.platform_audio_tracks t
    WHERE t.id = p_track AND t.is_active AND NOT t.is_muted_dmca AND t.allowed_in_posts
      AND (NOT p_commercial OR t.allowed_for_commercial));
$$;

CREATE OR REPLACE FUNCTION famo_private.p4_author_json(p_uid uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', pr.id, 'profile_id', pr.profile_id, 'name', pr.name, 'avatar_url', pr.avatar_url,
    'verified', coalesce(pr.verified, false),
    'is_vip', (coalesce(pr.is_vip, false) AND (pr.vip_until IS NULL OR pr.vip_until > now())),
    'is_business', coalesce((pr.settings->>'is_business') IN ('true','t','1'), false))
  FROM public.profiles pr WHERE pr.id = p_uid;
$$;

CREATE OR REPLACE FUNCTION famo_private.p4_extract_hashtags(p_caption text, p_extra text[] DEFAULT NULL)
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(array(
    SELECT h FROM (
      SELECT lower(m[1]) AS h FROM regexp_matches(coalesce(p_caption, ''), '#(\w{1,50})', 'g') AS m
      UNION
      SELECT lower(regexp_replace(btrim(x), '^#', '')) FROM unnest(coalesce(p_extra, '{}'::text[])) AS x
    ) s WHERE h ~ '^\w{1,50}$' ORDER BY h LIMIT 30), '{}'::text[]);
$$;

-- Returns the storage object path (inside bucket `posts`) when the URL is one of ours
-- and lives in the caller's own uid folder; NULL otherwise.
CREATE OR REPLACE FUNCTION famo_private.p4_media_path(p_url text, p_uid uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_host text;
BEGIN
  SELECT value INTO v_host FROM public.app_settings WHERE key = 'post_storage_public_host';
  v_host := coalesce(v_host, 'wymywyrdahtahkfxxkkt.supabase.co');
  RETURN substring(split_part(coalesce(p_url, ''), '?', 1) FROM
    ('^https://' || replace(v_host, '.', '\.') || '/storage/v1/object/public/posts/(' || p_uid::text || '/[A-Za-z0-9._-]{1,150})$'));
END $$;

-- Verifies a storage object: exists, mime family and size. Returns error code or NULL.
CREATE OR REPLACE FUNCTION famo_private.p4_media_check(p_path text, p_kind text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_size bigint; v_mime text;
BEGIN
  SELECT (o.metadata->>'size')::bigint, o.metadata->>'mimetype' INTO v_size, v_mime
  FROM storage.objects o WHERE o.bucket_id = 'posts' AND o.name = p_path;
  IF NOT FOUND THEN RETURN 'media_not_found'; END IF;
  IF p_kind = 'video' THEN
    IF coalesce(v_mime, '') NOT LIKE 'video/%' THEN RETURN 'invalid_media_type'; END IF;
    IF coalesce(v_size, 0) > 209715200 THEN RETURN 'video_too_large'; END IF;
  ELSE
    IF coalesce(v_mime, '') NOT LIKE 'image/%' THEN RETURN 'invalid_media_type'; END IF;
    IF coalesce(v_size, 0) > 15728640 THEN RETURN 'image_too_large'; END IF;
  END IF;
  RETURN NULL;
END $$;

-- Access rule for one post as seen by p_viewer (must equal auth.uid() when not null).
CREATE OR REPLACE FUNCTION famo_private.p4_post_accessible(p_id bigint, p_viewer uuid, p_staff_ok boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' COST 200 AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.posts p JOIN public.profiles a ON a.id = p.user_id
    WHERE p.id = p_id AND p.is_active
      AND (p.user_id = p_viewer OR NOT coalesce(a.is_blocked, false))
      AND (p.moderation_status = 'approved' OR p.user_id = p_viewer OR (p_staff_ok AND famo_private.p4_is_staff()))
      AND (p.visibility = 'public' OR p.user_id = p_viewer OR (p_viewer IS NOT NULL AND (
            (p.visibility = 'followers' AND EXISTS (SELECT 1 FROM public.user_follows f WHERE f.follower_id = p_viewer AND f.following_id = p.user_id))
         OR (p.visibility = 'friends' AND famo_private.connections_mutual(p_viewer, p.user_id)))))
      AND (p_viewer IS NULL OR p.user_id = p_viewer OR NOT EXISTS (
            SELECT 1 FROM public.blocks b
            WHERE (b.blocker = p_viewer AND b.blocked = p.user_id) OR (b.blocker = p.user_id AND b.blocked = p_viewer)))
      AND (p.repost_of IS NULL OR famo_private.shared_post_visible(p.repost_of))
  );
$$;

-- Canonical post card used by feed / single / user posts.
CREATE OR REPLACE FUNCTION famo_private.p4_post_card(p_id bigint, p_viewer uuid, p_score numeric DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', p.id, 'user_id', p.user_id, 'type', p.type, 'caption', p.caption,
    'media_url', p.media_url, 'thumbnail_url', p.thumbnail_url, 'duration_seconds', p.duration_seconds,
    'visibility', p.visibility, 'created_at', p.created_at, 'updated_at', p.updated_at,
    'language', p.language, 'country_code', p.country_code, 'hashtags', coalesce(p.hashtags, '{}'::text[]),
    'filter_preset', p.filter_preset, 'text_overlays', p.text_overlays,
    'trim_start_sec', p.trim_start_sec, 'trim_end_sec', p.trim_end_sec,
    'audio_track_id', p.audio_track_id, 'audio_volume', coalesce(p.audio_volume, 1), 'original_audio', p.original_audio,
    'moderation_status', p.moderation_status, 'is_pinned', coalesce(p.is_pinned, false), 'is_promoted', p.is_promoted,
    'repost_of', p.repost_of, 'view_count', coalesce(p.view_count, 0),
    'like_count', (SELECT count(*) FROM public.post_likes x WHERE x.post_id = p.id),
    'comment_count', (SELECT count(*) FROM public.post_comments x WHERE x.post_id = p.id AND x.is_active),
    'gift_count', (SELECT count(*) FROM public.post_gifts x WHERE x.post_id = p.id),
    'gift_gems', (SELECT coalesce(sum(x.gems_awarded), 0) FROM public.post_gifts x WHERE x.post_id = p.id),
    'share_count', (SELECT count(*) FROM public.post_shares x WHERE x.post_id = p.id),
    'save_count', (SELECT count(*) FROM public.post_saves x WHERE x.post_id = p.id),
    'liked', EXISTS (SELECT 1 FROM public.post_likes x WHERE x.post_id = p.id AND x.user_id = p_viewer),
    'saved', EXISTS (SELECT 1 FROM public.post_saves x WHERE x.post_id = p.id AND x.user_id = p_viewer),
    'following', EXISTS (SELECT 1 FROM public.user_follows f WHERE f.follower_id = p_viewer AND f.following_id = p.user_id),
    'is_mine', (p.user_id = p_viewer),
    'score', p_score,
    'author', famo_private.p4_author_json(p.user_id),
    'audio', CASE WHEN t.id IS NULL THEN NULL ELSE jsonb_build_object(
        'id', t.id, 'title', t.title, 'artist_name', t.artist_name, 'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'audio_url', CASE WHEN t.is_muted_dmca OR NOT t.is_active THEN NULL ELSE t.audio_url END,
        'is_muted_dmca', t.is_muted_dmca, 'allowed_for_commercial', t.allowed_for_commercial) END
  )
  FROM public.posts p LEFT JOIN public.platform_audio_tracks t ON t.id = p.audio_track_id
  WHERE p.id = p_id;
$$;

CREATE OR REPLACE FUNCTION famo_private.p4_comment_json(p_comment_id bigint, p_viewer uuid, p_post_owner uuid, p_staff boolean)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', c.id, 'post_id', c.post_id, 'user_id', c.user_id, 'parent_id', c.parent_id,
    'content', c.content, 'created_at', c.created_at,
    'is_mine', (c.user_id = p_viewer),
    'can_delete', (c.user_id = p_viewer OR p_post_owner = p_viewer OR p_staff),
    'author', famo_private.p4_author_json(c.user_id))
  FROM public.post_comments c WHERE c.id = p_comment_id;
$$;

REVOKE ALL ON FUNCTION famo_private.p4_is_staff() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION famo_private.p4_is_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION famo_private.p4_require_staff() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION famo_private.p4_require_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION famo_private.p4_audit(text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION famo_private.p4_is_business(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION famo_private.p4_is_business(uuid) TO authenticated;
REVOKE ALL ON FUNCTION famo_private.p4_track_postable(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION famo_private.p4_track_postable(uuid, boolean) TO authenticated;
REVOKE ALL ON FUNCTION famo_private.p4_author_json(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION famo_private.p4_extract_hashtags(text, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION famo_private.p4_media_path(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION famo_private.p4_media_check(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION famo_private.p4_post_accessible(bigint, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION famo_private.p4_post_card(bigint, uuid, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION famo_private.p4_comment_json(bigint, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------
-- D. Visibility hardening: hidden/pending posts are invisible to non-owners
--    (CREATE OR REPLACE with identical signature; only adds moderation check)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.shared_post_visible(p_id bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE p public.posts; next_id bigint:=p_id; visited bigint[]:='{}'; viewer uuid:=auth.uid();
BEGIN
 LOOP
   IF next_id=ANY(visited) OR cardinality(visited)>=10 THEN RETURN false;END IF;
   visited:=array_append(visited,next_id);
   SELECT * INTO p FROM public.posts WHERE id=next_id;
   IF NOT FOUND OR p.is_active IS DISTINCT FROM true THEN RETURN false;END IF;
   IF coalesce(p.moderation_status,'approved')<>'approved' AND p.user_id IS DISTINCT FROM viewer THEN RETURN false;END IF;
   IF viewer IS NOT NULL AND NOT famo_private.connections_allowed(viewer,p.user_id) THEN RETURN false;END IF;
   IF NOT (coalesce(p.visibility,'public')='public' OR p.user_id=viewer
     OR (p.visibility='friends' AND famo_private.connections_mutual(viewer,p.user_id))
     OR (p.visibility='followers' AND EXISTS(SELECT 1 FROM public.user_follows WHERE follower_id=viewer AND following_id=p.user_id))) IS TRUE THEN RETURN false;END IF;
   IF p.repost_of IS NULL THEN RETURN true;END IF;
   next_id:=p.repost_of;
 END LOOP;
END $function$;

-- Validation shared by direct client writes (RLS path) so the posting ban, the hourly
-- cap and the own-folder media rules cannot be bypassed by INSERT/UPDATE on public.posts.
CREATE OR REPLACE FUNCTION famo_private.p4_direct_write_error(
  p_uid uuid, p_type text, p_media text, p_thumb text, p_check_policy boolean)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_path text; v_err text;
BEGIN
  IF p_check_policy THEN
    IF EXISTS (SELECT 1 FROM public.post_posting_bans b WHERE b.user_id = p_uid AND (b.expires_at IS NULL OR b.expires_at > now())) THEN
      RETURN 'posting_banned';
    END IF;
    IF (SELECT count(*) FROM public.posts WHERE user_id = p_uid AND created_at > now() - interval '1 hour') >= 30 THEN
      RETURN 'rate_limited';
    END IF;
  END IF;
  IF p_media IS NOT NULL THEN
    v_path := famo_private.p4_media_path(p_media, p_uid);
    IF v_path IS NULL THEN RETURN 'invalid_media_url'; END IF;
    v_err := famo_private.p4_media_check(v_path, CASE WHEN p_type = 'video' THEN 'video' ELSE 'image' END);
    IF v_err IS NOT NULL THEN RETURN v_err; END IF;
  END IF;
  IF p_thumb IS NOT NULL THEN
    v_path := famo_private.p4_media_path(p_thumb, p_uid);
    IF v_path IS NULL THEN RETURN 'invalid_thumbnail_url'; END IF;
    v_err := famo_private.p4_media_check(v_path, 'image');
    IF v_err IS NOT NULL THEN RETURN 'thumbnail_' || v_err; END IF;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION famo_private.p4_direct_write_error(uuid, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION famo_private.p4_direct_write_error(uuid, text, text, text, boolean) TO authenticated;

-- Direct client writes (RLS path) cannot touch moderation fields, bypass audio
-- licensing / posting bans / media rules, inflate view counts or exceed the caption limit.
CREATE OR REPLACE FUNCTION famo_private.p4_guard_posts()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_err text;
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.moderation_status := 'approved';
      NEW.hidden_reason := NULL;
      NEW.is_promoted := false;
      IF NEW.repost_of IS NULL THEN
        v_err := famo_private.p4_direct_write_error(NEW.user_id, NEW.type, NEW.media_url, NEW.thumbnail_url, true);
      ELSE
        v_err := famo_private.p4_direct_write_error(NEW.user_id, NEW.type, NULL, NULL, true);
      END IF;
    ELSE
      NEW.moderation_status := OLD.moderation_status;
      NEW.hidden_reason := OLD.hidden_reason;
      NEW.is_promoted := OLD.is_promoted;
      NEW.view_count := OLD.view_count;
      IF NEW.repost_of IS NULL THEN
        v_err := famo_private.p4_direct_write_error(NEW.user_id, NEW.type,
          CASE WHEN NEW.media_url IS DISTINCT FROM OLD.media_url THEN NEW.media_url END,
          CASE WHEN NEW.thumbnail_url IS DISTINCT FROM OLD.thumbnail_url THEN NEW.thumbnail_url END, false);
      END IF;
    END IF;
    IF v_err IS NOT NULL THEN
      RAISE EXCEPTION '%', v_err USING ERRCODE = '42501';
    END IF;
    IF NEW.caption IS NOT NULL AND char_length(NEW.caption) > 2200 THEN
      RAISE EXCEPTION 'caption_too_long' USING ERRCODE = '23514';
    END IF;
    IF NEW.audio_track_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.audio_track_id IS DISTINCT FROM OLD.audio_track_id)
       AND NOT famo_private.p4_track_postable(NEW.audio_track_id, famo_private.p4_is_business(NEW.user_id)) THEN
      RAISE EXCEPTION 'audio_track_not_allowed' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION famo_private.p4_guard_posts() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS phase4_posts_guard ON public.posts;
CREATE TRIGGER phase4_posts_guard BEFORE INSERT OR UPDATE ON public.posts
  FOR EACH ROW EXECUTE FUNCTION famo_private.p4_guard_posts();

-- ---------------------------------------------------------------------
-- E. Storage (bucket `posts` already exists, public read)
-- ---------------------------------------------------------------------
UPDATE storage.buckets
   SET public = true,
       file_size_limit = 209715200,
       allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime']
 WHERE id = 'posts';

DROP POLICY IF EXISTS p4_posts_upload_boundary ON storage.objects;
CREATE POLICY p4_posts_upload_boundary ON storage.objects AS RESTRICTIVE FOR INSERT TO public
  WITH CHECK (bucket_id <> 'posts'
    OR (auth.uid() IS NOT NULL AND name ~ ('^' || auth.uid()::text || '/[A-Za-z0-9._-]{1,150}$')));

-- ---------------------------------------------------------------------
-- F. Follow wrapper
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.toggle_follow_user(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := auth.uid(); r jsonb; v_following boolean; v_count int;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF p_user_id IS NULL OR p_user_id = v_uid THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_target'); END IF;
  -- connections_command enforces blocks (either direction), profile quality and advisory locking
  r := famo_private.connections_command('toggle', jsonb_build_object('target', p_user_id));
  v_following := EXISTS (SELECT 1 FROM public.user_follows WHERE follower_id = v_uid AND following_id = p_user_id);
  SELECT count(*) INTO v_count FROM public.user_follows WHERE following_id = p_user_id;
  RETURN jsonb_build_object('success', true, 'following', v_following, 'followers_count', v_count);
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END $$;

-- ---------------------------------------------------------------------
-- G. Ranked feed
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_ranked_feed_posts(
  p_kind text DEFAULT 'foryou', p_limit int DEFAULT 20, p_offset int DEFAULT 0,
  p_country text DEFAULT NULL, p_language text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_kind text := lower(coalesce(nullif(btrim(p_kind), ''), 'foryou'));
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 50));
  v_offset int := greatest(0, least(coalesce(p_offset, 0), 1000));
  v_country text := upper(left(nullif(btrim(p_country), ''), 2));
  v_lang text := lower(left(nullif(btrim(p_language), ''), 2));
  v_w jsonb;
  k_completion float8; k_likes float8; k_comments float8; k_gifts float8; k_shares float8; k_saves float8;
  k_half float8; k_country float8; k_lang float8; k_follow float8; k_biz float8; k_vip float8;
  k_promo float8; k_seen float8; k_report float8; k_div float8;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF v_kind NOT IN ('foryou', 'following', 'video', 'latest', 'trending') THEN v_kind := 'foryou'; END IF;

  SELECT coalesce(jsonb_object_agg(key, value), '{}'::jsonb) INTO v_w FROM public.feed_algorithm_weights;
  k_completion := coalesce((v_w->>'w_completion')::float8, 3);
  k_likes      := coalesce((v_w->>'w_likes')::float8, 1);
  k_comments   := coalesce((v_w->>'w_comments')::float8, 1.5);
  k_gifts      := coalesce((v_w->>'w_gifts')::float8, 2);
  k_shares     := coalesce((v_w->>'w_shares')::float8, 1.5);
  k_saves      := coalesce((v_w->>'w_saves')::float8, 1.2);
  k_half       := greatest(1, coalesce((v_w->>'w_recency_half_life_hours')::float8, 48));
  k_country    := coalesce((v_w->>'w_same_country')::float8, 0.6);
  k_lang       := coalesce((v_w->>'w_same_language')::float8, 0.4);
  k_follow     := coalesce((v_w->>'w_following')::float8, 1.5);
  k_biz        := coalesce((v_w->>'w_business_boost')::float8, 0.3);
  k_vip        := coalesce((v_w->>'w_vip_boost')::float8, 0.3);
  k_promo      := coalesce((v_w->>'w_promoted_boost')::float8, 2);
  k_seen       := coalesce((v_w->>'w_seen_penalty')::float8, 2.5);
  k_report     := coalesce((v_w->>'w_report_penalty')::float8, 1.5);
  k_div        := coalesce((v_w->>'w_author_diversity_penalty')::float8, 0.8);

  IF v_country IS NULL OR v_lang IS NULL THEN
    SELECT coalesce(v_country, upper(left(coalesce(pr.living_in_country_code, pr.from_country_code), 2))),
           coalesce(v_lang, lower(left(pr.settings->>'language', 2)))
      INTO v_country, v_lang
      FROM public.profiles pr WHERE pr.id = v_uid;
  END IF;

  WITH cand AS (
    SELECT p.id, p.user_id, p.created_at, p.is_promoted, coalesce(p.view_count, 0) AS view_count,
           upper(left(coalesce(p.country_code, pr.living_in_country_code, pr.from_country_code), 2)) AS c_code,
           lower(left(coalesce(p.language, ''), 2)) AS c_lang,
           (coalesce(pr.is_vip, false) AND (pr.vip_until IS NULL OR pr.vip_until > now())) AS a_vip,
           coalesce((pr.settings->>'is_business') IN ('true','t','1'), false) AS a_biz
    FROM public.posts p JOIN public.profiles pr ON pr.id = p.user_id
    WHERE p.is_active AND p.moderation_status = 'approved'
      AND p.type IN ('photo', 'video', 'text')
      AND (v_kind <> 'video' OR p.type = 'video')
      AND (v_kind <> 'trending' OR p.created_at > now() - interval '14 days')
      AND (v_kind <> 'following' OR EXISTS (SELECT 1 FROM public.user_follows f WHERE f.follower_id = v_uid AND f.following_id = p.user_id))
      AND famo_private.p4_post_accessible(p.id, v_uid, false)
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT 800
  ), met AS (
    SELECT c.*,
      (SELECT count(*) FROM public.post_likes x WHERE x.post_id = c.id)::float8 AS n_likes,
      (SELECT count(*) FROM public.post_comments x WHERE x.post_id = c.id AND x.is_active)::float8 AS n_comments,
      (SELECT count(*) FROM public.post_gifts x WHERE x.post_id = c.id)::float8 AS n_gifts,
      (SELECT count(*) FROM public.post_shares x WHERE x.post_id = c.id)::float8 AS n_shares,
      (SELECT count(*) FROM public.post_saves x WHERE x.post_id = c.id)::float8 AS n_saves,
      (SELECT coalesce(sum(x.completion_ratio), 0) FROM public.post_views x WHERE x.post_id = c.id AND x.duration_ms > 0)::float8 AS comp_sum,
      (SELECT count(*) FROM public.post_views x WHERE x.post_id = c.id AND x.duration_ms > 0)::float8 AS comp_n,
      (SELECT count(*) FROM public.post_reports x WHERE x.post_id = c.id AND x.status = 'pending')::float8 AS n_reports,
      (c.user_id <> v_uid AND EXISTS (SELECT 1 FROM public.post_views x WHERE x.post_id = c.id AND x.user_id = v_uid)) AS seen,
      EXISTS (SELECT 1 FROM public.user_follows f WHERE f.follower_id = v_uid AND f.following_id = c.user_id) AS is_following
    FROM cand c
  ), sc AS (
    SELECT m.*,
      power(0.5::float8, (extract(epoch FROM (now() - m.created_at)) / 3600.0)
            / (CASE WHEN v_kind = 'trending' THEN greatest(6::float8, k_half / 4) ELSE k_half END)) AS decay,
      (m.comp_sum + 2.5) / (m.comp_n + 5.0) AS comp,
      (k_likes * ln(1 + m.n_likes) + k_comments * ln(1 + m.n_comments) + k_gifts * ln(1 + m.n_gifts)
        + k_shares * ln(1 + m.n_shares) + k_saves * ln(1 + m.n_saves)) AS eng
    FROM met m
  ), pre AS (
    SELECT s.*,
      ((CASE WHEN v_kind = 'trending' THEN (k_completion * s.comp + s.eng + 0.2 * ln(1 + s.view_count))
             ELSE (1 + k_completion * s.comp + s.eng) END) * s.decay
       + (CASE WHEN v_country IS NOT NULL AND s.c_code = v_country THEN k_country ELSE 0 END)
       + (CASE WHEN v_lang IS NOT NULL AND s.c_lang = v_lang THEN k_lang ELSE 0 END)
       + (CASE WHEN s.is_following THEN k_follow ELSE 0 END)
       + (CASE WHEN s.a_biz THEN k_biz ELSE 0 END)
       + (CASE WHEN s.a_vip THEN k_vip ELSE 0 END)
       + (CASE WHEN s.is_promoted THEN k_promo ELSE 0 END)
       - (CASE WHEN s.seen THEN k_seen ELSE 0 END)
       - k_report * s.n_reports) AS pre_score
    FROM sc s
  ), fin AS (
    SELECT q.*, q.pre_score - k_div * (row_number() OVER (PARTITION BY q.user_id ORDER BY q.pre_score DESC, q.id DESC) - 1) AS score
    FROM pre q
  ), ordered AS (
    SELECT f.id, f.score,
      row_number() OVER (ORDER BY (CASE WHEN v_kind IN ('latest', 'following') THEN extract(epoch FROM f.created_at) ELSE f.score END) DESC,
                                  f.created_at DESC, f.id DESC) AS rn
    FROM fin f
  )
  SELECT coalesce(jsonb_agg(famo_private.p4_post_card(o.id, v_uid, round(o.score::numeric, 4)) ORDER BY o.rn), '[]'::jsonb)
    INTO v_result
    FROM ordered o WHERE o.rn > v_offset AND o.rn <= v_offset + v_limit;

  RETURN v_result;
END $$;

CREATE OR REPLACE FUNCTION public.get_post_by_id(p_post_id bigint)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT famo_private.p4_post_accessible(p_post_id, v_uid, true) THEN RETURN NULL; END IF;
  RETURN famo_private.p4_post_card(p_post_id, v_uid, NULL);
END $$;

CREATE OR REPLACE FUNCTION public.get_user_posts(p_user_id uuid, p_limit int DEFAULT 20, p_offset int DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 50));
  v_offset int := greatest(0, least(coalesce(p_offset, 0), 5000));
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  SELECT coalesce(jsonb_agg(famo_private.p4_post_card(r.id, v_uid, NULL) ORDER BY r.rn), '[]'::jsonb) INTO v_result
  FROM (
    SELECT p.id, row_number() OVER (ORDER BY coalesce(p.is_pinned, false) DESC, p.created_at DESC, p.id DESC) AS rn
    FROM public.posts p
    WHERE p.user_id = p_user_id AND p.is_active
      AND famo_private.p4_post_accessible(p.id, v_uid, false)
  ) r WHERE r.rn > v_offset AND r.rn <= v_offset + v_limit;
  RETURN v_result;
END $$;

-- ---------------------------------------------------------------------
-- H. Interactions
-- ---------------------------------------------------------------------
-- Same signature as before; response is a superset of the legacy shape.
CREATE OR REPLACE FUNCTION public.toggle_post_like(p_post_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing bigint;
  v_count bigint;
  v_active boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT famo_private.p4_post_accessible(p_post_id, v_user_id, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_available');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user_id::text||':'||p_post_id::text,0));
  SELECT id INTO v_existing FROM public.post_likes WHERE post_id = p_post_id AND user_id = v_user_id;
  IF v_existing IS NOT NULL THEN
    DELETE FROM public.post_likes WHERE id = v_existing;
    v_active := false;
  ELSE
    INSERT INTO public.post_likes (post_id, user_id) VALUES (p_post_id, v_user_id);
    v_active := true;
  END IF;
  SELECT COUNT(*) INTO v_count FROM public.post_likes WHERE post_id = p_post_id;
  RETURN jsonb_build_object('success', true, 'active', v_active, 'count', v_count, 'liked', v_active, 'like_count', v_count);
END;
$function$;

CREATE OR REPLACE FUNCTION public.toggle_post_save(p_post_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing bigint;
  v_count bigint;
  v_active boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user_id::text||':save:'||p_post_id::text,0));
  SELECT id INTO v_existing FROM public.post_saves WHERE post_id = p_post_id AND user_id = v_user_id;
  IF v_existing IS NOT NULL THEN
    DELETE FROM public.post_saves WHERE id = v_existing;
    v_active := false;
  ELSE
    IF NOT famo_private.p4_post_accessible(p_post_id, v_user_id, false) THEN
      RETURN jsonb_build_object('success', false, 'error', 'post_not_available');
    END IF;
    INSERT INTO public.post_saves (post_id, user_id) VALUES (p_post_id, v_user_id);
    v_active := true;
  END IF;
  SELECT COUNT(*) INTO v_count FROM public.post_saves WHERE post_id = p_post_id;
  RETURN jsonb_build_object('success', true, 'active', v_active, 'count', v_count, 'saved', v_active, 'save_count', v_count);
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_post_share(p_post_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := auth.uid(); v_counted boolean := false; v_count int;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF NOT famo_private.p4_post_accessible(p_post_id, v_uid, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_available');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text||':share:'||p_post_id::text,0));
  -- one counted share per user per post per hour; sharing own post does not count
  IF NOT EXISTS (SELECT 1 FROM public.posts WHERE id = p_post_id AND user_id = v_uid)
     AND NOT EXISTS (SELECT 1 FROM public.post_shares WHERE post_id = p_post_id AND user_id = v_uid AND created_at > now() - interval '1 hour') THEN
    INSERT INTO public.post_shares (post_id, user_id) VALUES (p_post_id, v_uid);
    v_counted := true;
  END IF;
  SELECT count(*) INTO v_count FROM public.post_shares WHERE post_id = p_post_id;
  RETURN jsonb_build_object('success', true, 'counted', v_counted, 'count', v_count);
END $$;

CREATE OR REPLACE FUNCTION public.record_post_view_progress(
  p_post_id bigint, p_watch_ms int, p_duration_ms int, p_completed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_watch int := greatest(0, least(coalesce(p_watch_ms, 0), 21600000));
  v_dur int := greatest(0, least(coalesce(p_duration_ms, 0), 21600000));
  v_ratio numeric;
  v_completed boolean;
  v_row public.post_views;
  v_counted boolean := false;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF NOT famo_private.p4_post_accessible(p_post_id, v_uid, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_available');
  END IF;
  -- no self-inflation
  IF EXISTS (SELECT 1 FROM public.posts WHERE id = p_post_id AND user_id = v_uid) THEN
    RETURN jsonb_build_object('success', true, 'counted', false, 'reason', 'own_post');
  END IF;
  -- global per-user rate limit
  IF (SELECT count(*) FROM public.post_views WHERE user_id = v_uid AND last_viewed_at > now() - interval '1 minute') >= 90 THEN
    RETURN jsonb_build_object('success', false, 'error', 'rate_limited');
  END IF;

  v_ratio := CASE WHEN v_dur > 0 THEN least(1::numeric, v_watch::numeric / v_dur) ELSE 0 END;
  v_completed := coalesce(p_completed, false) AND v_ratio >= 0.8;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text||':view:'||p_post_id::text,0));
  SELECT * INTO v_row FROM public.post_views WHERE post_id = p_post_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.post_views (post_id, user_id, view_count, watch_ms, duration_ms, completion_ratio, completed)
    VALUES (p_post_id, v_uid, 1, v_watch, v_dur, v_ratio, v_completed);
    UPDATE public.posts SET view_count = coalesce(view_count, 0) + 1 WHERE id = p_post_id;
    v_counted := true;
  ELSE
    IF v_row.last_viewed_at <= now() - interval '6 hours' THEN
      v_counted := true;
      UPDATE public.posts SET view_count = coalesce(view_count, 0) + 1 WHERE id = p_post_id;
    END IF;
    UPDATE public.post_views SET
      last_viewed_at = now(),
      view_count = view_count + (CASE WHEN v_counted THEN 1 ELSE 0 END),
      watch_ms = greatest(watch_ms, v_watch),
      duration_ms = greatest(duration_ms, v_dur),
      completion_ratio = greatest(completion_ratio, v_ratio),
      completed = completed OR v_completed
    WHERE id = v_row.id;
  END IF;
  RETURN jsonb_build_object('success', true, 'counted', v_counted, 'completion_ratio', v_ratio);
END $$;

CREATE OR REPLACE FUNCTION public.get_post_comments(p_post_id bigint, p_limit int DEFAULT 30, p_offset int DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit int := greatest(1, least(coalesce(p_limit, 30), 100));
  v_offset int := greatest(0, least(coalesce(p_offset, 0), 5000));
  v_owner uuid;
  v_staff boolean;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  IF NOT famo_private.p4_post_accessible(p_post_id, v_uid, true) THEN RETURN '[]'::jsonb; END IF;
  SELECT user_id INTO v_owner FROM public.posts WHERE id = p_post_id;
  v_staff := famo_private.p4_is_staff();

  WITH RECURSIVE visible AS (
    SELECT c.* FROM public.post_comments c
    WHERE c.post_id = p_post_id AND c.is_active
      AND NOT EXISTS (SELECT 1 FROM public.blocks b
                      WHERE (b.blocker = v_uid AND b.blocked = c.user_id) OR (b.blocker = c.user_id AND b.blocked = v_uid))
  ), roots AS (
    SELECT v.id, v.created_at FROM visible v WHERE v.parent_id IS NULL
    ORDER BY v.created_at DESC, v.id DESC LIMIT v_limit OFFSET v_offset
  ), tree AS (
    SELECT r.id, r.id AS root_id, 0 AS depth FROM roots r
    UNION ALL
    SELECT v.id, t.root_id, t.depth + 1 FROM visible v JOIN tree t ON v.parent_id = t.id WHERE t.depth < 20
  ), replies AS (
    SELECT t.root_id, t.id, row_number() OVER (PARTITION BY t.root_id ORDER BY vc.created_at, vc.id) AS rn
    FROM tree t JOIN visible vc ON vc.id = t.id WHERE t.depth > 0
  )
  SELECT coalesce(jsonb_agg(
      famo_private.p4_comment_json(r.id, v_uid, v_owner, v_staff)
      || jsonb_build_object(
          'reply_count', (SELECT count(*) FROM replies x WHERE x.root_id = r.id),
          'replies', coalesce((SELECT jsonb_agg(famo_private.p4_comment_json(x.id, v_uid, v_owner, v_staff) ORDER BY x.rn)
                               FROM replies x WHERE x.root_id = r.id AND x.rn <= 50), '[]'::jsonb))
      ORDER BY r.created_at DESC, r.id DESC), '[]'::jsonb)
  INTO v_result FROM roots r;
  RETURN v_result;
END $$;

CREATE OR REPLACE FUNCTION public.delete_post_comment(p_comment_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := auth.uid(); v_c public.post_comments; v_owner uuid; v_staff boolean; v_n int;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  SELECT * INTO v_c FROM public.post_comments WHERE id = p_comment_id AND is_active;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'comment_not_found'); END IF;
  SELECT user_id INTO v_owner FROM public.posts WHERE id = v_c.post_id;
  v_staff := famo_private.p4_is_staff();
  IF NOT (v_c.user_id = v_uid OR v_owner = v_uid OR v_staff) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;
  WITH RECURSIVE d AS (
    SELECT id FROM public.post_comments WHERE id = p_comment_id
    UNION ALL
    SELECT c.id FROM public.post_comments c JOIN d ON c.parent_id = d.id
  )
  UPDATE public.post_comments SET is_active = false WHERE id IN (SELECT id FROM d) AND is_active;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_staff AND v_c.user_id <> v_uid AND v_owner IS DISTINCT FROM v_uid THEN
    PERFORM famo_private.p4_audit('p4_delete_comment', v_c.user_id, jsonb_build_object('comment_id', p_comment_id, 'post_id', v_c.post_id));
  END IF;
  RETURN jsonb_build_object('success', true, 'deleted_count', v_n);
END $$;

CREATE OR REPLACE FUNCTION public.report_post(p_post_id bigint, p_reason text, p_details text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_reason text := lower(btrim(coalesce(p_reason, '')));
  v_threshold int;
  v_n int;
  v_hidden boolean := false;
  v_rows int;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF v_reason NOT IN ('spam','nudity','violence','harassment','hate','scam','copyright','other') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_reason');
  END IF;
  IF p_details IS NOT NULL AND char_length(p_details) > 1000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'details_too_long');
  END IF;
  IF NOT famo_private.p4_post_accessible(p_post_id, v_uid, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_available');
  END IF;
  IF EXISTS (SELECT 1 FROM public.posts WHERE id = p_post_id AND user_id = v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_report_own_post');
  END IF;
  IF (SELECT count(*) FROM public.post_reports WHERE reporter_id = v_uid AND created_at > now() - interval '1 day') >= 30 THEN
    RETURN jsonb_build_object('success', false, 'error', 'rate_limited');
  END IF;

  INSERT INTO public.post_reports (post_id, reporter_id, reason, details, status)
  VALUES (p_post_id, v_uid, v_reason, nullif(btrim(p_details), ''), 'pending')
  ON CONFLICT (post_id, reporter_id) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN RETURN jsonb_build_object('success', false, 'error', 'already_reported'); END IF;

  SELECT coalesce((SELECT nullif(btrim(value), '')::int FROM public.app_settings WHERE key = 'post_auto_hide_report_threshold'), 5) INTO v_threshold;
  SELECT count(DISTINCT reporter_id) INTO v_n FROM public.post_reports WHERE post_id = p_post_id AND status = 'pending';
  IF v_n >= greatest(1, v_threshold) THEN
    UPDATE public.posts SET moderation_status = 'pending_review', hidden_reason = 'auto_reports'
      WHERE id = p_post_id AND moderation_status = 'approved';
    v_hidden := FOUND;
  END IF;
  RETURN jsonb_build_object('success', true, 'auto_hidden', v_hidden, 'open_reports', v_n);
END $$;

CREATE OR REPLACE FUNCTION public.delete_my_post(p_post_id bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  UPDATE public.posts SET is_active = false, updated_at = now() WHERE id = p_post_id AND user_id = v_uid AND is_active;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'post_not_found'); END IF;
  RETURN jsonb_build_object('success', true);
END $$;

CREATE OR REPLACE FUNCTION public.update_my_post(p_post_id bigint, p_caption text, p_visibility text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := auth.uid(); v_cap text := nullif(btrim(coalesce(p_caption, '')), ''); v_vis text := lower(btrim(coalesce(p_visibility, '')));
        v_post public.posts;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF v_vis NOT IN ('public', 'followers', 'private') THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_visibility'); END IF;
  IF v_cap IS NOT NULL AND char_length(v_cap) > 2200 THEN RETURN jsonb_build_object('success', false, 'error', 'caption_too_long'); END IF;
  SELECT * INTO v_post FROM public.posts WHERE id = p_post_id AND user_id = v_uid AND is_active;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'post_not_found'); END IF;
  IF v_post.moderation_status IN ('hidden', 'removed') THEN RETURN jsonb_build_object('success', false, 'error', 'post_moderated'); END IF;
  IF v_post.type = 'text' AND v_cap IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'caption_required'); END IF;
  UPDATE public.posts SET caption = v_cap, visibility = v_vis, is_public = (v_vis = 'public'),
         hashtags = famo_private.p4_extract_hashtags(v_cap, NULL), updated_at = now()
   WHERE id = p_post_id;
  RETURN jsonb_build_object('success', true);
END $$;

-- ---------------------------------------------------------------------
-- I. create_post + audio list
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_post(
  p_type text, p_caption text, p_media_url text, p_thumbnail_url text, p_visibility text,
  p_duration_seconds numeric DEFAULT NULL, p_audio_track_id uuid DEFAULT NULL, p_audio_volume numeric DEFAULT 1,
  p_hashtags text[] DEFAULT NULL, p_language text DEFAULT NULL, p_country_code text DEFAULT NULL,
  p_filter_preset text DEFAULT NULL, p_text_overlays jsonb DEFAULT NULL,
  p_trim_start_sec numeric DEFAULT NULL, p_trim_end_sec numeric DEFAULT NULL, p_request_id text DEFAULT NULL,
  p_original_audio boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_type text := lower(btrim(coalesce(p_type, '')));
  v_vis text := lower(btrim(coalesce(nullif(p_visibility, ''), 'public')));
  v_cap text := nullif(btrim(coalesce(p_caption, '')), '');
  v_media text := nullif(btrim(coalesce(p_media_url, '')), '');
  v_thumb text := nullif(btrim(coalesce(p_thumbnail_url, '')), '');
  v_media_path text; v_thumb_path text; v_err text;
  v_dur int;
  v_prof public.profiles;
  v_lang text; v_country text;
  v_hashtags text[];
  v_volume numeric := greatest(0, least(coalesce(p_audio_volume, 1), 1));
  v_id bigint;
  v_req text := nullif(btrim(coalesce(p_request_id, '')), '');
  v_filter text := nullif(btrim(coalesce(p_filter_preset, '')), '');
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'not_authenticated'); END IF;
  IF v_req IS NOT NULL AND char_length(v_req) > 100 THEN RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_request_id'); END IF;

  -- idempotency
  IF v_req IS NOT NULL THEN
    SELECT id INTO v_id FROM public.posts WHERE user_id = v_uid AND request_id = v_req;
    IF FOUND THEN RETURN jsonb_build_object('success', true, 'post_id', v_id, 'error', NULL, 'duplicate', true); END IF;
  END IF;

  IF v_type = 'image' THEN v_type := 'photo'; END IF;
  IF v_type NOT IN ('photo', 'video', 'text') THEN RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_type'); END IF;
  IF v_vis NOT IN ('public', 'followers', 'private') THEN RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_visibility'); END IF;
  IF v_cap IS NOT NULL AND char_length(v_cap) > 2200 THEN RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'caption_too_long'); END IF;
  IF v_type = 'text' AND v_cap IS NULL THEN RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'caption_required'); END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR coalesce(v_prof.is_blocked, false) THEN RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'account_unavailable'); END IF;
  IF EXISTS (SELECT 1 FROM public.post_posting_bans b WHERE b.user_id = v_uid AND (b.expires_at IS NULL OR b.expires_at > now())) THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'posting_banned');
  END IF;
  IF (SELECT count(*) FROM public.posts WHERE user_id = v_uid AND created_at > now() - interval '1 hour') >= 30 THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'rate_limited');
  END IF;

  -- media
  IF v_type = 'text' THEN
    v_media := NULL; v_thumb := NULL;
  ELSE
    IF v_media IS NULL THEN RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'media_required'); END IF;
    v_media_path := famo_private.p4_media_path(v_media, v_uid);
    IF v_media_path IS NULL THEN RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_media_url'); END IF;
    v_err := famo_private.p4_media_check(v_media_path, CASE WHEN v_type = 'video' THEN 'video' ELSE 'image' END);
    IF v_err IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', v_err); END IF;
    IF v_thumb IS NOT NULL THEN
      v_thumb_path := famo_private.p4_media_path(v_thumb, v_uid);
      IF v_thumb_path IS NULL THEN RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_thumbnail_url'); END IF;
      v_err := famo_private.p4_media_check(v_thumb_path, 'image');
      IF v_err IS NOT NULL THEN RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'thumbnail_' || v_err); END IF;
    END IF;
  END IF;

  -- duration / trim
  IF p_duration_seconds IS NOT NULL THEN
    IF p_duration_seconds < 0 OR (v_type = 'video' AND p_duration_seconds > 182) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_duration');
    END IF;
    v_dur := round(p_duration_seconds)::int;
  END IF;
  IF v_type <> 'video' THEN
    p_trim_start_sec := NULL; p_trim_end_sec := NULL;
  ELSE
    IF (p_trim_start_sec IS NOT NULL AND p_trim_start_sec < 0) OR (p_trim_end_sec IS NOT NULL AND p_trim_end_sec < 0)
       OR (p_trim_start_sec IS NOT NULL AND p_trim_end_sec IS NOT NULL AND p_trim_end_sec <= p_trim_start_sec) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_trim');
    END IF;
  END IF;

  -- licensed audio
  IF p_audio_track_id IS NOT NULL THEN
    IF v_type = 'text' THEN RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'audio_not_supported'); END IF;
    IF NOT famo_private.p4_track_postable(p_audio_track_id, false) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'audio_not_available');
    END IF;
    IF famo_private.p4_is_business(v_uid) AND NOT famo_private.p4_track_postable(p_audio_track_id, true) THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'audio_not_commercial');
    END IF;
  END IF;

  -- filter / overlays
  IF v_filter IS NOT NULL AND (char_length(v_filter) > 40 OR v_filter !~ '^[a-z0-9_-]+$') THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_filter');
  END IF;
  IF p_text_overlays IS NOT NULL THEN
    IF jsonb_typeof(p_text_overlays) <> 'array' OR jsonb_array_length(p_text_overlays) > 20 OR length(p_text_overlays::text) > 12000 THEN
      RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'invalid_overlays');
    END IF;
  END IF;

  -- language / country / hashtags
  v_lang := lower(left(nullif(btrim(coalesce(p_language, v_prof.settings->>'language', '')), ''), 10));
  v_country := upper(left(nullif(btrim(coalesce(p_country_code, v_prof.living_in_country_code, v_prof.from_country_code, '')), ''), 2));
  IF v_country IS NOT NULL AND v_country !~ '^[A-Z]{2}$' THEN v_country := NULL; END IF;
  v_hashtags := famo_private.p4_extract_hashtags(v_cap, p_hashtags);

  BEGIN
    INSERT INTO public.posts (user_id, type, caption, media_url, thumbnail_url, duration_seconds, is_public, visibility,
                              audio_track_id, audio_volume, original_audio, language, country_code, hashtags, filter_preset,
                              text_overlays, trim_start_sec, trim_end_sec, request_id, moderation_status)
    VALUES (v_uid, v_type, v_cap, v_media, v_thumb, v_dur, (v_vis = 'public'), v_vis,
            p_audio_track_id, v_volume, coalesce(p_original_audio, true), v_lang, v_country, v_hashtags, v_filter,
            p_text_overlays, p_trim_start_sec, p_trim_end_sec, v_req, 'approved')
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    SELECT id INTO v_id FROM public.posts WHERE user_id = v_uid AND request_id = v_req;
    IF FOUND THEN RETURN jsonb_build_object('success', true, 'post_id', v_id, 'error', NULL, 'duplicate', true); END IF;
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', 'conflict');
  WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'post_id', NULL, 'error', SQLERRM);
  END;
  RETURN jsonb_build_object('success', true, 'post_id', v_id, 'error', NULL);
END $$;

CREATE OR REPLACE FUNCTION public.list_post_audio_tracks(
  p_search text DEFAULT NULL, p_category text DEFAULT NULL, p_commercial_only boolean DEFAULT false)
RETURNS SETOF public.platform_audio_tracks
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT t.* FROM public.list_platform_audio_tracks('posts', p_category, p_search, p_commercial_only) t
  WHERE t.allowed_in_posts AND NOT t.is_muted_dmca AND t.is_active;
$$;

-- ---------------------------------------------------------------------
-- J. Admin
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_feed_weights()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM famo_private.p4_require_staff();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'key', w.key, 'value', w.value, 'description', w.description,
      'min_value', w.min_value, 'max_value', w.max_value, 'updated_by', w.updated_by, 'updated_at', w.updated_at)
    ORDER BY w.key) FROM public.feed_algorithm_weights w), '[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.admin_set_feed_weight(p_key text, p_value numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_row public.feed_algorithm_weights;
BEGIN
  PERFORM famo_private.p4_require_admin();
  SELECT * INTO v_row FROM public.feed_algorithm_weights WHERE key = p_key FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'unknown_key'); END IF;
  IF p_value IS NULL OR p_value < v_row.min_value OR p_value > v_row.max_value THEN
    RETURN jsonb_build_object('success', false, 'error', 'value_out_of_range', 'min', v_row.min_value, 'max', v_row.max_value);
  END IF;
  UPDATE public.feed_algorithm_weights SET value = p_value, updated_by = auth.uid(), updated_at = now() WHERE key = p_key;
  PERFORM famo_private.p4_audit('p4_set_feed_weight', NULL,
    jsonb_build_object('key', p_key, 'old_value', v_row.value, 'new_value', p_value));
  RETURN jsonb_build_object('success', true, 'key', p_key, 'value', p_value, 'old_value', v_row.value);
END $$;

CREATE OR REPLACE FUNCTION public.admin_list_post_reports(p_status text DEFAULT 'open', p_limit int DEFAULT 50, p_offset int DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_status text := lower(btrim(coalesce(p_status, 'open')));
  v_limit int := greatest(1, least(coalesce(p_limit, 50), 200));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_total bigint; v_items jsonb;
BEGIN
  PERFORM famo_private.p4_require_staff();
  IF v_status = 'open' THEN v_status := 'pending'; END IF;
  IF v_status = 'all' THEN v_status := NULL; END IF;
  SELECT count(*) INTO v_total FROM public.post_reports r WHERE v_status IS NULL OR r.status = v_status;
  SELECT coalesce(jsonb_agg(x.j ORDER BY x.created_at DESC, x.id DESC), '[]'::jsonb) INTO v_items FROM (
    SELECT r.id, r.created_at, jsonb_build_object(
      'id', r.id, 'post_id', r.post_id, 'reason', r.reason, 'details', r.details, 'status', r.status,
      'admin_note', r.admin_note, 'resolved_action', r.resolved_action, 'created_at', r.created_at, 'reviewed_at', r.reviewed_at,
      'reporter', famo_private.p4_author_json(r.reporter_id),
      'open_reports_on_post', (SELECT count(*) FROM public.post_reports y WHERE y.post_id = r.post_id AND y.status = 'pending'),
      'post', (SELECT jsonb_build_object('id', p.id, 'type', p.type, 'caption', p.caption, 'media_url', p.media_url,
                 'thumbnail_url', p.thumbnail_url, 'is_active', p.is_active, 'moderation_status', p.moderation_status,
                 'hidden_reason', p.hidden_reason, 'created_at', p.created_at, 'author', famo_private.p4_author_json(p.user_id))
               FROM public.posts p WHERE p.id = r.post_id)) AS j
    FROM public.post_reports r WHERE v_status IS NULL OR r.status = v_status
    ORDER BY r.created_at DESC, r.id DESC LIMIT v_limit OFFSET v_offset) x;
  RETURN jsonb_build_object('total', v_total, 'items', v_items);
END $$;

CREATE OR REPLACE FUNCTION public.admin_resolve_post_report(p_report_id bigint, p_action text, p_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_rep public.post_reports; v_author uuid; v_threshold int; v_open int; v_affected int := 0;
BEGIN
  PERFORM famo_private.p4_require_staff();
  IF v_action NOT IN ('dismiss', 'hide_post', 'delete_post', 'ban_author_posts') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_action');
  END IF;
  SELECT * INTO v_rep FROM public.post_reports WHERE id = p_report_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'report_not_found'); END IF;
  SELECT user_id INTO v_author FROM public.posts WHERE id = v_rep.post_id;

  IF v_action = 'dismiss' THEN
    UPDATE public.post_reports SET status = 'dismissed', admin_note = v_note, reviewed_by = v_actor,
           reviewed_at = now(), resolved_action = 'dismiss' WHERE id = p_report_id;
    SELECT coalesce((SELECT nullif(btrim(value), '')::int FROM public.app_settings WHERE key = 'post_auto_hide_report_threshold'), 5) INTO v_threshold;
    SELECT count(DISTINCT reporter_id) INTO v_open FROM public.post_reports WHERE post_id = v_rep.post_id AND status = 'pending';
    UPDATE public.posts SET moderation_status = 'approved', hidden_reason = NULL
      WHERE id = v_rep.post_id AND moderation_status = 'pending_review' AND hidden_reason = 'auto_reports' AND v_open < v_threshold;
  ELSE
    IF v_action = 'hide_post' THEN
      UPDATE public.posts SET moderation_status = 'hidden', hidden_reason = coalesce(v_note, 'report_hidden') WHERE id = v_rep.post_id;
      v_affected := 1;
    ELSIF v_action = 'delete_post' THEN
      UPDATE public.posts SET is_active = false, moderation_status = 'removed', hidden_reason = coalesce(v_note, 'report_removed') WHERE id = v_rep.post_id;
      v_affected := 1;
    ELSE
      IF v_author IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'post_not_found'); END IF;
      UPDATE public.posts SET moderation_status = 'hidden', hidden_reason = coalesce(v_note, 'author_banned')
        WHERE user_id = v_author AND is_active AND moderation_status <> 'removed';
      GET DIAGNOSTICS v_affected = ROW_COUNT;
      INSERT INTO public.post_posting_bans (user_id, reason, banned_by) VALUES (v_author, coalesce(v_note, 'report'), v_actor)
        ON CONFLICT (user_id) DO UPDATE SET reason = EXCLUDED.reason, banned_by = EXCLUDED.banned_by, created_at = now(), expires_at = NULL;
    END IF;
    UPDATE public.post_reports SET status = 'resolved', admin_note = v_note, reviewed_by = v_actor,
           reviewed_at = now(), resolved_action = v_action
     WHERE post_id = v_rep.post_id AND status = 'pending';
  END IF;
  PERFORM famo_private.p4_audit('p4_resolve_post_report', v_author,
    jsonb_build_object('report_id', p_report_id, 'post_id', v_rep.post_id, 'action', v_action, 'note', v_note, 'posts_affected', v_affected));
  RETURN jsonb_build_object('success', true, 'action', v_action, 'posts_affected', v_affected);
END $$;

CREATE OR REPLACE FUNCTION public.admin_list_posts(p_search text DEFAULT NULL, p_status text DEFAULT NULL, p_limit int DEFAULT 50, p_offset int DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_status text := lower(nullif(btrim(coalesce(p_status, '')), ''));
  v_limit int := greatest(1, least(coalesce(p_limit, 50), 200));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_total bigint; v_items jsonb;
BEGIN
  PERFORM famo_private.p4_require_staff();
  IF v_status = 'all' THEN v_status := NULL; END IF;
  IF v_status IS NOT NULL AND v_status NOT IN ('approved', 'pending_review', 'hidden', 'removed', 'inactive') THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;

  SELECT count(*) INTO v_total
    FROM public.posts p JOIN public.profiles a ON a.id = p.user_id
    WHERE (v_status IS NULL
           OR (v_status = 'inactive' AND NOT p.is_active)
           OR (v_status <> 'inactive' AND p.moderation_status = v_status))
      AND (v_search IS NULL OR p.caption ILIKE '%' || v_search || '%' OR a.name ILIKE '%' || v_search || '%'
           OR p.id::text = v_search OR a.profile_id::text = v_search OR p.user_id::text = v_search);

  SELECT coalesce(jsonb_agg(famo_private.p4_post_card(r.id, auth.uid(), NULL)
      || jsonb_build_object('is_active', r.is_active, 'hidden_reason', r.hidden_reason,
           'open_reports', (SELECT count(*) FROM public.post_reports y WHERE y.post_id = r.id AND y.status = 'pending'))
      ORDER BY r.created_at DESC, r.id DESC), '[]'::jsonb) INTO v_items
  FROM (SELECT p.id, p.is_active, p.hidden_reason, p.created_at
        FROM public.posts p JOIN public.profiles a ON a.id = p.user_id
        WHERE (v_status IS NULL
               OR (v_status = 'inactive' AND NOT p.is_active)
               OR (v_status <> 'inactive' AND p.moderation_status = v_status))
          AND (v_search IS NULL OR p.caption ILIKE '%' || v_search || '%' OR a.name ILIKE '%' || v_search || '%'
               OR p.id::text = v_search OR a.profile_id::text = v_search OR p.user_id::text = v_search)
        ORDER BY p.created_at DESC, p.id DESC LIMIT v_limit OFFSET v_offset) r;  RETURN jsonb_build_object('total', v_total, 'items', v_items);
END $$;

CREATE OR REPLACE FUNCTION public.admin_set_post_moderation(p_post_id bigint, p_status text, p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_status text := lower(btrim(coalesce(p_status, ''))); v_reason text := nullif(btrim(coalesce(p_reason, '')), ''); v_old public.posts;
BEGIN
  PERFORM famo_private.p4_require_staff();
  IF v_status NOT IN ('approved', 'pending_review', 'hidden', 'removed') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_status');
  END IF;
  SELECT * INTO v_old FROM public.posts WHERE id = p_post_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'post_not_found'); END IF;
  UPDATE public.posts SET
      moderation_status = v_status,
      hidden_reason = CASE WHEN v_status = 'approved' THEN NULL ELSE coalesce(v_reason, hidden_reason) END,
      is_active = CASE WHEN v_status = 'removed' THEN false
                       WHEN v_status = 'approved' AND v_old.moderation_status = 'removed' THEN true
                       ELSE is_active END,
      updated_at = now()
    WHERE id = p_post_id;
  IF v_status = 'approved' THEN
    UPDATE public.post_reports SET status = 'dismissed', reviewed_by = auth.uid(), reviewed_at = now(),
           admin_note = coalesce(v_reason, admin_note), resolved_action = 'approve'
     WHERE post_id = p_post_id AND status = 'pending';
  END IF;
  PERFORM famo_private.p4_audit('p4_set_post_moderation', v_old.user_id,
    jsonb_build_object('post_id', p_post_id, 'old_status', v_old.moderation_status, 'new_status', v_status, 'reason', v_reason));
  RETURN jsonb_build_object('success', true, 'post_id', p_post_id, 'status', v_status);
END $$;

CREATE OR REPLACE FUNCTION public.admin_set_post_promoted(p_post_id bigint, p_promoted boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_author uuid;
BEGIN
  PERFORM famo_private.p4_require_admin();
  UPDATE public.posts SET is_promoted = coalesce(p_promoted, false), updated_at = now() WHERE id = p_post_id RETURNING user_id INTO v_author;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'post_not_found'); END IF;
  PERFORM famo_private.p4_audit('p4_set_post_promoted', v_author, jsonb_build_object('post_id', p_post_id, 'promoted', coalesce(p_promoted, false)));
  RETURN jsonb_build_object('success', true, 'post_id', p_post_id, 'promoted', coalesce(p_promoted, false));
END $$;

CREATE OR REPLACE FUNCTION public.admin_set_posting_ban(p_user_id uuid, p_banned boolean, p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM famo_private.p4_require_staff();
  IF coalesce(p_banned, false) THEN
    INSERT INTO public.post_posting_bans (user_id, reason, banned_by) VALUES (p_user_id, nullif(btrim(coalesce(p_reason, '')), ''), auth.uid())
      ON CONFLICT (user_id) DO UPDATE SET reason = EXCLUDED.reason, banned_by = EXCLUDED.banned_by, created_at = now(), expires_at = NULL;
  ELSE
    DELETE FROM public.post_posting_bans WHERE user_id = p_user_id;
  END IF;
  PERFORM famo_private.p4_audit('p4_set_posting_ban', p_user_id, jsonb_build_object('banned', coalesce(p_banned, false), 'reason', p_reason));
  RETURN jsonb_build_object('success', true, 'user_id', p_user_id, 'banned', coalesce(p_banned, false));
END $$;

CREATE OR REPLACE FUNCTION public.admin_feed_stats()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM famo_private.p4_require_staff();
  RETURN jsonb_build_object(
    'posts_today', (SELECT count(*) FROM public.posts WHERE created_at >= date_trunc('day', now())),
    'posts_7d', (SELECT count(*) FROM public.posts WHERE created_at >= now() - interval '7 days'),
    'posts_total', (SELECT count(*) FROM public.posts),
    'active_posts', (SELECT count(*) FROM public.posts WHERE is_active AND moderation_status = 'approved'),
    'pending_review', (SELECT count(*) FROM public.posts WHERE is_active AND moderation_status = 'pending_review'),
    'hidden_posts', (SELECT count(*) FROM public.posts WHERE moderation_status IN ('hidden', 'removed')),
    'reports_open', (SELECT count(*) FROM public.post_reports WHERE status = 'pending'),
    'reports_by_reason', coalesce((SELECT jsonb_object_agg(reason, n) FROM
        (SELECT coalesce(reason, 'other') AS reason, count(*) AS n FROM public.post_reports WHERE status = 'pending' GROUP BY 1) q), '{}'::jsonb),
    'top_posts', coalesce((SELECT jsonb_agg(t.j ORDER BY t.eng DESC) FROM (
        SELECT jsonb_build_object('id', p.id, 'type', p.type, 'caption', left(p.caption, 120), 'thumbnail_url', p.thumbnail_url,
                 'media_url', p.media_url, 'created_at', p.created_at, 'author', famo_private.p4_author_json(p.user_id),
                 'like_count', lk.n, 'comment_count', cm.n, 'share_count', sh.n, 'save_count', sv.n, 'gift_count', gf.n,
                 'view_count', coalesce(p.view_count, 0), 'engagement', (lk.n + cm.n * 2 + sh.n * 2 + sv.n + gf.n * 3 + coalesce(p.view_count, 0) * 0.1)) AS j,
               (lk.n + cm.n * 2 + sh.n * 2 + sv.n + gf.n * 3 + coalesce(p.view_count, 0) * 0.1) AS eng
        FROM public.posts p
        CROSS JOIN LATERAL (SELECT count(*) AS n FROM public.post_likes x WHERE x.post_id = p.id) lk
        CROSS JOIN LATERAL (SELECT count(*) AS n FROM public.post_comments x WHERE x.post_id = p.id AND x.is_active) cm
        CROSS JOIN LATERAL (SELECT count(*) AS n FROM public.post_shares x WHERE x.post_id = p.id) sh
        CROSS JOIN LATERAL (SELECT count(*) AS n FROM public.post_saves x WHERE x.post_id = p.id) sv
        CROSS JOIN LATERAL (SELECT count(*) AS n FROM public.post_gifts x WHERE x.post_id = p.id) gf
        WHERE p.is_active AND p.moderation_status = 'approved' AND p.created_at >= now() - interval '7 days'
        ORDER BY eng DESC LIMIT 10) t), '[]'::jsonb)
  );
END $$;

CREATE OR REPLACE FUNCTION public.get_my_post_capabilities()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'is_business', famo_private.p4_is_business(v_uid),
    'posting_banned', EXISTS (SELECT 1 FROM public.post_posting_bans b WHERE b.user_id = v_uid AND (b.expires_at IS NULL OR b.expires_at > now())),
    'posts_last_hour', (SELECT count(*) FROM public.posts WHERE user_id = v_uid AND created_at > now() - interval '1 hour'),
    'max_per_hour', 30);
END $$;

-- ---------------------------------------------------------------------
-- K. Grants for public RPCs (authenticated only)
-- ---------------------------------------------------------------------
DO $$
DECLARE s text;
BEGIN
  FOREACH s IN ARRAY ARRAY[
    'public.toggle_follow_user(uuid)',
    'public.get_ranked_feed_posts(text,integer,integer,text,text)',
    'public.get_post_by_id(bigint)',
    'public.get_user_posts(uuid,integer,integer)',
    'public.record_post_share(bigint)',
    'public.record_post_view_progress(bigint,integer,integer,boolean)',
    'public.get_post_comments(bigint,integer,integer)',
    'public.delete_post_comment(bigint)',
    'public.report_post(bigint,text,text)',
    'public.delete_my_post(bigint)',
    'public.update_my_post(bigint,text,text)',
    'public.create_post(text,text,text,text,text,numeric,uuid,numeric,text[],text,text,text,jsonb,numeric,numeric,text,boolean)',
    'public.list_post_audio_tracks(text,text,boolean)',
    'public.admin_get_feed_weights()',
    'public.admin_set_feed_weight(text,numeric)',
    'public.admin_list_post_reports(text,integer,integer)',
    'public.admin_resolve_post_report(bigint,text,text)',
    'public.admin_list_posts(text,text,integer,integer)',
    'public.admin_set_post_moderation(bigint,text,text)',
    'public.admin_set_post_promoted(bigint,boolean)',
    'public.admin_set_posting_ban(uuid,boolean,text)',
    'public.admin_feed_stats()',
    'public.get_my_post_capabilities()',
    'public.toggle_post_like(bigint)',
    'public.toggle_post_save(bigint)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', s);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', s);
  END LOOP;
END $$;




