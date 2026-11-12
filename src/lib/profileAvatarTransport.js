// Uninstalled transport. Endpoint and access-token getter must be supplied by
// reviewed integration, never from profile metadata or a returned media URL.
export function createProfileAvatarTransport({endpoint,getAccessToken,fetchImpl=fetch}) {
  const base=new URL(endpoint);
  if(base.username || base.password || base.search || base.hash || (base.protocol!=='https:' && !(base.protocol==='http:' && ['localhost','127.0.0.1'].includes(base.hostname)))) throw Error('Invalid avatar endpoint.');
  if(typeof getAccessToken!=='function')throw Error('Authentication required.');
  const request=async(action,args,body)=>{
    const token=await getAccessToken();
    if(typeof token!=='string' || !token)throw Error('Please sign in again.');
    const url=new URL(base);url.searchParams.set('action',action);url.searchParams.set('userId',args.userId);
    if(action==='original')url.searchParams.set('revision',args.expectedRevision);
    const response=await fetchImpl(url,{method:body?'POST':'GET',cache:'no-store',redirect:'error',credentials:'omit',headers:{Authorization:`Bearer ${token}`,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    if(!response.ok)throw Error(response.status===409?'Profile photo changed. Reload the profile.':response.status===403?'This profile photo cannot be opened.':'Profile photo service unavailable.');
    if(action==='original')return response.blob();
    if(!response.headers.get('Content-Type')?.startsWith('application/json'))throw Error('Invalid profile photo response.');
    return response.json();
  };
  return {
    readManifest:args=>request('manifest',args),
    readOriginal:args=>request('original',args),
    savePreference:args=>request('preference',args,{enabled:args.enabled,expectedRevision:args.expectedRevision}),
  };
}
