-- Families Daily/Weekly Activity Leaderboard & Regional Divisions Discovery Hub RPC
-- English-only migration. Returns personalized relationship flags for the caller.

CREATE OR REPLACE FUNCTION public.get_families_and_divisions_directory(
  p_period text DEFAULT 'today'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_period text := CASE WHEN lower(coalesce(p_period, 'today')) = 'week' THEN 'week' ELSE 'today' END;
  v_since timestamptz := CASE
    WHEN lower(coalesce(p_period, 'today')) = 'week' THEN date_trunc('week', now())
    ELSE date_trunc('day', now())
  END;
  v_my_family_ids uuid[] := ARRAY[]::uuid[];
  v_my_division_ids uuid[] := ARRAY[]::uuid[];
  v_my_ad_agency_ids uuid[] := ARRAY[]::uuid[];
  v_my_recharge_agent_ids bigint[] := ARRAY[]::bigint[];
  v_my_primary_family jsonb := NULL;
  v_families jsonb := '[]'::jsonb;
  v_divisions jsonb := '[]'::jsonb;
  v_unassigned_ads jsonb := '[]'::jsonb;
  v_unassigned_agents jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NOT NULL THEN
    -- My Creator / Full-Service Family memberships & ownership
    SELECT coalesce(array_agg(DISTINCT fid), ARRAY[]::uuid[])
      INTO v_my_family_ids
      FROM (
        SELECT a.id AS fid
          FROM public.agencies a
         WHERE a.owner_user_id = v_uid
           AND a.is_active = true
           AND a.banned_at IS NULL
        UNION
        SELECT m.agency_id AS fid
          FROM public.agency_memberships m
          JOIN public.agencies a ON a.id = m.agency_id
         WHERE m.user_id = v_uid
           AND m.left_at IS NULL
           AND a.is_active = true
           AND a.banned_at IS NULL
      ) sub;

    -- My Ad Agency relationships (owner, team member, active delegation, accepted celebrity collab)
    SELECT coalesce(array_agg(DISTINCT aid), ARRAY[]::uuid[])
      INTO v_my_ad_agency_ids
      FROM (
        SELECT a.id AS aid
          FROM public.agencies a
         WHERE a.owner_user_id = v_uid
           AND a.is_active = true
           AND a.banned_at IS NULL
           AND (COALESCE(a.supports_ad_agency, false) = true OR a.agency_type IN ('ad_agency', 'hybrid'))
        UNION
        SELECT tm.agency_id AS aid
          FROM public.ad_agency_team_members tm
         WHERE tm.user_id = v_uid
           AND tm.left_at IS NULL
        UNION
        SELECT d.agency_id AS aid
          FROM public.ad_agency_delegations d
         WHERE d.client_user_id = v_uid
           AND d.status = 'active'
        UNION
        SELECT cc.agency_id AS aid
          FROM public.ad_agency_celebrity_collaborations cc
         WHERE cc.creator_user_id = v_uid
           AND cc.status = 'accepted'
      ) sub;

    -- My Recharge Agent relationships (self, direct transfers, escrow orders, withdrawal splits)
    SELECT coalesce(array_agg(DISTINCT rid), ARRAY[]::bigint[])
      INTO v_my_recharge_agent_ids
      FROM (
        SELECT ra.id AS rid
          FROM public.recharge_agents ra
         WHERE ra.user_id = v_uid
        UNION
        SELECT ra.id AS rid
          FROM public.recharge_agent_transfers t
          JOIN public.recharge_agents ra ON ra.user_id = t.agent_user_id
         WHERE t.client_user_id = v_uid
        UNION
        SELECT ra.id AS rid
          FROM public.recharge_escrow_orders o
          JOIN public.recharge_agents ra ON (ra.id = o.agent_id OR ra.user_id = o.agent_user_id)
         WHERE o.buyer_user_id = v_uid OR o.recipient_user_id = v_uid
        UNION
        SELECT s.recharge_agent_id AS rid
          FROM public.gem_withdrawal_splits s
          JOIN public.gem_withdrawal_requests r ON r.id = s.request_id
         WHERE r.user_id = v_uid
           AND s.recharge_agent_id IS NOT NULL
      ) sub;

    -- My Regional Division relationships (my family's division, director, division staff, recharge agent)
    SELECT coalesce(array_agg(DISTINCT did), ARRAY[]::uuid[])
      INTO v_my_division_ids
      FROM (
        SELECT a.division_id AS did
          FROM public.agencies a
         WHERE a.id = ANY(v_my_family_ids)
           AND a.division_id IS NOT NULL
        UNION
        SELECT d.id AS did
          FROM public.regional_divisions d
         WHERE d.director_user_id = v_uid
           AND d.is_active = true
        UNION
        SELECT s.division_id AS did
          FROM public.regional_division_staff s
         WHERE s.user_id = v_uid
           AND s.is_active = true
        UNION
        SELECT ra.division_id AS did
          FROM public.recharge_agents ra
         WHERE ra.user_id = v_uid
           AND ra.is_active = true
           AND ra.division_id IS NOT NULL
      ) sub;

    -- Primary family summary for header badge
    SELECT jsonb_build_object(
             'id', a.id,
             'name', a.name,
             'agency_code', a.agency_code,
             'logo_url', a.logo_url,
             'agency_type', a.agency_type,
             'division_id', a.division_id,
             'is_leader', (a.owner_user_id = v_uid)
           )
      INTO v_my_primary_family
      FROM public.agencies a
     WHERE a.id = ANY(v_my_family_ids)
       AND (COALESCE(a.supports_creator_management, true) = true OR COALESCE(a.agency_type, 'creator_management') <> 'ad_agency')
     ORDER BY (a.owner_user_id = v_uid) DESC, a.created_at ASC
     LIMIT 1;
  END IF;

  -- Ranked Families Leaderboard (Creator & Full-Service Families)
  WITH fam_stats AS (
    SELECT
      a.id,
      a.name,
      a.agency_code,
      a.agency_type,
      a.logo_url,
      a.tagline,
      a.country_code,
      COALESCE(a.supports_creator_management, true) AS supports_creator_management,
      COALESCE(a.supports_ad_agency, false) AS supports_ad_agency,
      a.division_id,
      d.name AS division_name,
      a.owner_user_id AS leader_id,
      lp.name AS leader_name,
      lp.avatar_url AS leader_avatar,
      lp.profile_id AS leader_profile_id,
      (
        SELECT count(*)::int
          FROM public.agency_memberships m
         WHERE m.agency_id = a.id
           AND m.left_at IS NULL
      ) AS members_count,
      (
        SELECT COALESCE(sum(COALESCE(ge.display_gems, 0)), 0)::bigint
          FROM public.agency_gift_events ge
         WHERE ge.agency_id = a.id
           AND ge.created_at >= v_since
      ) AS period_gems,
      (
        SELECT count(*)::int
          FROM public.agency_gift_events ge
         WHERE ge.agency_id = a.id
           AND ge.created_at >= v_since
      ) AS period_events
    FROM public.agencies a
    LEFT JOIN public.regional_divisions d ON d.id = a.division_id AND d.is_active = true
    LEFT JOIN public.profiles lp ON lp.id = a.owner_user_id
    WHERE a.is_active = true
      AND a.banned_at IS NULL
      AND (
        COALESCE(a.supports_creator_management, true) = true
        OR COALESCE(a.agency_type, 'creator_management') <> 'ad_agency'
      )
  ),
  ranked AS (
    SELECT
      fs.*,
      (fs.period_gems + (fs.period_events * 25) + (fs.members_count * 10))::bigint AS activity_score,
      ROW_NUMBER() OVER (
        ORDER BY
          (fs.period_gems + (fs.period_events * 25) + (fs.members_count * 10)) DESC,
          fs.period_gems DESC,
          fs.members_count DESC,
          fs.name ASC
      )::int AS rank
    FROM fam_stats fs
  )
  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', r.id,
               'rank', r.rank,
               'name', r.name,
               'agency_code', r.agency_code,
               'agency_type', r.agency_type,
               'logo_url', r.logo_url,
               'tagline', r.tagline,
               'country_code', r.country_code,
               'supports_creator_management', r.supports_creator_management,
               'supports_ad_agency', r.supports_ad_agency,
               'division_id', r.division_id,
               'division_name', r.division_name,
               'leader_id', r.leader_id,
               'leader_name', r.leader_name,
               'leader_avatar', r.leader_avatar,
               'leader_profile_id', r.leader_profile_id,
               'members_count', r.members_count,
               'period_gems', r.period_gems,
               'period_events', r.period_events,
               'activity_score', r.activity_score,
               'is_my_family', (r.id = ANY(v_my_family_ids)),
               'is_my_division', (r.division_id IS NOT NULL AND r.division_id = ANY(v_my_division_ids)),
               'is_my_ad_partner', (r.id = ANY(v_my_ad_agency_ids))
             )
             ORDER BY r.rank ASC
           ),
           '[]'::jsonb
         )
    INTO v_families
    FROM ranked r;

  -- Active Regional Divisions with nested Ad Agencies & Recharge Agents
  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', d.id,
               'name', d.name,
               'slug', d.slug,
               'region_code', d.region_code,
               'country_codes', COALESCE(d.country_codes, ARRAY[]::text[]),
               'director_id', d.director_user_id,
               'director_name', dp.name,
               'director_avatar', dp.avatar_url,
               'director_profile_id', dp.profile_id,
               'is_my_division', (d.id = ANY(v_my_division_ids)),
               'families_count', (
                 SELECT count(*)::int
                   FROM public.agencies a
                  WHERE a.division_id = d.id
                    AND a.is_active = true
                    AND a.banned_at IS NULL
                    AND (COALESCE(a.supports_creator_management, true) = true OR COALESCE(a.agency_type, 'creator_management') <> 'ad_agency')
               ),
               'ad_agencies', coalesce((
                 SELECT jsonb_agg(
                          jsonb_build_object(
                            'id', aa.id,
                            'name', aa.name,
                            'agency_code', aa.agency_code,
                            'agency_type', aa.agency_type,
                            'logo_url', aa.logo_url,
                            'tagline', aa.tagline,
                            'owner_id', aa.owner_user_id,
                            'owner_name', op.name,
                            'owner_avatar', op.avatar_url,
                            'owner_profile_id', op.profile_id,
                            'is_my_ad_partner', (aa.id = ANY(v_my_ad_agency_ids))
                          )
                          ORDER BY (aa.id = ANY(v_my_ad_agency_ids)) DESC, aa.name ASC
                        )
                   FROM public.agencies aa
                   LEFT JOIN public.profiles op ON op.id = aa.owner_user_id
                  WHERE aa.division_id = d.id
                    AND aa.is_active = true
                    AND aa.banned_at IS NULL
                    AND (COALESCE(aa.supports_ad_agency, false) = true OR aa.agency_type IN ('ad_agency', 'hybrid'))
               ), '[]'::jsonb),
               'recharge_agents', coalesce((
                 SELECT jsonb_agg(
                          jsonb_build_object(
                            'id', ra.id,
                            'user_id', ra.user_id,
                            'name', COALESCE(rp.name, ra.name),
                            'profile_id', COALESCE(rp.profile_id, ra.profile_id),
                            'avatar_url', rp.avatar_url,
                            'country_code', ra.country_code,
                            'availability_status', COALESCE(ra.availability_status, 'offline'),
                            'is_my_recharge_agent', (ra.id = ANY(v_my_recharge_agent_ids))
                          )
                          ORDER BY (ra.id = ANY(v_my_recharge_agent_ids)) DESC, ra.name ASC
                        )
                   FROM public.recharge_agents ra
                   LEFT JOIN public.profiles rp ON rp.id = ra.user_id
                  WHERE ra.division_id = d.id
                    AND ra.is_active = true
               ), '[]'::jsonb)
             )
             ORDER BY (d.id = ANY(v_my_division_ids)) DESC, d.name ASC
           ),
           '[]'::jsonb
         )
    INTO v_divisions
    FROM public.regional_divisions d
    LEFT JOIN public.profiles dp ON dp.id = d.director_user_id
   WHERE d.is_active = true;

  -- Unassigned active Ad Agencies & Recharge Agents (still visible before division assignment)
  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', aa.id,
               'name', aa.name,
               'agency_code', aa.agency_code,
               'agency_type', aa.agency_type,
               'logo_url', aa.logo_url,
               'tagline', aa.tagline,
               'owner_id', aa.owner_user_id,
               'owner_name', op.name,
               'owner_avatar', op.avatar_url,
               'owner_profile_id', op.profile_id,
               'is_my_ad_partner', (aa.id = ANY(v_my_ad_agency_ids))
             )
             ORDER BY (aa.id = ANY(v_my_ad_agency_ids)) DESC, aa.name ASC
           ),
           '[]'::jsonb
         )
    INTO v_unassigned_ads
    FROM public.agencies aa
    LEFT JOIN public.profiles op ON op.id = aa.owner_user_id
   WHERE aa.division_id IS NULL
     AND aa.is_active = true
     AND aa.banned_at IS NULL
     AND (COALESCE(aa.supports_ad_agency, false) = true OR aa.agency_type IN ('ad_agency', 'hybrid'));

  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', ra.id,
               'user_id', ra.user_id,
               'name', COALESCE(rp.name, ra.name),
               'profile_id', COALESCE(rp.profile_id, ra.profile_id),
               'avatar_url', rp.avatar_url,
               'country_code', ra.country_code,
               'availability_status', COALESCE(ra.availability_status, 'offline'),
               'is_my_recharge_agent', (ra.id = ANY(v_my_recharge_agent_ids))
             )
             ORDER BY (ra.id = ANY(v_my_recharge_agent_ids)) DESC, ra.name ASC
           ),
           '[]'::jsonb
         )
    INTO v_unassigned_agents
    FROM public.recharge_agents ra
    LEFT JOIN public.profiles rp ON rp.id = ra.user_id
   WHERE ra.division_id IS NULL
     AND ra.is_active = true;

  RETURN jsonb_build_object(
    'success', true,
    'period', v_period,
    'since', v_since,
    'my_primary_family', v_my_primary_family,
    'families', v_families,
    'divisions', v_divisions,
    'unassigned_ad_agencies', v_unassigned_ads,
    'unassigned_recharge_agents', v_unassigned_agents
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_families_and_divisions_directory(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_families_and_divisions_directory(text) TO authenticated;
