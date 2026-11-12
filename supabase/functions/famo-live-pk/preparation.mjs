import {arenaPreparation} from './arena.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const actions={team_media_prepare:'prepare',team_media_preparation_read:'read',team_media_preparation_cancel:'cancel'};
// This controller has GetParticipant only: no forward, room, token or scoring capability.
export function teamMediaPreparationCommand({command,db,participant,enabled=()=>false,now=Date.now}){
 return async(actor,action,body,verifiedSnapshot=null,verifiedObservation=null)=>{
  const operation=actions[action];if(!operation)return command(actor,action,body);
  if(enabled()!==true)throw Error('pk_preparation_unavailable');
  const fields=operation==='read'?['pkId','broadcastId']:operation==='prepare'?['pkId','broadcastId','requestId','expectedRevision','expectedConfigRevision']:['pkId','broadcastId','requestId','expectedPreparationId'];
  if(!body||Object.keys(body).some(k=>!fields.includes(k))||fields.some(k=>k.startsWith('expected')&&!k.endsWith('Id')? !Number.isSafeInteger(body[k])||body[k]<1:!uuid.test(body[k])))throw Error('pk_invalid');
  if(operation==='cancel')return db(actor,operation,body);
  let authority;
  try{
   // The worker may reuse its just-completed server observation. HTTP bodies
   // cannot supply this fourth argument. Publication reads and SQL authority
   // validation below still run; stale snapshots take the original read path.
   const reusable=operation==='prepare'&&verifiedSnapshot&&Math.abs(now()-Date.parse(verifiedSnapshot.server_time))<=5000;
   const snapshot=reusable?verifiedSnapshot:await command(actor,'team_read',{broadcastId:body.broadcastId,pkId:body.pkId});
   arenaPreparation(snapshot,actor,body.broadcastId,body.pkId,now());
   const slots=snapshot.assemblies.find(s=>s.id===body.pkId).slots.slice().sort((a,b)=>a.slot.localeCompare(b.slot));
   // Reuse only the same four provider reads just completed by this worker.
   // Keep their ORIGINAL start time: SQL still checks the consumed proof window.
   const o=verifiedObservation,observedAt=Date.parse(o?.at);
   const reusableSources=reusable&&o?.actorId===actor&&o.primaryId===body.broadcastId&&o.pkId===body.pkId&&Number.isFinite(observedAt)&&observedAt<=now()+1000&&now()-observedAt<=5000&&Array.isArray(o.sources)&&o.sources.length===4&&new Set(o.sources.map(p=>p.broadcastId)).size===4&&slots.every(q=>o.sources.some(p=>p.broadcastId===q.broadcast_id&&p.identity===q.host_identity&&p.hostSid===q.host_sid&&p.contextGeneration===q.context_generation&&Date.parse(q.source_observed_at)===observedAt&&Array.isArray(p.publications)&&p.publications.length<=3&&p.publications.every(t=>/^TR_[A-Za-z0-9_-]{1,128}$/.test(t.sid))&&new Set(p.publications.map(t=>t.sid)).size===p.publications.length));
   if(reusableSources){authority={at:o.at,sources:slots.map(q=>{const p=o.sources.find(p=>p.broadcastId===q.broadcast_id);return {broadcastId:p.broadcastId,identity:p.identity,hostSid:p.hostSid,publications:p.publications.slice().sort((a,b)=>String(a.sid).localeCompare(String(b.sid)))};})};}
   else {
   const started=now();
   const sources=await Promise.all(slots.map(async q=>{
    const p=await participant('famo-live-'+q.broadcast_id,q.host_identity);
    if(!p||p.sid!==q.host_sid||p.identity!==q.host_identity||!Array.isArray(p.tracks)||p.tracks.length>3)throw Error('pk_source_changed');
    const publications=p.tracks.map(t=>({sid:t.sid,type:t.type,source:t.source})).sort((a,b)=>String(a.sid).localeCompare(String(b.sid)));
    if(publications.some(t=>!/^TR_[A-Za-z0-9_-]{1,128}$/.test(t.sid))||new Set(publications.map(t=>t.sid)).size!==publications.length)throw Error('pk_source_changed');
    return {broadcastId:q.broadcast_id,identity:q.host_identity,hostSid:p.sid,publications};
   }));
   authority={at:new Date(started).toISOString(),sources};
   }
  }catch(error){
   if(operation!=='read')throw error;
   // Commit targeted invalidation, rather than throw and roll it back.
   authority={at:new Date(now()).toISOString(),sources:[]};
  }
  try{return await db(actor,operation,{...body,authority});}
  catch(error){if(/^shared_/.test(error.message))throw Error(error.message==='shared_capacity'?'pk_preparation_capacity':'pk_preparation_unavailable');throw error;}
 };
}

