// Presentation contract only. No provider mutation, token or scoring authority.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const integer=n=>Number.isSafeInteger(n)&&n>0;
const avatar=value=>typeof value==='string'&&(/^(https:\/\/)/.test(value)||/^\/(?!\/)/.test(value))?value:null;
export function arenaPreparation(snapshot,actor,broadcastId,pkId,now=Date.now()){
 const reject=()=>{throw Error('pk_arena_unavailable');};
 const at=Date.parse(snapshot?.server_time);
 if(snapshot?.enabled!==true||!Number.isFinite(at)||at>now+1000||now-at>5000)reject();
 const matches=snapshot.assemblies?.filter(s=>s.id===pkId)||[];
 if(matches.length!==1)reject();
 const s=matches[0],slots=s.slots;
 if(s.mode!=='team2v2'||(s.unified_lobby===true&&s.lobby_phase!=='ready')||s.state!=='media_pending'||s.result!=null||s.closed_at!=null||s.starts_at!=null||s.ends_at!=null||!integer(s.revision)||!integer(s.team_config_revision)||![60,180,300].includes(s.duration_seconds)||!uuid.test(s.team_countdown_id)||!(Date.parse(s.team_countdown_until)<=now)||!(Date.parse(s.setup_until)>now))reject();
 if(!Array.isArray(slots)||slots.length!==4||new Set(slots.map(q=>q.host_id)).size!==4||new Set(slots.map(q=>q.broadcast_id)).size!==4||new Set(slots.map(q=>q.slot)).size!==4||slots.some(q=>!['A1','A2','B1','B2'].includes(q.slot)||!['A','B'].includes(q.team_side)||q.status!=='accepted'||!uuid.test(q.host_id)||!uuid.test(q.broadcast_id))||slots.filter(q=>q.team_side==='A').length!==2||slots.filter(q=>q.team_side==='B').length!==2||!slots.some(q=>q.host_id===actor&&q.broadcast_id===broadcastId))reject();
 for(const q of slots){
  const r=q.ready_contract,observed=Date.parse(q.source_observed_at);
  if(!r||r.revision!==s.revision-1||r.configRevision!==s.team_config_revision||r.hostSid!==q.host_sid||r.identity!==q.host_identity||r.contextGeneration!==q.context_generation||!integer(q.context_generation)||!/^PA_[A-Za-z0-9_-]{1,128}$/.test(q.host_sid)||typeof q.host_identity!=='string'||!q.host_identity||q.waiting_reason!=null||!Number.isFinite(Date.parse(q.ready_at))||!Number.isFinite(observed)||now-observed>5000||observed>now+1000)reject();
 }
 return {version:1,serverTime:snapshot.server_time,validForMs:Math.max(0,Math.min(3000,Date.parse(s.setup_until)-now)),presentationOnly:true,pkId:s.id,state:'media_pending',rosterRevision:s.revision,configRevision:s.team_config_revision,countdownId:s.team_countdown_id,durationSeconds:s.duration_seconds,
  battle:{state:'not_started',startsAt:null,endsAt:null},scoring:{state:'inactive',teamTotals:null},media:{state:'disabled',export:null,observer:null},
  hosts:slots.slice().sort((a,b)=>a.slot.localeCompare(b.slot)).map(q=>({actorId:q.host_id,broadcastId:q.broadcast_id,slot:q.slot,side:q.team_side,name:typeof q.name==='string'?q.name.slice(0,160):'Host',avatarUrl:avatar(q.avatar_url),level:Number.isSafeInteger(q.level)?q.level:0,contribution:null}))};
}
export function teamArenaCommand({command,enabled=()=>false,now=Date.now}){
 return async(actor,action,body)=>{
  if(action!=='team_arena_read')return command(actor,action,body);
  if(enabled()!==true)throw Error('pk_arena_unavailable');
  if(!body||Object.keys(body).some(k=>!['broadcastId','pkId'].includes(k))||!uuid.test(body.broadcastId)||!uuid.test(body.pkId))throw Error('pk_invalid');
  // Existing Stage B performs provider observation + locked Famo revalidation,
  // pairwise access/QA/Host-only checks and invalidation before projection.
  const snapshot=await command(actor,'team_read',{broadcastId:body.broadcastId,pkId:body.pkId});
  return arenaPreparation(snapshot,actor,body.broadcastId,body.pkId,now());
 };
}

