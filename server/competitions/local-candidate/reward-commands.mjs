// LOCAL private host composition only. No endpoint or browser import.
import {randomUUID} from 'node:crypto';
import {createLocalSessionVerifier,bindLocalSessionPool} from './session-bridge.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createLocalRewardCommands({pool,seriesId,issuer,jwks}){
 if(pool?.options?.host!=='127.0.0.1'||pool.options.user!=='competition_test'||!uuid.test(seriesId))
  throw Error('competition_local_candidate_only');
 const verify=createLocalSessionVerifier({issuer,jwks});
 async function transaction(authorization,operation){
  const principal=await verify(authorization),bound=bindLocalSessionPool(pool,principal,()=>verify(authorization));
  const c=await bound.connect();let broken;
  try{
   await c.query('begin isolation level read committed');
   await c.query("set local role famo_competition_grant_host;set local lock_timeout='3s';set local statement_timeout='10s'");
   const value=await operation(c);
   await c.query('select famo_competition_rewards.require_authority()');
   await c.query('reset role'); // Original trusted host performs the bridge's final Auth read.
   await c.query('commit');return value;
  }catch(e){
   try{await c.query('rollback');}catch(cleanup){broken=cleanup;}
   throw e;
  }finally{c.release(broken);}
 }
 return Object.freeze({
  async prepare(authorization,{competitionId}){
   if(!uuid.test(competitionId))throw Error('competition_reward_request_invalid');
   return transaction(authorization,async c=>(await c.query('select famo_competition_rewards.prepare($1,$2) value',[seriesId,competitionId])).rows[0].value);
  },
  async approveBudget(authorization,{competitionId,coinsLimit}){
   if(!uuid.test(competitionId)||typeof coinsLimit!=='string'||!/^\d{1,18}$/.test(coinsLimit))
    throw Error('competition_reward_request_invalid');
   return transaction(authorization,async c=>(await c.query('select famo_competition_rewards.approve_budget($1,$2,$3) value',[seriesId,competitionId,coinsLimit])).rows[0].value);
  },
  async grantCoins(authorization,{grantId,expectedContext}){
   if(!uuid.test(grantId)||!expectedContext||typeof expectedContext!=='object'||Array.isArray(expectedContext))
    throw Error('competition_reward_request_invalid');
   const expected=JSON.stringify(expectedContext);
   return transaction(authorization,async c=>(await c.query('select famo_competition_rewards.grant_coins($1,$2,$3,$4) value',
    [seriesId,grantId,expected,randomUUID()])).rows[0].value);
  },
  async grantVIP(authorization,{grantId,expectedContext}){
   if(!uuid.test(grantId)||!expectedContext||typeof expectedContext!=='object'||Array.isArray(expectedContext))
    throw Error('competition_reward_request_invalid');
   // Freeze caller's expected context before async authentication; it can only detect conflicts.
   const expected=JSON.stringify(expectedContext);
   return transaction(authorization,async c=>(await c.query('select famo_competition_rewards.grant_vip($1,$2,$3,$4) value',
    [seriesId,grantId,expected,randomUUID()])).rows[0].value);
  }
 });
}
