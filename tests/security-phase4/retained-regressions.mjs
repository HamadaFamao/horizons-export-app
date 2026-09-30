// Replay the accepted Phase 3B tests AFTER Phase 4; only the two reviewed
// message/profile view and message SELECT policy differences are exempted from
// Phase 3B's old metadata expectation. Phase 4 verifies those exact deltas itself.
import fs from'node:fs';import path from'node:path';import os from'node:os';import{spawnSync}from'node:child_process';import{fileURLToPath}from'node:url';import assert from'node:assert/strict';
const repo=process.env.SECURITY_SOURCE_DIR||path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
let source=fs.readFileSync(path.join(repo,'tests/security-phase3b/database.mjs'),'utf8');
const anchor=" let seed='begin;set local session_replication_role=replica;';";assert.equal(source.split(anchor).length,2);
source=source.replace(anchor,` await run(JSON.parse(fs.readFileSync(path.join(repo,'tests/security-phase4/fixture-supplement.json'))).sql);
 await run(fs.readFileSync(path.join(repo,'supabase/migrations/20260930061631_security_phase4_content_authority.sql'),'utf8'));
 await run('insert into famo_private.quality_gate_config(singleton,enabled)values(true,false)');
`+anchor);
source=source.replaceAll('!tables.includes(x[field])',"![...tables,'v_user_profile_with_wallet','v_live_room_messages','live_room_messages'].includes(x[field])");
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'famo-phase4-retained-'));
try{const file=path.join(temp,'run.mjs');fs.writeFileSync(file,source);const r=spawnSync(process.execPath,[file],{stdio:'inherit',windowsHide:true,env:{...process.env,SECURITY_SOURCE_DIR:repo,SECURITY_TEST_DIR:path.join(repo,'tests/security-phase3b')}});if(r.status)process.exitCode=r.status;}finally{fs.rmSync(temp,{recursive:true,force:true});}
