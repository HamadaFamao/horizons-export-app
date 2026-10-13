// Disposable local target overlay: metadata only, never application rows.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const q=s=>'"'+s.replaceAll('"','""')+'"';
const literal=s=>"'"+s.replaceAll("'","''")+"'";
const prefix='.vercel/competition-release/target-preflight/';
const priorTargetMeta=()=>({
 authority:JSON.parse(fs.readFileSync(prefix+'approved-authority-20261013.json')),
 relations:JSON.parse(fs.readFileSync(prefix+'approved-relations-20261013.json')).relations,
 definitions:[...JSON.parse(fs.readFileSync(prefix+'approved-functions-20261013.json')).definitions,...JSON.parse(fs.readFileSync(prefix+'approved-additional-functions-20261013.json')).definitions]
});
export const targetMeta=()=>{
 const prior=priorTargetMeta(),drift=JSON.parse(fs.readFileSync(prefix+'approved-staff-drift-20261013.json'));
 const definitions=new Map(prior.definitions.map(f=>[f.signature,f]));
 for(const f of drift.definitions)definitions.set(f.signature,f);
 const relations=new Map(prior.relations.map(r=>[r.schema+'.'+r.name,r]));
 for(const r of [...drift.relationDrift,...drift.staffRelations])relations.set(r.schema+'.'+r.name,r);
 return {...prior,definitions:[...definitions.values()],relations:[...relations.values()],staff:drift.staffSchema,priorRelations:prior.relations};
};
const perms={r:'SELECT',a:'INSERT',w:'UPDATE',d:'DELETE',D:'TRUNCATE',x:'REFERENCES',t:'TRIGGER',m:'MAINTAIN',X:'EXECUTE',U:'USAGE',C:'CREATE'};
async function acl(c,kind,name,entries,prior=[]){
 for(const role of new Set(['',...prior.map(x=>x.split('=')[0]),...entries.map(x=>x.split('=')[0])]))await c.query('revoke all on '+kind+' '+name+' from '+(role?q(role):'public'));
 for(const entry of entries){const [role,rest]=entry.split('=');for(const m of rest.split('/')[0].matchAll(/([arwdDxtmXUC])(\*)?/g))await c.query('grant '+perms[m[1]]+' on '+kind+' '+name+' to '+(role?q(role):'public')+(m[2]?' with grant option':''));}
}
export async function overlayTarget(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const meta=targetMeta(),c=await db.pool.connect();const changes=[];
 try{
 await c.query('set role postgres;set check_function_bodies=false;set search_path=public,extensions');
 const existing=(await c.query("select n.nspname schema,c.relname name,c.relkind kind,c.relacl::text[] acl from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in('public','famo_private')")).rows;
 assert.equal(meta.staff.schema.owner,'postgres');
 await c.query('create schema staff_fairness_lab authorization postgres');
 await acl(c,'schema','staff_fairness_lab',meta.staff.schema.acl,['=UC/postgres','postgres=UC/postgres']);
 const app=meta.relations.filter(t=>['public','famo_private','staff_fairness_lab'].includes(t.schema));
 const added=app.filter(t=>t.kind==='r'&&!existing.some(e=>e.schema===t.schema&&e.name===t.name));
 for(const t of added){
  assert.equal(t.kind,'r');
  const cols=t.columns.map(([name,type,required,identity,generated,,def])=>{assert.equal(identity,'');assert.equal(generated,'');return q(name)+' '+type+(def?' default '+def:'')+(required?' not null':'');});
  await c.query('create table '+q(t.schema)+'.'+q(t.name)+'('+cols.join(',')+')');changes.push(t.schema+'.'+t.name);
 }
 for(const f of meta.definitions){await c.query(f.definition);await c.query('alter function '+f.signature+' owner to '+q(f.owner));const current=(await c.query('select proacl::text[] acl from pg_proc where oid=$1::regprocedure',[f.signature])).rows[0];await acl(c,'function',f.signature,f.acl||[],current.acl||[]);}
 for(const v of meta.staff.views){
  const options=v.options?.length?' with ('+v.options.join(',')+')':'';
  await c.query('create view staff_fairness_lab.'+q(v.name)+options+' as '+v.definition);
 }
 const liveCatalog=JSON.parse(fs.readFileSync(prefix+'approved-catalog-20261013.json'));
 const viewNames=JSON.parse(fs.readFileSync('server/competitions/local-candidate/staff-room-view-integration.json')).views;
 for(const name of viewNames){
  const v=liveCatalog.views.find(x=>x[0]==='public'&&x[1]===name);assert.ok(v);
  await c.query('create or replace view public.'+q(name)+' as '+v[2]);
 }
 // Only the target-only content classification column differs on existing application tables.
 const posts=app.find(t=>t.schema==='public'&&t.name==='posts'),col=posts.columns.find(c=>c[0]==='content_kind');
 assert.ok(col);await c.query('alter table public.posts add column content_kind text');await c.query('grant select(content_kind) on public.posts to anon;grant select(content_kind),insert(content_kind) on public.posts to authenticated');
 for(const t of [...added,posts]){
  const name=q(t.schema)+'.'+q(t.name),oid=t.schema+'.'+t.name;
  const constraints=(await c.query('select conname name,pg_get_constraintdef(oid) definition from pg_constraint where conrelid=$1::regclass',[oid])).rows;
  for(const [cn,def] of t.constraints||[]){const found=constraints.find(x=>x.name===cn);if(found){assert.equal(found.definition,def,'existing constraint drift '+oid+'.'+cn);continue;}await c.query('alter table '+name+' add constraint '+q(cn)+' '+def);}
  const indexes=(await c.query('select indexname,indexdef from pg_indexes where schemaname=$1 and tablename=$2',[t.schema,t.name])).rows;
  for(const [n,def] of t.indexes||[])if(!indexes.some(i=>i.indexname===n))await c.query(def);
  if(added.includes(t)){
   for(const [,,def] of t.triggers||[])await c.query(def);
   for(const p of t.policies||[])await c.query('create policy '+q(p.policyname)+' on '+name+' as '+p.permissive+' for '+p.cmd+' to '+p.roles.map(r=>r==='public'?'public':q(r)).join(',')+(p.qual?' using ('+p.qual+')':'')+(p.with_check?' with check ('+p.with_check+')':''));
   if(t.rls)await c.query('alter table '+name+' enable row level security');
   if(t.force_rls)await c.query('alter table '+name+' force row level security');
  }
 }
 for(const t of app){const old=existing.find(e=>e.schema===t.schema&&e.name===t.name);if(t.acl&&JSON.stringify(old?.acl?.sort())!==JSON.stringify([...t.acl].sort()))await acl(c,t.kind==='S'?'sequence':'table',q(t.schema)+'.'+q(t.name),t.acl,old?.acl||[]);}
 // Restore new deployed Staff triggers locally, preserving every previous trigger exactly.
 for(const t of app.filter(t=>t.schema!=='staff_fairness_lab')){
  const old=meta.priorRelations.find(x=>x.schema===t.schema&&x.name===t.name);
  if(JSON.stringify(t.triggers)===JSON.stringify(old?.triggers))continue;
  for(const prior of old?.triggers||[])assert.ok(t.triggers?.some(x=>JSON.stringify(x)===JSON.stringify(prior)),'Existing target trigger changed '+t.name+'.'+prior[0]);
  for(const [name,enabled,definition] of t.triggers||[]){
   if(old?.triggers?.some(x=>x[0]===name))continue;
   assert.equal(enabled,'O');await c.query(definition);
  }
 }
 // Match provider table access relevant to session fencing, without replacing provider tables.
 for(const t of meta.relations.filter(t=>t.schema==='auth')){const grants=t.acl?.filter(e=>e.startsWith('postgres='))||[];for(const e of grants)for(const m of e.split('=')[1].split('/')[0].matchAll(/([arwdDxtm])(\*)?/g))await c.query('grant '+perms[m[1]]+' on '+q(t.schema)+'.'+q(t.name)+' to postgres'+(m[2]?' with grant option':''));}
 await c.query('reset role;alter database postgres owner to postgres');
 for(const [schema,owner,grants] of meta.authority.schemas){
  await c.query('alter schema '+q(schema)+' owner to '+q(owner));
  const prior=(await c.query('select nspacl::text[] acl from pg_namespace where nspname=$1',[schema])).rows[0].acl||[];
  await acl(c,'schema',q(schema),grants.slice(1,-1).split(','),prior);
 }
 for(const [role,member,admin,inherit,set] of meta.authority.memberships){await c.query('grant '+q(role)+' to '+q(member)+' with admin '+admin+', inherit '+inherit+', set '+set);}
 // PostgreSQL fixture owner remains SUPERUSER solely to manage the disposable process.
 // Migration execution below is SET ROLE postgres with actual target role attributes.
 await c.query('alter role postgres nosuperuser inherit createdb createrole replication bypassrls');
 return {addedRelations:changes,overlaidFunctions:meta.definitions.length,installerSuperuser:false};
 }finally{await c.query('reset role;reset check_function_bodies;reset search_path');c.release();}
}
