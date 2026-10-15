import fs from 'node:fs';import assert from 'node:assert/strict';import {localPostgres} from './local-postgres.mjs';
const db=await localPostgres(process.cwd()),proof=[];const c=await db.pool.connect();
const source=fs.readFileSync('supabase/migrations/20261014200037_competition_shared_profile_identity.sql','utf8'),at=source.indexOf('create or replace function famo_identity.read_identities('),baseline=source.slice(at,source.indexOf('end $f$;',at)+8);
const migration=fs.readFileSync('supabase/migrations/20261015194106_competition_identity_projection_once.sql','utf8'),candidate=fs.readFileSync('server/security/rest-candidate/identity-projection-candidate.sql','utf8').split('\n').slice(1).join('\n');
const apply=async sql=>{try{await c.query('begin;set local role postgres');await c.query(sql);await c.query('commit');}catch(e){await c.query('rollback');throw e;}};
try{
 await c.query('create role postgres superuser;create role famo_identity_host;create schema famo_identity authorization postgres');await apply(baseline+"revoke all on function famo_identity.read_identities(uuid,uuid,text) from public;grant execute on function famo_identity.read_identities(uuid,uuid,text) to famo_identity_host;");
 const info=async()=>(await c.query("select md5(pg_get_functiondef(oid)) hash,proacl::text acl,proowner::regrole::text owner,proconfig from pg_proc where oid='famo_identity.read_identities(uuid,uuid,text)'::regprocedure")).rows[0];
 const before=await info();assert.equal(before.hash,'41b6bb1a9a858c2dd421cf305d5b3b41');assert(migration.includes(candidate.trim()));await apply(migration);const after=await info();assert.notEqual(after.hash,before.hash);assert.deepEqual({...after,hash:null},{...before,hash:null});proof.push('exact predecessor accepted; candidate body and authority preserved');
 await assert.rejects(apply(migration),/predecessor_drift/);assert.deepEqual(await info(),after);proof.push('repeat or body drift fails closed atomically');
 await apply(baseline+'grant execute on function famo_identity.read_identities(uuid,uuid,text) to public;');const drift=await info();await assert.rejects(apply(migration),/predecessor_drift/);assert.deepEqual(await info(),drift);proof.push('ACL drift fails closed without changing the function');
 fs.writeFileSync('docs/competitions/evidence/identity-timing-2026-10-15/migration-tests.json',JSON.stringify({localOnly:true,passed:proof.length,checks:proof,before,after},null,2));console.log(proof);
}finally{c.release();await db.stop();}
