import fs from 'node:fs';
import assert from 'node:assert/strict';
// Restore an omitted accepted self-edit slice, never a substitute Security policy.
export async function restoreWizardSelfEditSlice(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const saved=JSON.parse(fs.readFileSync(new URL('./quality-wizard-self-edit-snapshot.json',import.meta.url),'utf8'));
 const c=await db.pool.connect(),id=v=>'"'+v.replaceAll('"','""')+'"';
 try{
  await c.query('begin;set local role postgres');
  const existing=(await c.query("select schemaname,tablename,policyname,permissive,roles::text[] as roles,cmd,qual,with_check from pg_policies where schemaname='public' and tablename='profiles'")).rows;
  assert.ok(existing.every(p=>p.policyname==='quality_profile_read'),'Unexpected profile policy in baseline');
  for(const p of saved.policies){
   if(existing.some(x=>x.policyname===p.policyname))continue;
   await c.query('create policy '+id(p.policyname)+' on public.profiles as '+p.permissive+' for '+p.cmd+' to '+p.roles.map(r=>r==='public'?'public':id(r)).join(',')+
    (p.qual?' using ('+p.qual+')':'')+(p.with_check?' with check ('+p.with_check+')':''));
  }
  // Strict subset of archived column grants: only this consumer's SELECT id / UPDATE name.
  assert.ok(saved.columns.find(x=>x.name==='id').acl.includes('authenticated=ar/postgres'));
  assert.ok(saved.columns.find(x=>x.name==='name').acl.includes('authenticated=arw/postgres'));
  await c.query('revoke all on public.profiles from public,anon,authenticated;grant select(id),update(name) on public.profiles to authenticated');
  const now=(await c.query("select schemaname,tablename,policyname,permissive,roles::text[] as roles,cmd,qual,with_check from pg_policies where schemaname='public' and tablename='profiles' order by policyname")).rows;
  assert.deepEqual([...now].sort((a,b)=>a.policyname.localeCompare(b.policyname)),[...saved.policies].sort((a,b)=>a.policyname.localeCompare(b.policyname)));
  await c.query('commit');return {source:saved.source,profilePolicies:now,scope:'existing self-edit policies; strict subset of archived column privileges'};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
