// Actual pinned Storage service, its own disposable database and private files.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {randomUUID,randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {localPostgres} from './local-postgres.mjs';
import {installLocalStoragePolicy} from '../../server/security/local-candidate/install-storage-policy.mjs';
import {createPrivateObjectStore,PRIVATE_AVATAR_BUCKET} from '../../server/security/local-candidate/private-object-store.mjs';
const require=createRequire(new URL('../../server/competitions/package.json',import.meta.url));
const {SignJWT}=await import(pathToFileURL(require.resolve('jose')));
const exec=promisify(execFile);
export const storageImage='supabase/storage-api@sha256:f1546fac6d1c7e345428ac904bfaa7be7cecd50a1f549fe1cf38c628a7b15c85';
export async function privateStorageFixture({jwks={keys:[]},workerIssuer,workerTokenLifetime='2h'}={}){
 const db=await localPostgres(process.cwd()),name='competition-storage-'+randomUUID(),run=randomUUID();let started=false;
 const docker=async(args,env={})=>(await exec('docker',args,{windowsHide:true,timeout:60000,maxBuffer:1024*1024,env:{...process.env,...env}})).stdout.trim();
 const stop=async()=>{if(started){assert.equal(await docker(['inspect','--format','{{index .Config.Labels "famo.storage.run"}}',name]),run);await docker(['rm','-f',name]);started=false;}await db.stop();};
 try{
  await db.pool.query('create role postgres superuser nologin');
  const port=await new Promise((resolve,reject)=>{const s=createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
  const url='http://127.0.0.1:'+port,secret=randomBytes(48).toString('hex');
  const token=await new SignJWT({role:'famo_media_worker',...(workerIssuer?{iss:workerIssuer}:{})}).setProtectedHeader({alg:'HS256'}).setIssuedAt().setExpirationTime(workerTokenLifetime).sign(new TextEncoder().encode(secret));
  const env={SERVER_HOST:'0.0.0.0',SERVER_PORT:String(port),DATABASE_URL:'postgres://competition_test@host.docker.internal:'+db.pool.options.port+'/postgres',
   DATABASE_MAX_CONNECTIONS:'5',DB_INSTALL_ROLES:'true',DB_SUPER_USER:'postgres',AUTH_JWT_SECRET:secret,AUTH_JWT_ALGORITHM:'HS256',JWT_JWKS:JSON.stringify(jwks),
   STORAGE_BACKEND:'file',STORAGE_FILE_BACKEND_PATH:'/tmp/private-storage',STORAGE_S3_BUCKET:'private-local',TENANT_ID:run,
   FILE_STORAGE_BACKEND_PATH:'/tmp/private-storage',GLOBAL_S3_BUCKET:'private-local',IMAGE_TRANSFORMATION_ENABLED:'false',ENABLE_IMAGE_TRANSFORMATION:'false',
   UPLOAD_FILE_SIZE_LIMIT:'65536',UPLOAD_FILE_SIZE_LIMIT_STANDARD:'65536',FILE_SIZE_LIMIT:'65536',PG_QUEUE_ENABLE:'false',
   LOG_LEVEL:'error',OTEL_METRICS_ENABLED:'false',PROMETHEUS_METRICS_ENABLED:'false',REGION:'local'};
  await docker(['run','-d','--name',name,'--label','famo.storage.run='+run,'--cap-drop','ALL','--security-opt','no-new-privileges',
   '-p','127.0.0.1:'+port+':'+port,...Object.keys(env).flatMap(k=>['-e',k]),storageImage],env);started=true;
  let ready=false;for(let n=0;n<300;n++){try{if((await fetch(url+'/status',{signal:AbortSignal.timeout(1000)})).ok){ready=true;break;}}catch{/* owned service boot */}
   await delay(200);}
  if(!ready)throw Error('Storage health check failed');
  await installLocalStoragePolicy(db);
  // No authenticated/anon Storage policies. Runtime worker is NOT service_role.
  const store=createPrivateObjectStore({url,token});
  return {url,db,store,stop,workerEnvironment:{COMPETITION_MEDIA_STORAGE_URL:url,COMPETITION_MEDIA_STORAGE_TOKEN:token},
   pause:()=>docker(['pause',name]),resume:()=>docker(['unpause',name]),files:async()=>{const output=await docker(['exec',name,'find','/tmp/private-storage','-type','f']);return output?output.split('\n'):[];},restart:async()=>{await docker(['restart',name]);
    for(let n=0;n<300;n++){try{if((await fetch(url+'/status',{signal:AbortSignal.timeout(1000)})).ok)return;}catch{/* restarted provider booting */}await delay(200);}
    throw Error('Storage restart health check failed');},
   evidence:{image:storageImage,privateBucket:PRIVATE_AVATAR_BUCKET,workerRole:'famo_media_worker',workerBypassesRLS:false},
   raw:async(path,options={})=>fetch(url+path,options)};
 }catch(e){if(started){const logs=await docker(['logs','--tail','8',name]);console.error(logs);}await stop();throw e;}
}
