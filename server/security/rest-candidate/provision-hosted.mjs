import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {randomBytes,randomUUID} from 'node:crypto';
const ref='wymywyrdahtahkfxxkkt',endpoint='https://'+ref+'.supabase.co',dir='docs/competitions/evidence/identity-rest-2026-10-14',project='prj_Ee0QjuQ8xSneGASHsYutIJGchDqD',team='team_iFFibe7dUbCD2e2XeGLFI0DC';
const phase=process.argv[2];assert.ok(['bucket','workers','verify'].includes(phase));
const {stdout}=await promisify(execFile)(process.execPath,[path.join(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),'projects','api-keys','--project-ref',ref,'--output','json'],{windowsHide:true,timeout:60000,maxBuffer:1048576});
const keys=JSON.parse(stdout),admin=keys.find(k=>k.name==='service_role')?.api_key,anon=keys.find(k=>k.name==='anon')?.api_key;assert.ok(admin&&anon);
async function sb(p,{method='GET',data}={}){const r=await fetch(endpoint+p,{method,headers:{apikey:admin,Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined,redirect:'error',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('Supabase bootstrap HTTP '+r.status+' path '+p);return r.status===204?null:r.json();}
const token=JSON.parse(fs.readFileSync(path.join(process.env.APPDATA,'com.vercel.cli/Data/auth.json'))).token;
async function vc(p,{method='GET',data}={}){const r=await fetch('https://api.vercel.com'+p+'?teamId='+team,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('Vercel bootstrap HTTP '+r.status);return r.json();}
const alias=await vc('/v4/aliases/getfamo.com');assert.equal(alias.deployment?.id||alias.deploymentId,'dpl_13M6SSMdUapq4SPuwBTMbRhZ6NTg','Live release changed; stop');
if(phase==='bucket'){
 const buckets=await sb('/storage/v1/bucket'),existing=buckets.find(b=>b.id==='competition-private-avatars');
 if(existing){assert.equal(existing.public,false);assert.equal(existing.file_size_limit,65536);assert.deepEqual(existing.allowed_mime_types,['image/png']);}
 else await sb('/storage/v1/bucket',{method:'POST',data:{id:'competition-private-avatars',name:'competition-private-avatars',public:false,file_size_limit:65536,allowed_mime_types:['image/png']}});
 if(!fs.existsSync(dir+'/worker-reservations.json'))fs.writeFileSync(dir+'/worker-reservations.json',JSON.stringify({createdAt:new Date().toISOString(),leaseDays:30,workers:Object.fromEntries(['identity','media','cleanup'].map(p=>[p,{workerId:randomUUID()}]))},null,2));
 console.log({bucket:'private PNG 64KiB',plan:JSON.parse(fs.readFileSync(dir+'/worker-reservations.json'))});
}
if(phase==='workers'){
 const envs=(await vc('/v10/projects/'+project+'/env')).envs;
 assert.ok(!envs.some(e=>['FAMO_COMPETITION_IDENTITY_CONFIG','FAMO_COMPETITION_IDENTITY_CLEANUP_CONFIG'].includes(e.key)),'Inspect existing native worker configuration');
 const plan=JSON.parse(fs.readFileSync(dir+'/worker-reservations.json')),workers={};
 for(const [purpose,slot] of Object.entries(plan.workers)){
  const account={...slot,email:'competition-'+purpose+'-'+slot.workerId+'@service.getfamo.com',password:randomBytes(48).toString('base64url')};
  const user=await sb('/auth/v1/admin/users',{method:'POST',data:{id:account.workerId,email:account.email,password:account.password,role:'famo_media_worker',email_confirm:true}});
  assert.equal(user.id,account.workerId);assert.equal(user.role,'famo_media_worker');workers[purpose]=account;
 }
 const identity={identityWorker:workers.identity,mediaWorker:workers.media,publishableKey:anon,seriesId:'b05f87f7-fcc7-4565-91b3-353b22674262'};
 const cleanup={cleanupWorker:workers.cleanup,mediaWorker:workers.media,publishableKey:anon};
 const additions=[{key:'FAMO_COMPETITION_IDENTITY_CONFIG',value:JSON.stringify(identity)},{key:'FAMO_COMPETITION_IDENTITY_CLEANUP_CONFIG',value:JSON.stringify(cleanup)}];
 if(!envs.some(e=>e.key==='CRON_SECRET'&&e.target?.includes('production')))additions.push({key:'CRON_SECRET',value:randomBytes(48).toString('base64url')});
 for(const env of additions)await vc('/v10/projects/'+project+'/env',{method:'POST',data:{...env,type:'encrypted',target:['production']}});
 fs.writeFileSync(dir+'/worker-provisioned.json',JSON.stringify({at:new Date().toISOString(),workers:plan.workers,environmentKeys:additions.map(e=>e.key),secretOutput:false},null,2));
 console.log({nativeWorkers:3,encryptedEnvironmentKeys:additions.map(e=>e.key),noSecretsLogged:true});
}
if(phase==='verify'){
 const envs=(await vc('/v10/projects/'+project+'/env')).envs;console.log({keys:envs.filter(e=>/FAMO_COMPETITION_IDENTITY|CRON_SECRET/.test(e.key)).map(e=>({key:e.key,type:e.type,target:e.target}))});
}
