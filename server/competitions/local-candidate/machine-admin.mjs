import {importJWK} from 'jose';
import {createLocalSessionVerifier,bindLocalSessionPool} from './session-bridge.mjs';
export function createLocalMachineAdmin({pool,issuer,jwks}){
 const verify=createLocalSessionVerifier({issuer,jwks});
 const run=async(authorization,operation,params)=>{
  const principal=await verify(authorization),c=await bindLocalSessionPool(pool,principal,()=>verify(authorization)).connect();let broken;
  try{await c.query('begin isolation level read committed');await c.query("set local role famo_competition_grant_host;set local lock_timeout='3s';set local statement_timeout='10s'");
   const r=(await c.query('select famo_competition_machine.'+operation+'('+params.map((_,i)=>'$'+(i+1)).join(',')+') value',params)).rows[0].value;
   await c.query('reset role');await c.query('commit');return r;
  }catch(e){try{await c.query('rollback');}catch(err){broken=err;}throw e;}finally{c.release(broken);}
 };
 return Object.freeze({
  register:async(token,{machineId,keyId,jwk,expiresAt})=>{
   if(jwk?.d)throw Error('machine_public_key_required');await importJWK(jwk,'ES256');
   return run(token,'register',[machineId,keyId,JSON.stringify(jwk),expiresAt]);
  },
  delegate:(token,{delegationId,machineId,seriesId,competitionId,expiresAt})=>run(token,'delegate',[delegationId,machineId,seriesId,competitionId,expiresAt]),
  revoke:(token,{machineId,delegationId=null})=>run(token,'revoke',[machineId,delegationId])
 });
}
