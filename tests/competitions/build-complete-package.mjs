// Build reviewable full SQL from the accepted local installers; installer-time rewriting is forbidden.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installA11AdvisorFixes} from '../../server/security/local-candidate/install-a11-advisor.mjs';
import {installViewDisclosureFixes} from '../../server/security/local-candidate/install-view-disclosure.mjs';
import {installGiftAcceptance} from '../../server/competitions/local-candidate/install-gift-acceptance.mjs';
import {installCompetitionRewards} from '../../server/competitions/local-candidate/install-rewards.mjs';
import {installCompetitionOperations} from '../../server/competitions/local-candidate/install-operations.mjs';
import {installCompetitionWorker,workerPredecessorsSQL} from '../../server/competitions/local-candidate/install-worker.mjs';
import {installReleasePackage,sha256} from '../../server/competitions/release-candidate/package.mjs';
import {fingerprint,assertSQL,localGuard} from '../../server/competitions/release-candidate/catalog.mjs';
import {verifyAdminBoundary} from '../../server/competitions/release-candidate/admin-boundary.mjs';
const dir='server/competitions/release-candidate',units=[],sourceFiles=[];
const read=p=>{sourceFiles.push({file:p,sha256:sha256(fs.readFileSync(p))});return fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'');};
let manifest;
const f=await fullAuthFixture({a11FullComposition:true,installCompetition:async db=>{
 const c=await db.pool.connect();
 try{
  await c.query('set search_path=public');const before=await fingerprint(c);
  const add=async(name,file,install,{fixtureOwner=false}={})=>{
   const start=await fingerprint(c),functions=(await c.query(workerPredecessorsSQL)).rows;
   let sql=read(file);
   if(fixtureOwner){
    assert.equal((sql.match(/^begin;\r?$/gm)||[]).length,1);assert.equal((sql.match(/^commit;\r?$/gm)||[]).length,1);
    sql=sql.replace(/^begin;\r?$/m,'-- Transaction is owned by the complete package installer.').replace(/^commit;\r?$/m,'-- End foundation; outer transaction remains open.');
   }
   if(install)await install(db);else {
    await c.query('begin;set local role '+(fixtureOwner?'competition_test':'postgres'));await c.query(sql);await c.query('commit');
   }
   const end=await fingerprint(c),after=(await c.query(workerPredecessorsSQL)).rows;
   // Only existing body replacements need appending. New functions are already present in static SQL.
   const replaced=after.filter(n=>functions.some(o=>o.identity===n.identity&&o.definition!==n.definition));
   const fullReplacements=replaced.filter(r=>!sql.includes('function '+r.identity.split('(')[0]+'(')&&!sql.includes('FUNCTION '+r.identity.split('(')[0]+'('));
   units.push({name,start,end,changed:replaced.map(r=>r.identity),sql:'\n-- '+name+'\n'+assertSQL(start,name+'_predecessor')+'\nset local role '+(fixtureOwner?'competition_test':'postgres')+';\n'+sql+'\n'+fullReplacements.map(x=>x.definition+';').join('\n')+'\nset local role postgres;\n'+assertSQL(end,name+'_postcondition')});
  };
  await add('foundation','supabase/migrations/20261006144617_competition_foundation_local.sql',null,{fixtureOwner:true});
  await add('staff','server/competitions/local-candidate/staff-authority.sql');
  await add('a11_advisor','server/security/local-candidate/20261013000939_a11_quality_advisor_local_candidate.sql',installA11AdvisorFixes);
  await add('view_disclosure','server/security/local-candidate/20261013005947_view_disclosure_local_candidate.sql',installViewDisclosureFixes);
  await add('gift_acceptance','server/competitions/local-candidate/gift-acceptance-v1.sql',installGiftAcceptance);
  await add('rewards','server/competitions/local-candidate/20261013044135_competition_reward_execution_local_candidate.sql',installCompetitionRewards);
  await add('operations','server/competitions/local-candidate/20261013071726_competition_admin_operations_local_candidate.sql',installCompetitionOperations);
  await add('session_worker','server/competitions/local-candidate/20261013125705_competition_session_worker_local_candidate.sql',installCompetitionWorker);
  const gateway=JSON.parse(read(dir+'/manifest.json'));
  assert.equal(await fingerprint(c),gateway.before,'accepted_gateway_predecessor');
  await installReleasePackage(db);
  for(const m of gateway.migrations){const sql=read(dir+'/'+m.file);assert.equal(sha256(fs.readFileSync(dir+'/'+m.file)),m.sha256);units.push({name:m.file,sql});}
  const mid=await fingerprint(c);
  const stackFile='20261013142442_competition_complete_local_stack.sql';
  const stack=localGuard+'\n'+assertSQL(before,'complete_stack_predecessor')+'\n'+units.map(u=>u.sql).join('\n')+'\n'+assertSQL(mid,'complete_stack_postcondition')+'\n';
  fs.writeFileSync(dir+'/'+stackFile,stack);
  const adminFile='20261013142440_competition_admin_connection.sql';const admin=read(dir+'/'+adminFile);
  await c.query('begin;set local role postgres');await c.query(admin);await verifyAdminBoundary(c);const after=await fingerprint(c);await c.query('commit');
  for(const file of ['tests/competitions/a11-archive/source.json','server/competitions/local-candidate/install-gift-acceptance.mjs','server/competitions/local-candidate/install-operations.mjs','server/competitions/local-candidate/install-independent-worker.mjs'])read(file);
  manifest={localOnly:true,sourceCheckpoint:'56124b71a133bb0e4823902a89c6890a0feec156',before,mid,after,
   prerequisite:'Archived A11 metadata and pinned GoTrue local Auth schema only. No real rows. Exact synthetic ownership mapping required. Not an empty-database or Production migration.',
   order:'Use this manifest order, never filename glob order. Both files run in one transaction.',
   sources:sourceFiles,steps:units.map(({sql,...u})=>u),
   migrations:[stackFile,adminFile].map(file=>({file,sha256:sha256(fs.readFileSync(dir+'/'+file))}))};
  fs.writeFileSync(dir+'/complete-manifest.json',JSON.stringify(manifest,null,2)+'\n');
 }finally{await c.query('rollback');c.release();}
}});
try{console.log(JSON.stringify({built:manifest.migrations,steps:manifest.steps.map(s=>s.name),before:manifest.before,after:manifest.after}));}finally{await f.stop();}
