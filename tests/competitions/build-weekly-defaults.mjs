import fs from 'node:fs';import assert from 'node:assert/strict';
import {fullAuthFixture} from './full-auth-fixture.mjs';import {installMemberStack} from './member-connections.fixture.mjs';
import {fingerprint} from '../../server/competitions/release-candidate/catalog.mjs';import {workerPredecessorsSQL} from '../../server/competitions/local-candidate/install-worker.mjs';import {sha256} from '../../server/competitions/release-candidate/package.mjs';
let manifest;const f=await fullAuthFixture({a11FullComposition:true,initialCycleDate:'2030-01-07',installCompetition:async db=>{
 await installMemberStack(db);const c=await db.pool.connect();try{
 await c.query('begin;set local role postgres;set local search_path=public');const before=await fingerprint(c),prior=(await c.query(workerPredecessorsSQL)).rows;
 const file='20261013165406_competition_weekly_defaults.sql',bytes=fs.readFileSync('server/competitions/release-candidate/'+file);await c.query(bytes.toString());
 const next=(await c.query(workerPredecessorsSQL)).rows;
 assert.deepEqual(next.filter(r=>['public','famo_private'].includes(r.schema)),prior.filter(r=>['public','famo_private'].includes(r.schema)));
 manifest={localOnly:true,file,sha256:sha256(bytes),before,after:await fingerprint(c),clientGrants:0,launchDefault:false,catalogFamilyAdded:'accessory',cosmeticGrantsEnabled:false,calendar:'Europe/Oslo Monday 00:00 to next Monday 00:00'};await c.query('commit');fs.writeFileSync('server/competitions/release-candidate/weekly-defaults-manifest.json',JSON.stringify(manifest,null,2)+'\n');
 }finally{await c.query('rollback');c.release();}
}});try{console.log(JSON.stringify(manifest));}finally{await f.stop();}
