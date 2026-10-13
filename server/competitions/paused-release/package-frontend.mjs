import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
const src='.vercel/competition-release/paused-source',out='.vercel/competition-release/paused-package';
const baseline='C:/Users/Yousef/Desktop/Famo webs/Singles app/My app/horizons-export-app/.local-identity-release/.vercel/staff-source-8b80a8bf54bb';
fs.mkdirSync(out,{recursive:true});for(const name of ['api','server','public','package.json','vercel.json'])fs.cpSync(path.join(baseline,name),path.join(out,name),{recursive:true});
fs.cpSync(path.join(src,'dist'),path.join(out,'dist'),{recursive:true});
fs.mkdirSync(path.join(out,'.vercel'),{recursive:true});
fs.writeFileSync(path.join(out,'.vercel/project.json'),JSON.stringify({projectId:'prj_Ee0QjuQ8xSneGASHsYutIJGchDqD',orgId:'team_iFFibe7dUbCD2e2XeGLFI0DC',projectName:'famo'}));
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex'),files=[];
function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(e.name==='.vercel')continue;const p=path.join(dir,e.name);if(e.isDirectory())walk(p);else{const rel=path.relative(out,p).replaceAll('\\','/');if(!rel.startsWith('dist/'))assert.equal(sha(p),sha(path.join(baseline,rel)),'Shared deployment artifact changed '+rel);files.push({path:rel,sha256:sha(p),bytes:fs.statSync(p).size});}}}
walk(out);assert.ok(!files.some(f=>/(\.env|\.sql|tests\/)/.test(f.path)));
fs.writeFileSync('docs/competitions/evidence/paused-settings-2026-10-13/deployment-package.json',JSON.stringify({baselineDeployment:'dpl_HQVGiEFERbT4Nx2RNMPQNvaKpJWf',main:'assets/index-19637c8d.js',css:'assets/index-6c076241.css',files},null,2));console.log(JSON.stringify({files:files.length,bytes:files.reduce((s,x)=>s+x.bytes,0)}));
