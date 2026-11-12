// Only reconnect a still-admitted, fenced Viewer. No enter/join or stored token.
export async function restoreRetainedViewer({actor,context,request,sessions,current,signal}){
 const lease=sessions.reserveViewerRestore(actor+':'+context.broadcastId);if(!lease)return false;
 const valid=()=>!signal.aborted&&current()&&lease.current();
 const matches=s=>s?.context?.phase==='active'&&s.context.broadcastId===context.broadcastId&&s.context.generation===context.generation&&s.self?.role==='viewer'&&s.self.admitted&&s.self.joined_at&&s.broadcast?.state==='live';
 const cancel=()=>lease.cancel();signal.addEventListener('abort',cancel,{once:true});
 try{
  const state=await request('read',{broadcastId:context.broadcastId});
  if(!valid()||!matches(state))return false;
  const identity=state.self.identity;
  const credential=await request('viewer_resume',{broadcastId:context.broadcastId,contextGeneration:context.generation,identity});
  if(!valid()||!matches(credential)||credential.self.identity!==identity||!credential.token)return false;
  if(!await lease.connect(credential)||!valid())return false;
  const fresh=await request('read',{broadcastId:context.broadcastId});
  if(!valid()||!matches(fresh)||fresh.self.identity!==identity)return false;
  lease.complete();return true;
 }finally{signal.removeEventListener('abort',cancel);lease.cancel();}
}
