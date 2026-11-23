import {readCompetitorIdentities,redactCompetitorIdentities,IDENTITY_MAX_AGE_MS} from './identities.js';
// Score reads and identity authorization are independent. Never cache private details.
export async function progressiveLeaderboard({readBoard,source,viewerId,signal,onDenied,competitionId,mode,onProgress}){
 const controller=new AbortController(),cancel=()=>controller.abort(signal?.reason);
 signal?.throwIfAborted();signal?.addEventListener('abort',cancel,{once:true});
 const options={signal:controller.signal,competitionId,mode};
 // Context-aware sources derive IDs from the server board, not client input.
 const started=performance.now();
 const identity=source?.viewerId===viewerId&&source?.boardContext===true?Promise.resolve().then(()=>{controller.signal.throwIfAborted();return source.read([],options);}).then(value=>({value}),error=>({error})):null;
 try{
  const board=await readBoard(controller.signal);signal?.throwIfAborted();
  onProgress?.({...redactCompetitorIdentities(board),identity_state:'loading',identity_valid_until:0});
  const resolvedSource=identity?{...source,read:async()=>{const result=await identity;if(result.error)throw result.error;return result.value;}}:source;
  const result=await readCompetitorIdentities(board,{source:resolvedSource,viewerId,signal:controller.signal,onDenied,competitionId,mode});
  // Parallel reads must keep the original authorization start, never extend freshness.
  return identity&&result.identity_state==='available'?{...result,identity_valid_until:Math.min(result.identity_valid_until,started+IDENTITY_MAX_AGE_MS)}:result;
 }finally{controller.abort();signal?.removeEventListener('abort',cancel);}
}

export function mergeLeaderboardProgress(previous,partial,now=performance.now()){
 if(previous?.identity_state!=='available'||!(previous.identity_valid_until>now))return partial;
 const people=new Map([...(previous.my_entry?[previous.my_entry]:[]),...previous.rows].map(r=>[r.user_id,r]));
 const merge=row=>{if(!row)return row;const p=people.get(row.user_id);return p?{...row,display_name:p.display_name,avatar_url:p.avatar_url,avatar_preview:p.avatar_preview,profile_hidden:p.profile_hidden,profile_path:p.profile_path}:row;};
 return {...partial,rows:partial.rows.map(merge),my_entry:merge(partial.my_entry),identity_state:'available',identity_valid_until:previous.identity_valid_until};
}
