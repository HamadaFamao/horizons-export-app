import {createHash} from 'node:crypto';
import {gatewayLogin,verifyBoundary} from '../release-candidate/boundary.mjs';
import {decodeJwt,decodeProtectedHeader,importJWK,jwtVerify} from 'jose';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const machinePath='/__competition_machine_local/v1/step';
export const machineIssuer='famo-competition-machine-local-v1';
export const digest=s=>createHash('sha256').update(s).digest('hex');
export function machineOrigin(origin){const u=new URL(origin);if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||u.origin!==origin)throw Error('machine_local_origin_required');return origin;}
export const createLocalMachineGateway=options=>createGateway({...options,databaseUser:'competition_test'});
export const createIsolatedLocalMachineGateway=options=>createGateway({...options,databaseUser:gatewayLogin,checkDatabase:c=>verifyBoundary(c,{loginEnabled:true})});
function createGateway({pool,origin,databaseUser,checkDatabase,limits={},onEvent=()=>{}}){
 machineOrigin(origin);
 if(pool?.options?.host!=='127.0.0.1'||pool.options.user!==databaseUser)throw Error('machine_local_database_required');
 const query=async(sql,params)=>{
  const c=await pool.connect();let broken;
  try{
   const {rows:[who]}=await c.query('select inet_server_addr()::text host,session_user::text,current_user::text');
   if(!['127.0.0.1','127.0.0.1/32'].includes(who.host)||who.session_user!==databaseUser||who.current_user!==databaseUser)throw Error('machine_local_database_required');
   if(checkDatabase)await checkDatabase(c);
   await c.query("begin isolation level read committed");
   await c.query("select set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claims','{}',true),set_config('request.jwt.claim.role','',true)");
   await c.query("set local role famo_competition_machine_host;set local lock_timeout='1s';set local statement_timeout='10s';set local idle_in_transaction_session_timeout='15s'");
   const result=(await c.query(sql,params)).rows[0].value;await c.query('commit');return result;
  }catch(e){try{await c.query('rollback');}catch(err){broken=err;}throw e;}finally{c.release(broken);}
 };
 const config={burst:120,refillPerSecond:4,maxConcurrent:4,...limits};
 if(typeof onEvent!=='function'||Object.keys(config).some(k=>!['burst','refillPerSecond','maxConcurrent'].includes(k))||
 !Number.isInteger(config.burst)||config.burst<1||config.burst>1000||!Number.isFinite(config.refillPerSecond)||config.refillPerSecond<=0||config.refillPerSecond>100||
 !Number.isInteger(config.maxConcurrent)||config.maxConcurrent<1||config.maxConcurrent>16)throw Error('machine_limits_invalid');
 let tokens=config.burst,last=performance.now(),active=0;
 const metrics={requests:0,accepted:0,rejected:0,limited:0,unavailable:0};
 const handler=async(req,res)=>{
  const started=performance.now();let admitted=false;metrics.requests++;
  try{
  const respond=(status,value)=>{
   if(status===200)metrics.accepted++;else metrics.rejected++;
   if(status===429)metrics.limited++;if(status>=500)metrics.unavailable++;
   try{onEvent({event:'competition_gateway_request',status,outcome:status===200?'accepted':status===429?'limited':status>=500?'unavailable':'denied',durationMs:Math.round(performance.now()-started)});}catch{}
   res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...([429,503].includes(status)?{'Retry-After':'1'}:{})});res.end(JSON.stringify(value));};
  if(req.method!=='POST'||req.url!==machinePath||req.headers.host!==new URL(origin).host||req.headers.origin||req.headers['content-type']!=='application/json')return respond(404,{error:'machine_route_unavailable'});
  const now=performance.now();tokens=Math.min(config.burst,tokens+(now-last)*config.refillPerSecond/1000);last=now;
  if(tokens<1||active>=config.maxConcurrent)return respond(429,{error:'machine_rate_limited'});
  tokens--;active++;admitted=true;
  if(req.headers['transfer-encoding']&&req.headers['content-length']||Number(req.headers['content-length']||0)>256)return respond(413,{error:'machine_request_invalid'});
  req.setTimeout(5000,()=>req.destroy());
  try{
   let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>256)return respond(413,{error:'machine_request_invalid'});}
   const body=JSON.parse(raw);if(!body||Array.isArray(body)||typeof body!=='object')return respond(400,{error:'machine_request_invalid'});if(Object.keys(body).length!==1||!uuid.test(body.delegation_id||''))return respond(400,{error:'machine_request_invalid'});
   const token=req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];
   if(!token||token.length>4096)return respond(401,{error:'machine_proof_invalid'});
   const header=decodeProtectedHeader(token),untrusted=decodeJwt(token);
   if(header.alg!=='ES256'||header.typ!=='JWT'||!uuid.test(header.kid||'')||Object.keys(header).some(k=>!['alg','typ','kid'].includes(k))||!uuid.test(untrusted.sub||''))return respond(401,{error:'machine_proof_invalid'});
   const jwk=await query('select famo_competition_machine.key($1,$2) value',[untrusted.sub,header.kid]);
   const {payload:p}=await jwtVerify(token,await importJWK(jwk,'ES256'),{issuer:machineIssuer,audience:origin,algorithms:['ES256'],typ:'JWT',
    requiredClaims:['sub','jti','iat','exp','htm','htu','body_sha256'],clockTolerance:0});
   if(Object.keys(p).some(k=>!['iss','aud','sub','jti','iat','exp','htm','htu','body_sha256'].includes(k))||p.aud!==origin||p.sub!==untrusted.sub||!uuid.test(p.jti)||!Number.isSafeInteger(p.iat)||!Number.isSafeInteger(p.exp)||p.exp<=p.iat||p.exp-p.iat>30||p.iat>Math.floor(Date.now()/1000)||
    p.htm!=='POST'||p.htu!==origin+machinePath||p.body_sha256!==digest(raw))return respond(401,{error:'machine_proof_invalid'});
   const result=await query('select famo_competition_machine.step($1,$2,$3,$4,$5) value',[p.sub,p.jti,digest(token),new Date(p.exp*1000).toISOString(),body.delegation_id]);
   respond(200,result);
  }catch(e){
   const status=e.code==='42501'?403:e.code==='40001'?409:e.code==='55P03'||e.code==='40P01'?503:e.code?.startsWith('ERR_JWT')||e.code?.startsWith('ERR_JWS')||e instanceof SyntaxError?401:500;
   respond(status,{error:status===403?'machine_not_authorized':status===409?'machine_replay_conflict':status===503?'machine_busy_retry':status===401?'machine_proof_invalid':'machine_unavailable'});
  }
  }finally{if(admitted)active--;}
 };
 handler.status=()=>({...metrics,active});
 return handler;
}
