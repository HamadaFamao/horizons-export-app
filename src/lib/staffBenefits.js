export const STAFF_TOOLS = Object.freeze(['vip_gift_catalog','shared_chat','family_recording','room_customization']);
// Only consume the own-account RPC. Profile badges/JWT metadata cannot grant tools.
export async function loadStaffBenefits(client, userId) {
  if (!userId) return {};
  const {data,error}=await client.rpc('staff_tool_access_v1');
  if (error || data?.user_id !== userId || !data.tools) return {};
  return Object.fromEntries(STAFF_TOOLS.map(tool=>[tool,data.tools[tool]===true]));
}
