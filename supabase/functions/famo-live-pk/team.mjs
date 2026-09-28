// Read-only provider validation. This module has no media mutation capability.
export function teamCommand({command,participant,now=()=>new Date().toISOString()}){
 return async(actor,action,body)=>{
  if(!['team_read','team_ready','team_duration'].includes(action))return command(actor,action,body);
  const probe=await command(actor,'team_probe',{broadcastId:body.broadcastId,...(body.pkId?{pkId:body.pkId}:{})});
  if(!Array.isArray(probe.sources)||probe.sources.length>4)throw Error('pk_source_unverified');
  const at=now();
  const sources=await Promise.all(probe.sources.map(async source=>{
   const current=await participant('famo-live-'+source.broadcastId,source.identity);
   if(current&&current.identity!==source.identity)throw Error('pk_source_unverified');
   return {...source,hostSid:current?.sid||null};
  }));
  return command(actor,action,{...body,authority:{at,sources}});
 };
}
