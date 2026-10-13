// Synthetic local credentials only, never evidence or CLI arguments.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {gatewayLogin} from '../../server/competitions/release-candidate/boundary.mjs';
const require=createRequire(new URL('../../server/competitions/package.json',import.meta.url));
const {Pool}=require('pg');
export async function provisionLocalGateway(db,{role=gatewayLogin}={}){
 assert.ok([gatewayLogin,'famo_competition_admin_login','famo_competition_read_login','famo_identity_login','famo_media_cleanup_login'].includes(role));
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const password=randomBytes(32).toString('base64url');
 const c=await db.pool.connect();
 try{
  await c.query("set password_encryption='scram-sha-256'");
  const statement=(await c.query("select format('alter role %I login password %L', $1::text,$2::text) sql",[role,password])).rows[0].sql;
  await c.query(statement);
  const hba=(await c.query('show hba_file')).rows[0].hba_file;
  const runtime=path.resolve('tests/competitions/.runtime')+path.sep;
  assert.ok(path.resolve(hba).startsWith(runtime),'Owned disposable cluster only');
  const original=fs.readFileSync(hba,'utf8');
  fs.writeFileSync(hba,'host postgres '+role+' 127.0.0.1/32 scram-sha-256\n'+original);
  await c.query('select pg_reload_conf()');
  // pg_reload_conf is asynchronous; wait until wrong-password authentication is actually denied.
  const config={host:'127.0.0.1',port:db.pool.options.port,database:'postgres',user:role,password,ssl:false,max:role==='famo_media_cleanup_login'?2:4,connectionTimeoutMillis:2000,idleTimeoutMillis:1000,application_name:'competition_gateway_rehearsal'};
  for(let n=0;n<30;n++){
   const wrong=new Pool({...config,password:randomBytes(32).toString('hex')});let denied=false;
   try{await wrong.query('select 1');}catch(e){if(e.code==='28P01')denied=true;else if(e.code!=='ECONNRESET')throw e;}finally{await wrong.end();}
   if(denied){const pool=new Pool(config);pool.on('error',()=>{});await pool.query('select 1');return pool;}
   await new Promise(r=>setTimeout(r,50));
  }
  throw Error('local_scram_boundary_not_ready');
 }finally{c.release();}
}
