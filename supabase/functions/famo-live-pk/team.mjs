// Read-only provider validation. This module has no media mutation capability.
export function teamCommand({command,participant,now=()=>new Date().toISOString(),event=()=>{}}){
 const mark=(stage,body,start)=>{try{event({operation:'team_ready_phase',stage,pkId:body.pkId||null,elapsedMs:Math.max(0,Date.parse(now())-start)});}catch{/* Readiness never depends on diagnostics. */}};
 const observe=async(actor,action,body)=>{
  if(!['team_read','team_ready','team_duration','lobby_ready'].includes(action))return {snapshot:await command(actor,action,body),evidence:null};
  let started=Date.parse(now());
  const probe=await command(actor,'team_probe',{broadcastId:body.broadcastId,...(body.pkId?{pkId:body.pkId}:{})});
  mark('source_probe',body,started);started=Date.parse(now());
  if(!Array.isArray(probe.sources)||probe.sources.length>4)throw Error('pk_source_unverified');
  const at=now();
  const sources=await Promise.all(probe.sources.map(async source=>{
   const current=await participant('famo-live-'+source.broadcastId,source.identity);
   // An incomplete provider read is not proof of a new Host session. Do not
   // overwrite a known source/Ready contract with null. Existing observation
   // expiry still blocks countdown and media admission until fresh proof exists.
   if(!current||current.identity!==source.identity||!/^PA_[A-Za-z0-9_-]{1,128}$/.test(current.sid||''))throw Error('pk_source_unverified');
   return {...source,hostSid:current.sid,publications:(current.tracks||[]).map(t=>({sid:t.sid,type:t.type,source:t.source}))};
  }));
  mark('provider_sources',body,started);started=Date.parse(now());
  if(Date.parse(now())-Date.parse(at)>5000)throw Error('pk_source_unverified');
  const snapshot=await command(actor,action,{...body,authority:{at,sources:sources.map(({publications,...source})=>source)}});
  mark('consent_sql',body,started);
  return {snapshot,evidence:{actorId:actor,primaryId:body.broadcastId,pkId:body.pkId,at,sources}};
 };
 const wrapped=async(actor,action,body)=>(await observe(actor,action,body)).snapshot;
 // Internal worker interface only; no HTTP parameter can populate this evidence.
 wrapped.withEvidence=async(actor,action,body)=>{if(action!=='team_read')throw Error('pk_invalid');return observe(actor,action,body);};
 return wrapped;
}

