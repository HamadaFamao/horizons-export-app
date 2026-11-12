export const VOICE_PROTOCOL='voice-context-v1';
export async function requestVoiceContext(client,roomId,actorId){
 const {data,error}=await client.functions.invoke('livekit-token',{body:{room:String(roomId),user:String(actorId),protocol:VOICE_PROTOCOL}});
 if(error)throw error;
 const c=data?.context;
 if(data?.protocol!==VOICE_PROTOCOL||typeof data.token!=='string'||!data.token||!c||c.room_id!==String(roomId)||c.actor_id!==String(actorId)||typeof c.context_id!=='string'||!c.context_id||typeof c.identity!=='string'||!c.identity||!Number.isSafeInteger(c.generation)||!Number.isSafeInteger(c.nbf))throw Error('voice_context_invalid');
 return data;
}
export function voiceActorMap(rows){
 if(!Array.isArray(rows))throw Error('voice_snapshot_invalid');
 const identities=new Map(),contexts=new Set(),actors=new Set();
 for(const r of rows){if(!r||typeof r.identity!=='string'||!r.identity||typeof r.actor_id!=='string'||!r.actor_id||typeof r.context_id!=='string'||!r.context_id||!Number.isSafeInteger(r.generation)||!['LISTENER','GRANT_PENDING','PUBLISH_ACTIVE'].includes(r.state)||identities.has(r.identity)||contexts.has(r.context_id)||actors.has(r.actor_id))throw Error('voice_snapshot_invalid');identities.set(r.identity,r);contexts.add(r.context_id);actors.add(r.actor_id);}
 return identities;
}
export function requireCurrentContext(mapping,context){const row=mapping.get(context.identity);if(!row||row.context_id!==context.context_id||row.actor_id!==context.actor_id||row.generation!==context.generation)throw Error('voice_context_retired');return row;}
