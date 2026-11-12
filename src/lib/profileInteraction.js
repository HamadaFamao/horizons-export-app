// An unavailable/hidden recipient and a reader error never grant interaction.
export async function profileInteractionAvailable(client, recipientId) {
  if (!recipientId) return false;
  const { data, error } = await client.rpc('profile_interaction_status', { p_id: recipientId }).maybeSingle();
  return !error && data?.interaction_available === true;
}
