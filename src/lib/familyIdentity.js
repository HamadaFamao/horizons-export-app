// Presentation order follows canonical ownership, never a legacy member role.
export function leaderFirst(members, ownerUserId) {
  if (!ownerUserId) return [...members];
  return [
    ...members.filter(member => member.user_id === ownerUserId),
    ...members.filter(member => member.user_id !== ownerUserId),
  ];
}

// Read-only badge lookup for a visited profile using the existing public view.
// This value never grants access; authenticated Family access is unchanged.
export async function loadProfileFamilyIdentity(client, userId) {
  if (!userId) return null;
  const membership = await client.from('v_user_agency').select('agency_id')
    .eq('user_id', userId).maybeSingle();
  if (membership.error) throw membership.error;
  if (!membership.data?.agency_id) return null;
  const { data, error } = await client.from('agencies').select('id, name, owner_user_id')
    .eq('id', membership.data.agency_id).eq('is_active', true).is('banned_at', null).maybeSingle();
  if (error) throw error;
  return data ? { id: data.id, name: data.name, isLeader: data.owner_user_id === userId } : null;
}

// Missing IDs must never count as a matching profile/cache entry while loading.
export function profileFamilyIdentity({ profile, currentUser, currentFamily, familyIdentity, privacyAware = false }) {
  if (!profile?.id) return null;
  if (profile.id === currentUser?.id) return currentFamily ?? null;
  if (privacyAware) {
    const family = profile.memberships?.family || profile.memberships?.agency;
    return family ? { id: family.id, name: family.name, isLeader: family.owner_user_id === profile.id } : null;
  }
  return familyIdentity?.userId === profile.id ? familyIdentity?.family ?? null : null;
}
