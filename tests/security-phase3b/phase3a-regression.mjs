// Reuse the accepted Phase 3A matrix against the installed local Phase 3B candidate.
// Preserve old tests in source. Only exact expected ACL, RLS and PK admission-call deltas are accounted for.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';import {spawnSync} from 'node:child_process';import assert from 'node:assert/strict';
const repo=process.env.SECURITY_SOURCE_DIR||path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
let source=fs.readFileSync(path.join(repo,'tests/security-phase3a-complete/database.mjs'),'utf8');
const anchor=" await run('',db,migrationPath);";assert.equal(source.split(anchor).length,2);
source=source.replace(anchor,anchor+`
 const supplement=path.join(fixtureDir,'phase3b-supplement.sql');
 fs.writeFileSync(supplement,JSON.parse(fs.readFileSync(path.join(repo,'tests/security-phase3b/fixture-supplement.json'),'utf8')).sql);
 await run('',db,supplement);
 await run('',db,path.join(repo,'supabase/migrations/20260930014212_security_phase3b_voice_data_authority.sql'));
`);
// Accept only the four exact admission-call replacements and four execute ACL reductions.
source=`function expectedPhase3B(f){
 const n=f.name.replace(/^public\\./,'');let definition=f.definition,acl=f.acl;
 if(/^(create_and_start_live_room_pk|start_live_room_pk_session|cancel_live_room_pk_session|finish_live_room_pk_session)\\(/.test(n))definition=definition.replace('public.room_voice_access(','public.room_admission_access(');
 if((n.startsWith('decide_live_room_mic_request(')&&n.includes('boolean'))||n.startsWith('force_remove_from_mic(')||(n.startsWith('leave_live_room_mic(')&&!n.includes(','))||n.startsWith('get_my_live_room_mic_counter(')){
  const denied=n.startsWith('get_my_')?['','anon']:['','anon','authenticated'];acl='{'+acl.slice(1,-1).split(',').filter(x=>!denied.includes(x.split('=')[0])).join(',')+'}';
 }
 return {...f,definition,acl};
}\n`+source;
source=source.replace("assert.deepEqual((await json(extra.snapshotSQL)).functions.find(x=>x.name===f.name),f)","assert.deepEqual((await json(extra.snapshotSQL)).functions.find(x=>x.name===f.name),expectedPhase3B(f))");
source=source.replace("assert.deepEqual(after.functions.find(x=>x.name===f.name),f)","assert.deepEqual(after.functions.find(x=>x.name===f.name),expectedPhase3B(f))");
// The Phase 3B runner checks these three relations and every exact new policy separately.
source=source.replace("['live_room_mic_sessions','live_room_pk_sessions','live_room_pk_participants','v_users_admin'","['v_users_admin'");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'famo-phase3b-admission-'));
try{const file=path.join(dir,'run.mjs');fs.writeFileSync(file,source);const r=spawnSync(process.execPath,[file],{stdio:'inherit',windowsHide:true,env:{...process.env,SECURITY_SOURCE_DIR:repo,SECURITY_TEST_DIR:path.join(repo,'tests/security-phase3a-complete')}});if(r.status!==0)process.exitCode=r.status||1;}finally{fs.rmSync(dir,{recursive:true,force:true});}
