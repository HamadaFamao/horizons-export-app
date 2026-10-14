import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';
const dir='docs/competitions/evidence/design-release-2026-10-15/',m=JSON.parse(fs.readFileSync(dir+'package-v2.json')),hash=(b,a='sha256')=>crypto.createHash(a).update(b).digest('hex');
assert.equal(JSON.parse(fs.readFileSync(dir+'build-environment-proof.json')).requiredPublicConfigurationPresent,true);assert.equal(JSON.parse(fs.readFileSync(dir+'build-environment-proof.json')).main,m.main);assert.equal(JSON.parse(fs.readFileSync(dir+'repaired-build-browser.json')).bootPassed,true);assert.equal(m.backendUnchanged,true);assert.equal(m.cronsUnchanged,true);assert.ok(!fs.existsSync(dir+'deployment-v2.json'),'Inspect existing attempt before retry');
const token=JSON.parse(fs.readFileSync(path.join(process.env.APPDATA,'com.vercel.cli/Data/auth.json'))).token;
async function api(p,o={}){const r=await fetch('https://api.vercel.com'+p+'?teamId=team_iFFibe7dUbCD2e2XeGLFI0DC',{...o,headers:{Authorization:'Bearer '+token,...o.headers},signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('Vercel HTTP '+r.status);return r;}
async function check(){const a=await(await api('/v4/aliases/getfamo.com')).json();assert.equal(a.deployment?.id||a.deploymentId,m.expectedDeployment);}
await check();
const files=m.files.map(f=>{const b=fs.readFileSync(path.join(m.out,f.path));assert.equal(hash(b),f.sha256,f.path);return{file:f.path,sha:hash(b,'sha1'),size:b.length};});
for(let i=0;i<files.length;i+=4){const results=await Promise.allSettled(files.slice(i,i+4).map(f=>api('/v2/files',{method:'POST',headers:{'Content-Type':'application/octet-stream','Content-Length':String(f.size),'x-vercel-digest':f.sha},body:fs.readFileSync(path.join(m.out,f.file))})));for(const r of results)if(r.status==='rejected')throw r.reason;if(i%32===0)console.log('Verified release files '+Math.min(i+4,files.length)+'/'+files.length);}
await check();
const payload={name:'famo',project:'prj_Ee0QjuQ8xSneGASHsYutIJGchDqD',target:'production',files,meta:{championshipRelease:'podium-accessories-design',releaseManifestSHA256:hash(fs.readFileSync(dir+'package-v2.json')),rollbackDeployment:m.rollbackDeployment},projectSettings:{framework:null,buildCommand:'',installCommand:'npm ci --omit=dev',outputDirectory:'dist',nodeVersion:'24.x'}};
fs.writeFileSync(dir+'request-started-v2.json',JSON.stringify({at:new Date().toISOString(),manifestSHA256:payload.meta.releaseManifestSHA256,expectedDeployment:m.expectedDeployment},null,2));
const result=await(await api('/v13/deployments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})).json();
const receipt={id:result.id,url:result.url,state:result.readyState||result.status,rollback:m.rollbackDeployment,at:new Date().toISOString()};
fs.writeFileSync(dir+'deployment-v2.json',JSON.stringify(receipt,null,2));console.log(receipt);
