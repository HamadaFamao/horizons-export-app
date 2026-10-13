-- LOCAL CANDIDATE ONLY. Apply only through the guarded installer to a disposable database.
-- Existing admission, Staff, Family and A11 public identity contracts; no Gift settlement mutation.

CREATE OR REPLACE VIEW public.v_gift_catalog WITH (security_barrier=true, security_invoker=true) AS
SELECT id,
    code,
    name_en,
    name_ar,
    icon_url,
    cost,
    gems_awarded AS reward_gems,
    reward_level,
    is_active,
    sort_order,
    created_at
   FROM gift_catalog
  WHERE is_active = true
  ORDER BY sort_order, id;
REVOKE ALL ON public.v_gift_catalog FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_gift_catalog TO anon, authenticated;

CREATE OR REPLACE VIEW public.v_active_gift_catalog WITH (security_barrier=true, security_invoker=true) AS
SELECT id,
    code,
    name_en,
    name_ar,
    icon_url,
    cost,
    gems_awarded AS reward_gems,
    reward_level,
    sort_order,
    is_active,
    created_at,
    is_profile_gift_enabled,
    is_room_gift_enabled,
    category,
    bag_only,
    is_vip_only,
    is_lucky,
    animation_type,
    effect_level,
    animation_asset_url,
    animation_duration_ms
   FROM gift_catalog
  WHERE is_active = true;
REVOKE ALL ON public.v_active_gift_catalog FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_active_gift_catalog TO anon, authenticated;

CREATE OR REPLACE VIEW public.vw_discover WITH (security_barrier=true, security_invoker=true) AS
SELECT profile_id,
    name,
    gender,
    age,
    avatar_url,
    living_in,
    created_at
   FROM profiles p
  WHERE famo_private.quality_can_browse() AND (NOT famo_private.quality_enabled() OR famo_private.quality_complete(id));
REVOKE ALL ON public.vw_discover FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.vw_discover TO anon, authenticated;

CREATE OR REPLACE VIEW public.v_active_vip WITH (security_barrier=true, security_invoker=true) AS
SELECT id AS user_id,
    vip_number,
    vip_until,
    vip_until > now() AS is_active_vip
   FROM public.v_user_profile_public
  WHERE is_vip = true;
REVOKE ALL ON public.v_active_vip FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_active_vip TO anon, authenticated;

CREATE OR REPLACE VIEW public.v_active_recharge_agents_dropdown WITH (security_barrier=true, security_invoker=true) AS
SELECT ra.id,
    ra.profile_id,
    COALESCE(p.name, ra.name) AS name,
    ra.country_code,
    ra.contact_info
   FROM recharge_agents ra
     LEFT JOIN profiles p ON p.profile_id = ra.profile_id
  WHERE ra.is_active = true
  ORDER BY (COALESCE(p.name, ra.name));
REVOKE ALL ON public.v_active_recharge_agents_dropdown FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_active_recharge_agents_dropdown TO authenticated;

CREATE OR REPLACE VIEW public.v_live_room_participants WITH (security_barrier=true, security_invoker=true) AS
SELECT p.room_id,
    p.user_id,
    p.joined_at,
    p.last_seen_at,
    p.left_at,
    COALESCE(pr.name, 'User'::text) AS display_name,
    pr.avatar_url
   FROM live_room_participants p
     LEFT JOIN public.v_user_profile_public pr ON pr.id = p.user_id;
REVOKE ALL ON public.v_live_room_participants FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_room_participants TO authenticated;

CREATE OR REPLACE VIEW public.v_live_room_mic_requests WITH (security_barrier=true, security_invoker=true) AS
SELECT r.id,
    r.room_id,
    r.user_id,
    r.status,
    r.created_at,
    r.decided_at,
    r.decided_by,
    r.note,
    COALESCE(NULLIF(pr.name, ''::text), 'User'::text) AS requester_name,
    pr.avatar_url AS requester_avatar
   FROM live_room_mic_requests r
     LEFT JOIN public.v_user_profile_public pr ON pr.id = r.user_id;
REVOKE ALL ON public.v_live_room_mic_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_room_mic_requests TO authenticated;

CREATE OR REPLACE VIEW public.v_live_room_mic_seat_earnings WITH (security_barrier=true, security_invoker=true) AS
SELECT s.room_id,
    s.seat_no,
    s.user_id,
    s.occupied_at,
    COALESCE(sum(e.coins_spent), 0::bigint) AS coins_received_since_seat,
    COALESCE(sum(e.gems_awarded), 0::bigint) AS gems_received_since_seat,
    count(e.id) AS gifts_count_since_seat
   FROM live_room_mic_seats s
     LEFT JOIN live_room_gift_events e ON e.room_id = s.room_id AND e.receiver_id = s.user_id AND s.user_id IS NOT NULL AND s.occupied_at IS NOT NULL AND e.created_at >= s.occupied_at
  WHERE public.room_admission_access(s.room_id)
  GROUP BY s.room_id, s.seat_no, s.user_id, s.occupied_at;
REVOKE ALL ON public.v_live_room_mic_seat_earnings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_room_mic_seat_earnings TO authenticated;

CREATE OR REPLACE VIEW public.v_live_room_gift_events_full WITH (security_barrier=true, security_invoker=true) AS
SELECT e.id,
    e.room_id,
    e.sender_id,
    e.receiver_id,
    e.gift_id,
    e.sent_gift_id,
    e.coins_spent,
    e.gems_awarded,
    e.created_at,
    g.code AS gift_code,
    g.name_en AS gift_name_en,
    g.name_ar AS gift_name_ar,
    g.icon_url,
    g.animation_type,
    g.animation_asset_url,
    g.animation_asset_type,
    g.animation_duration_ms,
    g.effect_level,
    g.display_size,
    g.show_in_room_chat,
    g.show_in_room_overlay,
    g.show_in_global_ticker,
    g.overlay_image_url,
    g.ticker_image_url,
    g.sound_key,
    sp.name AS sender_name,
    sp.avatar_url AS sender_avatar,
    rp.name AS receiver_name,
    rp.avatar_url AS receiver_avatar
   FROM live_room_gift_events e
     LEFT JOIN gift_catalog g ON g.id = e.gift_id
     LEFT JOIN public.v_user_profile_public sp ON sp.id = e.sender_id
     LEFT JOIN public.v_user_profile_public rp ON rp.id = e.receiver_id;
REVOKE ALL ON public.v_live_room_gift_events_full FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_room_gift_events_full TO authenticated;

CREATE OR REPLACE VIEW public.v_room_top_receivers_24h WITH (security_barrier=true, security_invoker=true) AS
SELECT room_id,
    receiver_id AS user_id,
    sum(COALESCE(gems_awarded, 0)) AS gems_received_24h,
    sum(COALESCE(coins_spent, 0)) AS coins_caused_24h,
    max(created_at) AS last_at
   FROM live_room_gift_events e
  WHERE created_at >= (now() - '24:00:00'::interval)
  GROUP BY room_id, receiver_id;
REVOKE ALL ON public.v_room_top_receivers_24h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_room_top_receivers_24h TO authenticated;

CREATE OR REPLACE VIEW public.v_room_top_senders_24h WITH (security_barrier=true, security_invoker=true) AS
SELECT room_id,
    sender_id AS user_id,
    sum(COALESCE(coins_spent, 0)) AS coins_sent_24h,
    sum(COALESCE(gems_awarded, 0)) AS gems_generated_24h,
    max(created_at) AS last_at
   FROM live_room_gift_events e
  WHERE created_at >= (now() - '24:00:00'::interval)
  GROUP BY room_id, sender_id;
REVOKE ALL ON public.v_room_top_senders_24h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_room_top_senders_24h TO authenticated;

CREATE OR REPLACE VIEW public.v_room_top_senders_alltime WITH (security_barrier=true, security_invoker=true) AS
SELECT room_id,
    sender_id,
    COALESCE(sum(coins_spent), 0::bigint) AS total_coins,
    count(*) AS gifts_count,
    max(created_at) AS last_at
   FROM live_room_gift_events
  GROUP BY room_id, sender_id;
REVOKE ALL ON public.v_room_top_senders_alltime FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_room_top_senders_alltime TO authenticated;

CREATE OR REPLACE VIEW public.v_room_top_receivers_alltime WITH (security_barrier=true, security_invoker=true) AS
SELECT room_id,
    receiver_id,
    COALESCE(sum(gems_awarded), 0::bigint) AS total_gems,
    count(*) AS gifts_count,
    max(created_at) AS last_at
   FROM live_room_gift_events
  GROUP BY room_id, receiver_id;
REVOKE ALL ON public.v_room_top_receivers_alltime FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_room_top_receivers_alltime TO authenticated;

CREATE OR REPLACE VIEW public.v_live_rooms_rank_1h WITH (security_barrier=true, security_invoker=true) AS
SELECT r.id AS room_id,
    r.title,
    r.avatar_url,
    r.owner_user_id,
    r.is_locked,
    r.max_mics,
    r.is_active,
    COALESCE(sum(e.coins_spent), 0::bigint) AS coins_1h,
    COALESCE(sum(e.gems_awarded), 0::bigint) AS gems_1h,
    max(e.created_at) AS last_gift_at
   FROM live_rooms r
     LEFT JOIN live_room_gift_events e ON e.room_id = r.id AND e.created_at >= (now() - '01:00:00'::interval)
  WHERE r.is_active = true AND r.visibility = 'public'::text AND public.room_admission_access(r.id)
  GROUP BY r.id;
REVOKE ALL ON public.v_live_rooms_rank_1h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_rooms_rank_1h TO authenticated;

CREATE OR REPLACE VIEW public.v_live_rooms_rank_24h WITH (security_barrier=true, security_invoker=true) AS
SELECT r.id AS room_id,
    r.title,
    r.avatar_url,
    r.owner_user_id,
    r.is_locked,
    r.max_mics,
    r.is_active,
    COALESCE(sum(e.coins_spent), 0::bigint) AS coins_24h,
    COALESCE(sum(e.gems_awarded), 0::bigint) AS gems_24h,
    max(e.created_at) AS last_gift_at
   FROM live_rooms r
     LEFT JOIN live_room_gift_events e ON e.room_id = r.id AND e.created_at >= (now() - '24:00:00'::interval)
  WHERE r.is_active = true AND r.visibility = 'public'::text AND public.room_admission_access(r.id)
  GROUP BY r.id;
REVOKE ALL ON public.v_live_rooms_rank_24h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_rooms_rank_24h TO authenticated;

CREATE OR REPLACE VIEW public.v_rooms_by_gift_activity_24h WITH (security_barrier=true, security_invoker=true) AS
SELECT r.id AS room_id,
    r.title,
    r.avatar_url,
    r.owner_user_id,
    r.max_mics,
    r.is_locked,
    r.is_active,
    COALESCE(sum(e.coins_spent), 0::bigint) AS coins_24h,
    count(e.id) AS gifts_24h,
    max(e.created_at) AS last_gift_at
   FROM live_rooms r
     LEFT JOIN live_room_gift_events e ON e.room_id = r.id AND e.created_at >= (now() - '24:00:00'::interval)
  WHERE r.is_active = true AND r.visibility = 'public'::text AND public.room_admission_access(r.id)
  GROUP BY r.id;
REVOKE ALL ON public.v_rooms_by_gift_activity_24h FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_rooms_by_gift_activity_24h TO authenticated;

CREATE OR REPLACE VIEW public.v_user_agency WITH (security_barrier=true, security_invoker=false) AS
SELECT am.user_id,
    am.agency_id,
    a.name AS agency_name
   FROM agency_memberships am
     JOIN agencies a ON a.id = am.agency_id
  WHERE am.left_at IS NULL AND a.is_active AND a.banned_at IS NULL AND famo_private.quality_can_read_profile(am.user_id);
REVOKE ALL ON public.v_user_agency FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_user_agency TO anon, authenticated;

CREATE OR REPLACE VIEW public.v_agencies_with_members_count WITH (security_barrier=true, security_invoker=false) AS
SELECT a.id,
    a.name,
    a.owner_user_id,
    a.is_active,
    a.created_at,
    a.agency_code,
    a.banned_at,
    a.ban_reason,
    count(m.id) FILTER (WHERE m.left_at IS NULL) AS members_count
   FROM agencies a
     LEFT JOIN agency_memberships m ON m.agency_id = a.id
  WHERE auth.uid() IS NOT NULL AND (a.owner_user_id = auth.uid() OR public.is_staff_member())
  GROUP BY a.id;
REVOKE ALL ON public.v_agencies_with_members_count FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_agencies_with_members_count TO authenticated;

CREATE OR REPLACE VIEW public.v_agency_chat_map WITH (security_barrier=true, security_invoker=false) AS
SELECT c.id AS chat_id,
    a.id AS agency_id,
    a.owner_user_id
   FROM agency_chats c
     JOIN agencies a ON a.id = c.agency_id
  WHERE auth.uid() IS NOT NULL AND famo_private.chat_role(c.id) IS NOT NULL;
REVOKE ALL ON public.v_agency_chat_map FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_agency_chat_map TO authenticated;

CREATE OR REPLACE VIEW public.v_posts_with_stats WITH (security_barrier=true, security_invoker=false) AS
SELECT p.id,
    p.user_id,
    p.type,
    p.caption,
    p.media_url,
    p.thumbnail_url,
    p.duration_seconds,
    p.is_public,
    p.view_count,
    p.created_at,
    pr.name AS user_name,
    pr.avatar_url AS user_avatar,
    pr.profile_id AS user_profile_id,
    count(DISTINCT pl.id) AS like_count,
    count(DISTINCT pc.id) AS comment_count,
    count(DISTINCT ps.id) AS save_count,
    count(DISTINCT psh.id) AS share_count,
    count(DISTINCT pg.id) AS gift_count,
    COALESCE(sum(pg.gems_awarded), 0::bigint) AS total_gems_from_gifts
   FROM posts p
     LEFT JOIN public.v_user_profile_public pr ON pr.id = p.user_id
     LEFT JOIN post_likes pl ON pl.post_id = p.id
     LEFT JOIN post_comments pc ON pc.post_id = p.id AND pc.is_active = true
     LEFT JOIN post_saves ps ON ps.post_id = p.id
     LEFT JOIN post_shares psh ON psh.post_id = p.id
     LEFT JOIN post_gifts pg ON pg.post_id = p.id
  WHERE p.is_active = true AND famo_private.shared_post_visible(p.id)
  GROUP BY p.id, pr.name, pr.avatar_url, pr.profile_id;
REVOKE ALL ON public.v_posts_with_stats FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_posts_with_stats TO anon, authenticated;

CREATE OR REPLACE VIEW public.v_live_room_messages WITH (security_barrier=true, security_invoker=false) AS
SELECT m.id,
    m.room_id,
    m.sender_user_id,
    COALESCE(p.name, 'User'::text) AS sender_name,
    p.avatar_url AS sender_avatar_url,
    m.content_type,
    m.content,
    m.created_at,
    m.deleted_at,
    m.attachment_url
   FROM live_room_messages m
     LEFT JOIN public.v_user_profile_public p ON p.id = m.sender_user_id
  WHERE m.deleted_at IS NULL AND room_admission_access(m.room_id);
REVOKE ALL ON public.v_live_room_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_live_room_messages TO authenticated;

-- Restrictive AND prevents legacy permissive OR policies from reopening history.
CREATE POLICY competition_room_gift_history_admission ON public.live_room_gift_events
 AS RESTRICTIVE FOR SELECT TO authenticated
 USING (public.room_admission_access(room_id));
REVOKE SELECT ON public.live_room_gift_events FROM anon;
