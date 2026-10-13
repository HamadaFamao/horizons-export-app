// LOCAL synthetic service composition. No deployed App/API imports or schema changes.
import {createServer} from 'node:http';
import {Pool} from 'pg';
import {createLocalCompetitionHTTP} from './authenticated-http.mjs';
import {startLocalMediaCleanupWorker,validateCleanupSchedule} from '../../security/local-candidate/media-cleanup-worker.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function portValid(n,ephemeral=false){return Number.isSafeInteger(n)&&((ephemeral&&n===0)||(n>=1024&&n<=65535));}
// Owns exactly its listener, two pools and one worker. It never owns the DB/Storage services.
export async function startLocalCompetitionService({
 localOnly,pgPort,seriesId,issuer,jwks,store,port=0,origin,
 intervalMs=30000,maxBackoffMs=300000,shutdownGraceMs=20000,onEvent=()=>{},
 enablePublishedReads=false,enableQualityWizard=false,enableOperations=false,
}={}){
 if(localOnly!=='synthetic'||!portValid(pgPort)||!portValid(port,true)||!uuid.test(seriesId||'')||
  !Number.isSafeInteger(shutdownGraceMs)||shutdownGraceMs<100||shutdownGraceMs>60000||
  typeof onEvent!=='function'||!['put','read','remove'].every(k=>typeof store?.[k]==='function'))
  throw Error('competition_local_service_configuration_invalid');
 validateCleanupSchedule({intervalMs,maxBackoffMs});
 const options={host:'127.0.0.1',port:pgPort,database:'postgres',user:'competition_test',password:'',
  ssl:false,connectionTimeoutMillis:5000,idleTimeoutMillis:1000};
 const pool=new Pool({...options,max:6,application_name:'competition_local_http'});
 const cleanupPool=new Pool({...options,max:2,application_name:'competition_local_media_cleanup'});
 let state='starting',worker,handler,stopping,url,activeRequests=0,requestFailures=0,dependencyFailures=0;
 const tasks=new Set();
 const status=()=>({state,activeRequests,requestFailures,dependencyFailures,cleanup:worker?.status()??null});
 const emit=(event,extra={})=>{try{onEvent({event,...extra,...status()});}catch{/* logs cannot acquire authority */}};
 const dependencyError=()=>{dependencyFailures++;emit('local_dependency_unavailable');};
 pool.on('error',dependencyError);cleanupPool.on('error',dependencyError);
 const server=createServer((req,res)=>{
  if(state!=='running'){res.writeHead(503,{'Cache-Control':'no-store','Connection':'close'});res.end();return;}
  activeRequests++;
  const task=Promise.resolve().then(()=>handler(req,res)).catch(()=>{
   requestFailures++;emit('local_request_failed');
   if(!res.headersSent&&!res.destroyed)res.writeHead(503,{'Cache-Control':'no-store','Content-Type':'application/json'});
   if(!res.destroyed)res.end('{"error":"competition_service_unavailable"}');
  }).finally(()=>{activeRequests--;tasks.delete(task);});
  tasks.add(task);
 });
 server.requestTimeout=30000;server.headersTimeout=10000;server.keepAliveTimeout=1000;
 const closeListener=()=>new Promise(resolve=>{
  if(!server.listening)return resolve();
  server.close(()=>resolve());server.closeIdleConnections();
 });
 function stop(){
  if(stopping)return stopping;
  state='stopping';emit('local_service_stopping');
  stopping=(async()=>{
   const closed=closeListener();
   // Disconnect stalled clients after the grace window, but still await server work
   // before releasing pools. A lost response must not be mistaken for rollback.
   const timer=setTimeout(()=>server.closeAllConnections(),shutdownGraceMs);timer.unref();
   try{
    await Promise.all([closed,worker?.stop()]);
    await Promise.allSettled([...tasks]);
   }finally{
    clearTimeout(timer);
    await Promise.allSettled([pool.end(),cleanupPool.end()]);
    state='stopped';emit('local_service_stopped');
   }
  })();
  return stopping;
 }
 try{
  // Validate Auth, origin and pool contracts before listening or starting deletion.
  handler=createLocalCompetitionHTTP({pool,seriesId,issuer,jwks,origin:origin||'http://127.0.0.1:1',
   enablePublishedReads,enableIdentitySource:true,privateStorage:store,enableQualityWizard,enableOperations});
  const current=(await pool.query('select inet_server_addr()::text host,session_user::text,current_user::text')).rows[0];
  if(!['127.0.0.1','127.0.0.1/32'].includes(current.host)||current.session_user!=='competition_test'||current.current_user!=='competition_test')
   throw Error('competition_local_candidate_only');
  await new Promise((resolve,reject)=>{
   server.once('error',reject);
   server.listen(port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});
  });
  url='http://127.0.0.1:'+server.address().port;
  handler=createLocalCompetitionHTTP({pool,seriesId,issuer,jwks,origin:origin||url,
   enablePublishedReads,enableIdentitySource:true,privateStorage:store,enableQualityWizard,enableOperations});
  server.on('error',()=>{dependencyError();void stop();});
  state='running';
  worker=startLocalMediaCleanupWorker({pool:cleanupPool,store,intervalMs,maxBackoffMs,
   onCycle:()=>emit('media_cleanup_cycle')});
  emit('local_service_started',{url});
  return Object.freeze({url,status,stop});
 }catch{
  await stop();
  throw Error('competition_local_service_start_failed');
 }
}
