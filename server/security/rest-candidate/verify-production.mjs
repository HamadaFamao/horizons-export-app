import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const dir='docs/competitions/evidence/identity-rest-2026-10-14/',d=JSON.parse(fs.readFileSync(dir+'production-deployment-v8.json')),m=JSON.parse(fs.readFileSync(dir+'deployment-package.json'));
const token=JSON.parse(fs.readFileSync(path.join(process.env.APPDATA,'com.vercel.cli/Data/auth.json'))).token;
async function api(p){const r=await fetch('https://api.vercel.com'+p+'?teamId=team_iFFibe7dUbCD2e2XeGLFI0DC',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});assert.equal(r.status,200);return r.json();}
const current=await api('/v13/deployments/'+d.id),alias=await api('/v4/aliases/getfamo.com');console.log({state:current.readyState,alias:alias.deployment?.id||alias.deploymentId,error:current.errorCode,message:current.errorMessage});
if(current.readyState!=='READY')process.exit(current.readyState==='ERROR'?1:0);
assert.equal(alias.deployment?.id||alias.deploymentId,d.id,'Unexpected concurrent deployment');
const verified=[];
for(const f of m.files.filter(f=>['dist/index.html','dist/sw.js'].includes(f.path)||/^dist\/assets\/index-.*\.(js|css)$/.test(f.path))){
 const r=await fetch('https://getfamo.com/'+f.path.slice(5),{cache:'no-store',signal:AbortSignal.timeout(30000)});assert.equal(r.status,200);
 assert.equal(crypto.createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex'),f.sha256,f.path);verified.push(f.path);
}
const probes=[];
for(const [label,headers,status] of [['missing-member',{Origin:'https://getfamo.com'},401],['foreign-origin',{Origin:'https://outside.invalid'},403]]){
 const r=await fetch('https://getfamo.com/api/competitions/identity/privacy',{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)}),value=await r.json();
 assert.equal(r.status,status,label);assert.ok(r.headers.get('cache-control')?.includes('no-store'));probes.push({label,status:r.status,error:value.error});
}
const cleanup=await fetch('https://getfamo.com/api/competition-identity-cleanup',{signal:AbortSignal.timeout(10000)});assert.equal(cleanup.status,403);probes.push({label:'cleanup-unauthorized',status:cleanup.status});
const result={deployment:d.id,at:new Date().toISOString(),verified,probes};fs.writeFileSync(dir+'production-verification.json',JSON.stringify(result,null,2));console.log(result);
