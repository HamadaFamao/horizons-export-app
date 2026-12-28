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
  const { data, error } = await client.from('agencies')
    .select('id, name, owner_user_id, agency_type, supports_creator_management, supports_ad_agency')
    .eq('id', membership.data.agency_id).eq('is_active', true).is('banned_at', null).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const agencyType = data.agency_type || 'creator_management';
  return {
    id: data.id,
    name: data.name,
    isLeader: data.owner_user_id === userId,
    agencyType,
    supportsCreatorManagement:
      typeof data.supports_creator_management === 'boolean'
        ? data.supports_creator_management
        : agencyType === 'creator_management' || agencyType === 'hybrid',
    supportsAdAgency:
      typeof data.supports_ad_agency === 'boolean'
        ? data.supports_ad_agency
        : agencyType === 'ad_agency' || agencyType === 'hybrid',
  };
}

// Missing IDs must never count as a matching profile/cache entry while loading.
export function profileFamilyIdentity({ profile, currentUser, currentFamily, familyIdentity, privacyAware = false }) {
  if (!profile?.id) return null;
  if (profile.id === currentUser?.id) return currentFamily ?? null;
  if (privacyAware) {
    const family = profile.memberships?.family || profile.memberships?.agency;
    if (!family) return null;
    const agencyType = family.agency_type || family.agencyType || 'creator_management';
    return {
      id: family.id,
      name: family.name,
      isLeader: family.owner_user_id === profile.id,
      agencyType,
      supportsCreatorManagement:
        typeof family.supports_creator_management === 'boolean'
          ? family.supports_creator_management
          : agencyType === 'creator_management' || agencyType === 'hybrid',
      supportsAdAgency:
        typeof family.supports_ad_agency === 'boolean'
          ? family.supports_ad_agency
          : agencyType === 'ad_agency' || agencyType === 'hybrid',
    };
  }
  return familyIdentity?.userId === profile.id ? familyIdentity?.family ?? null : null;
}
