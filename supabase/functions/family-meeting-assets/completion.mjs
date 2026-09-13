const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export async function completionRequest({body,actor,rpc,remove}) {
 if(!uuid(actor)||!uuid(body.familyId))throw Error('meeting_action_invalid');
 if(body.action==='archive_delete'){
  if(!uuid(body.operationId)||!['meeting','history','notes','file','recording'].includes(body.kind)||body.confirmed!==true
   ||(body.kind!=='history'&&!uuid(body.meetingId))||(['file','recording'].includes(body.kind)&&!uuid(body.itemId)))throw Error('meeting_action_invalid');
  const args={p_actor:actor,p_family_id:body.familyId,p_operation:body.operationId,p_kind:body.kind,p_meeting_id:body.kind==='history'?null:body.meetingId,p_item_id:body.itemId||null};
  const job=await rpc('family_meeting_delete',args);
  if(!job.finished){
   for(let i=0;i<job.paths.length;i+=100)await remove(job.paths.slice(i,i+100));
   await rpc('family_meeting_delete',{...args,p_finish:true});
  }
  return {deleted:true};
 }
 if(!uuid(body.meetingId)||!['temporary_read','temporary_start','temporary_stop','temporary_heartbeat'].includes(body.action)
  ||(body.action!=='temporary_read'&&!uuid(body.sessionId)))throw Error('meeting_action_invalid');
 return rpc('family_meeting_temporary_recording',{p_actor:actor,p_family_id:body.familyId,p_meeting_id:body.meetingId,p_action:body.action.slice(10),p_session_id:body.sessionId||null});
}
