import {createLocalSessionVerifier,bindLocalSessionPool,authError} from './session-bridge.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// No endpoint, token persistence, minting or unattended identity. Trusted local host only.
export function createLocalWorkerCommands({pool,seriesId,issuer,jwks,principal=null}){
 if(pool?.options?.host!=='127.0.0.1'||pool.options.user!=='competition_test'||!uuid.test(seriesId))throw Error('competition_local_candidate_only');
 const verify=createLocalSessionVerifier({issuer,jwks});
 const pinned=principal?Object.freeze({userId:principal.userId,sessionId:principal.sessionId}):null;
 async function run(authorization,operation,id){
  if(!uuid.test(id||''))throw Error('competition_worker_request_invalid');
  const current=await verify(authorization);
  if(pinned&&(pinned.userId!==current.userId||pinned.sessionId!==current.sessionId))throw authError();
  const bound=bindLocalSessionPool(pool,current,()=>verify(authorization)),c=await bound.connect();let broken;
  try{
   await c.query('begin isolation level read committed');
   await c.query("set local role famo_competition_grant_host;set local lock_timeout='1s';set local statement_timeout='10s';set local idle_in_transaction_session_timeout='15s'");
   const name=['pause','resume'].includes(operation)?'control':operation;
   const params=[seriesId,id,...(['pause','resume'].includes(operation)?[operation]:[])];
   const value=(await c.query('select famo_competition_worker.'+name+'('+params.map((_,i)=>'$'+(i+1)).join(',')+') value',params)).rows[0].value;
   await c.query('select famo_competition_worker.require_operator()');
   await c.query('reset role');await c.query('commit');return value;
  }catch(e){
   try{await c.query('rollback');}catch(cleanup){broken=cleanup;}
   throw e;
  }finally{c.release(broken);}
 }
 return Object.freeze(Object.fromEntries(['enroll','pause','resume','status','step'].map(op=>[op,(authorization,id)=>run(authorization,op,id)])));
}
