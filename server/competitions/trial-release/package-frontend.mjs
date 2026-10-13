import fs from'node:fs';import path from'node:path';import assert from'node:assert/strict';import{createHash}from'node:crypto';
const base='.vercel/competition-release/public-package-v2',src='.vercel/competition-release/admin-details-source',out='.vercel/competition-release/manual-stop-package-v2',dir='docs/competitions/evidence/trial-2026-10-14/';
fs.mkdirSync(out,{recursive:true});
for(const name of['api','server','public','package.json','vercel.json','.vercel'])fs.cpSync(path.join(base,name),path.join(out,name),{recursive:true});
assert.ok(!fs.existsSync(path.join(out,'dist')),'Use a fresh package directory to avoid stale assets');
fs.cpSync(path.join(src,'dist'),path.join(out,'dist'),{recursive:true});
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex'),files=[];
function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(e.name==='.vercel')continue;const p=path.join(dir,e.name);if(e.isDirectory())walk(p);else{const rel=path.relative(out,p).replaceAll('\\','/');if(!rel.startsWith('dist/'))assert.equal(sha(p),sha(path.join(base,rel)),rel);files.push({path:rel,sha256:sha(p),bytes:fs.statSync(p).size});}}}
walk(out);assert.ok(!files.some(f=>/(\.env|\.sql|tests\/)/.test(f.path)));
const html=fs.readFileSync(path.join(out,'dist/index.html'),'utf8'),main=html.match(/src="\/(assets\/index-[^"]+\.js)"/)[1],css=html.match(/href="\/(assets\/index-[^"]+\.css)"/)[1];
for(const item of files.filter(f=>f.path.endsWith('.js'))){const body=fs.readFileSync(path.join(out,item.path),'utf8');for(const fixture of['local-rose-week','local-draft-week','LOCAL DESIGN PREVIEW'])assert.ok(!body.includes(fixture),'Test fixture leaked into '+item.path);}
fs.writeFileSync(dir+'deployment-package.json',JSON.stringify({baselineDeployment:'dpl_3Mpp7nKedNC5mzMGV8AuvMXL3iGv',main,css,serverPackageUnchanged:true,files},null,2));console.log({files:files.length,main,css});
