export const stageLayouts = [
 ['solo','Host Focus'],['overlay','Side Rail'],['duo','Bottom Rail'],
 ['split','Split'],['trio','Columns'],['grid','Grid'],
];

// Stage position is presentation only. It never changes role or ownership.
export function resolveStageLayout(state) {
 const b=state.broadcast, host={...state.host,user_id:b.host_id,identity:state.hostIdentity,host:true};
 const guests=(state.guests||[]).map(g=>({...g,host:false}));
 const sleeping=Date.parse(b.host_navigation_until)>Date.now()&&!b.host_away;
 const safe=!sleeping&&(b.state==='reconnecting'||(!b.host_connected&&!b.host_away));
 const order=b.stage_order||[],rank=id=>{const i=order.indexOf(id);return i<0?100:i;};
 const ordered=[...guests].sort((a,c)=>rank(a.user_id)-rank(c.user_id));
 const delegated=!safe&&ordered.find(g=>g.user_id===b.main_stage_user_id);
 const main=delegated||host,others=[host,...ordered].filter(p=>p.user_id!==main.user_id).sort((a,c)=>rank(a.user_id)-rank(c.user_id));
 if(delegated)others.sort((a,c)=>Number(c.host)-Number(a.host));
 // Reuse the six existing server-validated composition keys. Layout never
 // changes ownership, role, seat, delegation, media identity or membership.
 const selectedLayout=stageLayouts.some(([key])=>key===b.stage_layout)?b.stage_layout:'overlay';
 const mode=selectedLayout;
 const all=[main,...others];
 return {mode,safe,ownerId:b.host_id,mainParticipantId:main.user_id,
  delegated:!!delegated,selectedLayout,
  lifecycle:b.host_away?'away':b.state,
  primary:all,overflow:[],all};
}
