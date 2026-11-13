import i18n from '@/i18n';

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

const KNOWN_ASSET_MESSAGE_KEYS = new Set([
  'meeting_archive_only',
  'meeting_delete_incomplete',
  'family_leader_required',
  'meeting_audience_denied',
  'meeting_editor_required',
  'meeting_notes_invalid',
  'meeting_copy_failed',
  'meeting_file_invalid',
  'meeting_files_full',
  'meeting_join_required',
  'meeting_upload_failed',
  'meeting_file_incomplete',
  'family_membership_required',
  'meeting_removed',
  'meeting_changed',
]);

export function meetingAssetMessage(code) {
  const knownKey = KNOWN_ASSET_MESSAGE_KEYS.has(code) ? code : 'default';
  return i18n.t(`s4.familyCore.assetMessages.${knownKey}`);
}
