import assert from 'node:assert/strict';import fs from 'node:fs';import {sha256} from '../../server/competitions/release-candidate/package.mjs';
const dir='server/security/release-candidate',manifest=JSON.parse(fs.readFileSync(dir+'/identity-rooms-manifest.json')),plan=JSON.parse(fs.readFileSync(dir+'/composition-plan.json'));
const checks=[];const check=(name,fn)=>{fn();checks.push({name,passed:true});console.log('PASS '+name);};
check('application order and all pinned application/provider reference files are exact',()=>{
 assert.deepEqual(plan.applicationOrder.slice(0,3),['installCompletePackage(db)','installManagementSession(db)','installIdentityRoomsPackage(db)']);
 for(const ref of [...plan.applicationFiles,...plan.providerReferences,...manifest.sources])assert.equal(sha256(fs.readFileSync(ref.file)),ref.sha256,ref.file);
});
check('compiled package contains all six accepted SQL sources without body rewriting',()=>{
 const sql=fs.readFileSync(dir+'/'+manifest.file,'utf8');assert.equal(sha256(Buffer.from(sql)),manifest.sha256);assert.equal(manifest.steps.length,6);
 for(const step of manifest.steps)assert.ok(sql.includes(fs.readFileSync('server/security/local-candidate/'+step.source,'utf8')),step.name);
 assert.equal(manifest.changedExistingFunctions.length,1);assert.equal(manifest.changedExistingFunctions[0],'famo_private.quality_complete(uuid)');
 assert.equal(/create (?:or replace )?function (?:public\.)?send_gift_request\(/i.test(sql),false);
 assert.equal(/alter table realtime\./i.test(sql),false);assert.equal(/create publication/i.test(sql),false);
});
check('package is local-only, remains outside deployment migrations, and separates runtime/provider gates',()=>{
 assert.equal(plan.localOnly,true);assert.equal(plan.productionReady,false);assert.equal(fs.existsSync('supabase/migrations/'+manifest.file),false);
 assert.ok(plan.storage.requiresEmptyBucketsAndObjects);assert.equal(plan.storage.importExistingMedia,false);assert.equal(plan.storage.clientPolicies,0);
 assert.ok(plan.runtime.identityAndCleanup.includes('competition_test'));
});
fs.writeFileSync('docs/competitions/evidence/identity-rooms-package-2026-10-13/source-validation.json',JSON.stringify({localOnly:true,passed:checks.length,checks,sha256:manifest.sha256},null,2)+'\n');
