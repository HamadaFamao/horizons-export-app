const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const commands={poll:[],read:[],discover:[],preference:['enabled'],invite:['rivalId','duration'],accept:['pkId'],decline:['pkId'],cancel:['pkId'],duration:['pkId','duration'],ready:['pkId','revision'],quick:['duration'],quick_cancel:[],lobby_discover:[],lobby_invite:['rivalId','duration'],lobby_random:['duration'],lobby_ready:['pkId','revision'],lobby_add_players:['pkId','revision'],lobby_expand:['pkId','revision'],lobby_start_1v1:['pkId','revision'],lobby_assign:['pkId','revision','teamA'],lobby_start_team:['pkId','revision'],lobby_leave:['pkId','revision'],team_read:[],team_arena_read:['pkId'],team_media_prepare:['pkId','expectedRevision','expectedConfigRevision'],team_media_preparation_read:['pkId'],team_media_preparation_cancel:['pkId','expectedPreparationId'],team_discover:['pkId'],team_create:[],team_invite:['pkId','revision','slot','rivalId'],team_random:['pkId','revision','slot'],team_ready:['pkId','revision','slot','configRevision','hostSid','contextGeneration'],team_duration:['pkId','revision','configRevision','duration'],team_accept:['pkId','revision','slot','invitationId'],team_decline:['pkId','revision','slot','invitationId'],team_cancel:['pkId','revision']};
const media={admit:['pkId','primaryId'],heartbeat:['pkId','observerId'],detach:['pkId','observerId'],recover:['pkId','observerId','trackSid','mid','generation','hostSid','operationId','senderEpoch','receiverEpoch'],source:['pkId','hostSid','tracks']};
Object.assign(media,{lobby_media_view:['primaryId'],team_media_close_gathering:['pkId','primaryId'],team_media_admit:['pkId','primaryId'],team_media_heartbeat:['pkId','observerId'],team_media_detach:['pkId','observerId'],team_media_read:['pkId','primaryId'],team_media_discover:['primaryId']});
Object.assign(media,{team_media_round_request:['pkId','primaryId'],team_media_round_ready:['pkId','primaryId','roundRevision'],team_media_leave_gathering:['pkId','primaryId']});
Object.assign(media,{team_media_replace_player:['pkId','primaryId'],team_media_switch_duel:['pkId','primaryId']});
Object.assign(commands,{gather_configure:['gatheringId','gatheringRevision','duration','mode'],gather_next:['gatheringId','gatheringRevision'],gather_leave:['gatheringId','gatheringRevision'],gather_remove:['gatheringId','gatheringRevision','targetId']});
export function validate(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||typeof body.action!=='string')throw Error('pk_invalid');
 const isMedia=Object.hasOwn(media,body.action),fields=isMedia?media[body.action]:commands[body.action];
 if(!fields)throw Error('pk_invalid');
 const allowed=new Set(['action',...fields,...(body.action==='admit'?['targetId']:[]),...(['lobby_invite','lobby_random'].includes(body.action)?['mode']:[]),...(isMedia?[]:['broadcastId','requestId'])]);
 if(Object.keys(body).some(k=>!allowed.has(k)))throw Error('pk_invalid');
 for(const [key,value] of Object.entries(body))if((key.endsWith('Id')||key==='requestId')&&!uuid.test(value))throw Error('pk_invalid');
 for(const key of fields)if(body[key]===undefined)throw Error('pk_invalid');
 if(!isMedia&&!uuid.test(body.broadcastId))throw Error('pk_invalid');
 if(!isMedia&&!['poll','read','discover','team_read','team_arena_read','team_media_preparation_read','team_discover','lobby_discover'].includes(body.action)&&!uuid.test(body.requestId))throw Error('pk_invalid');
 if(body.slot!==undefined&&!['A1','A2','B1','B2'].includes(body.slot))throw Error('pk_invalid');
 if(body.action==='team_ready'&&(!/^PA_[A-Za-z0-9_-]{1,128}$/.test(body.hostSid)||!Number.isSafeInteger(body.contextGeneration)||body.contextGeneration<1))throw Error('pk_invalid');
 for(const key of ['expectedRevision','expectedConfigRevision','roundRevision','gatheringRevision'])if(body[key]!==undefined&&(!Number.isSafeInteger(body[key])||body[key]<1))throw Error('pk_invalid');
 if(body.mode!==undefined&&!['1v1','team2v2'].includes(body.mode))throw Error('pk_invalid');
 if(body.configRevision!==undefined&&(!Number.isSafeInteger(body.configRevision)||body.configRevision<1))throw Error('pk_invalid');
 if(body.duration!==undefined&&![60,180,300].includes(body.duration)||body.enabled!==undefined&&typeof body.enabled!=='boolean'||body.revision!==undefined&&(!Number.isSafeInteger(body.revision)||body.revision<0))throw Error('pk_invalid');
 if(body.trackSid!==undefined&&!/^TR_[A-Za-z0-9_-]{1,128}$/.test(body.trackSid))throw Error('pk_invalid');
 if(body.action==='recover'){
  if(!Number.isSafeInteger(body.generation)||body.generation<1||!/^PA_[A-Za-z0-9_-]{1,128}$/.test(body.hostSid)||typeof body.mid!=='string'||body.mid.length>32||typeof body.receiverEpoch!=='string'||body.receiverEpoch.length>512||(body.senderEpoch!==null&&!uuid.test(body.senderEpoch)))throw Error('pk_invalid');
 }
 if(body.action==='source'){
  if(!/^PA_[A-Za-z0-9_-]{1,128}$/.test(body.hostSid)||!Array.isArray(body.tracks)||body.tracks.length>3)throw Error('pk_invalid');
  for(const t of body.tracks)if(!t||Object.keys(t).some(k=>!['sid','mid','packets','senderEpoch','sequence'].includes(k))||!/^TR_[A-Za-z0-9_-]{1,128}$/.test(t.sid)||typeof t.mid!=='string'||t.mid.length>32||!Number.isSafeInteger(t.packets)||t.packets<0||!uuid.test(t.senderEpoch)||!Number.isSafeInteger(t.sequence)||t.sequence<1)throw Error('pk_invalid');
 }
 if(body.teamA!==undefined&&(!Array.isArray(body.teamA)||body.teamA.length!==2||new Set(body.teamA).size!==2||body.teamA.some(id=>!uuid.test(id))))throw Error('pk_invalid');
 if(['team_arena_read','team_media_preparation_read'].includes(body.action)&&body.requestId!==undefined)throw Error('pk_invalid');
 const {action,...payload}=body;return {action,payload,isMedia};
}
export function pkHandler(runtime){return async req=>{
 const response=(b,status=200)=>new Response(JSON.stringify(b),{status,headers});
 if(req.method==='OPTIONS')return new Response('ok',{headers});if(req.method!=='POST')return response({error:'pk_invalid'},405);
 let deps;
 try{
  const raw=await req.text();if(raw.length>4096)return response({error:'pk_invalid'},413);
  deps=runtime();
  if(req.headers.has('x-pk-worker')){
   if(!await deps.workerAuthorized(req.headers.get('x-pk-worker')))return response({error:'pk_auth_required'},401);
   return response(await deps.media.sweep());
  }
  const jwt=req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!jwt)return response({error:'pk_auth_required'},401);
  const actor=await deps.authenticate(jwt);if(!actor)return response({error:'pk_auth_required'},401);
  const {action,payload,isMedia}=validate(JSON.parse(raw));
  return response(isMedia?await deps.media.request(actor,action,payload):await deps.command(actor,action,payload));
 }catch(error){
  const safe=/^pk_[a-z_]{1,60}$/.test(error.message)?error.message:'pk_service_unverified';
  deps?.event({event:'live_pk_request_failed',classification:error.classification||safe,status:error.status||null});
  return response({error:safe},safe==='pk_service_unverified'?503:400);
 }
};}


