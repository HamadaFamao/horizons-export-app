// A successful Ready may wake only its own Team worker path. The DB candidate
// query, preflight lease and all provider/consent fences still decide admission.
// Existing scheduled sweeps remain the fallback if this bounded task is stopped.
export function readyWake({command,wake,waitUntil,sleep=ms=>new Promise(r=>setTimeout(r,ms)),event=()=>{}}){
 return async(actor,action,body)=>{
  const result=await command(actor,action,body);
  const s=(result?.teamSnapshot||result)?.assemblies?.find(s=>s.id===body.pkId);
  if(['lobby_ready','team_ready'].includes(action)&&s?.mode==='team2v2'&&['team_countdown','media_pending'].includes(s.state)){
   // Respect the server's actual countdown, not a second fixed client delay.
   // Missing or malformed timing retains the conservative legacy delay.
   const snapshot=result?.teamSnapshot||result;
   const until=Date.parse(s.team_countdown_until),at=Date.parse(snapshot.server_time);
   const delay=s.state==='media_pending'?0:Number.isFinite(until)&&Number.isFinite(at)?Math.min(3200,Math.max(0,until-at)):3200;
   try{waitUntil((async()=>{try{if(delay)await sleep(delay);await wake(body.pkId);if(s.state==='team_countdown'){await sleep(600);await wake(body.pkId);}}catch{event({operation:'team_ready_wake_deferred',pkId:body.pkId});}})());}catch{event({operation:'team_ready_wake_deferred',pkId:body.pkId});}
  }
  return result;
 };
}
// HTTP success does not imply RTC has joined. Two bounded targeted observations
// bridge that join window; scheduled sweeps remain the durable fallback.
export function mediaWake({request,wake,waitUntil,sleep=ms=>new Promise(r=>setTimeout(r,ms)),event=()=>{},now=Date.now}){
 return async(actor,action,body)=>{
  const result=await request(actor,action,body);
  if(action==='team_media_round_ready'&&result?.requested===true&&result.pkId===body.pkId)try{event({operation:'team_round_ready_confirmed',pkId:body.pkId,primaryId:body.primaryId,roundRevision:body.roundRevision,at:now()});}catch{}
  // SQL commit elects the fourth admitted Host. Do not start eight competing
  // sweeps when four clients enter the same export together.
  const delays=action==='team_media_admit'&&result?.observerId&&result.wakeRequired===true?[350,500,750,1000,1400,2000]:action==='team_media_heartbeat'&&result?.observerId&&result.wakeRequired===true?[250]:action==='team_media_round_ready'&&result?.requested===true&&result.pkId===body.pkId?[3050,600,1000,1500]:action==='team_media_leave_gathering'&&result?.left===true&&result.pkId===body.pkId?[0,2000]:[];
  if(delays.length)try{waitUntil((async()=>{for(const delay of delays){try{if(delay)await sleep(delay);const outcome=await wake(body.pkId);const settled=outcome?.team?.find?.(x=>x.pkId===body.pkId);if(settled?.started===true||settled?.state==='battle')break;if(settled?.state==null&&settled?.ok&&!settled.pending&&!settled.busy&&delays.length>2&&delay>=2000)break;}catch{event({operation:'team_media_wake_deferred',pkId:body.pkId});}}})());}catch{event({operation:'team_media_wake_deferred',pkId:body.pkId});}
  return result;
 };
}

