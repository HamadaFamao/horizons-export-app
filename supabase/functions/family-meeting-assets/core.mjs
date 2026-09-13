const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export async function meetingFilesRequest({body,actor,db,storage,collaboration}) {
  if(['card','notes_read','notes_save','file_reserve','file_rename','file_hide','file_restore'].includes(body.action)) {
    if(!uuid(actor)||!uuid(body.familyId)||!uuid(body.meetingId))throw Error('meeting_action_invalid');
    if(body.action==='notes_save'&&(typeof body.content!=='string'||body.content.length>50000||!Number.isSafeInteger(body.version)||body.version<0))throw Error('meeting_notes_invalid');
    if(body.action.startsWith('file_')&&!uuid(body.fileId))throw Error('meeting_action_invalid');
    return collaboration({p_actor:actor,p_family_id:body.familyId,p_meeting_id:body.meetingId,p_action:body.action,p_payload:{content:body.content,version:body.version,fileId:body.fileId,name:body.name,size:body.size}});
  }
  const {familyId,meetingId=null,fileId=null,action='list',name=null,size=null,before=null}=body;
  if(!uuid(actor)||!uuid(familyId)||!['list','archive','reserve','finalize','download'].includes(action)
    ||(action!=='archive'&&!uuid(meetingId))||(['finalize','download'].includes(action)&&!uuid(fileId))
    ||(action==='reserve'&&(typeof name!=='string'||!Number.isSafeInteger(size)))
    ||(before!==null&&(typeof before!=='string'||!Number.isFinite(Date.parse(before)))))throw Error('meeting_action_invalid');
  const result=await db({p_actor:actor,p_family_id:familyId,p_action:action,p_meeting_id:meetingId,p_file_id:fileId,p_name:name,p_size:size,p_before:before});
  if(action==='download')return {url:await storage.download(result.path,result.name)};
  return result;
}
