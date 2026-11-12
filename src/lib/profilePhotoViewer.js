// Public-image UI preference. This is not download or URL access protection.
export function photoViewerRecord(value,userId,actorId) {
  if(!value || value.userId!==userId || typeof value.canOpen!=='boolean' ||
    typeof value.allowVisitors!=='boolean' || value.isOwner!==(userId===actorId) ||
    value.canOpen!==(value.isOwner || value.allowVisitors)) throw Error('Photo opening is unavailable.');
  if(value.avatarUrl!==null && typeof value.avatarUrl!=='string')throw Error('Invalid photo.');
  if(value.avatarUrl){const url=new URL(value.avatarUrl, 'https://getfamo.com');if(!['https:','http:'].includes(url.protocol))throw Error('Invalid photo URL.');}
  return value;
}
export function createPhotoViewerApi(client) {
  return {
    async read(userId,actorId) {
      const {data,error}=await client.rpc('profile_photo_viewer',{p_user_id:userId});
      if(error)throw error;
      // A successful SQL NULL means no viewer record is available. It is not
      // an account-type flag or a saved preference; never grant opening from it.
      if(data===null && actorId && userId!==actorId)return {unavailable:true};
      return photoViewerRecord(data,userId,actorId);
    },
    async save(userId,actorId,enabled) {
      if(!actorId || userId!==actorId || typeof enabled!=='boolean')throw Error('Only the owner can change this setting.');
      const {data,error}=await client.rpc('set_profile_photo_opening',{p_enabled:enabled});
      if(error)throw error;
      const result=photoViewerRecord(data,userId,actorId);
      if(result.allowVisitors!==enabled)throw Error('Save not confirmed. Reload the setting.');
      return result;
    },
  };
}
export function boundedPhotoTransform({zoom,x,y},viewport,natural) {
  zoom=Math.max(1,Math.min(4,zoom));
  const fit=Math.min(viewport.width/Math.max(1,natural.width),viewport.height/Math.max(1,natural.height),1);
  const maxX=Math.max(0,(natural.width*fit*zoom-viewport.width)/2);
  const maxY=Math.max(0,(natural.height*fit*zoom-viewport.height)/2);
  return {zoom,x:Math.max(-maxX,Math.min(maxX,x)),y:Math.max(-maxY,Math.min(maxY,y))};
}
// Placeholder images are presentation only, never photo-viewer targets.
export function hasRealProfilePhoto(reference) {
  if(typeof reference!=='string'||!reference.trim())return false;
  try {
    const url=new URL(reference,'https://getfamo.com');
    return ['https:','http:'].includes(url.protocol)&&url.pathname!=='/default-avatar.svg';
  } catch { return false; }
}
