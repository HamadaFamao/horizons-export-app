// Uninstalled client candidate; endpoint is trusted release configuration.
export function createProfileAvatarUpload({actorId,getActorId,getAccessToken,endpoint,fetchImpl=fetch}){
  const base=new URL(endpoint);
  if(base.username || base.password || base.search || base.hash || (base.protocol!=='https:' && !(base.protocol==='http:' && ['localhost','127.0.0.1'].includes(base.hostname))))throw Error('Invalid photo upload endpoint.');
  if(!actorId || typeof getActorId!=='function' || typeof getAccessToken!=='function')throw Error('Photo upload unavailable.');
  let pending=false;
  const verifyActor=async()=>{if(await getActorId()!==actorId)throw Error('Your account changed. Reopen the profile.');};
  return {
    prepare:({file,expectedAvatarUrl,expectedRevision,canEnlarge})=>{
      if(!(file instanceof Blob) || !['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size>10*1024*1024 || typeof canEnlarge!=='boolean' || (expectedAvatarUrl!==null && typeof expectedAvatarUrl!=='string') || (expectedRevision!==null && typeof expectedRevision!=='string'))throw Error('Choose a JPG, PNG or WebP photo under 10 MB.');
      // Keep this operation/file object for uncertain-response retry; don't create
      // a new operation until the user chooses a different image/current state.
      return Object.freeze({file,operationId:crypto.randomUUID(),expectedAvatarUrl,expectedRevision,canEnlarge});
    },
    save:async operation=>{
      if(pending)throw Error('A photo upload is already in progress.');
      pending=true;
      try{
        await verifyActor();const token=await getAccessToken();await verifyActor();
        if(typeof token!=='string' || !token)throw Error('Please sign in again.');
        const {file,...metadata}=operation;
        const form=new FormData();form.set('metadata',JSON.stringify(metadata));form.set('file',file,'avatar');
        const response=await fetchImpl(base,{method:'POST',body:form,cache:'no-store',credentials:'omit',redirect:'error',headers:{Authorization:`Bearer ${token}`}});
        await verifyActor();
        if(!response.ok)throw Error(response.status===409?'Your profile photo changed. Reload before trying again.':response.status===400 || response.status===413?'This photo could not be processed. Choose another image.':'Photo save could not be confirmed. Retry this same upload.');
        if(!response.headers.get('Content-Type')?.startsWith('application/json'))throw Error('Photo save could not be confirmed.');
        const result=await response.json();await verifyActor();
        if(result.userId!==actorId || result.operationId!==operation.operationId || typeof result.revision!=='string' || !result.revision || result.canEnlarge!==operation.canEnlarge || typeof result.thumbnailUrl!=='string' || !result.thumbnailUrl.startsWith('https://'))throw Error('Photo save could not be confirmed.');
        return {userId:actorId,revision:result.revision,thumbnailUrl:result.thumbnailUrl,canEnlarge:result.canEnlarge};
      }finally{pending=false;}
    },
  };
}
