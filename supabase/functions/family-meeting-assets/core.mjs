const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export async function meetingFilesRequest({body,actor,db,storage}) {
  const {familyId,meetingId=null,fileId=null,action='list',name=null,size=null,before=null}=body;
  if(!uuid(actor)||!uuid(familyId)||!['list','archive','reserve','finalize','download'].includes(action)
    ||(action!=='archive'&&!uuid(meetingId))||(['finalize','download'].includes(action)&&!uuid(fileId))
    ||(action==='reserve'&&(typeof name!=='string'||!Number.isSafeInteger(size)))
    ||(before!==null&&(typeof before!=='string'||!Number.isFinite(Date.parse(before)))))throw Error('meeting_action_invalid');
  const result=await db({p_actor:actor,p_family_id:familyId,p_action:action,p_meeting_id:meetingId,p_file_id:fileId,p_name:name,p_size:size,p_before:before});
  if(action==='download')return {url:await storage.download(result.path,result.name)};
  return result;
}
