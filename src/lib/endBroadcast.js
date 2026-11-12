// Reconcile an uncertain response without submitting End a second time.
export async function endBroadcast(request,broadcastId){
 try{return await request('end',{broadcastId});}
 catch(original){
  try{const state=await request('read',{broadcastId});if(state.broadcast?.id===broadcastId&&state.broadcast.state==='ended')return state;}catch{/* Keep the original failure when the outcome is unknown. */}
  throw original;
 }
}
