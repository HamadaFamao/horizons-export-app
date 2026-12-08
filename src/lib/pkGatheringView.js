// Presentation only. Every command is authorized again by SQL.
export function gatheringView(state,broadcastId){
 const g=state?.gathering;
 if(!g?.id||!g.members?.some(m=>m.broadcastId===broadcastId))return null;
 return g;
}
export function retainsDuel(state,broadcastId){
 const s=state?.session;
 if(!s||s.mode!=='1v1'||s.state!=='result')return false;
 const g=gatheringView(state,broadcastId);
 if(g&&g.pkId===s.id)return true;
 return state?.duelRetained===true;
}
export function gatheringTargets(state,broadcastId,roster){
 const g=gatheringView(state,broadcastId);
 return roster.filter(h=>h.broadcast_id!==broadcastId&&(!g||g.members.some(m=>m.broadcastId===h.broadcast_id)));
}

// Invitation capacity follows the selected next mode, including a one-host duel.
export function gatheringNeedsPlayers(g){return !!g&&g.members.length<(g.mode==='team2v2'?4:2);}
// Historical result sides stay intact; only the live seat follows current membership.
export function retainedDuelRivalLeft(state,broadcastId){
 if(!retainsDuel(state,broadcastId))return false;
 const rival=state.sides?.find(s=>s.broadcast_id!==broadcastId);
 return !!rival&&!state.gathering.members.some(m=>m.broadcastId===rival.broadcast_id);
}
