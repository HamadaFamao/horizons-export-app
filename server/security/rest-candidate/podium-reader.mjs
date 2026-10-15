// Read-only, original member token. This public board is only a prefetch hint.
// It never substitutes for the private identity/image authorization fences.
import {isPublicAPIKey} from '../hosted-candidate/project.mjs';
import assert from 'node:assert/strict';
export function createPodiumReader({publishableKey},fetcher=fetch){
 assert.ok(isPublicAPIKey(publishableKey));
 return async(authorization,competitionId,mode)=>{
  const r=await fetcher('https://wymywyrdahtahkfxxkkt.supabase.co/rest/v1/rpc/competition_public_read',{
   method:'POST',headers:{apikey:publishableKey,Authorization:authorization,'Content-Type':'application/json'},
   body:JSON.stringify({p_op:'leaderboard',p_input:{competitionId,mode}}),
   cache:'no-store',redirect:'error',signal:AbortSignal.timeout(1500)});
  if(!r.ok||r.redirected){await r.body?.cancel();return null;}
  const reader=r.body?.getReader();if(!reader)return null;let size=0;const chunks=[];
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536)throw Error('board_too_large');chunks.push(Buffer.from(value));}
   const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   return value?.available===true?value:null;
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 };
}
