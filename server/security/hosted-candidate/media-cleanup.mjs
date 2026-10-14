// Scheduler-only API. No HTTP route, arbitrary object key, or client role input.
import assert from 'node:assert/strict';
import {memberLogins,verifyMemberBoundary} from '../release-candidate/member-boundary.mjs';
export function createVerifiedMediaCleanup({pool,store,validateConnection,allowInstallerManagement=false}){
 assert.equal(typeof store?.remove,'function');assert.equal(typeof validateConnection,'function');
 const invoke=async(op,asset=null)=>{
  const c=await pool.connect();let broken;
  try{
   const who=(await c.query('select session_user::text,current_user::text,inet_server_addr()::text host')).rows[0];
   assert.equal(who.session_user,memberLogins.cleanup);assert.equal(who.current_user,memberLogins.cleanup);await validateConnection(c,who);
   await verifyMemberBoundary(c,memberLogins.cleanup,{allowInstallerManagement});
   await c.query("begin isolation level read committed;set local lock_timeout='1s';set local statement_timeout='10s'");
   const value=(await c.query('select famo_member_api.cleanup($1,$2) value',[op,asset])).rows[0].value;
   await c.query('commit');return value;
  }catch(e){try{await c.query('rollback');}catch(r){broken=r;}throw e;}finally{c.release(broken);}
 };
 return async({signal}={})=>{
  if(signal?.aborted)return {claimed:0,removed:0,failed:0};
  const rows=await invoke('claim');let removed=0,failed=0;
  for(const row of rows){if(signal?.aborted)break;try{await store.remove(row.object_key);await invoke('ack',row.asset_id);removed++;}catch{failed++;}}
  return {claimed:rows.length,removed,failed};
 };
}
