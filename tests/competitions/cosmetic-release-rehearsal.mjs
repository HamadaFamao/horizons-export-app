import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';
const port=Number(process.argv[2]);assert(port>1024);const {Pool}=createRequire(new URL('../../server/competitions/package.json',import.meta.url))('pg');const pool=new Pool({host:'127.0.0.1',port,user:'competition_test',database:'postgres',password:''});const c=await pool.connect();
const unwrap=p=>fs.readFileSync(p,'utf8').replace(/^begin;\r?\n/m,'').replace(/commit;\s*$/,'');
const targets=['public.competition_trial_stop(jsonb)','public.competition_trial_admin(text,jsonb)','famo_identity.require_viewer()','famo_identity.can_disclose(uuid)','famo_identity.profile_photo_visible(uuid)','public.room_admission_access(uuid)'];
const snapshot=()=>c.query('select oid::regprocedure::text name,md5(pg_get_functiondef(oid)) hash,proacl::text acl from pg_proc where oid=any($1::regprocedure[]) order by oid',[targets]);
try{
 const before=(await snapshot()).rows;
 await c.query('begin');
 await c.query("select cron.unschedule('cosmetic-watch-prune-v1');drop policy cosmetic_private_join on realtime.messages;alter publication supabase_realtime drop table public.cosmetic_invalidations");
 await c.query('drop function famo_private.invalidate_cosmetic_watchers() cascade;drop function public.cosmetic_appearance_watch(text,uuid,uuid[]);drop function famo_private.prune_cosmetic_watchers(integer);drop function public.cosmetic_session_viewer() cascade;drop table public.cosmetic_invalidations;drop table famo_private.cosmetic_watchers');
 await c.query('set local role postgres');
 await c.query(unwrap('supabase/migrations/20261015065953_cosmetic_realtime_release.sql'));
 assert.deepEqual((await snapshot()).rows,before);
 await c.query(unwrap('supabase/migrations/20261015071906_competition_cosmetic_reward_bridge.sql'));
 const after=(await snapshot()).rows;for(const row of after){const original=before.find(x=>x.name===row.name);assert.equal(row.acl,original.acl);if(!row.name.startsWith('competition_trial_'))assert.equal(row.hash,original.hash);else assert.notEqual(row.hash,original.hash);}
 await c.query('reset role');await c.query(unwrap('supabase/migrations/20261015070149_cosmetic_realtime_activation.sql'));
 assert.equal((await c.query("select count(*)::int n from cron.job where jobname='cosmetic-watch-prune-v1' and active")).rows[0].n,1);
 await c.query('savepoint drift');await assert.rejects(c.query(unwrap('supabase/migrations/20261015071906_competition_cosmetic_reward_bridge.sql')),e=>e.message==='cosmetic_reward_predecessor_drift');await c.query('rollback to drift');
 const result={localOnly:true,rehearsed:true,transactionRolledBack:true,authorityFunctionsAndACLsPreserved:true,bridgeChangesOnlyTwoExpectedBodies:true,bridgeReplayRefused:true};
 await c.query('rollback');assert.deepEqual((await snapshot()).rows,before);
 fs.writeFileSync('docs/competitions/evidence/cosmetic-release-2026-10-15/migration-rehearsal.json',JSON.stringify(result,null,2));console.log('PASS exact final migrations rehearse atomically; only guarded bridge bodies change; rollback restores authority');
}finally{await c.query('rollback').catch(()=>{});c.release();await pool.end();}
