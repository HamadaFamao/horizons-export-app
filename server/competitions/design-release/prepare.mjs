import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';
const dir='docs/competitions/evidence/design-release-2026-10-15';fs.mkdirSync(dir,{recursive:true});
const previous=path.resolve('.vercel/competition-release/identity-profile-source'),out=path.resolve('.vercel/competition-release/design-store-source');
assert.ok(!fs.existsSync(out),'Do not overwrite release source');
const changes=execFileSync('git',['diff-tree','--no-commit-id','--name-only','-r','cf5edad'],{encoding:'utf8'}).trim().split('\n').filter(p=>p.startsWith('src/')||p.startsWith('public/'));
const norm=b=>b.toString().replaceAll('\r\n','\n'),integration=['src/App.jsx','src/components/AppHeader.jsx'];
for(const file of changes.filter(p=>!integration.includes(p))){if(fs.existsSync(path.join(previous,file)))assert.ok(norm(fs.readFileSync(path.join(previous,file)))===norm(execFileSync('git',['show','cf5edad^:'+file])),file+' baseline/source overlap');}
fs.cpSync(previous,out,{recursive:true,filter:p=>!['node_modules','dist'].includes(path.relative(previous,p).split(path.sep)[0])});
for(const file of changes.filter(p=>!integration.includes(p))){const dest=path.join(out,file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(file,dest);}
let app=fs.readFileSync(path.join(out,'src/App.jsx'),'utf8');assert.ok(app.includes("import StorePage from '@/pages/StorePage';"));assert.ok(app.includes('<ProtectedRoute><StorePage /></ProtectedRoute>'));
app=app.replace("import StorePage from '@/pages/StorePage';","import StorePage from '@/features/store/Storefront';").replace('<ProtectedRoute><StorePage /></ProtectedRoute>','<ProtectedRoute><StorePage premiumIdAvailable /></ProtectedRoute>');
fs.writeFileSync(path.join(out,'src/App.jsx'),app);
let header=fs.readFileSync(path.join(out,'src/components/AppHeader.jsx'),'utf8');assert.ok(header.includes('Home, Users, Mic }'));const anchor='<DropdownMenuItem onClick={() => navigate(\'/settings\')}';assert.ok(header.includes(anchor));header=header.replace('Home, Users, Mic }','Home, Users, Mic, ShoppingBag }').replace(anchor,'<DropdownMenuItem onClick={() => navigate(\'/store\')} className="cursor-pointer"><ShoppingBag className="mr-2 h-4 w-4"/><span>{currentLang?.startsWith(\'ar\') ? \'المتجر\' : \'Store\'}</span></DropdownMenuItem>\n                    '+anchor);fs.writeFileSync(path.join(out,'src/components/AppHeader.jsx'),header);
fs.symlinkSync(path.resolve('node_modules'),path.join(out,'node_modules'),'junction');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const baseline=JSON.parse(fs.readFileSync('docs/competitions/evidence/identity-profile-2026-10-14/large-package.json'));
for(const f of baseline.files)assert.equal(sha(fs.readFileSync(path.join(baseline.out,f.path))),f.sha256,'Baseline package drift: '+f.path);
const live=[];
for(const f of baseline.files.filter(f=>f.path==='dist/index.html'||f.path==='dist/sw.js'||/^dist\/assets\/index-.*\.(js|css)$/.test(f.path))){
const r=await fetch('https://getfamo.com/'+f.path.slice(5),{cache:'no-store'});assert.equal(r.status,200);assert.equal(sha(Buffer.from(await r.arrayBuffer())),f.sha256,'Live byte drift: '+f.path);live.push(f.path);}
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).filter(e=>!['node_modules','dist'].includes(e.name)).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const actualChanges=walk(out).filter(f=>!fs.existsSync(path.join(previous,path.relative(out,f)))||sha(fs.readFileSync(f))!==sha(fs.readFileSync(path.join(previous,path.relative(out,f))))).map(f=>path.relative(out,f).replaceAll('\\','/'));
assert.deepEqual([...actualChanges].sort(),[...changes].sort());
fs.writeFileSync(dir+'/preflight.json',JSON.stringify({at:new Date().toISOString(),expectedDeployment:'dpl_9kUeT8q6jWSoTDRt4SBycjAiE3JC',source:out,baselinePackage:baseline.out,changes:actualChanges.map(p=>({path:p,sha256:sha(fs.readFileSync(path.join(out,p)))})),liveAssetsVerified:live,sourceCommit:'cf5edad',integration:'Only the existing Store import/element and header Store menu entry changed; hosted bridges, ProtectedRoute and Premium ID routes preserved.',productionMutation:false},null,2));
console.log({source:out,changedFiles:changes.length,baselineFiles:baseline.files.length,liveAssetsVerified:live});
