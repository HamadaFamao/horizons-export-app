export const FAMILY_ARCHIVE_PATH='/profile?space=family-archive';
export async function callMeetingAssets(client,body) {
  const result=await client.functions.invoke('family-meeting-assets',{body,timeout:25000});
  if(result.error){let code='meeting_file_unavailable';try{code=(await result.error.context?.json())?.error||code;}catch{/* Network failure. */}throw Error(code);}
  if(result.data?.error)throw Error(result.data.error);
  return result.data;
}
export const MEETING_FILE_ACCEPT='.txt,.md,.rtf,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.csv,.jpg,.jpeg,.png,.gif,.webp,.avif,.bmp,.tif,.tiff,.heic,.svg,.zip';
export async function uploadMeetingFile(client,{familyId,meetingId,file,uploadId=crypto.randomUUID()}) {
  if(!file||file.size<1||file.size>26214400||file.name.length>180||!MEETING_FILE_ACCEPT.split(',').some(ext=>file.name.toLowerCase().endsWith(ext)))throw Error('meeting_file_invalid');
  const reserved=await callMeetingAssets(client,{familyId,meetingId,action:'file_reserve',fileId:uploadId,name:file.name,size:file.size});
  // No public URLs, upserts or reusable upload tokens. Storage checks current membership.
  const {error}=await client.storage.from('family-meeting-files').upload(reserved.path,file,{contentType:'application/octet-stream',upsert:false,cacheControl:'0'});
  // Retry finalization even after a lost upload response or an existing-object
  // conflict. The same reservation/path is reused; bytes are never duplicated.
  try{return await callMeetingAssets(client,{familyId,meetingId,action:'finalize',fileId:reserved.id});}
  catch(finalizeError){if(error)throw Error('meeting_upload_failed');throw finalizeError;}
}
export function meetingAssetMessage(code,ar=false) {
  const messages={
    meeting_archive_only:['Only finished meetings can be deleted. End the meeting first.','الحذف للقاءات المنتهية فقط. انهي اللقاء الأول.'],
    meeting_delete_incomplete:['Deletion is not finished. Retry to finish removing the same items.','الحذف لم يكتمل. حاول تاني لإكمال حذف نفس العناصر.'],
    family_leader_required:['Only the current Family Leader can delete archive items.','قائد العيلة الحالي فقط يقدر يحذف عناصر الأرشيف.'],
    meeting_audience_denied:['This meeting is for a different audience. Return to Studio for your invitations.','اللقاء مخصص لأعضاء آخرين. ارجع للاستوديو لدعواتك.'],
    meeting_editor_required:['Only the Family Leader and Moderators can edit meeting notes and manage files.','القائد والمشرفون فقط يقدروا يعدّلوا الملاحظات ويديروا الملفات.'],
    meeting_notes_invalid:['Keep notes below 50,000 characters. Your draft has not been discarded.','الملاحظات بحد أقصى 50 ألف حرف. مسودتك ما اتحذفتش.'],
    meeting_copy_failed:['Copy was blocked by your browser. Select the text and copy it manually.','المتصفح منع النسخ. حدّد النص وانسخه يدويًا.'],
    meeting_file_invalid:['Choose a document, PDF, Office file, image or ZIP up to 25 MB. Keep the filename extension when renaming.','اختار مستند أو PDF أو ملف Office أو صورة أو ZIP لحد 25 ميجابايت. احتفظ بامتداد الملف عند تعديل الاسم.'],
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
