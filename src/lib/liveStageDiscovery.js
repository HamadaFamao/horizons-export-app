// Presentation filtering only. Server guest_invite remains the authority.
export function stageDiscoveryPeople(audience=[],state){
 const excluded=new Set([state.broadcast.host_id,...(state.guests||[]).map(p=>p.user_id),...(state.requests||[]).filter(r=>r.status==='pending').map(r=>r.user_id)]);
 const seen=new Set();
 return audience.filter(p=>p.user_id&&p.role==='viewer'&&p.joined_at&&!excluded.has(p.user_id)&&!seen.has(p.user_id)&&seen.add(p.user_id));
}
