// Presentation only: the existing public view remains the authority.
// Never fall back to profiles when a row is hidden or the reader fails.
export const PUBLIC_IDENTITY_FIELDS = 'id,profile_id,name,avatar_url,age,is_vip,vip_number,vip_until,verified,verified_until,public_badge,level,xp,living_in,living_in_code,living_in_country_code,country';
export async function loadPublicIdentity(client, ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  const byId = new Map();
  for (let offset = 0; offset < unique.length; offset += 100) {
    const { data, error } = await client.from('v_user_profile_public')
      .select(PUBLIC_IDENTITY_FIELDS).in('id', unique.slice(offset, offset + 100));
    if (error) throw error;
    for (const row of data || []) byId.set(row.id, row);
  }
  return byId;
}
export async function attachPublicIdentity(client, rows, key = 'user_id', output = 'profiles') {
  const byId = await loadPublicIdentity(client, rows.map(row => row[key]));
  return rows.map(row => ({ ...row, [output]: byId.get(row[key]) || null }));
}
export async function attachCommentIdentity(client, rows) {
  const flat = rows.flatMap(row => [row, ...(row.replies || [])]);
  const byId = await loadPublicIdentity(client, flat.map(row => row.user_id));
  return rows.map(row => ({ ...row, profiles: byId.get(row.user_id) || null,
    replies: (row.replies || []).map(reply => ({ ...reply, profiles: byId.get(reply.user_id) || null })) }));
}
