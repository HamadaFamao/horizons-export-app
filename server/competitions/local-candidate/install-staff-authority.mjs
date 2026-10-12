import fs from 'node:fs';
import assert from 'node:assert/strict';
import { functionSnapshotSQL, existingAuthoritySQL } from './install-gift-acceptance.mjs';
export const COMPETITION_CAPABILITIES = ['can_view_competitions','can_manage_competitions','can_publish_competitions','can_review_competition_results'];
export async function installStaffAuthority(db) {
  assert.equal(db.pool.options.host,'127.0.0.1');
  assert.equal(db.pool.options.user,'competition_test');
  const expected=JSON.parse(fs.readFileSync(new URL('../../../tests/competitions/staff-authority-predecessors.json',import.meta.url),'utf8'));
  const c=await db.pool.connect();
  try {
    await c.query('begin;set local role postgres');
    const before=(await c.query(staffSnapshotSQL)).rows[0].value;
    assert.deepEqual(before,expected,'competition_staff_predecessor_mismatch');
    const functions=(await c.query(functionSnapshotSQL)).rows;
    const authority=(await c.query(existingAuthoritySQL)).rows[0].value;
    await c.query(fs.readFileSync(new URL('./staff-authority.sql',import.meta.url),'utf8').replace(/\r\n/g,'\n'));
    const after=(await c.query(staffSnapshotSQL)).rows[0].value;
    assert.deepEqual(after.functions,before.functions);
    for(const prior of before.relations){
      const current=after.relations.find(r=>r.name===prior.name);
      assert.deepEqual({...current,columns:current.columns.slice(0,prior.columns.length)},prior);
      assert.deepEqual(current.columns.slice(prior.columns.length).map(c=>c.name),COMPETITION_CAPABILITIES);
    }
    const next=(await c.query(functionSnapshotSQL)).rows;
    for(const prior of functions) assert.deepEqual(next.find(f=>f.schema===prior.schema&&f.name===prior.name&&f.arguments===prior.arguments),prior);
    assert.equal(next.length,functions.length+4);
    assert.deepEqual((await c.query(existingAuthoritySQL)).rows[0].value,authority);
    const added=next.filter(f=>!functions.some(p=>p.schema===f.schema&&p.name===f.name&&p.arguments===f.arguments));
    for(const f of added){
      assert.equal(f.owner,'postgres');assert.equal(f.security_definer,true);
      assert.deepEqual(f.config,['search_path=""']);
      const acl=f.acl.slice(1,-1).split(',').sort();
      assert.deepEqual(acl,(f.name==='competition_actor_is_eligible'?['postgres=X/postgres']:['postgres=X/postgres','authenticated=X/postgres']).sort(),'competition_staff_new_function_acl_mismatch');
    }
    await c.query('commit');
    return {before,after,newFunctions:added,originalFunctionsUnchanged:functions.length,existingAclRlsPoliciesTriggersUnchanged:true};
  }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}

export const staffSnapshotSQL = `select jsonb_build_object(
 'relations',(select jsonb_agg(jsonb_build_object('name',c.relname,'owner',pg_get_userbyid(c.relowner),
 'acl',c.relacl::text,'rls',c.relrowsecurity,'force',c.relforcerowsecurity,'options',c.reloptions,
 'definition',case when c.relkind='v' then pg_get_viewdef(c.oid,true) end,
 'constraints',(select jsonb_agg(jsonb_build_object('name',conname,'definition',pg_get_constraintdef(oid)) order by conname) from pg_constraint where conrelid=c.oid),
 'indexes',(select jsonb_agg(pg_get_indexdef(indexrelid) order by indexrelid::regclass::text) from pg_index where indrelid=c.oid),
 'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),
 'notnull',a.attnotnull,'acl',a.attacl::text,'default',pg_get_expr(d.adbin,d.adrelid)) order by a.attnum)
 from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped))
 order by c.relname) from pg_class c where c.oid in('public.staff_user_permissions'::regclass,'public.admin_role_permissions'::regclass)),
 'functions',(select jsonb_agg(jsonb_build_object('name',p.oid::regprocedure::text,
 'definition',pg_get_functiondef(p.oid),'acl',p.proacl::text,'owner',pg_get_userbyid(p.proowner)) order by p.oid::regprocedure::text)
 from pg_proc p where p.oid in('public.is_admin(uuid)'::regprocedure,'public.is_staff_member()'::regprocedure,
 'famo_private.require_user_management_access()'::regprocedure)
 or p.pronamespace='public'::regnamespace and p.proname='admin_update_staff_permissions')
) as value`;
