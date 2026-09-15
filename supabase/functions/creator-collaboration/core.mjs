import {deliverCollaborationJobs,collaborationRoom,collaborationSources} from './media.mjs';
const actions=new Set(['creator','search','discover','invitations','mine','create','read','invite','cancel','decline','accept','join','start','mute','remove','leave','end','outcome']);
export async function collaborationRequest({actor,body,db,live,sign}) {
 const action=body?.action||'read';
 if(!actions.has(action))throw Error('collaboration_invalid_action');
 const query=(op,extra={})=>db(actor,op,{...body,...extra});
 if(['create','start'].includes(action))await live('ListRooms',{names:[]});
 let state=await query(action);
 if(!state.session)return state;
 const sessionId=state.session.id,room=collaborationRoom(sessionId);
 await deliverCollaborationJobs({jobs:state.jobs||[],live,acknowledge:jobId=>db(state.session.host_id,'ack',{sessionId,jobId})});
 const credentials=['join','accept'].includes(action);
 if(credentials){
  state=await db(actor,'read',{sessionId});
  if(state.session.status==='ended'||state.self?.status!=='joined')throw Error('collaboration_unavailable');
  const identity=state.self.identity;
  const token=await sign({room,identity,name:state.members.find(m=>m.user_id===actor)?.name||'Creator',sources:collaborationSources(state.self.muted)});
  const fresh=await db(actor,'read',{sessionId});
  if(fresh.session.status==='ended'||fresh.self?.status!=='joined'||fresh.self.identity!==identity||fresh.self.muted!==state.self.muted||(fresh.jobs||[]).length)throw Error('collaboration_changed');
  const {jobs,...safe}=fresh;
  return {...safe,token,identity};
 }
 // Reconcile authority against actual connections. Guests cannot keep a media
 // connection after a removal, account block or completed session.
 if(action==='read'&&state.session.status!=='ended'){
  const roster=(await live('ListParticipants',{room},true))?.participants||[];
  for(const person of roster){
   const member=state.members.find(m=>m.identity===person.identity);
   if(!member)await live('RemoveParticipant',{room,identity:person.identity,revokeTokenTs:Math.floor(Date.now()/1000)+30},true);
  }
  state.connected=roster.map(p=>p.identity);
 }
 const {jobs,...safe}=state;
 return safe;
}
