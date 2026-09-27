// Log only typed identifiers/enums. Never copy a body, token, text or DB detail.
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)?v:null;
const name=v=>typeof v==='string'&&/^[a-z_]{1,64}$/.test(v)?v:null;
export function rpcDiagnostic(fn,args,context={}){
 const b=args?.p_body||{};
 return {rpc:name(fn),action:name(args?.p_action),stage:name(context.stage)||'rpc',
  pkId:uuid(b.pkId),exportId:uuid(b.exportId)||uuid(context.exportId),
  generation:Number.isSafeInteger(b.generation)?b.generation:Number.isSafeInteger(context.generation)?context.generation:null,
  observerId:uuid(b.observerId)||uuid(context.observerId),owner:uuid(b.owner),
  sourceBroadcastId:uuid(b.broadcastId)||uuid(context.sourceBroadcastId),
  destinationBroadcastId:uuid(b.primaryId)||uuid(context.destinationBroadcastId),
  expectedState:['READY','CREATING','DRAINING','CLOSED','PENDING','ACTIVE','REVOKED'].includes(b.state)?b.state:({heartbeat:'ACTIVE',recover:'ACTIVE',commit:'PENDING',admit:'READY',detach:'REVOKED'})[args?.p_action]||null};
}
export function rpcErrorDiagnostic(data){
 return {postgresCode:typeof data?.code==='string'&&/^[A-Z0-9]{5}$/.test(data.code)?data.code:null,
  errorClass:typeof data?.message==='string'&&/^pk_[a-z_]{1,60}$/.test(data.message)?data.message:'unclassified_server_rejection'};
}
