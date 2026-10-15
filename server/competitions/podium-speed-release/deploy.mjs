import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';
const dir='docs/competitions/evidence/podium-speed-2026-10-15/',m=JSON.parse(fs.readFileSync(dir+'release-manifest.json')),hash=(b,a='sha256')=>crypto.createHash(a).update(b).digest('hex');
assert.equal(m.purchasesEnabled,false);assert.equal(m.cronUnchanged,true);assert.equal(m.databaseChanges,false);assert.equal(m.economyChanges,false);assert(!fs.existsSync(dir+'deployment-request-started.json'),'Inspect previous attempt before retry');
const token=JSON.parse(fs.readFileSync(path.join(process.env.APPDATA,'com.vercel.cli/Data/auth.json'))).token;
async function api(p,o={}){const r=await fetch('https://api.vercel.com'+p+'?teamId=team_iFFibe7dUbCD2e2XeGLFI0DC',{...o,headers:{Authorization:'Bearer '+token,...o.headers},signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('Vercel HTTP '+r.status);return r;}
async function check(){const a=await(await api('/v4/aliases/getfamo.com')).json();assert.equal(a.deployment?.id||a.deploymentId,m.expectedDeployment,'STOP: production drift');}
await check();
assert.deepEqual(m.changedBackend,['api/competition-identity.mjs']);assert.deepEqual(m.changedSource,['src/features/competitions/CompetitionViews.jsx','src/features/competitions/CompetitorAvatar.jsx','src/features/competitions/protected-identity-source.js','server/security/local-candidate/normalize-avatar.mjs','server/security/hosted-candidate/identity-transport.mjs']);
const privacy=JSON.parse(fs.readFileSync(dir+'browser-privacy.json'));assert.equal(privacy.privacy?.length,5);const local=JSON.parse(fs.readFileSync(dir+'local-auth-results.json'));assert.equal(local.passed,28);assert.equal(local.failed,0);
const comparison=JSON.parse(fs.readFileSync(dir+'browser-comparison.json'));assert.equal(comparison.results.length,6);for(const mode of ['sender','receiver'])assert(comparison.results.find(r=>r.label==='candidate '+mode+' cold').podiumMs<comparison.results.find(r=>r.label==='baseline '+mode+' cold').podiumMs);

const files=m.files.map(f=>{const b=fs.readFileSync(path.join(m.out,f.path));assert.equal(hash(b),f.sha256,f.path);return{file:f.path,sha:hash(b,'sha1'),size:b.length};});
for(let i=0;i<files.length;i+=4){const results=await Promise.allSettled(files.slice(i,i+4).map(f=>api('/v2/files',{method:'POST',headers:{'Content-Type':'application/octet-stream','Content-Length':String(f.size),'x-vercel-digest':f.sha},body:fs.readFileSync(path.join(m.out,f.file))})));for(const r of results)if(r.status==='rejected')throw r.reason;if(i%32===0)console.log('Verified release files '+Math.min(i+4,files.length)+'/'+files.length);}
await check();
const payload={name:'famo',project:'prj_Ee0QjuQ8xSneGASHsYutIJGchDqD',target:'production',files,meta:{championshipRelease:'championship-podium-priority-webp',releaseManifestSHA256:hash(fs.readFileSync(dir+'release-manifest.json')),rollbackDeployment:m.expectedDeployment},projectSettings:{framework:null,buildCommand:'',installCommand:'npm ci --omit=dev',outputDirectory:'dist',nodeVersion:'24.x'}};
fs.writeFileSync(dir+'deployment-request-started.json',JSON.stringify({at:new Date().toISOString(),manifestSHA256:payload.meta.releaseManifestSHA256,expectedDeployment:m.expectedDeployment},null,2));
const r=await(await api('/v13/deployments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})).json();
const receipt={id:r.id,url:r.url,state:r.readyState||r.status,rollback:m.expectedDeployment,at:new Date().toISOString()};
fs.writeFileSync(dir+'deployment.json',JSON.stringify(receipt,null,2));console.log(receipt);
