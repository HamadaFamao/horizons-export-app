
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';
const phase=process.argv[2]||'profile';assert.ok(['profile','large'].includes(phase));const dir='docs/competitions/evidence/identity-profile-2026-10-14/';
const tests=JSON.parse(fs.readFileSync(dir+'native/results.json'));assert.equal(tests.failed,0);assert.equal(tests.passed,25);assert.equal(JSON.parse(fs.readFileSync(dir+'browser-results.json')).passed,9);
const m=JSON.parse(fs.readFileSync(dir+(phase==='large'?'large-package.json':'package.json'))),hash=(b,a='sha256')=>crypto.createHash(a).update(b).digest('hex');
const token=JSON.parse(fs.readFileSync(path.join(process.env.APPDATA,'com.vercel.cli/Data/auth.json'))).token;
async function api(p,o={}){const r=await fetch('https://api.vercel.com'+p+'?teamId=team_iFFibe7dUbCD2e2XeGLFI0DC',{...o,headers:{Authorization:'Bearer '+token,...o.headers},signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('Vercel HTTP '+r.status);return r;}
assert.ok(!fs.existsSync(dir+(phase==='large'?'large-deployment.json':'deployment.json')),'Inspect previous deployment before retry');
const a=await(await api('/v4/aliases/getfamo.com')).json();assert.equal(a.deployment?.id||a.deploymentId,m.expectedDeployment);
const files=m.files.map(f=>{const b=fs.readFileSync(path.join(m.out,f.path));assert.equal(hash(b),f.sha256,f.path);return {file:f.path,sha:hash(b,'sha1'),size:b.length};});
for(let i=0;i<files.length;i+=4){const r=await Promise.allSettled(files.slice(i,i+4).map(f=>api('/v2/files',{method:'POST',headers:{'Content-Type':'application/octet-stream','Content-Length':String(f.size),'x-vercel-digest':f.sha},body:fs.readFileSync(path.join(m.out,f.file))})));for(const x of r)if(x.status==='rejected')throw x.reason;if(i%32===0)console.log('Verified files '+Math.min(i+4,files.length)+'/'+files.length);}
const payload={name:'famo',project:'prj_Ee0QjuQ8xSneGASHsYutIJGchDqD',target:'production',files,meta:{championshipRelease:'identity-shared-profile',releaseManifestSHA256:hash(fs.readFileSync(dir+(phase==='large'?'large-package.json':'package.json'))),rollbackDeployment:m.rollbackDeployment},projectSettings:{framework:null,buildCommand:'',installCommand:'npm ci --omit=dev',outputDirectory:'dist',nodeVersion:'24.x'}};
const d=await(await api('/v13/deployments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})).json();
const out={id:d.id,url:d.url,state:d.readyState||d.status,phase,rollback:m.rollbackDeployment,at:new Date().toISOString()};fs.writeFileSync(dir+(phase==='large'?'large-deployment.json':'deployment.json'),JSON.stringify(out,null,2));console.log(out);
