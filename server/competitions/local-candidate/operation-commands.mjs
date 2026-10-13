// Explicit loopback server composition. Browser clients never acquire the private host role.
import {randomUUID} from 'node:crypto';
import {createLocalSessionVerifier,bindLocalSessionPool} from './session-bridge.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createLocalCompetitionOperations({pool,seriesId,issuer,jwks}){
 if(pool?.options?.host!=='127.0.0.1'||pool.options.user!=='competition_test'||!uuid.test(seriesId))throw Error('competition_local_candidate_only');
 const verify=createLocalSessionVerifier({issuer,jwks});
 async function run(authorization,input,write){
  if(!input||!uuid.test(input.competitionId))throw Object.assign(Error('competition_request_invalid'),{status:400});
  const {competitionId,operation,expectedRevision,coinsLimit,grantId}=structuredClone(input);
  const commands={
   status:['status',[seriesId,competitionId]],
   approve_budget:['approve_budget',[seriesId,competitionId,expectedRevision,coinsLimit]],
   publish:['publish',[seriesId,competitionId,expectedRevision]],
   start:['transition',[seriesId,competitionId,'start']],
   freeze:['transition',[seriesId,competitionId,'freeze']],
   finish:['transition',[seriesId,competitionId,'finish']],
   archive:['transition',[seriesId,competitionId,'archive']],
   prepare:['prepare',[seriesId,competitionId]],
   grant:['grant_reward',[seriesId,competitionId,grantId,randomUUID()]],
  };
  if(!commands[operation]||(!write&&operation!=='status')||(write&&operation==='status')||
   (['publish','approve_budget'].includes(operation)&&(!Number.isSafeInteger(expectedRevision)||expectedRevision<1))||
   (operation==='approve_budget'&&(typeof coinsLimit!=='string'||!/^\d{1,18}$/.test(coinsLimit)))||
   (operation==='grant'&&!uuid.test(grantId)))throw Object.assign(Error('competition_request_invalid'),{status:400});
  const principal=await verify(authorization),bound=bindLocalSessionPool(pool,principal,()=>verify(authorization));
  const c=await bound.connect();let broken;
  try{
   await c.query('begin isolation level read committed');
   await c.query("set local role famo_competition_grant_host;set local lock_timeout='1s';set local statement_timeout='10s'");
   const [name,params]=commands[operation];
   const value=(await c.query('select famo_competition_ops.'+name+'('+params.map((_,i)=>'$'+(i+1)).join(',')+') value',params)).rows[0].value;
   const cap=['publish','start'].includes(operation)?'can_publish_competitions':operation==='status'?'can_view_competitions':'can_review_competition_results';
   await c.query('select famo_competition_ops.require_access($1)',[cap]);
   if(['approve_budget','prepare','grant'].includes(operation))await c.query('select famo_competition_rewards.require_authority()');
   await c.query('reset role');await c.query('commit');return value;
  }catch(e){
   try{await c.query('rollback');}catch(cleanup){broken=cleanup;}
   if(['55P03','40P01'].includes(e.code))throw Object.assign(Error('competition_busy_retry'),{status:409});
   throw e;
  }finally{c.release(broken);}
 }
 return Object.freeze({status:(auth,competitionId)=>run(auth,{competitionId,operation:'status'},false),execute:(auth,input)=>run(auth,input,true)});
}
