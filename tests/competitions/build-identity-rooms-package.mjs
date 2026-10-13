// Compile accepted local SQL once for review. Installation never rewrites function bodies.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installCompletePackage} from '../../server/competitions/release-candidate/complete-package.mjs';
import {installManagementSession} from '../../server/security/local-candidate/install-management-session.mjs';
import {installIdentitySource} from '../../server/security/local-candidate/install-identity.mjs';
import {installPrivateStorage} from '../../server/security/local-candidate/install-private-storage.mjs';
import {installPrivateQuality} from '../../server/security/local-candidate/install-private-quality.mjs';
import {installQualityWizard} from '../../server/security/local-candidate/install-quality-wizard.mjs';
import {installApprovedRoomEvents} from '../../server/security/local-candidate/install-approved-room-events.mjs';
import {workerPredecessorsSQL} from '../../server/competitions/local-candidate/install-worker.mjs';
import {fingerprint,assertSQL,localGuard} from '../../server/competitions/release-candidate/catalog.mjs';
import {sha256} from '../../server/competitions/release-candidate/package.mjs';
const dir='server/security/release-candidate',candidate='server/security/local-candidate/',sources=[],steps=[],units=[];
const file='20261013152847_competition_identity_rooms_local_package.sql';
const read=p=>{const bytes=fs.readFileSync(p);sources.push({file:p,sha256:sha256(bytes)});return bytes.toString('utf8');};
let manifest;
const f=await fullAuthFixture({a11FullComposition:true,installCompetition:async db=>{
 await installCompletePackage(db);await installManagementSession(db);
 const c=await db.pool.connect();try{
  await c.query('set search_path=public');const before=await fingerprint(c),prior=(await c.query(workerPredecessorsSQL)).rows;
  assert.equal(before,JSON.parse(read(candidate+'management-session-manifest.json')).after);
  const add=async(name,source,install)=>{
   const start=await fingerprint(c);let sql=read(candidate+source);
   if(install)await install(db);else {await c.query('begin;set local role postgres');await c.query(sql);await c.query('commit');}
   if(name==='room_events'){
    const ids=[...read('src/lib/roomEmojis.js').matchAll(/id: "([^"]+)"/g)].map(m=>m[1]);
    assert.ok(ids.length>30&&new Set(ids).size===ids.length);for(const id of ids)assert.match(id,/^[a-zA-Z0-9_-]+$/);
    sql+='\n-- Frozen approved reference IDs; no user or fixture records.\ninsert into famo_room_stream.emoji_catalog(id) values '+ids.map(id=>"('"+id+"')").join(',')+';\n';
    manifest={emojiIds:ids};
   }
   const end=await fingerprint(c);steps.push({name,before:start,after:end,source});
   units.push('-- '+name+'\n'+assertSQL(start,'identity_rooms_'+name+'_predecessor')+'\n'+sql+'\n'+assertSQL(end,'identity_rooms_'+name+'_postcondition'));
  };
  await add('identity','20261012210612_competition_identity_local_candidate.sql',installIdentitySource);
  await add('private_storage_reference','20261012213031_competition_private_storage_local_candidate.sql',installPrivateStorage);
  await add('private_quality','20261012221205_private_avatar_profile_quality_local_candidate.sql',installPrivateQuality);
  await add('wizard_owner_read','20261012223658_private_quality_wizard_owner_read_local_candidate.sql',installQualityWizard);
  // Standalone activity installer expects pre-acceptance Gift bodies. This composition
  // requires the exact current stack and preserves ALL existing Gift function bodies.
  await add('gift_activity','20261013013924_approved_gift_activity_local_candidate.sql');
  await add('room_events','20261013022647_approved_room_events_local_candidate.sql',installApprovedRoomEvents);
  const after=await fingerprint(c),next=(await c.query(workerPredecessorsSQL)).rows;
  const changed=prior.filter(p=>JSON.stringify(p)!==JSON.stringify(next.find(n=>n.identity===p.identity)));
  assert.deepEqual(changed.map(p=>p.identity),['famo_private.quality_complete(uuid)']);
  const quality=next.find(n=>n.identity===changed[0].identity);assert.equal(quality.acl,changed[0].acl);assert.equal(quality.owner,changed[0].owner);
  const sql=localGuard+'\n'+assertSQL(before,'identity_rooms_predecessor')+'\n'+units.join('\n')+'\n'+assertSQL(after,'identity_rooms_postcondition')+'\n';
  fs.writeFileSync(dir+'/'+file,sql);
  manifest={...manifest,localOnly:true,sourceCheckpoint:'49978b71da8cf63e390140ec1d5ebfd0ac7b3ba4',before,after,file,sha256:sha256(fs.readFileSync(dir+'/'+file)),sources,steps,
   prerequisite:'Exact accepted complete Competition/Admin package plus management-session addon, before runtime login activation. Disposable local A11/Auth database only.',
   existingFunctionsPreserved:prior.length-1,changedExistingFunctions:changed.map(p=>p.identity),giftContract:'gift_acceptance_v1: unchanged bodies, ACLs and owners',
   excluded:['Provider-owned Storage database and private bucket policy','Realtime provider schema, publication and tenant configuration','Runtime login provisioning and credentials','Production migration or real data import']};
  fs.writeFileSync(dir+'/identity-rooms-manifest.json',JSON.stringify(manifest,null,2)+'\n');
 }finally{await c.query('rollback');c.release();}
}});
try{console.log(JSON.stringify({before:manifest.before,after:manifest.after,file,sha256:manifest.sha256,preserved:manifest.existingFunctionsPreserved,steps:steps.map(s=>s.name)}));}finally{await f.stop();}
