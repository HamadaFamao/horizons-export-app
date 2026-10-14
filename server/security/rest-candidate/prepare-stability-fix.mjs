
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import crypto from 'node:crypto';import {build} from 'esbuild';
const dir='docs/competitions/evidence/identity-stability-2026-10-14/',prior=JSON.parse(fs.readFileSync('docs/competitions/evidence/identity-rest-2026-10-14/deployment-package.json')),proof=JSON.parse(fs.readFileSync(dir+'frontend-isolation.json'));
const out=path.resolve('.vercel/competition-release/identity-stability-fix');assert.ok(!fs.existsSync(out),'Never overwrite a release');
fs.cpSync(prior.out,out,{recursive:true});
fs.cpSync(path.join(proof.out,'dist'),path.join(out,'dist'),{recursive:true});
for(const [entry,name] of [['vercel-identity','competition-identity'],['vercel-cleanup','competition-identity-cleanup']])await build({entryPoints:['server/security/rest-candidate/'+entry+'.mjs'],outfile:path.join(out,'api',name+'.mjs'),bundle:true,platform:'node',target:'node24',format:'esm',external:['sharp'],legalComments:'none'});
const original=JSON.parse(fs.readFileSync(path.join(out,'vercel.json'))),probe=new Date(Date.now()+15*60000);
const schedule=probe.getUTCMinutes()+' '+probe.getUTCHours()+' * * *';
assert.equal(original.crons.length,1);assert.equal(original.crons[0].path,'/api/competition-identity-cleanup');assert.equal(original.crons[0].schedule,'17 3 * * *');
original.crons[0].schedule=schedule;fs.writeFileSync(path.join(out,'vercel.json'),JSON.stringify(original,null,2));
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const files=walk(out).map(f=>({path:path.relative(out,f).replaceAll('\\','/'),sha256:crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')}));
assert.ok(files.every(f=>!/(^|\/)(?:\.env|node_modules|supabase)/.test(f.path)&&!f.path.endsWith('.sql')));
const oldFiles=new Map(prior.files.map(f=>[f.path,f.sha256])),changed=files.filter(f=>oldFiles.get(f.path)!==f.sha256).map(f=>f.path);
assert.ok(changed.every(p=>p.startsWith('dist/')||['api/competition-identity.mjs','api/competition-identity-cleanup.mjs','vercel.json'].includes(p)));
fs.writeFileSync(dir+'fix-package.json',JSON.stringify({out,baselineDeployment:'dpl_GSxqaLxgUXftszr5E4yvNdivMr9R',expectedDeployment:'dpl_Bc5q6xn6w3mgS3TF5didbAW1uBVu',temporaryCleanupSchedule:schedule,probeTime:probe.toISOString(),restoreSchedule:'17 3 * * *',changed,files},null,2));
fs.copyFileSync('identity-stability-build.log',dir+'build.log');console.log({out,files:files.length,schedule,probeTime:probe.toISOString(),changed});
