// Family access follows current ownership/membership, never cached profile flags.
const FAMILY_FIELDS = 'id, name, agency_code, owner_user_id, agency_type, description, logo_url, country_code, referral_enabled';

export async function loadCurrentFamily(client, userId) {
  if (!userId) return null;
  const { data: owned, error: ownerError } = await client.from('agencies')
    .select(FAMILY_FIELDS).eq('owner_user_id', userId)
    .eq('is_active', true).is('banned_at', null)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (ownerError) throw ownerError;
  let row = owned;
  if (!row) {
    const { data: membership, error } = await client.from('agency_memberships')
      .select('agency_id').eq('user_id', userId).is('left_at', null).maybeSingle();
    if (error) throw error;
    if (!membership) return null;
    const result = await client.from('agencies').select(FAMILY_FIELDS)
      .eq('id', membership.agency_id).eq('is_active', true).is('banned_at', null).maybeSingle();
    if (result.error) throw result.error;
    row = result.data;
  }
  return row ? {
    id: row.id, name: row.name || '', code: row.agency_code || null,
    ownerUserId: row.owner_user_id, isLeader: row.owner_user_id === userId,
    agencyType: row.agency_type || 'creator_management',
    description: row.description || null,
    logoUrl: row.logo_url || null,
    countryCode: row.country_code || null,
    referralEnabled: row.referral_enabled !== false,
  } : null;
}

export function profileWithFamily(profile, family) {
  if (!profile) return null;
  const agencyType = family?.agencyType ?? null;
  return {
    ...profile,
    family_id: family?.id ?? null, agency_id: family?.id ?? null,
    family_name: family?.name ?? null, agency_name: family?.name ?? null,
    family_code: family?.code ?? null, agency_code: family?.code ?? null,
    family_owner_user_id: family?.ownerUserId ?? null,
    is_family_leader: family?.isLeader === true,
    family_type: agencyType,
    agency_type: agencyType,
  };
}

// Realtime handles transfers in an open tab. Focus/online and a visible-tab
// fallback also recover missed events, expired connections and older deployments.
export function watchCurrentFamily({ client, userId, familyId, refresh, view = window, page = document }) {
  let active = true;
  let lastRefreshAt = 0;
  const visibleRefresh = () => {
    if (!active || page.visibilityState === 'hidden') return;
    const now = Date.now();
    if (now - lastRefreshAt < 2500) return;
    lastRefreshAt = now;
    refresh();
  };
  const channel = client.channel(`family-access:${userId}:${familyId || 'none'}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'agency_memberships', filter: `user_id=eq.${userId}` }, visibleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'agencies', filter: `owner_user_id=eq.${userId}` }, visibleRefresh);
  if (familyId) channel.on('postgres_changes', { event: '*', schema: 'public', table: 'agencies', filter: `id=eq.${familyId}` }, visibleRefresh);
  channel.subscribe(status => { if (status === 'SUBSCRIBED') visibleRefresh(); });
  view.addEventListener('focus', visibleRefresh);
  view.addEventListener('online', visibleRefresh);
  page.addEventListener('visibilitychange', visibleRefresh);
  const interval = view.setInterval(visibleRefresh, 60000);
  return () => {
    active = false;
    client.removeChannel(channel);
    view.removeEventListener('focus', visibleRefresh);
    view.removeEventListener('online', visibleRefresh);
    page.removeEventListener('visibilitychange', visibleRefresh);
    view.clearInterval(interval);
  };
}
