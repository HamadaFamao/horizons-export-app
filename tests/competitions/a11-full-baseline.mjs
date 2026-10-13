// Full archived A11 composition, restored into an empty owned local application schema.
// GoTrue owns its live Auth tables. No historical rows or real Storage objects are copied.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root=new URL('./a11-archive/',import.meta.url);
export const readA11=name=>JSON.parse(fs.readFileSync(new URL(name,root),'utf8'));
const id=s=>'"'+s.replaceAll('"','""')+'"',lit=s=>"'"+String(s).replaceAll("'","''")+"'";
const name=t=>id(t.schema)+'.'+id(t.name);
const acl=(kind,obj,entries)=>{
 if(entries===null||entries===undefined)return [];
 const codes={r:'SELECT',a:'INSERT',w:'UPDATE',d:'DELETE',D:'TRUNCATE',x:'REFERENCES',t:'TRIGGER',m:'MAINTAIN',X:'EXECUTE',U:'USAGE'};
 return ['REVOKE ALL ON '+kind+' '+obj+' FROM PUBLIC;',...entries.flatMap(e=>{
  const [role,rest]=e.split('=');
  return [...rest.split('/')[0].matchAll(/([arwdDxtmXU])(\*)?/g)].map(m=>'GRANT '+codes[m[1]]+' ON '+kind+' '+obj+' TO '+(role?id(role):'PUBLIC')+(m[2]?' WITH GRANT OPTION':'')+';');
 })];
};
const policy=(t,p)=>'CREATE POLICY '+id(p.policyname)+' ON '+name(t)+' AS '+p.permissive+' FOR '+p.cmd+' TO '+p.roles.map(r=>r==='public'?'PUBLIC':id(r)).join(',')+
 (p.qual?' USING ('+p.qual+')':'')+(p.with_check?' WITH CHECK ('+p.with_check+')':'')+';';
const sorted=items=>items===null?null:[...items].sort();
export async function restoreFullA11(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const source=readA11('source.json');
 for(const f of source.files)assert.equal(createHash('sha256').update(fs.readFileSync(new URL(f.file,root))).digest('hex'),f.sha256,'A11 source drift '+f.file);
 const inv=readA11('cloud-catalog.json'),{types,support,functions}=readA11('cloud-support.json'),post=readA11('poststate.json');
 const tables=structuredClone(inv.relations.filter(t=>t.schema!=='auth'));
 const profile=tables.find(t=>t.schema==='public'&&t.name==='profiles');
 Object.assign(profile,{acl:post.profile.acl,rls:post.profile.rls,force:post.profile.force,policies:post.profilePolicies});
 for(const col of profile.columns)col.acl=post.profile.columns.find(c=>c.name===col.name).acl;
 tables.find(t=>t.schema==='public'&&t.name==='user_bans').policies=post.banPolicies;
 for(const t of tables.filter(t=>t.schema==='storage'))t.policies=post.storagePolicies.filter(p=>p.tablename===t.name);
 const c=await db.pool.connect();let phase='preflight';
 const batch=async arr=>{if(arr.length)await c.query(arr.join('\n'));};
 try{
  await c.query("set role postgres;set check_function_bodies=false;set search_path=public,extensions");
  assert.equal((await c.query("select count(*)::int n from pg_class where relnamespace='public'::regnamespace and relkind='r'")).rows[0].n,0);
  const roles=new Set((await c.query('select rolname from pg_roles')).rows.map(r=>r.rolname));
  phase='roles/types';
  await batch(support.roles.filter(r=>!roles.has(r.name)).map(r=>'CREATE ROLE '+id(r.name)+' NOLOGIN '+(r.inherit?'INHERIT':'NOINHERIT')+' '+(r.bypassrls?'BYPASSRLS':'NOBYPASSRLS')+';'));
  await batch(['storage','famo_private','extensions','net','vault','cron'].map(s=>'CREATE SCHEMA '+id(s)+';'));
  await c.query('CREATE EXTENSION pgcrypto WITH SCHEMA extensions;CREATE EXTENSION "uuid-ossp" WITH SCHEMA extensions;CREATE EXTENSION pg_trgm;');
  await batch(types.enums.filter(t=>t.schema!=='auth').map(t=>'CREATE TYPE '+name(t)+' AS ENUM ('+t.labels.map(lit).join(',')+');'));
  phase='tables';
  await batch(tables.map(t=>'CREATE TABLE '+name(t)+'('+t.columns.map(c=>id(c.name)+' '+c.type+
   (c.identity?' GENERATED '+(c.identity==='a'?'ALWAYS':'BY DEFAULT')+' AS IDENTITY':'')+
   (c.generated?' GENERATED ALWAYS AS ('+c.default+') STORED':'')+(c.notnull?' NOT NULL':'')).join(',')+');'));
  phase='sequences';
  await batch(readA11('sequences-exact.json').filter(s=>s.schemaname!=='auth').map(s=>'CREATE SEQUENCE IF NOT EXISTS '+id(s.schemaname)+'.'+id(s.sequencename)+' AS '+s.data_type+
   ' INCREMENT '+s.increment_by+' MINVALUE '+s.min_value+' MAXVALUE '+s.max_value+' START '+s.start_value+' CACHE '+s.cache_size+(s.cycle?' CYCLE':' NO CYCLE')+';'));
  phase='functions';
  await batch([...support.provider_functions,...functions.filter(f=>/LANGUAGE (sql|plpgsql)/.test(f.body))]
   .sort((a,b)=>Number(/\nRETURN /.test(a.body))-Number(/\nRETURN /.test(b.body))).map(f=>f.body+';'));
  phase='defaults';
  await batch(tables.flatMap(t=>t.columns.filter(c=>c.default&&!c.generated&&!c.identity).map(c=>'ALTER TABLE '+name(t)+' ALTER COLUMN '+id(c.name)+' SET DEFAULT '+c.default+';')));
  phase='constraints';
  for(const fk of [false,true])await batch(tables.flatMap(t=>(t.constraints||[]).filter(c=>(c.type==='f')===fk).map(c=>'ALTER TABLE '+name(t)+' ADD CONSTRAINT '+id(c.name)+' '+c.definition+';')));
  phase='indexes';
  const indexes=new Set((await c.query("select schemaname||'.'||indexname n from pg_indexes")).rows.map(r=>r.n));
  await batch(support.indexes.filter(i=>i.schemaname!=='auth'&&!indexes.has(i.schemaname+'.'+i.indexname)).map(i=>i.indexdef+';'));
  phase='views';
  let pending=[...types.views];
  while(pending.length){const next=[];let last;
   for(const v of pending){try{await c.query('CREATE VIEW '+name(v)+(v.options?' WITH ('+v.options.join(',')+')':'')+' AS '+v.definition+';');}catch(e){last=e;next.push(v);}}
   if(next.length===pending.length)throw Error('Unresolved views '+next.map(name).join(',')+': '+last.message);pending=next;
  }
  phase='authority';
  await batch(tables.flatMap(t=>[
   'ALTER TABLE '+name(t)+' OWNER TO '+id(t.owner)+';',...acl('TABLE',name(t),t.acl),
   ...t.columns.filter(c=>c.acl).flatMap(c=>c.acl.flatMap(e=>{const [role,tail]=e.split('='),map={r:'SELECT',a:'INSERT',w:'UPDATE',x:'REFERENCES'};
    return [...tail.split('/')[0].matchAll(/([arwx])(\*)?/g)].map(m=>'GRANT '+map[m[1]]+'('+id(c.name)+') ON '+name(t)+' TO '+(role?id(role):'PUBLIC')+(m[2]?' WITH GRANT OPTION':'')+';');})),
   ...(t.rls?['ALTER TABLE '+name(t)+' ENABLE ROW LEVEL SECURITY;']:[]),...(t.force?['ALTER TABLE '+name(t)+' FORCE ROW LEVEL SECURITY;']:[]),
   ...(t.policies||[]).map(p=>policy(t,p))
  ]));
  await batch([...support.provider_functions,...functions].flatMap(f=>['ALTER FUNCTION '+f.signature+' OWNER TO '+id(f.owner)+';',...acl('FUNCTION',f.signature,f.acl)]));
  await batch(types.views.flatMap(v=>['ALTER VIEW '+name(v)+' OWNER TO '+id(v.owner)+';',...acl('TABLE',name(v),v.acl)]));
  // Same documented provider schema prerequisites as the archived A11 fixture.
  await c.query('GRANT USAGE ON SCHEMA public,auth,famo_private,extensions TO anon,authenticated,service_role;GRANT USAGE ON SCHEMA auth TO supabase_auth_admin;GRANT USAGE ON SCHEMA storage TO authenticated;');
  // Accepted allocator final privileges; fresh synthetic sequence, no historic counters.
  await c.query('REVOKE ALL ON SEQUENCE public.profile_id_seq FROM PUBLIC,anon,authenticated;GRANT USAGE ON SEQUENCE public.profile_id_seq TO authenticated;GRANT SELECT,UPDATE,USAGE ON SEQUENCE public.profile_id_seq TO service_role;');
  phase='triggers';
  await batch([...tables,...inv.relations.filter(t=>t.schema==='auth')].flatMap(t=>(t.triggers||[]).map(tr=>tr.definition+';'+(tr.enabled==='D'?'ALTER TABLE '+name(t)+' DISABLE TRIGGER '+id(tr.name)+';':''))));
  phase='verification';
  const actual=(await c.query("select p.oid::regprocedure::text signature,md5(pg_get_functiondef(p.oid)) body,proacl::text[] acl,pg_get_userbyid(proowner) owner,proconfig config,prosecdef definer from pg_proc p where p.pronamespace in('public'::regnamespace,'famo_private'::regnamespace) and p.prokind='f'")).rows;
  assert.equal(actual.length,668);
  for(const prior of inv.functions){const now=actual.find(f=>f.signature===prior.signature);assert.ok(now,prior.signature);
   assert.equal(now.body,prior.body_md5,prior.signature+' body');assert.equal(now.owner,prior.owner,prior.signature+' owner');
   assert.deepEqual(sorted(now.acl),sorted(prior.acl),prior.signature+' acl');assert.deepEqual(now.config,prior.config,prior.signature+' config');assert.equal(now.definer,prior.definer,prior.signature+' definer');}
  for(const t of tables){
   const now=(await c.query('select pg_get_userbyid(relowner) owner,relacl::text[] acl,relrowsecurity rls,relforcerowsecurity force from pg_class where oid=$1::regclass',[t.schema+'.'+t.name])).rows[0];
   for(const k of ['owner','rls','force'])assert.equal(now[k],t[k],name(t)+' '+k);assert.deepEqual(sorted(now.acl),sorted(t.acl),name(t)+' acl');
   const cols=(await c.query("select attname name,attacl::text[] acl from pg_attribute where attrelid=$1::regclass and attnum>0 and not attisdropped order by attnum",[t.schema+'.'+t.name])).rows;
   for(const col of t.columns)assert.deepEqual(sorted(cols.find(c=>c.name===col.name).acl),sorted(col.acl),name(t)+'.'+col.name+' acl');
   const policies=(await c.query('select schemaname,tablename,policyname,permissive,roles::text[] roles,cmd,qual,with_check from pg_policies where schemaname=$1 and tablename=$2 order by policyname',[t.schema,t.name])).rows;
   assert.deepEqual(policies,[...(t.policies||[])].sort((a,b)=>a.policyname<b.policyname?-1:a.policyname>b.policyname?1:0),name(t)+' policies');
  }
  const fk=(await c.query("select count(*)::int n from pg_constraint where confrelid='profiles'::regclass and contype='f'")).rows[0].n;assert.equal(fk,169);
  assert.equal((await c.query("select count(*)::int n from pg_publication_tables where tablename='profiles'")).rows[0].n,0);
  return {source,functions:668,applicationAndStorageTables:tables.length,incomingProfileFKs:fk,profileColumns:40,profilePolicies:9,storagePolicies:44,
   authTables:'owned by real GoTrue; provider migrations retained',signupTriggers:'both archived triggers enabled',rawRealtimePublication:false,
   providerRoles:'NOLOGIN/non-superuser for provider administrative roles; archived BYPASSRLS retained; local postgres bootstrap is superuser'};
 }catch(e){e.message='Full A11 fixture '+phase+': '+e.message;throw e;}
 finally{await c.query('reset role;reset check_function_bodies;reset search_path');c.release();}
}
