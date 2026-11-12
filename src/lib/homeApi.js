import {getAllCountries} from './countries';
import {hashtagPattern} from './hashtags';
import { attachPublicIdentity } from './publicIdentity';
import { loadPostEngagement, mergePostEngagement } from "./postEngagement";
import { supabase } from "@/lib/supabaseClient";
import {
  HOME_PAGE_SIZE,
  mapHomePost,
  eligibleHomePeople,
  hasDiscoveryPhoto,
} from "./homeExperience";

const checked = (response) => {
  if (response.error) throw response.error;
  return response.data || [];
};

// Existing PostPage read path, with explicit public/active filters. No privileged client.
// get_home_feed currently fails with ambiguous user_id; there is no RPC/error fallback.
export async function loadHomePosts({
  offset = 0,
  userId,
  before,
  postId,
  hashtag,
  limit = HOME_PAGE_SIZE,
} = {}) {
  let query = supabase
    .from("posts")
    .select(
      `
    id,user_id,type,caption,media_url,thumbnail_url,duration_seconds,visibility,
    is_active,is_public,is_pinned,created_at,view_count,
    post_gifts(count)
  `,
    )
    .eq("is_public", true)
    .eq("is_active", true)
    .eq("visibility", "public");
  if (hashtag != null) query = query.filter('caption', 'imatch', hashtagPattern(hashtag));
  if (before) query = query.lte("created_at", before);
  if (postId != null) query = query.eq("id", postId);
  const rows = await attachPublicIdentity(supabase, checked(
    await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + limit - 1),
  ));
  if (rows.length) {
    const counts = checked(await supabase.rpc('get_post_save_counts', { p_post_ids: rows.map(row => row.id) }));
    const byId = new Map(counts.map(row => [String(row.post_id), row.save_count]));
    rows.forEach(row => { row.post_saves = [{ count: byId.get(String(row.id)) || 0 }]; });
  }
  let liked = [],
    saved = [];
  if (userId && rows.length) {
    const ids = rows.map((row) => row.id);
    [liked, saved] = (
      await Promise.all([
        supabase
          .from("post_likes")
          .select("post_id")
          .eq("user_id", userId)
          .in("post_id", ids),
        supabase
          .from("post_saves")
          .select("post_id")
          .eq("user_id", userId)
          .in("post_id", ids),
      ])
    ).map(checked);
  }
  return {
    posts: mergePostEngagement(rows.map((row) =>
      mapHomePost(
        row,
        new Set(liked.map((item) => String(item.post_id))),
        new Set(saved.map((item) => String(item.post_id))),
      ),
    ), await loadPostEngagement(supabase, rows.map(row => row.id), userId)),
    hasMore: rows.length === limit,
  };
}

export async function findHomePeople(query = null, country = null) {
  const text = String(query || "").trim();
  let countryValue = country?.trim() || null;
  if (countryValue) { const countries = await getAllCountries(); const match = countries.find(c => c.name.toLowerCase() === countryValue.toLowerCase() || c.code.toLowerCase() === countryValue.toLowerCase()); if (match) countryValue = match.code; }
  return checked(
    await supabase.rpc("search_profiles_rpc", {
      p_limit: 18,
      p_offset: 0,
      p_query: text || null,
      p_min_age: null,
      p_max_age: null,
      p_gender: null,
      p_living_in: countryValue,
      p_interests: null,
    }),
  );
}

// Public post search uses the same visibility filters and public identity boundary as Home.
export async function findHomeContent(value = '') {
  const text = String(value).trim().slice(0, 150);
  if (!text) return [];
  let request = supabase.from('posts').select('id,user_id,caption,type,created_at')
    .eq('is_public', true).eq('is_active', true).eq('visibility', 'public');
  if (text.startsWith('#')) {
    let pattern; try { pattern = hashtagPattern(text); } catch { return []; }
    request = request.filter('caption', 'imatch', pattern);
  } else request = request.ilike('caption', '%' + text.replace(/[\\%_]/g, c => '\\' + c) + '%');
  const rows = checked(await request.order('created_at', {ascending:false}).order('id', {ascending:false}).limit(18));
  return (await attachPublicIdentity(supabase, rows)).filter(row => row.profiles);
}

export async function suggestHomeCountries(value = '') {
  const text = String(value).trim().toLowerCase();
  if (!text) return [];
  return (await getAllCountries()).filter(c => c.name.toLowerCase().startsWith(text) || c.code.toLowerCase().startsWith(text));
}
export async function findHomeRooms(query = "") {
  let request = supabase
    .from("live_rooms")
    .select(
      "id,title,topic,avatar_url,is_locked,is_active,public_room_id,owner_user_id",
    )
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(18);
  const text = query.trim().replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
  if (/^\d{1,18}$/.test(text)) request = request.eq('public_room_id', text);
  else if (text) request = request.ilike('title', '%' + text.replace(/[\\%_]/g, c => '\\' + c) + '%');
  return checked(await request);
}

export async function loadHomeInvitations(userId) {
  const results = await Promise.allSettled([
    findHomePeople(),
    loadDiscoveryRooms(userId),
    userId
      ? supabase
          .from("v_user_profile_with_wallet")
          .select("profile_id")
          .eq("id", userId)
          .limit(1)
          .then(checked)
      : Promise.resolve([]),
  ]);
  const ownProfileId =
    results[2].status === "fulfilled" ? results[2].value[0]?.profile_id : null;
  const people = results[0].status === "fulfilled" ? results[0].value : [];
  return {
    people:
      userId && !ownProfileId ? [] : eligibleHomePeople(people, ownProfileId),
    rooms: results[1].status === "fulfilled" ? results[1].value : [],
    // Future adapters supply verified, permission-filtered records here.
    stories: [],
    moments: [],
    context: { mode: "latest-public" },
  };
}

export async function loadDiscoveryRooms(userId) {
  const rows = (await findHomeRooms()).filter(
    (room) => hasDiscoveryPhoto(room.avatar_url) && room.owner_user_id,
  );
  if (!rows.length) return [];
  const owners = checked(
    await supabase
      .from("v_user_profile_public")
      .select("id,avatar_url")
      .in("id", [...new Set(rows.map((room) => room.owner_user_id))]),
  );
  const eligibleOwners = new Set(
    owners
      .filter((owner) => hasDiscoveryPhoto(owner.avatar_url))
      .map((owner) => owner.id),
  );
  const rooms = rows
    .filter((room) => eligibleOwners.has(room.owner_user_id))
    .slice(0, 8);
  if (!rooms.length) return [];
  // Count-only queries: no participant identities downloaded. RLS still applies.
  const counts = await Promise.allSettled(
    rooms.map((room) =>
      userId && (room.owner_user_id === userId || room.is_locked === false)
        ? supabase
            .from("live_room_participants")
            .select("room_id", { count: "exact", head: true })
            .eq("room_id", room.id)
            .is("left_at", null)
        : Promise.resolve({ count: null }),
    ),
  );
  return rooms.map((room, index) => ({
    ...room,
    participant_count:
      counts[index].status === "fulfilled" && !counts[index].value.error
        ? counts[index].value.count
        : null,
  }));
}
