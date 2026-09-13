export const FAMILY_ARCHIVE_PATH='/profile?space=family-archive';
export async function callMeetingAssets(client,body) {
  const result=await client.functions.invoke('family-meeting-assets',{body,timeout:25000});
  if(result.error){let code='meeting_file_unavailable';try{code=(await result.error.context?.json())?.error||code;}catch{/* Network failure. */}throw Error(code);}
  if(result.data?.error)throw Error(result.data.error);
  return result.data;
}
export async function uploadMeetingFile(client,{familyId,meetingId,file}) {
  if(!file||file.size<1||file.size>26214400||file.name.length>180)throw Error('meeting_file_invalid');
  const reserved=await callMeetingAssets(client,{familyId,meetingId,action:'reserve',name:file.name,size:file.size});
  // No public URLs, upserts or reusable upload tokens. Storage checks current membership.
  const {error}=await client.storage.from('family-meeting-files').upload(reserved.path,file,{contentType:'application/octet-stream',upsert:false,cacheControl:'0'});
  if(error)throw Error('meeting_upload_failed');
  return callMeetingAssets(client,{familyId,meetingId,action:'finalize',fileId:reserved.id});
}
export function meetingAssetMessage(code,ar=false) {
  const messages={
    meeting_file_invalid:['Choose a file between 1 byte and 25 MB, with a name shorter than 180 characters.','اختار ملف لحد 25 ميجابايت، واسمه أقل من 180 حرف.'],
    meeting_files_full:['This meeting has reached its limit of 100 files.','اللقاء وصل للحد الأقصى: 100 ملف.'],
    meeting_join_required:['Join the active meeting to share a file.','انضم للقاء الشغّال علشان تشارك ملف.'],
    meeting_upload_failed:['The upload did not finish. Check your connection, then try again.','رفع الملف ما اكتملش. راجع اتصالك وحاول تاني.'],
    meeting_file_incomplete:['Your upload is still being saved. Refresh in a moment.','الملف لسه بيتحفظ. حدّث بعد لحظات.'],
    family_membership_required:['Your Family access changed. Return to Headquarters.','صلاحية دخولك اتغيّرت. ارجع لمقر العيلة.'],
    meeting_removed:['Your access to this meeting has ended.','صلاحية دخولك للقاء انتهت.'],
    meeting_changed:['This meeting is no longer available. Return to Studio.','اللقاء مش متاح. ارجع للاستوديو.'],
  };
  return (messages[code]||['We could not load the meeting files. Please try again.','مش قادرين نفتح ملفات اللقاء. حاول تاني.'])[ar?1:0];
}
