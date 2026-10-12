import fs from 'node:fs';
import assert from 'node:assert/strict';
import {functionSnapshotSQL,existingAuthoritySQL} from '../../competitions/local-candidate/install-gift-acceptance.mjs';
const identitySnapshot="select oid,proname,prosrc,pg_get_functiondef(oid) definition,proacl::text acl,proconfig,prosecdef,pg_get_userbyid(proowner) owner from pg_proc where pronamespace='famo_identity'::regnamespace order by oid";
export async function installPrivateQuality(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query("begin;set local lock_timeout='3s';set local statement_timeout='10s';set local role postgres");
  const before=(await c.query(functionSnapshotSQL)).rows,authority=(await c.query(existingAuthoritySQL)).rows;
  const expected=JSON.parse(fs.readFileSync('tests/security-phase4/readers-predecessors.json','utf8')).snapshot.find(f=>f.name==='famo_private.quality_complete(uuid)');
  const prior=before.find(f=>f.schema==='famo_private'&&f.name==='quality_complete');
  assert.equal(prior.definition,expected.definition,'Quality predecessor drift');assert.equal(prior.acl,expected.acl);
  assert.equal(prior.owner,'postgres');assert.equal(prior.security_definer,true);assert.deepEqual(prior.config,['search_path=""']);
  const oldIdentity=(await c.query(identitySnapshot)).rows,oldHead=oldIdentity.find(f=>f.proname==='my_avatar');
  const storageSQL=fs.readFileSync(new URL('./20261012213031_competition_private_storage_local_candidate.sql',import.meta.url),'utf8');
  const body=storageSQL.match(/create function famo_identity\.my_avatar\(\)[\s\S]*?as \$f\$([\s\S]*?)\$f\$;/)[1];
  assert.equal(oldHead.prosrc,body,'Avatar status predecessor drift');
  assert.equal(oldHead.acl,'{postgres=X/postgres,famo_identity_host=X/postgres}');
  assert.equal(oldHead.owner,'postgres');assert.deepEqual(oldHead.proconfig,['search_path=""']);assert.equal(oldHead.prosecdef,true);
  await c.query(fs.readFileSync(new URL('./20261012221205_private_avatar_profile_quality_local_candidate.sql',import.meta.url),'utf8'));
  const after=(await c.query(functionSnapshotSQL)).rows,afterIdentity=(await c.query(identitySnapshot)).rows;
  const unchanged=rows=>rows.filter(f=>!(f.schema==='famo_private'&&f.name==='quality_complete')).sort((a,b)=>(a.schema+a.name+a.arguments).localeCompare(b.schema+b.name+b.arguments));
  assert.deepEqual(unchanged(after),unchanged(before));assert.deepEqual((await c.query(existingAuthoritySQL)).rows,authority);
  const updated=after.find(f=>f.schema==='famo_private'&&f.name==='quality_complete');
  for(const key of ['arguments','acl','owner','security_definer','config'])assert.deepEqual(updated[key],prior[key]);
  for(const old of oldIdentity){
   const now=afterIdentity.find(f=>f.oid===old.oid);
   if(old.proname!=='my_avatar')assert.deepEqual(now,old);
   else for(const key of ['oid','acl','owner','prosecdef','proconfig'])assert.deepEqual(now[key],old[key]);
  }
  const helper=afterIdentity.find(f=>f.proname==='has_current_private_avatar');
  assert.equal(helper.owner,'postgres');assert.deepEqual(helper.proconfig,['search_path=""']);
  assert.equal(helper.acl,'{postgres=X/postgres}');
  await c.query('commit');
  return {changedExistingFunctions:['famo_private.quality_complete(uuid)','famo_identity.my_avatar()'],
   unchangedPublicPrivateFunctions:unchanged(before).length,unchangedIdentityFunctions:oldIdentity.length-1,
   aclUnchanged:true,policiesAndTriggersUnchanged:true};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
