// Generates REVIEWABLE LOCAL SQL from the exact previously accepted local predecessor.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {rewardFixture} from './reward-execution.fixture.mjs';
import {installCompetitionOperations} from '../../server/competitions/local-candidate/install-operations.mjs';
import {installCompetitionWorker,workerPredecessorsSQL} from '../../server/competitions/local-candidate/install-worker.mjs';
import {installIndependentWorker,machineChanges} from '../../server/competitions/local-candidate/install-independent-worker.mjs';
import {boundarySQL,verifyBoundary} from '../../server/competitions/release-candidate/boundary.mjs';
import {fingerprint,assertSQL,localGuard} from '../../server/competitions/release-candidate/catalog.mjs';
import {sha256} from '../../server/competitions/release-candidate/package.mjs';
const dir='server/competitions/release-candidate';
const f=await rewardFixture({seedCycle:false});
try{
 await installCompetitionOperations(f.db);await installCompetitionWorker(f.db);
 const c=await f.db.pool.connect();
 let before,mid,after,patches,boundary,baseline;
 try{
  await c.query('set search_path=public');
  before=await fingerprint(c);baseline=(await c.query(workerPredecessorsSQL)).rows;
  await installIndependentWorker(f.db);mid=await fingerprint(c);
  patches=(await c.query(workerPredecessorsSQL)).rows.filter(r=>machineChanges.includes(r.identity)).map(r=>r.definition+';');
  if(patches.length!==4)throw Error('four_patches_required');
  boundary=await boundarySQL(c);
  await c.query('begin;set local role postgres');await c.query(boundary);await verifyBoundary(c);await c.query('commit');
  after=await fingerprint(c);
 }finally{await c.query('rollback');c.release();}
 const prior=fs.readFileSync('server/competitions/local-candidate/20261013132424_competition_independent_worker_local_candidate.sql','utf8');
 const files=[
 ['20261013135555_competition_worker_release_bundle.sql',localGuard+'\n'+assertSQL(before,'worker_predecessor')+'\n'+prior+'\n'+patches.join('\n')+'\n'+assertSQL(mid,'worker_postcondition')],
 ['20261013135557_competition_gateway_boundary.sql',localGuard+'\n'+assertSQL(mid,'boundary_predecessor')+'\n'+boundary+'\n'+assertSQL(after,'boundary_postcondition')]
 ];
 const sources=[
 'tests/competitions/a11-archive/source.json','supabase/migrations/20261006144617_competition_foundation_local.sql',
 'server/competitions/local-candidate/staff-authority.sql','server/security/local-candidate/install-a11-advisor.mjs','server/security/local-candidate/install-view-disclosure.mjs',
 'server/competitions/local-candidate/install-gift-acceptance.mjs','server/competitions/local-candidate/gift-acceptance-v1.sql',
 'server/competitions/local-candidate/20261013044135_competition_reward_execution_local_candidate.sql','server/competitions/local-candidate/install-rewards.mjs',
 'server/competitions/local-candidate/20261013071726_competition_admin_operations_local_candidate.sql','server/competitions/local-candidate/install-operations.mjs',
 'server/competitions/local-candidate/20261013125705_competition_session_worker_local_candidate.sql','server/competitions/local-candidate/install-worker.mjs',
 'server/competitions/local-candidate/20261013132424_competition_independent_worker_local_candidate.sql','server/competitions/local-candidate/install-independent-worker.mjs'
 ].map(file=>({file,sha256:sha256(fs.readFileSync(file))}));
 const manifest={localOnly:true,sourceCheckpoint:'5e4e22ae78db4e40f49340bbb048782c11426955',before,after,
 prerequisite:'Full synthetic A11/Auth plus accepted foundation, Staff, advisor/view, Gift acceptance, rewards, operations and session worker; see ordered source files. NOT an empty-database Production migration.',
 orderedPredecessorSources:sources,
 migrations:files.map(([file,text])=>{fs.writeFileSync(dir+'/'+file,text+'\n');return {file,sha256:sha256(text+'\n')};}),
 existingFunctions:baseline.length,changedDefinitions:machineChanges,additionalBoundary:'public schema USAGE and a disabled private gateway login'};
 fs.writeFileSync(dir+'/manifest.json',JSON.stringify(manifest,null,2)+'\n');
 console.log(JSON.stringify({generated:manifest.migrations,before,after}));
}finally{await f.stop();}
