// Real pinned GoTrue + Storage share ONE disposable DB. No remote credentials accepted.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID,randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {privateStorageFixture} from './hosted-storage-fixture.mjs';
import {images} from './full-auth-fixture.mjs';
import {mediaIssuer} from '../../server/security/hosted-candidate/native-media-credential.mjs';
const require=createRequire(new URL('../../server/competitions/package.json',import.meta.url));
const {generateKeyPair,exportJWK,SignJWT}=await import(pathToFileURL(require.resolve('jose'))),exec=promisify(execFile);
const ident=x=>'"'+x.replaceAll('"','""')+'"';
export async function nativeMediaAuthFixture(){
 const {privateKey,publicKey}=await generateKeyPair('ES256',{extractable:true}),kid=randomUUID();
 const jwks={keys:[{...await exportJWK(publicKey),kid,alg:'ES256',use:'sig'}]};
 const storage=await privateStorageFixture({jwks}),db=storage.db,name='competition-native-media-auth-'+randomUUID(),run=randomUUID();
 let started=false;
 const docker=async(args,env={})=>(await exec('docker',args,{windowsHide:true,timeout:60000,maxBuffer:1024*1024,env:{...process.env,...env}})).stdout.trim();
 const stop=async()=>{if(started){assert.equal(await docker(['inspect','--format','{{index .Config.Labels "famo.media.auth.run"}}',name]),run);await docker(['rm','-f',name]);started=false;}await storage.stop();};
 try{
  await db.pool.query('create schema if not exists auth');
  const port=await new Promise((resolve,reject)=>{const s=createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
  const authURL='http://127.0.0.1:'+port;
  const privateJWK={...await exportJWK(privateKey),kid,alg:'ES256',use:'sig',key_ops:['sign','verify']};
  const secret=randomBytes(48).toString('hex');
  const env={GOTRUE_API_HOST:'0.0.0.0',GOTRUE_API_PORT:String(port),API_EXTERNAL_URL:authURL,GOTRUE_SITE_URL:'http://127.0.0.1',
   GOTRUE_DB_DRIVER:'postgres',GOTRUE_DB_DATABASE_URL:'postgres://competition_test@host.docker.internal:'+db.pool.options.port+'/postgres?sslmode=disable&search_path=auth',
   GOTRUE_DB_NAMESPACE:'auth',GOTRUE_DB_MAX_POOL_SIZE:'5',GOTRUE_DB_MAX_IDLE_POOL_SIZE:'5',
   GOTRUE_JWT_SECRET:secret,GOTRUE_JWT_KEYS:JSON.stringify([privateJWK]),GOTRUE_JWT_KEY_ID:kid,GOTRUE_JWT_ISSUER:mediaIssuer,
   GOTRUE_JWT_AUD:'authenticated',GOTRUE_JWT_DEFAULT_GROUP_NAME:'authenticated',GOTRUE_JWT_EXP:'300',
   GOTRUE_EXTERNAL_EMAIL_ENABLED:'true',GOTRUE_MAILER_AUTOCONFIRM:'true',GOTRUE_DISABLE_SIGNUP:'false',
   GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED:'true',GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL:'1',
   GOTRUE_RATE_LIMIT_TOKEN_REFRESH:'1000',GOTRUE_RATE_LIMIT_EMAIL_SENT:'1000',GOTRUE_TRACING_ENABLED:'false',GOTRUE_METRICS_ENABLED:'false',LOG_LEVEL:'error'};
  await docker(['run','-d','--name',name,'--label','famo.media.auth.run='+run,'--cap-drop','ALL','--security-opt','no-new-privileges',
   '-p','127.0.0.1:'+port+':'+port,...Object.keys(env).flatMap(k=>['-e',k]),images.auth],env);started=true;
  let ready=false;for(let n=0;n<150;n++){try{if((await fetch(authURL+'/health',{signal:AbortSignal.timeout(1000)})).ok){ready=true;break;}}catch{}await delay(200);}assert.ok(ready,'GoTrue health');
  // Synthetic Admin provisioning credential only; runtime media tokens are always issued by GoTrue.
  const adminToken=await new SignJWT({role:'service_role'}).setProtectedHeader({alg:'ES256',kid}).setIssuedAt().setExpirationTime('1h').sign(privateKey);
  const auth=async(path,{data,token,admin=false,method=data?'POST':'GET'}={})=>{
   const r=await fetch(authURL+path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...((admin||token)?{Authorization:'Bearer '+(admin?adminToken:token)}:{})},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(15000)});
   const text=await r.text();return {status:r.status,data:text?JSON.parse(text):null};
  };
  // Minimal table fixtures; exact archived signup functions/triggers, no historical rows.
  const inv=JSON.parse(fs.readFileSync('tests/competitions/a11-archive/cloud-catalog.json'));
  const funcs=JSON.parse(fs.readFileSync('tests/competitions/a11-archive/cloud-support.json')).functions;
  await db.pool.query("create role supabase_auth_admin nologin;create sequence public.profile_id_seq;create sequence public.reward_history_id_seq");
  for(const name of ['profiles','wallets','rewards','reward_history']){
   const t=inv.relations.find(t=>t.schema==='public'&&t.name===name);
   await db.pool.query('create table public.'+ident(name)+'('+t.columns.map(c=>ident(c.name)+' '+c.type+(c.default?' default '+c.default:'')+(c.notnull?' not null':'')).join(',')+')');
   await db.pool.query('alter table public.'+ident(name)+' enable row level security');
  }
  await db.pool.query('alter table public.profiles add primary key(id)');
  for(const name of ['handle_new_user()','on_auth_user_created()']){
   const f=funcs.find(f=>f.signature===name);await db.pool.query(f.body+'; alter function public.'+name+' owner to postgres;revoke all on function public.'+name+' from public;grant execute on function public.'+name+' to service_role');
  }
  for(const tr of inv.relations.find(t=>t.schema==='auth'&&t.name==='users').triggers)await db.pool.query(tr.definition);
  await db.pool.query('revoke usage on schema public from public;grant usage on schema public to anon,authenticated,service_role,supabase_auth_admin');
  await db.pool.query('drop policy private_media_worker on storage.objects;revoke usage on schema storage from famo_media_worker;revoke all on storage.objects,storage.buckets from famo_media_worker;drop role famo_media_worker');
  await db.pool.query(fs.readFileSync('server/security/hosted-candidate/20261014010948_competition_identity_storage_policy_candidate.sql','utf8'));
  return {db,storage,auth,authURL,stop,jwks,seedPublicProfilePhoto:async(key,png)=>{
   assert.match(key,/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.png$/);assert.ok(Buffer.isBuffer(png)&&png.length<=65536);
   await db.pool.query("insert into storage.buckets(id,name,public) values('profile-photos','profile-photos',true) on conflict(id) do nothing");
   const r=await storage.raw('/object/profile-photos/'+key,{method:'POST',headers:{Authorization:'Bearer '+adminToken,'Content-Type':'image/png','x-upsert':'false'},body:png});
   assert.ok(r.ok,'local operator profile seed '+r.status);await r.body?.cancel();
  },evidence:{authImage:images.auth,storageImage:storage.evidence.image,sharedDatabase:true,authVersion:(await (await fetch(authURL+'/health')).json()).version,applicationFixture:'exact archived signup function and trigger definitions; minimal application tables'}};
 }catch(e){if(started)console.error(await docker(['logs','--tail','5',name]));await stop();throw e;}
}
