import {arenaPreparation} from './arena.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const actions={team_media_prepare:'prepare',team_media_preparation_read:'read',team_media_preparation_cancel:'cancel'};
// This controller has GetParticipant only: no forward, room, token or scoring capability.
export function teamMediaPreparationCommand({command,db,participant,enabled=()=>false,now=Date.now}){
 return async(actor,action,body)=>{
  const operation=actions[action];if(!operation)return command(actor,action,body);
  if(enabled()!==true)throw Error('pk_preparation_unavailable');
  const fields=operation==='read'?['pkId','broadcastId']:operation==='prepare'?['pkId','broadcastId','requestId','expectedRevision','expectedConfigRevision']:['pkId','broadcastId','requestId','expectedPreparationId'];
  if(!body||Object.keys(body).some(k=>!fields.includes(k))||fields.some(k=>k.startsWith('expected')&&!k.endsWith('Id')? !Number.isSafeInteger(body[k])||body[k]<1:!uuid.test(body[k])))throw Error('pk_invalid');
  if(operation==='cancel')return db(actor,operation,body);
  let authority;
  try{
   const snapshot=await command(actor,'team_read',{broadcastId:body.broadcastId,pkId:body.pkId});
   arenaPreparation(snapshot,actor,body.broadcastId,body.pkId,now());
   const slots=snapshot.assemblies.find(s=>s.id===body.pkId).slots.slice().sort((a,b)=>a.slot.localeCompare(b.slot));
   const sources=await Promise.all(slots.map(async q=>{
    const p=await participant('famo-live-'+q.broadcast_id,q.host_identity);
    if(!p||p.sid!==q.host_sid||p.identity!==q.host_identity||!Array.isArray(p.tracks)||p.tracks.length<1||p.tracks.length>3)throw Error('pk_source_changed');
    const publications=p.tracks.map(t=>({sid:t.sid,type:t.type,source:t.source})).sort((a,b)=>String(a.sid).localeCompare(String(b.sid)));
    if(publications.some(t=>!/^TR_[A-Za-z0-9_-]{1,128}$/.test(t.sid))||new Set(publications.map(t=>t.sid)).size!==publications.length)throw Error('pk_source_changed');
    return {broadcastId:q.broadcast_id,identity:q.host_identity,hostSid:p.sid,publications};
   }));
   authority={at:new Date(now()).toISOString(),sources};
  }catch(error){
   if(operation!=='read')throw error;
   // Commit targeted invalidation, rather than throw and roll it back.
   authority={at:new Date(now()).toISOString(),sources:[]};
  }
  try{return await db(actor,operation,{...body,authority});}
  catch(error){if(/^shared_/.test(error.message))throw Error(error.message==='shared_capacity'?'pk_preparation_capacity':'pk_preparation_unavailable');throw error;}
 };
}
