// Disposable provider-compatible PostgreSQL; no existing DB or URL can be selected.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
const {Pool}=createRequire(new URL('../../server/competitions/package.json',import.meta.url))('pg');
const exec=promisify(execFile);
export const pgImage='supabase/postgres@sha256:f371b5f3f2ac0a05703f33d6e6134515fb2498cab708fb948a0aeb7481467c00';
export const freePort=()=>new Promise((resolve,reject)=>{const s=createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p));});});
export const docker=async(args,env={})=>{const r=await exec('docker',args,{windowsHide:true,timeout:60000,maxBuffer:1024*1024,env:{...process.env,...env}});return (r.stdout+(args[0]==='logs'?r.stderr:'')).trim();};
export async function realtimePostgres({cron=false}={}){
 const run='famo-gift-rt-db-'+randomUUID(),port=await freePort();let pool,started=false;
 const stop=async()=>{if(pool)await pool.end();if(started){assert.equal(await docker(['inspect','--format','{{index .Config.Labels "famo.gift.rt.run"}}',run]),run);await docker(['rm','-f','-v',run]);started=false;}};
 try{
  // Use the official binaries/plugins with a fresh empty cluster, no seed scripts/data.
  await docker(['run','-d','--name',run,'--label','famo.gift.rt.run='+run,'--user','postgres',
   '--security-opt','no-new-privileges','-p','127.0.0.1:'+port+':5432','--entrypoint','/bin/bash',pgImage,'-c',
   `initdb -D /tmp/gift-rt-data -U competition_test -A trust --encoding=UTF8 --no-locale && printf 'host all competition_test 0.0.0.0/0 trust\\n' >> /tmp/gift-rt-data/pg_hba.conf && exec postgres -D /tmp/gift-rt-data -h 0.0.0.0 -p 5432 -c wal_level=logical -c max_replication_slots=10 -c max_wal_senders=10${cron?' -c shared_preload_libraries=pg_cron -c cron.database_name=postgres -c cron.use_background_workers=on':''}`]);
  started=true;pool=new Pool({host:'127.0.0.1',port,database:'postgres',user:'competition_test',password:'',ssl:false,max:8,connectionTimeoutMillis:1500,idleTimeoutMillis:1000});
  for(let i=0;i<600;i++){try{await pool.query('select 1');return {pool,stop,provider:pgImage};}catch{}await delay(200);}
  throw Error('Owned Realtime PostgreSQL startup failed');
 }catch(e){if(started)console.error(await docker(['logs','--tail','15',run]));await stop();throw e;}
}
