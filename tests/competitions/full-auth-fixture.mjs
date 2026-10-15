// Full, pinned GoTrue provider; disposable local PostgreSQL only. No remote URL option.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { randomUUID, randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { localPostgres } from './local-postgres.mjs';
import { loadStaffBaseline } from './staff-authority-baseline.mjs';
import { installStaffAuthority, staffSnapshotSQL } from '../../server/competitions/local-candidate/install-staff-authority.mjs';
import { createCompetitionRepository } from '../../server/competitions/repository.mjs';
const require = createRequire(new URL('../../server/competitions/package.json', import.meta.url));
const { generateKeyPair, exportJWK, SignJWT } = await import(pathToFileURL(require.resolve('jose')));
const exec = promisify(execFile);
export const images = Object.freeze({
 auth: 'supabase/gotrue@sha256:1736a63078f5922b198c4cbe50f80ab9a2d3b54fe8b7b6cfb2e9dc5dbbc12c6b',
 rest: 'postgrest/postgrest@sha256:0a46780309a604cdc8b56c776c6e5e15788ce58174d709e40459ab5a2d44d228',
});
const docker = async (args, env = {}) => (await exec('docker', args, {
 windowsHide:true, timeout:60000, maxBuffer:1024*1024, env:{...process.env,...env},
})).stdout.trim();
const freePort = () => new Promise((resolve,reject) => {
 const s=createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p));});
});
async function ready(url) {
 for(let n=0;n<100;n++){try{const r=await fetch(url,{signal:AbortSignal.timeout(1500)});if(r.ok)return;}catch{/* owned service booting */}await delay(200);}
 throw Error('Local provider failed health check');
}
export async function fullAuthFixture({a11FullComposition=false,a11AdvisorFixes=false,viewDisclosureFixes=false,realtimeProvider=false,realtimeCron=false,installCompetition,initialCycleDate='2030-01-06',authAlgorithm='ES256',jwtExpirySeconds=120,issuerOverride,nativeAdminProvisioning=false,restAsAuthenticator=false}={}) {
 const db=realtimeProvider?await (await import('./realtime-postgres.mjs')).realtimePostgres({cron:realtimeCron}):await localPostgres(process.cwd()),run='competition-full-auth-'+randomUUID();
 const containers=[], credentials={}, users={};let stopped=false;
 const stop=async()=>{if(stopped)return;stopped=true;for(const name of [...containers].reverse()){
   const label=await docker(['inspect','--format','{{index .Config.Labels "famo.competition.auth.run"}}',name]);
   assert.equal(label,run);await docker(['rm','-f',name]);
  }await db.stop();};
 const startContainer=async(name,image,env,port)=>{
  // Values are passed via inherited environment, never CLI arguments/logs/evidence.
  await docker(['run','-d','--name',name,'--label','famo.competition.auth.run='+run,
   '--cap-drop','ALL','--security-opt','no-new-privileges','-p','127.0.0.1:'+port+':'+port,
   ...Object.keys(env).flatMap(k=>['-e',k]),image],env);
  containers.push(name);
 };
 try {
  await db.pool.query('create schema auth;create role postgres superuser nologin');
  const {privateKey}=await generateKeyPair('ES256',{extractable:true});
  const privateJWK={...await exportJWK(privateKey),kid:randomUUID(),alg:'ES256',use:'sig',key_ops:['sign','verify']};
  const authPort=await freePort(),restPort=await freePort();
  const authURL='http://127.0.0.1:'+authPort,restURL='http://127.0.0.1:'+restPort;
  assert.ok(['ES256','HS256'].includes(authAlgorithm));
  const issuer=issuerOverride||authURL,sharedSecret=randomBytes(40).toString('hex');
  await startContainer(run+'-auth',images.auth,{
   GOTRUE_API_HOST:'0.0.0.0',GOTRUE_API_PORT:String(authPort),API_EXTERNAL_URL:authURL,
   GOTRUE_SITE_URL:'http://127.0.0.1',GOTRUE_URI_ALLOW_LIST:'http://127.0.0.1/**',
   GOTRUE_DB_DRIVER:'postgres',GOTRUE_DB_DATABASE_URL:'postgres://competition_test@host.docker.internal:'+db.pool.options.port+'/postgres?sslmode=disable&search_path=auth',
   GOTRUE_DB_NAMESPACE:'auth',GOTRUE_DB_MAX_POOL_SIZE:'5',GOTRUE_DB_MAX_IDLE_POOL_SIZE:'5',GOTRUE_JWT_SECRET:sharedSecret,
   ...(authAlgorithm==='ES256'?{GOTRUE_JWT_KEYS:JSON.stringify([privateJWK]),GOTRUE_JWT_KEY_ID:privateJWK.kid}:{}),
   GOTRUE_JWT_ISSUER:issuer,GOTRUE_JWT_AUD:'authenticated',GOTRUE_JWT_DEFAULT_GROUP_NAME:'authenticated',GOTRUE_JWT_EXP:String(jwtExpirySeconds),
   GOTRUE_EXTERNAL_EMAIL_ENABLED:'true',GOTRUE_MAILER_AUTOCONFIRM:'true',
   GOTRUE_DISABLE_SIGNUP:'false',GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED:'true',
   GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL:'1',GOTRUE_RATE_LIMIT_TOKEN_REFRESH:'1000',
   GOTRUE_RATE_LIMIT_EMAIL_SENT:'1000',GOTRUE_TRACING_ENABLED:'false',GOTRUE_METRICS_ENABLED:'false',LOG_LEVEL:'error',
  },authPort);
  await ready(authURL+'/health');
  const health=await (await fetch(authURL+'/health')).json();
  const jwks=await (await fetch(authURL+'/.well-known/jwks.json')).json();
  if(authAlgorithm==='ES256'){assert.equal(jwks.keys.length,1);assert.equal(jwks.keys[0].alg,'ES256');assert.equal(jwks.keys[0].d,undefined);}else assert.deepEqual(jwks.keys,[]);
  // GoTrue owns auth from an empty schema; omit only the old fixture Auth bootstrap.
  // Every public/famo_private Security definition and predecessor check is unchanged.
  const fixturePrefix = [
   ['create schema auth; ', ''],
   ['create table auth.users(id uuid primary key,email character varying(255),banned_until timestamptz);', ''],
   ["create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;", ''],
   ["create function auth.role() returns text language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),current_setting('role',true))$$;", ''],
  ];
  const baselineDB={pool:{options:db.pool.options,async query(sql,params){
   if(sql==='create role postgres superuser nologin'){
    const result=await db.pool.query("select 1 from pg_roles where rolname='postgres' and rolsuper and not rolcanlogin");
    assert.equal(result.rowCount,1,'Standard local postgres role drift');return result;
   }return db.pool.query(sql,params);
  },async connect(){
   const c=await db.pool.connect();return {release:()=>c.release(),query(sql,params){
    if(typeof sql==='string'&&sql.startsWith('-- Disposable synthetic local fixture; no Production data.')){
     for(const [from,to] of fixturePrefix){assert.equal(sql.split(from).length,2,'Auth fixture bootstrap drift');sql=sql.replace(from,to);}
    }return c.query(sql,params);
   }};
  }}};
  let a11,installed;
  if(a11FullComposition){
   const {restoreFullA11}=await import('./a11-full-baseline.mjs');a11=await restoreFullA11(db);
   if(a11AdvisorFixes){const {installA11AdvisorFixes}=await import('../../server/security/local-candidate/install-a11-advisor.mjs');a11.advisorFixes=await installA11AdvisorFixes(db);}
   if(viewDisclosureFixes){assert.ok(a11AdvisorFixes,'View candidate requires the previous advisor checkpoint');const {installViewDisclosureFixes}=await import('../../server/security/local-candidate/install-view-disclosure.mjs');a11.viewDisclosureFixes=await installViewDisclosureFixes(db);}
  }else{await loadStaffBaseline(baselineDB);installed=await installStaffAuthority(db);}
  if(installCompetition){assert.ok(a11FullComposition);await installCompetition(db);}
  else await db.pool.query(fs.readFileSync('supabase/migrations/20261006144617_competition_foundation_local.sql','utf8'));
  const before=(await db.pool.query(staffSnapshotSQL)).rows[0].value;
  const auth=async(path,{data,token,method=data?'POST':'GET'}={})=>{
   const r=await fetch(authURL+path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(30000)});
   const text=await r.text();return {status:r.status,data:text?JSON.parse(text):null};
  };
  // Optional bootstrap only inside this disposable loopback fixture. Never returned/logged as a secret.
  const adminToken=nativeAdminProvisioning?await new SignJWT({role:'service_role'}).setProtectedHeader(authAlgorithm==='ES256'?{alg:'ES256',kid:privateJWK.kid}:{alg:'HS256'}).setIssuedAt().setExpirationTime('1h').sign(authAlgorithm==='ES256'?privateKey:new TextEncoder().encode(sharedSecret)):null;
  const authAdmin=nativeAdminProvisioning?(path,options={})=>{assert.match(path,/^\/admin\/users(?:\/[0-9a-f-]+)?$/);return auth(path,{...options,token:adminToken});}:undefined;
  // No direct auth.users/session/refresh-token inserts: account and session ownership is GoTrue.
  for(const name of ['owner','editor','viewer','ordinary','expiry']){
   credentials[name]={email:name+'@competition.test',password:randomBytes(24).toString('base64url')};
   const result=await auth('/signup',{data:credentials[name]});
   assert.equal(result.status,200,JSON.stringify({status:result.status,error:result.data?.msg}));
   users[name]=result.data.user;
   assert.ok(users[name]?.id);assert.ok(result.data.access_token);
   await auth('/logout',{token:result.data.access_token,method:'POST'});
  }
  const c=await db.pool.connect();
  try{
   await c.query(a11FullComposition?'begin':'begin;set local session_replication_role=replica');
   let n=0;for(const [name,u] of Object.entries(users)) {
    if(a11FullComposition){
     const r=await c.query('update profiles set name=$2,isadmin=$3,staff_role=$4 where id=$1',
      [u.id,'Local Auth '+name,name==='owner',['editor','viewer','expiry'].includes(name)?'moderator':null]);
     assert.equal(r.rowCount,1,'Actual signup triggers must create profile');
    }else await c.query('insert into profiles(id,profile_id,name,isadmin,is_blocked,staff_role) values($1,$2,$3,$4,false,$5)',
     [u.id,85000+(++n),'Local Auth '+name,name==='owner',['editor','viewer','expiry'].includes(name)?'moderator':null]);
   }
   await c.query("insert into gift_catalog(id,code,name_en,name_ar,cost,gems_awarded,is_active) values(1,'auth-rose','Rose','وردة',10,5,true),(2,'auth-star','Star','نجمة',20,10,true)");
   await c.query('commit');
  }finally{await c.query('rollback');c.release();}
  await db.pool.query("insert into admin_role_permissions(role) values('moderator')");
  const setPermission=async(name,flags)=>{
   const c=await db.pool.connect();try{
    await c.query('begin;set local role authenticated');
    await c.query("select set_config('request.jwt.claim.sub',$1,true)",[users.owner.id]);
    await c.query('select famo_private.set_competition_staff_overrides($1,$2::jsonb)',[users[name].id,JSON.stringify(flags)]);
    await c.query('commit');
   }catch(e){await c.query('rollback');throw e;}finally{c.release();}
  };
  if(!a11FullComposition){
  await setPermission('editor',{can_view_competitions:true,can_manage_competitions:true});
  await setPermission('viewer',{can_view_competitions:true});
  await setPermission('expiry',{can_view_competitions:true});
  }
  const seriesId=randomUUID();
  await db.pool.query("insert into famo_competitions.series(id,code,title,timezone,week_day,start_local) values($1,'full_auth','Weekly Gift Championship','UTC',0,'00:00')",[seriesId]);
  await db.pool.query('insert into famo_competitions.gift_pool values($1,1,true,1),($1,2,true,2)',[seriesId]);
  await db.pool.query('select count(*) from pg_catalog.pg_timezone_names');
  const repo=createCompetitionRepository({pool:db.pool,seriesId});
  const draft=(await repo.createWeeklyDraft({cycleDate:initialCycleDate})).draft;
  // Test-only bootstrap read model. This is NOT a replacement Staff capability resolver,
  // target v_user_profile_with_wallet, or Family schema. AuthContext code runs unchanged.
  if(!a11FullComposition){
  await db.pool.query(fs.readFileSync('tests/competitions/full-auth-profile-fixture.sql','utf8'));
  for(const [name,u] of Object.entries(users))await db.pool.query(
   'insert into competition_auth_ui_fixture.v_user_profile_with_wallet(id,name,isadmin,staff_role) values($1,$2,$3,$4)',
   [u.id,'Local Auth '+name,name==='owner',['editor','viewer','expiry'].includes(name)?'moderator':null]);
  }
  if(restAsAuthenticator){assert.ok(a11FullComposition);await db.pool.query('alter role authenticator login;grant anon,authenticated,service_role to authenticator');}
  await startContainer(run+'-rest',images.rest,{
   PGRST_DB_URI:'postgres://'+(restAsAuthenticator?'authenticator':'competition_test')+'@host.docker.internal:'+db.pool.options.port+'/postgres?sslmode=disable',
   PGRST_DB_SCHEMAS:restAsAuthenticator?'public,famo_identity_api':a11FullComposition?'public':'competition_auth_ui_fixture',PGRST_DB_ANON_ROLE:'anon',
   PGRST_JWT_SECRET:authAlgorithm==='ES256'?JSON.stringify(jwks):sharedSecret,PGRST_JWT_AUD:'authenticated',
   PGRST_DB_POOL:'4',PGRST_SERVER_HOST:'0.0.0.0',PGRST_SERVER_PORT:String(restPort),PGRST_LOG_LEVEL:'error',
  },restPort);
  await ready(restURL+'/');
  return {db,repo,draft,seriesId,issuer,jwks,authURL,restURL,auth,authAdmin,users,credentials,setPermission,stop,installed,a11,
   evidence:{images,health,a11,authMigrations:(await db.pool.query('select count(*)::int n from auth.schema_migrations')).rows[0].n,
    staffFunctions:before.functions.length,authVersion:health.version,provider:'real GoTrue',accountProvisioning:'GoTrue signup API',jwtAlgorithm:authAlgorithm,jwtExpirySeconds}};
 }catch(e){for(const name of containers){const logs=await exec('docker',['logs','--tail','3',name],{windowsHide:true});console.error(logs.stdout+logs.stderr);}await stop();throw e;}
}
