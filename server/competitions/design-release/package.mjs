import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const dir='docs/competitions/evidence/design-release-2026-10-15/',pre=JSON.parse(fs.readFileSync(dir+'preflight.json')),baseline=JSON.parse(fs.readFileSync('docs/competitions/evidence/identity-profile-2026-10-14/large-package.json')),out=path.resolve('.vercel/competition-release/design-store-package-v2');
assert.ok(!fs.existsSync(out));const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
for(const f of baseline.files.filter(f=>!f.path.startsWith('dist/'))){const dest=path.join(out,f.path);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(baseline.out,f.path),dest);assert.equal(sha(fs.readFileSync(dest)),f.sha256);}
fs.cpSync(path.join(pre.source,'dist'),path.join(out,'dist'),{recursive:true});
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const files=walk(out).map(f=>({path:path.relative(out,f).replaceAll('\\','/'),sha256:sha(fs.readFileSync(f)),bytes:fs.statSync(f).size}));
assert.ok(files.every(f=>!/(^|\/)(?:\.env|node_modules|supabase)/.test(f.path)&&!f.path.endsWith('.sql')));
const old=new Map(baseline.files.map(f=>[f.path,f.sha256])),changed=files.filter(f=>old.get(f.path)!==f.sha256).map(f=>f.path);assert.ok(changed.every(p=>p.startsWith('dist/')));
const config=JSON.parse(fs.readFileSync(path.join(out,'vercel.json')));assert.equal(config.crons[0].schedule,'17 3 * * *');
const html=fs.readFileSync(path.join(out,'dist/index.html'),'utf8'),main=html.match(/type="module"[^>]+src="([^"]+)"/)[1],css=html.match(/href="([^"]+\.css)"/)[1];
assert.ok(!fs.readFileSync(path.join(out,'dist',main),'utf8').includes('local-rose-week'),'No mock data');
fs.writeFileSync(dir+'package-v2.json',JSON.stringify({out,expectedDeployment:pre.expectedDeployment,rollbackDeployment:pre.expectedDeployment,main,css,backendUnchanged:true,cronsUnchanged:true,changed,files},null,2));
console.log({files:files.length,main,css,backendUnchanged:true,changedFiles:changed.length});
