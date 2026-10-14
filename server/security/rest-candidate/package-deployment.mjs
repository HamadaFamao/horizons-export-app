import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {build} from 'esbuild';
const root=process.cwd(),evidence='docs/competitions/evidence/identity-rest-2026-10-14',proof=JSON.parse(fs.readFileSync(evidence+'/frontend-isolation.json'));
const out=path.resolve('.vercel/competition-release/identity-hosted-v8'),source=proof.out;
assert.ok(!fs.existsSync(out),'Never overwrite a prepared deployment');fs.mkdirSync(out,{recursive:true});
for(const entry of fs.readdirSync(proof.package)){if(!['dist','node_modules'].includes(entry))fs.cpSync(path.join(proof.package,entry),path.join(out,entry),{recursive:true});}
fs.cpSync(path.join(source,'dist'),path.join(out,'dist'),{recursive:true});
for(const [entry,name] of [['vercel-identity','competition-identity'],['vercel-cleanup','competition-identity-cleanup']]){
 await build({entryPoints:['server/security/rest-candidate/'+entry+'.mjs'],outfile:path.join(out,'api',name+'.mjs'),bundle:true,platform:'node',target:'node24',format:'esm',external:['sharp'],legalComments:'none'});
}
const pkg={name:'famo-competition-identity-hosted',private:true,type:'module',engines:{node:'24.x'},dependencies:{sharp:'0.35.5'}};
fs.writeFileSync(path.join(out,'package.json'),JSON.stringify(pkg,null,2));
const lock=JSON.parse(fs.readFileSync('server/security/package-lock.json'));lock.name=pkg.name;lock.packages[''].name=pkg.name;lock.packages[''].engines=pkg.engines;
fs.writeFileSync(path.join(out,'package-lock.json'),JSON.stringify(lock,null,2));
const config=JSON.parse(fs.readFileSync(path.join(out,'vercel.json')));
config.installCommand='npm ci --omit=dev';config.functions['api/competition-identity.mjs']={maxDuration:60};config.functions['api/competition-identity-cleanup.mjs']={maxDuration:60};
config.routes.unshift({src:'/api/competitions/identity/(.*)',dest:'/api/competition-identity?_identity_path=/api/competitions/identity/$1'},{src:'/competition-identity-media/(.*)',dest:'/api/competition-identity?_identity_path=/competition-identity-media/$1'});
// One daily batch avoids overlapping runs; durable records retry on the next invocation.
config.crons=[...(config.crons||[]),{path:'/api/competition-identity-cleanup',schedule:'17 3 * * *'}];
fs.writeFileSync(path.join(out,'vercel.json'),JSON.stringify(config,null,2));
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const files=walk(out).map(f=>({path:path.relative(out,f).replaceAll('\\','/'),sha256:createHash('sha256').update(fs.readFileSync(f)).digest('hex')}));
assert.ok(files.every(f=>!/(^|\/)(?:\.env|node_modules|tests|supabase)/.test(f.path)&&!f.path.endsWith('.sql')));
const result={out,baselineDeployment:proof.baselineDeployment,expectedDeployment:'dpl_5257uoC9mXfEDXmukTMRsvpVjuVZ',sourceManifest:proof.manifestSHA256,files};
fs.writeFileSync(evidence+'/deployment-package.json',JSON.stringify(result,null,2));console.log({out,files:files.length});
