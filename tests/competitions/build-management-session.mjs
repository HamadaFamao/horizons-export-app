import fs from 'node:fs';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installCompletePackage} from '../../server/competitions/release-candidate/complete-package.mjs';
import {fingerprint} from '../../server/competitions/release-candidate/catalog.mjs';
const root='server/security/local-candidate/',file='20261013150252_management_view_session_local_candidate.sql';let f;
try{f=await fullAuthFixture({a11FullComposition:true,installCompetition:async db=>{
 await installCompletePackage(db);const c=await db.pool.connect();try{
  await c.query('begin;set local role postgres;set local search_path=public');const before=await fingerprint(c);
  assert.equal(before,JSON.parse(fs.readFileSync('server/competitions/release-candidate/complete-manifest.json')).after);
  const sql=fs.readFileSync(root+file,'utf8');await c.query(sql);const after=await fingerprint(c);await c.query('commit');
  const manifest={localOnly:true,sourceCheckpoint:'803396866ef6116ba0df135e653ec6c26c801a93',before,after,
   file,sha256:createHash('sha256').update(sql).digest('hex'),views:["v_users_admin","v_staff_users","v_agencies_with_members_count"],
   helper:'famo_private.management_session_active()',prerequisite:'Exact complete package, before restricted credential activation. LOCAL synthetic database only.',
   scope:'Three read views only. Existing capabilities, projections, Auth mutations, Gift and VIP function bodies unchanged.'};
  fs.writeFileSync(root+'management-session-manifest.json',JSON.stringify(manifest,null,2)+'\n');console.log(JSON.stringify(manifest));
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}});}finally{await f?.stop();}
