// Explicit LOCAL runner. No automatic enrollment; no refresh token, password or impersonation.
import {Pool} from 'pg';
import {startLocalCompetitionWorker} from './competition-worker.mjs';
let worker,pool,poolClosed=false,token=process.env.COMPETITION_WORKER_ACCESS_TOKEN,stopRequested=false,stopping;
delete process.env.COMPETITION_WORKER_ACCESS_TOKEN;
const closePool=async()=>{if(pool&&!poolClosed){poolClosed=true;await pool.end();}};
const stop=()=>{
 stopRequested=true;
 if(!worker)return;
 if(stopping)return stopping;
 stopping=(async()=>{await worker?.stop();await closePool();if(process.connected)process.disconnect();})();
 return stopping;
};
process.once('SIGINT',()=>void stop());process.once('SIGTERM',()=>void stop());
process.once('disconnect',()=>void stop());
process.on('message',m=>{
 if(m?.type==='stop')void stop();
 // Parent host may supply a real rotated access token; principal/session remains pinned.
 if(m?.type==='access_token'&&typeof m.value==='string')token=m.value;
});
try{
 if(process.env.COMPETITION_WORKER_LOCAL_ONLY!=='synthetic')throw Error('local_only');
 const issuer=process.env.COMPETITION_AUTH_ISSUER,u=new URL(issuer),port=Number(process.env.COMPETITION_WORKER_PG_PORT);
 if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||u.origin!==issuer||u.username||u.password||
 !Number.isSafeInteger(port)||port<1024||port>65535||typeof token!=='string')throw Error('local_configuration');
 const r=await fetch(issuer+'/.well-known/jwks.json',{redirect:'error',signal:AbortSignal.timeout(5000)});
 if(!r.ok)throw Error('local_auth_unavailable');
 const jwks=await r.json();
 pool=new Pool({host:'127.0.0.1',port,user:'competition_test',database:'postgres',password:'',ssl:false,max:1,
 connectionTimeoutMillis:5000,idleTimeoutMillis:1000,application_name:'competition_local_session_worker'});
 pool.on('error',()=>process.stdout.write('{"event":"worker_dependency_unavailable"}\n'));
 const identity=(await pool.query('select inet_server_addr()::text host,session_user::text,current_user::text')).rows[0];
 if(!['127.0.0.1','127.0.0.1/32'].includes(identity.host)||identity.session_user!=='competition_test'||identity.current_user!=='competition_test')
 throw Error('local_database_required');
 if(!stopRequested){
  worker=await startLocalCompetitionWorker({localOnly:'synthetic',pool,seriesId:process.env.COMPETITION_SERIES_ID,issuer,jwks,
   authorizationProvider:async()=>typeof token==='string'?'Bearer '+token:null,intervalMs:Number(process.env.COMPETITION_WORKER_INTERVAL_MS||1000),
   onEvent:event=>{process.stdout.write(JSON.stringify(event)+'\n');if(process.connected)process.send({type:'worker_status',status:event});}});
  if(stopRequested)await worker.stop();
  await worker.finished;
 }
 await stop();await closePool();if(process.connected)process.disconnect();
}catch{
 process.stderr.write('{"event":"local_competition_worker_failed"}\n');process.exitCode=1;await stop();await closePool();if(process.connected)process.disconnect();
}
