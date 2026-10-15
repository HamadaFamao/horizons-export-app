import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const dir='docs/competitions/evidence/store-catalog-2026-10-15/',d=JSON.parse(fs.readFileSync(dir+'deployment.json')),m=JSON.parse(fs.readFileSync(dir+'package.json'));
const token=JSON.parse(fs.readFileSync(path.join(process.env.APPDATA,'com.vercel.cli/Data/auth.json'))).token;
async function api(p,o={}){const r=await fetch('https://api.vercel.com'+p+'?teamId=team_iFFibe7dUbCD2e2XeGLFI0DC',{...o,headers:{Authorization:'Bearer '+token,...o.headers}});assert.ok(r.ok,'Vercel '+r.status);return r;}
const deployed=await(await api('/v13/deployments/'+d.id)).json();assert.equal(deployed.readyState,'READY');assert.equal(deployed.target,'production');
const a=await(await api('/v4/aliases/getfamo.com')).json();const active=a.deployment?.id||a.deploymentId;assert.ok([m.expectedDeployment,d.id].includes(active),'Unrelated Production deployment drift');
const boot=JSON.parse(fs.readFileSync(dir+'hosted-boot.json'));assert.equal(boot.url,'https://'+d.url+'/');assert.equal(boot.heading,'Life feels closer in Famo.');assert.ok(boot.scripts.includes('https://'+d.url+m.main));
for(const f of m.files)assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(m.out,f.path))).digest('hex'),f.sha256);

const r=active===d.id?{status:200}:await api('/v10/projects/prj_Ee0QjuQ8xSneGASHsYutIJGchDqD/promote/'+d.id,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
fs.writeFileSync(dir+'promotion.json',JSON.stringify({at:new Date().toISOString(),id:d.id,status:r.status,from:m.expectedDeployment,automatic:active===d.id},null,2));console.log({promoted:d.id,status:r.status});
