-- Execute only after restoring the previous frontend. Refuses destructive rollback after real activity.
begin;
lock table public.user_follows,public.user_friends in share row exclusive mode;
do $$begin
 if exists((select to_jsonb(f) from public.user_friends f except select row_data from famo_private.connections_migration_backup where kind='friend') union all (select row_data from famo_private.connections_migration_backup where kind='friend' except select to_jsonb(f) from public.user_friends f)) then raise exception 'connections_rollback_requires_review_new_request_activity';end if;
 if exists((select follower_id,following_id from public.user_follows except select (row_data->>'follower_id')::uuid,(row_data->>'following_id')::uuid from famo_private.connections_migration_backup where kind='follow' except select (row_data->>'requester_id')::uuid,(row_data->>'addressee_id')::uuid from famo_private.connections_migration_backup where kind='friend' and row_data->>'status'='accepted' except select (row_data->>'addressee_id')::uuid,(row_data->>'requester_id')::uuid from famo_private.connections_migration_backup where kind='friend' and row_data->>'status'='accepted')) then raise exception 'connections_rollback_requires_review_new_follows';end if;
 if exists(select 1 from famo_private.connections_migration_backup b where b.kind='follow' and not exists(select 1 from public.user_follows f where f.follower_id=(b.row_data->>'follower_id')::uuid and f.following_id=(b.row_data->>'following_id')::uuid)) then raise exception 'connections_rollback_requires_review_unfollows';end if;
 if exists(select 1 from famo_private.connections_migration_backup b where b.kind='friend' and b.row_data->>'status'='accepted' and not famo_private.connections_mutual((b.row_data->>'requester_id')::uuid,(b.row_data->>'addressee_id')::uuid)) then raise exception 'connections_rollback_requires_review_changed_friendships';end if;
end$$;
drop trigger connections_block_guard on public.blocks;
drop trigger connections_block_signal on public.blocks;
drop trigger connections_follow_signal on public.user_follows;
drop policy if exists connections_follow_visibility on public.user_follows;
delete from public.user_follows f where not exists(select 1 from famo_private.connections_migration_backup b where b.kind='follow' and (b.row_data->>'follower_id')::uuid=f.follower_id and (b.row_data->>'following_id')::uuid=f.following_id);
CREATE OR REPLACE FUNCTION public.get_profile_social_stats(p_profile_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid;
  v_viewer_id uuid := auth.uid();
  v_followers bigint;
  v_following bigint;
  v_friends bigint;
  v_is_following boolean;
  v_friend_status text;
BEGIN
  SELECT id INTO v_user_id FROM profiles WHERE profile_id = p_profile_id;
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_found');
  END IF;

  SELECT COUNT(*) INTO v_followers FROM user_follows WHERE following_id = v_user_id;
  SELECT COUNT(*) INTO v_following FROM user_follows WHERE follower_id = v_user_id;
  SELECT COUNT(*) INTO v_friends FROM user_friends
  WHERE (requester_id = v_user_id OR addressee_id = v_user_id) AND status = 'accepted';

  -- هل الـ viewer بيتابع
  v_is_following := EXISTS(
    SELECT 1 FROM user_follows
    WHERE follower_id = v_viewer_id AND following_id = v_user_id
  );

  -- حالة الصداقة
  SELECT CASE
    WHEN status = 'accepted' THEN 'friends'
    WHEN status = 'pending' AND requester_id = v_viewer_id THEN 'pending_sent'
    WHEN status = 'pending' AND addressee_id = v_viewer_id THEN 'pending_received'
    ELSE 'none'
  END INTO v_friend_status
  FROM user_friends
  WHERE (requester_id = v_viewer_id AND addressee_id = v_user_id)
     OR (requester_id = v_user_id AND addressee_id = v_viewer_id)
  LIMIT 1;

  RETURN jsonb_build_object(
    'success', true,
    'followers', v_followers,
    'following', v_following,
    'friends', v_friends,
    'is_following', v_is_following,
    'friend_status', COALESCE(v_friend_status, 'none')
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.get_user_posts(p_profile_id bigint, p_limit integer DEFAULT 12, p_offset integer DEFAULT 0)
 RETURNS TABLE(post_id bigint, post_user_id uuid, post_user_name text, post_user_avatar text, post_user_profile_id bigint, post_type text, post_caption text, post_media_url text, post_thumbnail_url text, post_duration_seconds integer, post_view_count integer, like_count bigint, comment_count bigint, save_count bigint, share_count bigint, gift_count bigint, total_gems_from_gifts bigint, is_liked boolean, is_saved boolean, post_created_at timestamp with time zone, repost_of bigint, original_user_name text, original_user_profile_id bigint, is_pinned boolean, post_visibility text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_owner_id uuid;
  v_viewer_id uuid := auth.uid();
BEGIN
  SELECT pr.id INTO v_owner_id
  FROM profiles pr
  WHERE pr.profile_id = p_profile_id;

  IF v_owner_id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT
    p.id AS post_id,
    p.user_id AS post_user_id,
    pr.name AS post_user_name,
    pr.avatar_url AS post_user_avatar,
    pr.profile_id AS post_user_profile_id,
    p.type AS post_type,
    p.caption AS post_caption,
    p.media_url AS post_media_url,
    p.thumbnail_url AS post_thumbnail_url,
    p.duration_seconds AS post_duration_seconds,
    p.view_count AS post_view_count,
    COUNT(DISTINCT pl.id)::bigint AS like_count,
    COUNT(DISTINCT pc.id)::bigint AS comment_count,
    COUNT(DISTINCT ps.id)::bigint AS save_count,
    COUNT(DISTINCT psh.id)::bigint AS share_count,
    COUNT(DISTINCT pg.id)::bigint AS gift_count,
    COALESCE(SUM(pg.gems_awarded), 0)::bigint AS total_gems_from_gifts,
    EXISTS(SELECT 1 FROM post_likes pl2 WHERE pl2.post_id = p.id AND pl2.user_id = v_viewer_id) AS is_liked,
    EXISTS(SELECT 1 FROM post_saves ps2 WHERE ps2.post_id = p.id AND ps2.user_id = v_viewer_id) AS is_saved,
    p.created_at AS post_created_at,
    p.repost_of,
    opr.name AS original_user_name,
    opr.profile_id AS original_user_profile_id,
    COALESCE(p.is_pinned, false) AS is_pinned,
    COALESCE(p.visibility, 'public') AS post_visibility
  FROM posts p
  JOIN profiles pr ON pr.id = p.user_id
  LEFT JOIN posts op ON op.id = p.repost_of
  LEFT JOIN profiles opr ON opr.id = op.user_id
  LEFT JOIN post_likes pl ON pl.post_id = p.id
  LEFT JOIN post_comments pc ON pc.post_id = p.id AND pc.is_active = true
  LEFT JOIN post_saves ps ON ps.post_id = p.id
  LEFT JOIN post_shares psh ON psh.post_id = p.id
  LEFT JOIN post_gifts pg ON pg.post_id = p.id
  WHERE p.user_id = v_owner_id
    AND p.is_active = true
    AND (
      COALESCE(p.visibility, 'public') = 'public'
      OR p.user_id = v_viewer_id
      OR (COALESCE(p.visibility, 'public') = 'friends' AND EXISTS(
        SELECT 1 FROM user_friends uf
        WHERE ((uf.requester_id = v_viewer_id AND uf.addressee_id = v_owner_id)
           OR (uf.requester_id = v_owner_id AND uf.addressee_id = v_viewer_id))
        AND uf.status = 'accepted'
      ))
      OR (COALESCE(p.visibility, 'public') = 'followers' AND EXISTS(
        SELECT 1 FROM user_follows uf2
        WHERE uf2.follower_id = v_viewer_id AND uf2.following_id = v_owner_id
      ))
    )
  GROUP BY p.id, pr.name, pr.avatar_url, pr.profile_id, opr.name, opr.profile_id
  ORDER BY COALESCE(p.is_pinned, false) DESC, p.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.handle_friend_request(p_target_id uuid, p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing record;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_user_id = p_target_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_friend_self');
  END IF;

  -- نشوف لو فيه request موجود
  SELECT * INTO v_existing FROM user_friends
  WHERE (requester_id = v_user_id AND addressee_id = p_target_id)
     OR (requester_id = p_target_id AND addressee_id = v_user_id);

  IF p_action = 'send' THEN
    IF v_existing IS NOT NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'request_already_exists', 'status', v_existing.status);
    END IF;
    INSERT INTO user_friends (requester_id, addressee_id, status)
    VALUES (v_user_id, p_target_id, 'pending');
    RETURN jsonb_build_object('success', true, 'status', 'pending');

  ELSIF p_action = 'cancel' THEN
    IF v_existing IS NULL OR v_existing.requester_id != v_user_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'request_not_found');
    END IF;
    DELETE FROM user_friends WHERE id = v_existing.id;
    RETURN jsonb_build_object('success', true, 'status', 'cancelled');

  ELSIF p_action = 'accept' THEN
    IF v_existing IS NULL OR v_existing.addressee_id != v_user_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'request_not_found');
    END IF;
    UPDATE user_friends SET status = 'accepted', updated_at = now() WHERE id = v_existing.id;
    RETURN jsonb_build_object('success', true, 'status', 'accepted');

  ELSIF p_action = 'reject' THEN
    IF v_existing IS NULL OR v_existing.addressee_id != v_user_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'request_not_found');
    END IF;
    UPDATE user_friends SET status = 'rejected', updated_at = now() WHERE id = v_existing.id;
    RETURN jsonb_build_object('success', true, 'status', 'rejected');

  ELSIF p_action = 'unfriend' THEN
    IF v_existing IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_friends');
    END IF;
    DELETE FROM user_friends WHERE id = v_existing.id;
    RETURN jsonb_build_object('success', true, 'status', 'unfriended');
  END IF;

  RETURN jsonb_build_object('success', false, 'error', 'invalid_action');
END;
$function$
;
CREATE OR REPLACE FUNCTION public.toggle_follow(p_target_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing bigint;
  v_follower_count bigint;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_user_id = p_target_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_follow_self');
  END IF;

  SELECT id INTO v_existing FROM user_follows
  WHERE follower_id = v_user_id AND following_id = p_target_id;

  IF v_existing IS NOT NULL THEN
    DELETE FROM user_follows WHERE id = v_existing;
    SELECT COUNT(*) INTO v_follower_count FROM user_follows WHERE following_id = p_target_id;
    RETURN jsonb_build_object('success', true, 'following', false, 'follower_count', v_follower_count);
  ELSE
    INSERT INTO user_follows (follower_id, following_id) VALUES (v_user_id, p_target_id);
    SELECT COUNT(*) INTO v_follower_count FROM user_follows WHERE following_id = p_target_id;
    RETURN jsonb_build_object('success', true, 'following', true, 'follower_count', v_follower_count);
  END IF;
END;
$function$
;
grant execute on function public.toggle_follow(uuid),public.handle_friend_request(uuid,text),public.get_profile_social_stats(bigint) to public,anon,authenticated;
grant all on public.user_follows,public.user_friends to anon,authenticated;
drop function public.connections_v1(text,jsonb);
drop function famo_private.connections_command(text,jsonb);
drop function famo_private.connections_stats(uuid,uuid);
alter publication supabase_realtime drop table public.connection_signals;
drop table public.connection_signals;
drop function famo_private.connection_signal_visible(uuid);
drop function famo_private.connections_block_guard();
drop function famo_private.connections_signal();
drop function famo_private.connections_allowed(uuid,uuid);
drop function famo_private.connections_mutual(uuid,uuid);
drop index public.connections_following_lookup;
drop table famo_private.connections_migration_backup;
commit;
