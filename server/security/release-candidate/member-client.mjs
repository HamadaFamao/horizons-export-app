import assert from 'node:assert/strict';
import {createLocalSessionVerifier} from '../../competitions/local-candidate/session-bridge.mjs';
import {memberLogins,verifyMemberBoundary} from './member-boundary.mjs';
function scope(pool,login){assert.equal(pool?.options?.host,'127.0.0.1');assert.equal(pool.options.user,login);}
async function transact(pool,login,fn,allowInstallerManagement=false){
 const c=await pool.connect();let broken;
 try{
  const who=(await c.query('select session_user::text,current_user::text,inet_server_addr()::text host')).rows[0];assert.equal(who.session_user,login);assert.equal(who.current_user,login);assert.ok(['127.0.0.1','127.0.0.1/32'].includes(who.host));
  await verifyMemberBoundary(c,login,{allowInstallerManagement});await c.query("begin isolation level read committed;set local time zone 'UTC';set local lock_timeout='1s';set local statement_timeout='10s'");
  const value=await fn(c);await c.query('commit');return value;
 }catch(e){try{await c.query('rollback');}catch(r){broken=r;}throw e;}finally{c.release(broken);}
}
const reads=new Set(['list','detail','leaderboard','identities','avatar_object','owner_avatar_object','visibility','profile','avatar']);
export function createMemberCaller({pool,login,seriesId,issuer,jwks,allowInstallerManagement=false}){
 assert.ok([memberLogins.read,memberLogins.identity].includes(login));scope(pool,login);assert.match(seriesId,/^[0-9a-f-]{36}$/i);
 const verify=createLocalSessionVerifier({issuer,jwks});
 return async(authorization,op,input={})=>{
  const principal=await verify(authorization);
  return transact(pool,login,async c=>{
   const sql='select famo_member_api.request($1,$2,$3,$4,$5,$6::jsonb) value';const params=[principal.userId,principal.sessionId,new Date(principal.expiresAt*1000),seriesId,op,JSON.stringify(input)];
   let value=(await c.query(sql,params)).rows[0].value;
   // Fresh read snapshot before commit; old delayed responses cannot supply the final result.
   if(reads.has(op))value=(await c.query(sql,params)).rows[0].value;
   assert.deepEqual(await verify(authorization),principal);return value;
  },allowInstallerManagement);
 };
}
export function createRestrictedCleanup({pool,store,allowInstallerManagement=false}){
 scope(pool,memberLogins.cleanup);
 const invoke=(op,asset=null)=>transact(pool,memberLogins.cleanup,async c=>(await c.query('select famo_member_api.cleanup($1,$2) value',[op,asset])).rows[0].value,allowInstallerManagement);
 return async({signal}={})=>{
  if(signal?.aborted)return {claimed:0,removed:0,failed:0};const rows=await invoke('claim');let removed=0,failed=0;
  for(const row of rows){if(signal?.aborted)break;try{await store.remove(row.object_key);await invoke('ack',row.asset_id);removed++;}catch{failed++;}}
  return {claimed:rows.length,removed,failed};
 };
}
