import assert from 'node:assert/strict';
import fs from 'node:fs';
import {localPostgres} from './local-postgres.mjs';
const sql=fs.readFileSync('server/security/hosted-candidate/20261014014638_competition_identity_schema_usage_boundary.sql','utf8');
let db,failed;const checks=[],check=async(name,fn)=>{console.log('CHECK '+name);await fn();checks.push({name,passed:true});console.log('PASS '+name);};
try{
 db=await localPostgres(process.cwd());
 await db.pool.query("create role postgres nologin nosuperuser;create role supabase_admin nologin nosuperuser;create role authenticated nologin;create role anon nologin;create role service_role nologin;alter database postgres owner to postgres;create schema net authorization supabase_admin;grant usage on schema net to public");
 const c=await db.pool.connect(),acl=async()=>(await c.query("select nspname,nspacl::text from pg_namespace where nspname in('public','net') order by 1")).rows;
 try{
  await check('non-superuser installer cannot bypass provider-owned net and fails before any ACL mutation',async()=>{
   const before=await acl();await c.query('begin;set local role postgres');await assert.rejects(()=>c.query(sql),/identity_schema_owner_required:net/);await c.query('rollback');assert.deepEqual(await acl(),before);
  });
  await check('grant option alone does not impersonate the owner or allow revoking the owner ACL',async()=>{
   await c.query('grant usage on schema net to postgres with grant option');const before=await acl();
   await c.query('begin;set local role postgres');await assert.rejects(()=>c.query(sql),/identity_schema_owner_required:net/);await c.query('rollback');assert.deepEqual(await acl(),before);
  });
  await check('authorized schema owner preserves every pre-existing role effective access',async()=>{
   // Disposable-fixture authority only. Production ownership MUST NOT be changed to get past the check.
   await c.query('alter schema net owner to postgres');
   const before=(await c.query("select rolname,has_schema_privilege(rolname,'public','USAGE') p,has_schema_privilege(rolname,'net','USAGE') n from pg_roles order by 1")).rows;
   await c.query('begin;set local role postgres');await c.query(sql);await c.query('commit');
   const after=(await c.query("select rolname,has_schema_privilege(rolname,'public','USAGE') p,has_schema_privilege(rolname,'net','USAGE') n from pg_roles order by 1")).rows;assert.deepEqual(after,before);
  });
  await check('new isolated runtime roles receive no inherited application or network schema usage',async()=>{
   for(const role of ['famo_identity_login','famo_media_cleanup_login','famo_media_worker']){
    await c.query('create role '+role+' nologin noinherit nobypassrls');
    assert.deepEqual((await c.query("select has_schema_privilege($1,'public','USAGE') p,has_schema_privilege($1,'net','USAGE') n",[role])).rows[0],{p:false,n:false});
   }
   await assert.rejects(()=>c.query(sql),/must_precede_runtime_roles/);
  });
 }finally{await c.query('rollback');c.release();}
}catch(e){failed=e;console.error(e.stack);}finally{if(db)await db.stop();const out='docs/competitions/evidence/native-media-auth-2026-10-14';fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/schema-boundary-results.json',JSON.stringify({localOnly:true,productionMutation:false,passed:checks.length,failed:failed?1:0,error:failed?.message,checks},null,2)+'\n');}
if(failed)process.exitCode=1;
