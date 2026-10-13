import fs from 'node:fs';import assert from 'node:assert/strict';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installCompletePackage} from '../../server/competitions/release-candidate/complete-package.mjs';
import {installManagementSession} from '../../server/security/local-candidate/install-management-session.mjs';
import {installIdentityRoomsPackage} from '../../server/security/release-candidate/identity-rooms-package.mjs';
import {fingerprint} from '../../server/competitions/release-candidate/catalog.mjs';
import {workerPredecessorsSQL} from '../../server/competitions/local-candidate/install-worker.mjs';
import {sha256} from '../../server/competitions/release-candidate/package.mjs';
let manifest;const f=await fullAuthFixture({a11FullComposition:true,installCompetition:async db=>{
 await installCompletePackage(db);await installManagementSession(db);await installIdentityRoomsPackage(db);
 const c=await db.pool.connect();try{await c.query('begin;set local role postgres;set local search_path=public');const before=await fingerprint(c),prior=(await c.query(workerPredecessorsSQL)).rows;
 const file='20261013155447_competition_member_connections.sql',bytes=fs.readFileSync('server/security/release-candidate/'+file);await c.query(bytes.toString());
 const next=(await c.query(workerPredecessorsSQL)).rows;const guard='famo_private.quality_can_read_profile(uuid)';
 const expected=prior.map(n=>n.identity===guard?{...n,acl:n.acl.slice(0,-1)+',famo_identity_name_writer=X/postgres}'}:n);
 assert.deepEqual(next.filter(n=>n.schema!=='famo_member_api'),expected);
 manifest={localOnly:true,sourceCheckpoint:'48b7ee2',file,sha256:sha256(bytes),before,after:await fingerprint(c),existingFunctionBodiesPreserved:prior.length,existingACLChanges:1,entrypoints:['famo_member_api.request(uuid,uuid,timestamptz,uuid,text,jsonb)','famo_member_api.cleanup(text,uuid)'],newClientGrants:0,nameWriter:'NOLOGIN, no BYPASSRLS, SELECT(id), UPDATE(name), own-row SELECT and restrictive UPDATE policies; existing guards remain enabled; guarded profile view SELECT(id,staff_role,isadmin) and quality_can_read_profile EXECUTE only'};
 await c.query('commit');fs.writeFileSync('server/security/release-candidate/member-connections-manifest.json',JSON.stringify(manifest,null,2)+'\n');
 }finally{await c.query('rollback');c.release();}
}});try{console.log(JSON.stringify(manifest));}finally{await f.stop();}
