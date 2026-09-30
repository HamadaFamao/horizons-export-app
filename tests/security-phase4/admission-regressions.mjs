// Preserve the accepted Phase 3A test source and its Phase 3B adapter.
// Inject Phase 4 only after the accepted migrations; no Phase 3A assertions removed.
import fs from'node:fs';import path from'node:path';import os from'node:os';import{spawnSync}from'node:child_process';import{fileURLToPath}from'node:url';import assert from'node:assert/strict';
const repo=process.env.SECURITY_SOURCE_DIR||path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
let adapter=fs.readFileSync(path.join(repo,'tests/security-phase3b/phase3a-regression.mjs'),'utf8');
const anchor=" await run('',db,path.join(repo,'supabase/migrations/20260930014212_security_phase3b_voice_data_authority.sql'));";
assert.equal(adapter.split(anchor).length,2);
adapter=adapter.replace(anchor,anchor+`
 const supplement4=path.join(fixtureDir,'phase4-supplement.sql');
 fs.writeFileSync(supplement4,JSON.parse(fs.readFileSync(path.join(repo,'tests/security-phase4/fixture-supplement.json'),'utf8')).sql);
 await run('',db,supplement4);
 await run('',db,path.join(repo,'supabase/migrations/20260930061631_security_phase4_content_authority.sql'));
 await run('insert into famo_private.quality_gate_config(singleton,enabled)values(true,false)');
`);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'famo-phase4-admission-'));
try{const file=path.join(temp,'adapter.mjs');fs.writeFileSync(file,adapter);const r=spawnSync(process.execPath,[file],{stdio:'inherit',windowsHide:true,env:{...process.env,SECURITY_SOURCE_DIR:repo}});if(r.status)process.exitCode=r.status;}finally{fs.rmSync(temp,{recursive:true,force:true});}
