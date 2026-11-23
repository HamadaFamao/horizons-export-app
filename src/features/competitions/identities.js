// Presentation boundary only. This module never reads profiles or decides privacy.
// A future approved source must be bound to the verified viewer and return current
// Security decisions, including for frozen rankings. Missing authority stays closed.
export const IDENTITY_MAX_AGE_MS = 30000;
export const IDENTITY_READ_TIMEOUT_MS = 10000;
export function redactCompetitorIdentities(board) {
 const clean = row => row ? {...row,display_name:null,avatar_url:null,avatar_preview:null,profile_path:null,profile_hidden:false} : null;
 return {...board,rows:(board.rows||[]).map(clean),my_entry:clean(board.my_entry)};
}
export function safeCompetitorAvatar(value, allowedOrigins = []) {
 if(typeof value!=='string'||value.length>2048||/[\\\\\s]/.test(value))return null;
 // Reserved media path: the approved source owns delivery. No handler is installed here.
 if(/^\/competition-identity-media\/[a-zA-Z0-9_/-]+\.(png|jpg|jpeg|webp|svg)$/.test(value))return value;
 try {
  const url=new URL(value);
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.hash&&allowedOrigins.includes(url.origin)?url.href:null;
 }catch{return null;}
}
export function competitorProfilePath(userId) {
 return typeof userId==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)?'/user/'+userId:null;
}
export function normalizeCompetitorIdentities(value, ids, viewerId, allowedOrigins = []) {
 if(value?.available!==true||value.viewer_id!==viewerId||!Array.isArray(value.identities)||value.identities.length>ids.length)
  throw Error('Identity authority unavailable.');
 const requested=new Set(ids),seen=new Set(),visible=new Map();
 for(const row of value.identities){
  if(!row||!requested.has(row.user_id)||seen.has(row.user_id))throw Error('Invalid identity projection.');
  seen.add(row.user_id);
  if(row.visible!==true)continue; // Never reveal the reason for an opaque identity.
  const name=typeof row.display_name==='string'?row.display_name.trim():'';
  if(!name||name.length>160||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name))continue;
  const avatar=safeCompetitorAvatar(row.avatar_url,allowedOrigins);
  const preview=avatar&&row.avatar_preview instanceof Promise?row.avatar_preview:null;
  const profileHidden=row.profile_hidden===true;
  visible.set(row.user_id,{display_name:name,avatar_url:avatar,avatar_preview:preview,profile_hidden:profileHidden,profile_path:profileHidden?null:competitorProfilePath(row.user_id)});
 }
 return visible;
}
export async function readCompetitorIdentities(board,{source=null,viewerId,signal,onDenied=()=>{},competitionId,mode}={}) {
 const anonymous={...redactCompetitorIdentities(board),identity_state:'unavailable',identity_valid_until:0};
 if(!board?.available)return anonymous;
 if(typeof viewerId!=='string'||!viewerId||!source||source.viewerId!==viewerId||typeof source.read!=='function')return anonymous;
 const ids=[...new Set([...anonymous.rows,...(anonymous.my_entry?[anonymous.my_entry]:[])].map(row=>row.user_id))];
 if(ids.length>51||ids.some(id=>typeof id!=='string'||!id))return anonymous;
 const started=performance.now(),controller=new AbortController();let timer,onAbort;
 try{
  const cancelled=new Promise((_,reject)=>{
   onAbort=()=>{controller.abort();reject(new DOMException('Identity read cancelled.','AbortError'));};
   if(signal?.aborted)onAbort();else signal?.addEventListener('abort',onAbort,{once:true});
   timer=setTimeout(()=>{controller.abort();reject(Error('Identity read timed out.'));},IDENTITY_READ_TIMEOUT_MS);
  });
  const value=await Promise.race([cancelled,Promise.resolve().then(()=>source.read(ids,{signal:controller.signal,competitionId,mode}))]);
  if(signal?.aborted)throw new DOMException('Identity read cancelled.','AbortError');
  const identities=normalizeCompetitorIdentities(value,ids,viewerId,source.avatarOrigins);
  const add=row=>row?{...row,...identities.get(row.user_id)}:null;
  return {...anonymous,rows:anonymous.rows.map(add),my_entry:add(anonymous.my_entry),
   identity_state:'available',identity_valid_until:started+IDENTITY_MAX_AGE_MS};
 }catch(e){if(signal?.aborted)throw e;if([401,403].includes(e.status))onDenied(e.status);return anonymous;}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',onAbort);}
}
