// TEMPORARY QA ONLY. Inserted after normal signature verification and processing.
// Raw delivery and Authorization remain in memory; neither is logged or stored.
import {qa} from './replay-qa-config.ts';
export async function replayProbe(req:Request,raw:string,event:any,deps:any){
 if(Date.now()>qa.expires||event.room?.name!=='famo-live-'+qa.id||req.headers.get('x-famo-qa-replay')==='1')return;
 const kind=event.event;
 if(!((['participant_joined','participant_left'].includes(kind)&&event.participant?.identity===qa.viewerIdentity)||kind==='room_finished'))return;
 const snapshot=async()=>{
  const s=await deps.db(qa.hostId,'read',{broadcastId:qa.id}),b=s.broadcast;
  return {id:b.id,state:b.state,viewer_count:b.viewer_count,peak_viewers:b.peak_viewers,unique_viewers:b.unique_viewers,started_at:b.started_at,ended_at:b.ended_at,end_reason:b.end_reason,cleanupPending:s.mediaCleanupPending};
 };
 const result:any={kind,eventId:event.id,stages:[],complete:false};
 try{
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw)));
  result.payloadHash=Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('');
  // Allow an in-flight reconciliation lease to finish before comparing state.
  const deadline=Date.now()+20000;
  do{result.before=await snapshot();if(kind==='room_finished'?result.before.state==='ended'&&!result.before.cleanupPending:result.before.viewer_count===(kind==='participant_joined'?1:0))break;await new Promise(r=>setTimeout(r,500));}while(Date.now()<deadline);
  const replay=async(body=raw)=>{
   const r=await fetch('https://wymywyrdahtahkfxxkkt.supabase.co/functions/v1/famo-live-events',{method:'POST',headers:{'Content-Type':req.headers.get('Content-Type')||'application/webhook+json',Authorization:req.headers.get('Authorization')!,'x-famo-qa-replay':'1'},body,signal:AbortSignal.timeout(25000)});
   await r.arrayBuffer();return r.status;
  };
  for(let n=0;n<2;n++)result.stages.push({phase:'sequential',status:await replay(),db:await snapshot()});
  const statuses=await Promise.all([replay(),replay(),replay()]);
  result.stages.push({phase:'concurrent',statuses,db:await snapshot()});
  // Same valid signature with a different body must fail authentication.
  result.tamperedStatus=await replay(raw+' ');
  result.after=await snapshot();result.complete=true;
 }catch{result.failure='qa_probe_failed';}
 // Only sanitized evidence; bucket is private and has no client policies.
 const saved=await deps.admin.storage.from(qa.bucket).upload(kind+'.json',JSON.stringify(result),{contentType:'application/json',upsert:true});
 if(saved.error)console.error('qa_probe_evidence_write_failed');
}
