// Server-only candidate. Auth verifies the original token; no signing secret is used.
// This establishes identity only. The SQL session/permission/commit fences remain mandatory.
import {decodeJwt,decodeProtectedHeader} from 'jose';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const denied=()=>Object.assign(new Error('competition_session_invalid'),{status:401});
const unavailable=()=>Object.assign(new Error('competition_auth_unavailable'),{status:503});
function claims(token,issuer){
 try{
  const h=decodeProtectedHeader(token),p=decodeJwt(token),now=Math.floor(Date.now()/1000);
  if(h.typ!=='JWT'||!['HS256','ES256','RS256'].includes(h.alg)||h.jku||h.x5u||p.iss!==issuer||
   !(p.aud==='authenticated'||Array.isArray(p.aud)&&p.aud.includes('authenticated'))||
   p.role!=='authenticated'||p.is_anonymous===true||!uuid.test(p.sub)||!uuid.test(p.session_id)||
   !Number.isSafeInteger(p.iat)||!Number.isSafeInteger(p.exp)||p.iat>now||p.exp<=now||p.exp<=p.iat||
   (p.nbf!==undefined&&(!Number.isSafeInteger(p.nbf)||p.nbf>now)))throw denied();
  return p;
 }catch{throw denied();}
}
export function createProviderSessionVerifier({projectRef,publishableKey},fetcher=fetch){
 if(!/^[a-z]{20}$/.test(projectRef||''))throw Error('competition_auth_configuration_invalid');
 // Legacy anon keys are public API identifiers too; service-role keys are forbidden.
 let publicKey=typeof publishableKey==='string'&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey);
 try{publicKey ||= decodeJwt(publishableKey).role==='anon';}catch{}
 if(!publicKey)throw Error('competition_public_api_key_required');
 const issuer='https://'+projectRef+'.supabase.co/auth/v1',endpoint=issuer+'/user';
 return async authorization=>{
  if(typeof authorization!=='string'||authorization.length>16000||!/^Bearer [A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$/.test(authorization))throw denied();
  const token=authorization.slice(7),before=claims(token,issuer);
  let response;
  try{response=await fetcher(endpoint,{method:'GET',headers:{apikey:publishableKey,Authorization:authorization},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});}catch{throw unavailable();}
  if([401,403].includes(response.status)){await response.body?.cancel();throw denied();}
  if(response.status!==200||response.redirected){await response.body?.cancel();throw unavailable();}
  let user;try{const bytes=await response.text();if(bytes.length>256000)throw unavailable();user=JSON.parse(bytes);}catch{throw unavailable();}
  const p=claims(token,issuer); // A token can expire while the provider is responding.
  if(user?.id!==before.sub||user.is_anonymous===true)throw denied();
  return Object.freeze({userId:p.sub,sessionId:p.session_id,expiresAt:p.exp});
 };
}
