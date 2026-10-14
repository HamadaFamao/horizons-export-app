
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const phase=process.argv[2]||'profile';assert.ok(['profile','large'].includes(phase));
const dir='docs/competitions/evidence/identity-profile-2026-10-14/',d=JSON.parse(fs.readFileSync(dir+(phase==='large'?'large-deployment.json':'deployment.json'))),m=JSON.parse(fs.readFileSync(dir+(phase==='large'?'large-package.json':'package.json')));
const token=JSON.parse(fs.readFileSync(path.join(process.env.APPDATA,'com.vercel.cli/Data/auth.json'))).token;
async function api(p){const r=await fetch('https://api.vercel.com'+p+'?teamId=team_iFFibe7dUbCD2e2XeGLFI0DC',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(20000)});assert.equal(r.status,200);return r.json();}
const live=await api('/v13/deployments/'+d.id),alias=await api('/v4/aliases/getfamo.com'),project=await api('/v9/projects/prj_Ee0QjuQ8xSneGASHsYutIJGchDqD');assert.equal(live.readyState,'READY');assert.equal(alias.deployment?.id||alias.deploymentId,d.id);
assert.equal(project.crons.deploymentId,d.id);assert.equal(project.crons.disabledAt,null);assert.equal(project.crons.definitions.length,1);const cron=project.crons.definitions[0];
assert.equal(cron.path,'/api/competition-identity-cleanup');assert.equal(cron.schedule,'17 3 * * *');
const assets=[];
for(const f of m.files.filter(f=>['dist/index.html','dist/sw.js'].includes(f.path)||/^dist\/assets\/index-.*\.(js|css)$/.test(f.path))){
 const r=await fetch('https://getfamo.com/'+f.path.slice(5),{cache:'no-store',signal:AbortSignal.timeout(20000)});assert.equal(r.status,200);assert.equal(crypto.createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex'),f.sha256,f.path);assets.push(f.path);
}
const probes=[];for(const [label,headers,status] of [['missing-session',{Origin:'https://getfamo.com'},401],['foreign-origin',{Origin:'https://outside.invalid'},403]]){
 const r=await fetch('https://getfamo.com/api/competitions/identity/privacy',{headers,signal:AbortSignal.timeout(15000)});assert.equal(r.status,status);assert.ok(r.headers.get('cache-control')?.includes('no-store'));probes.push({label,status:r.status});
}
const denied=await fetch('https://getfamo.com/api/competition-identity-cleanup',{signal:AbortSignal.timeout(15000)});assert.equal(denied.status,403);
const result={at:new Date().toISOString(),deployment:d.id,ready:true,aliasMatches:true,assets,cron:{enabled:true,schedule:cron.schedule,host:cron.host,path:cron.path},probes,cleanupWithoutSecret:denied.status};
fs.writeFileSync(dir+(phase==='large'?'large-verification.json':'verification.json'),JSON.stringify(result,null,2));console.log(result);
