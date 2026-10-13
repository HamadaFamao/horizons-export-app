// Stop local Admin access without dropping competition, grant or audit data.
import assert from 'node:assert/strict';
import {adminLogin} from './admin-boundary.mjs';
export async function quiesceLocalAdmin(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query('begin;set local role postgres');
  const r=(await c.query('select session_user::text,inet_server_addr()::text host')).rows[0];
  assert.equal(r.session_user,'competition_test');assert.ok(['127.0.0.1','127.0.0.1/32'].includes(r.host));
  await c.query('alter role '+adminLogin+' nologin');
  await c.query('revoke execute on function famo_competition_admin.request(uuid,uuid,timestamptz,uuid,text,jsonb) from '+adminLogin);
  await c.query('commit');
  const stopped=await c.query('select pg_terminate_backend(pid) from pg_stat_activity where usename=$1 and datname=current_database() and pid<>pg_backend_pid()',[adminLogin]);
  return {loginDisabled:true,entrypointRevoked:true,terminated:stopped.rowCount,dataPreserved:true};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
