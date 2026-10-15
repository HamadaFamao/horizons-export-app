import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {randomUUID,randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {docker,freePort} from './realtime-postgres.mjs';
const {SignJWT}=await import(pathToFileURL(createRequire(new URL('../../server/competitions/package.json',import.meta.url)).resolve('jose')));
export const realtimeImage='supabase/realtime@sha256:cbcc6a7986fc28b6dcffa798b077d5fb9c69cd25500371ab49147a86d7edbb03';
export async function realtimeProvider(f,{configure}={}){
 assert.equal(f.db.pool.options.host,'127.0.0.1');assert.equal(f.db.pool.options.user,'competition_test');
 const name='famo-gift-rt-'+randomUUID(),port=await freePort(),secret=randomBytes(40).toString('hex');
 let started=false;
 const stop=async()=>{if(!started)return;assert.equal(await docker(['inspect','--format','{{index .Config.Labels "famo.gift.rt.run"}}',name]),name);await docker(['rm','-f',name]);started=false;};
 try{
  await f.db.pool.query('create schema _realtime');
  const env={PORT:String(port),DB_HOST:'host.docker.internal',DB_PORT:String(f.db.pool.options.port),DB_USER:'competition_test',DB_PASSWORD:'',DB_NAME:'postgres',
   DB_AFTER_CONNECT_QUERY:'SET search_path TO _realtime',DB_ENC_KEY:randomBytes(8).toString('hex'),API_JWT_SECRET:secret,API_JWT_JWKS:JSON.stringify(f.jwks),
   SECRET_KEY_BASE:randomBytes(48).toString('base64'),METRICS_JWT_SECRET:secret,ERL_AFLAGS:'-proto_dist inet_tcp +S 2:2',
   APP_NAME:'realtime',SEED_SELF_HOST:'true',SELF_HOST_TENANT_NAME:'realtime-dev',RUN_JANITOR:'false',DISABLE_HEALTHCHECK_LOGGING:'true',LOG_LEVEL:'error',
   DB_POOL_SIZE:'3',DB_REPLICA_POOL_SIZE:'2',BROADCAST_POOL_SIZE:'2',PRESENCE_POOL_SIZE:'2',CONNECT_ERROR_BACKOFF_MS:'1'};
  await docker(['run','-d','--name',name,'--label','famo.gift.rt.run='+name,'--cap-drop','ALL','--cap-add','SETUID','--cap-add','SETGID','--cap-add','KILL','--cap-add','AUDIT_WRITE','--security-opt','no-new-privileges',
    '-p','127.0.0.1:'+port+':'+port,...Object.keys(env).flatMap(k=>['-e',k]),realtimeImage],env);started=true;
  for(let i=0;i<900;i++){
   if(i%25===0&&await docker(['inspect','--format','{{.State.Running}}',name])!=='true')throw Error('Owned Realtime provider exited during startup');
   const r=await f.db.pool.query("select to_regclass('realtime.messages') m,to_regclass('_realtime.tenants') t");
   if(r.rows[0].m&&r.rows[0].t&&(await f.db.pool.query('select count(*)::int n from _realtime.tenants')).rows[0].n)break;
   if(i===899)throw Error('Realtime provider migrations did not finish');await delay(200);
  }
  const cols=(await f.db.pool.query("select column_name from information_schema.columns where table_schema='_realtime' and table_name='tenants'")).rows.map(r=>r.column_name);
  assert.ok(cols.includes('private_only'));
  // Local tenant setting only: guessing a public topic must not bypass RLS.
  await f.db.pool.query("update _realtime.tenants set private_only=true where external_id='realtime-dev'");
  if(configure)await configure(f.db);else {
  await f.db.pool.query("create publication supabase_realtime for table public.approved_gift_activity,public.live_room_gift_events with(publish='insert')");
  await f.db.pool.query(`begin;set local role postgres;
   create policy approved_gift_cdc_join on realtime.messages for select to authenticated
   using(extension='broadcast' and realtime.topic()='approved_gifts_v1' and famo_activity.session_ok());
   commit;`);
  }
  // Seed runs in a separate VM. Wait for the actual HTTP server before any tenant handshake.
  for(let i=0;i<300;i++){try{await fetch('http://127.0.0.1:'+port+'/',{signal:AbortSignal.timeout(1000)});break;}catch{if(i===299)throw Error('Realtime HTTP server failed startup');await delay(200);}}
  assert.equal((await f.db.pool.query("select private_only from _realtime.tenants where external_id='realtime-dev'")).rows[0].private_only,true);
  const anonKey=await new SignJWT({role:'anon'}).setProtectedHeader({alg:'HS256',typ:'JWT'}).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(secret));
  return {anonKey,url:'http://127.0.0.1:'+port,host:'realtime-dev.localhost',stop,name,image:realtimeImage,
   logs:()=>docker(['logs','--tail','25',name])};
 }catch(e){if(started)console.error(await docker(['logs','--tail','20',name]));await stop();throw e;}
}
