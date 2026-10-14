// Server-only composition. Callers supply a verified Auth provider and a pinned DB connection check.
import assert from 'node:assert/strict';
import {memberLogins,verifyMemberBoundary} from './member-boundary.mjs';
const reads=new Set(['list','detail','leaderboard','identities','avatar_object','owner_avatar_object','visibility','profile','avatar']);
export function createVerifiedMemberCaller({pool,login,seriesId,verify,validateConnection,allowInstallerManagement=false}){
 assert.ok([memberLogins.read,memberLogins.identity].includes(login));assert.match(seriesId,/^[0-9a-f-]{36}$/i);
 assert.equal(typeof verify,'function');assert.equal(typeof validateConnection,'function');
 return async(authorization,op,input={})=>{
  const principal=await verify(authorization),c=await pool.connect();let broken;
  try{
   const who=(await c.query('select session_user::text,current_user::text,inet_server_addr()::text host')).rows[0];
   assert.equal(who.session_user,login);assert.equal(who.current_user,login);await validateConnection(c,who);
   await verifyMemberBoundary(c,login,{allowInstallerManagement});
   await c.query("begin isolation level read committed;set local time zone 'UTC';set local lock_timeout='1s';set local statement_timeout='10s'");
   const sql='select famo_member_api.request($1,$2,$3,$4,$5,$6::jsonb) value';
   const params=[principal.userId,principal.sessionId,new Date(principal.expiresAt*1000),seriesId,op,JSON.stringify(input)];
   let value=(await c.query(sql,params)).rows[0].value;
   assert.deepEqual(await verify(authorization),principal);
   // The provider check can wait on the network. Target privacy must be read AFTER it.
   if(reads.has(op))value=(await c.query(sql,params)).rows[0].value;
   await c.query('commit');return value;
  }catch(e){try{await c.query('rollback');}catch(r){broken=r;}throw e;}finally{c.release(broken);}
 };
}
