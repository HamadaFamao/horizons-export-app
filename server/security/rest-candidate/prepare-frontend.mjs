import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex');
const primary='C:/Users/Yousef/Desktop/Famo webs/Singles app/My app/horizons-export-app/.local-identity-release';
const baseline=path.join(primary,'.local-premium-release/current-production-candidate'),manifest=fs.readFileSync(path.join(primary,'tools/premium-id/production-ownership-v2/build.json'));
assert.equal(sha(manifest),'145bf60b2f9a40923687ffc7b5714cdf3694009c21d973c2c2d75fc8729f9a00','Live premium release manifest must match');
const m=JSON.parse(manifest),packageRoot=path.join(primary,m.package),out=path.resolve('.vercel/competition-release/identity-source-v2');
assert.ok(!fs.existsSync(out),'Inspect existing identity source instead of overwriting');
for(const file of m.files)assert.equal(sha(fs.readFileSync(path.join(packageRoot,file.path))),file.sha256,file.path);
fs.mkdirSync(out,{recursive:true});
for(const name of ['src','public','plugins','index.html','package.json','postcss.config.js','tailwind.config.js','vite.config.js'])fs.cpSync(path.join(baseline,name),path.join(out,name),{recursive:true});
fs.symlinkSync(path.resolve('node_modules'),path.join(out,'node_modules'),'junction');
const allowed=['admin-api.js','CompetitionAdminSession.jsx','CompetitionAdminSessionBridge.jsx','CompetitionIdentitySettings.jsx','CompetitionPublicBridge.jsx','identity-owner-api.js','protected-identity-source.js','public-rpc-api.js','settings-rpc-api.js','WeeklyChampionship.jsx','hosted-identity-source.js','CompetitionViews.jsx','CompetitorAvatar.jsx','identities.js'];
for(const name of allowed)fs.copyFileSync('src/features/competitions/'+name,path.join(out,'src/features/competitions',name));
const app=path.join(out,'src/App.jsx');let s=fs.readFileSync(app,'utf8');
assert.ok(s.includes('<CompetitionPublicBridge><Routes>'));assert.ok(s.includes('<CompetitionAdminSessionBridge>'));
s="import {createHostedIdentitySource} from '@/features/competitions/hosted-identity-source';\n"+s.replace('<CompetitionPublicBridge>','<CompetitionPublicBridge identitySourceFactory={createHostedIdentitySource}>').replace('<CompetitionAdminSessionBridge>','<CompetitionAdminSessionBridge identitySourceFactory={createHostedIdentitySource}>');
fs.writeFileSync(app,s);
let build=fs.readFileSync(path.join(baseline,'build.mjs'),'utf8');build=build.replace("VITE_PREMIUM_ID_ENABLED:'true'","VITE_PREMIUM_ID_ENABLED:'true',VITE_COMPETITION_IDENTITY_ENABLED:'true'");
fs.writeFileSync(path.join(out,'build.mjs'),build);
const changes=[],walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
let preserved=0;
for(const file of walk(path.join(out,'src'))){
 const rel=path.relative(out,file).replaceAll('\\','/'),old=path.join(baseline,rel);
 if(!fs.existsSync(old)||sha(fs.readFileSync(old))!==sha(fs.readFileSync(file))){
  assert.ok(rel==='src/App.jsx'||allowed.some(n=>rel==='src/features/competitions/'+n),rel);changes.push({path:rel,sha256:sha(fs.readFileSync(file))});
 }else preserved++;
}
const report={baselineDeployment:'dpl_13M6SSMdUapq4SPuwBTMbRhZ6NTg',manifestSHA256:sha(manifest),source:baseline,package:packageRoot,out,preserved,changes};
fs.mkdirSync('docs/competitions/evidence/identity-rest-2026-10-14',{recursive:true});
fs.writeFileSync('docs/competitions/evidence/identity-rest-2026-10-14/frontend-isolation.json',JSON.stringify(report,null,2));
console.log({out,preserved,changed:changes.length});
