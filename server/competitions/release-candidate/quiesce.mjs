// Non-destructive LOCAL rehearsal of deployment rollback. Never drops receipt tables.
import assert from 'node:assert/strict';
import {gatewayLogin,machineRole} from './boundary.mjs';
export async function quiesceLocalGateway(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query('begin;set local role postgres');
  const identity=(await c.query('select inet_server_addr()::text host,session_user::text')).rows[0];
  assert.equal(identity.session_user,'competition_test');assert.ok(['127.0.0.1','127.0.0.1/32'].includes(identity.host));
  await c.query('alter role '+gatewayLogin+' nologin');
  await c.query('revoke '+machineRole+' from '+gatewayLogin);
  await c.query('commit');
  const ended=await c.query("select pg_terminate_backend(pid) stopped from pg_stat_activity where usename=$1 and datname=current_database() and pid<>pg_backend_pid()",[gatewayLogin]);
  return {loginDisabled:true,membershipRevoked:true,terminated:ended.rowCount,receiptsPreserved:true};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
