// Explicit LOCAL candidate installer; never imported by the application or migrations.
import fs from 'node:fs';
import assert from 'node:assert/strict';
export const functionSnapshotSQL = "select n.nspname as schema,p.proname as name,pg_get_function_identity_arguments(p.oid) as arguments,pg_get_functiondef(p.oid) as definition,md5(pg_get_functiondef(p.oid)) as definition_md5,p.proacl::text as acl,pg_get_userbyid(p.proowner) as owner,p.prosecdef as security_definer,p.proconfig as config from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','famo_private') and p.prokind='f'";
export const existingAuthoritySQL="select jsonb_build_object(\n'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relacl,c.relrowsecurity,c.relforcerowsecurity,c.relowner) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in('public','famo_private') and c.relkind in('r','v','S')),\n'policies',(select jsonb_agg(to_jsonb(p) order by p.oid) from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in('public','famo_private')),\n'triggers',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by n.nspname,c.relname,t.tgname) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in('public','famo_private') and not t.tgisinternal and t.tgname<>'championship_request_link')\n) as value";
const once=(body,pattern,replacement)=>{
  const hits=[...body.matchAll(new RegExp(pattern.source,pattern.flags.includes('g')?pattern.flags:pattern.flags+'g'))];
  assert.equal(hits.length,1,'hook anchor must match once: '+pattern);
  return body.replace(pattern,()=>replacement);
};
const hook=(kind,id,gift,sender,receiver)=>"  PERFORM famo_gift_acceptance.capture_unit('"+kind+"',"+[id,gift,sender,receiver].join(',')+");\n";
export function patchedGiftDefinition(f){
 let s=f.definition.replace(/\r\n/g,'\n');
 const n=f.schema+'.'+f.name;
 const declareSource=()=>{s=once(s,/\bdeclare\n/i,"DECLARE\n  v_competition_source bigint;\n");};
 const sourceReturn=(pattern)=>{const m=s.match(pattern);assert.ok(m);s=once(s,pattern, m[0].slice(0,-1)+' RETURNING id INTO v_competition_source;');};
 const success=(call)=>{
  const p=/  RETURN jsonb_build_object\(\n    'success', true,/i;
  s=once(s,p,call+s.match(p)[0]);
 };
 if(n==='famo_private.settle_stage_gift'){
  success(hook('sent_gifts','v_sent_gift_id','p_gift_id','v_sender_id','p_receiver_id'));
 }else if(n==='public.send_gift_secure'){
  declareSource();sourceReturn(/insert into public.sent_gifts \([\s\S]*?\n  \);/i);
  success(hook('sent_gifts','v_competition_source','p_gift_id','p_sender_id','p_recipient_id'));
 }else if(n==='public.send_profile_gift'){
  declareSource();sourceReturn(/INSERT INTO sent_gifts[\s\S]*?p_message\);/);
  success(hook('sent_gifts','v_competition_source','p_gift_id','v_sender_id','p_receiver_id'));
 }else if(n==='public.send_post_gift'){
  declareSource();sourceReturn(/INSERT INTO post_gifts[\s\S]*?v_gift.cost\);/);
  success(hook('post_gifts','v_competition_source','p_gift_id','v_sender_id','v_post.user_id'));
 }else if(n==='public.use_bag_gift'){
  declareSource();sourceReturn(/INSERT INTO live_room_gift_events \([\s\S]*?\n  \);/);
  success(hook('bag_event','v_competition_source','p_gift_id','p_user_id','p_receiver_id'));
 }else if(n==='public.send_gift'&&f.arguments.includes('p_gift_type text')){
  declareSource();sourceReturn(/INSERT INTO gifts[\s\S]*?p_coins_spent\);/);
  s=once(s,/\nEND;\n/, '\n'+hook('legacy_gifts','v_competition_source','v_catalog_id','p_sender_id','p_receiver_id')+'END;\n');
 }else if(n==='public.send_gift'){
  const p=/  return jsonb_build_object\(\n    'status', 'ok',/;
  s=once(s,p,hook('sent_gifts','v_sent_gift.id','p_gift_id','p_sender','p_receiver')+s.match(p)[0]);
 }else if(n==='famo_private.legacy_gift_request'){
  s=once(s,/IF v_result IS NULL OR v_result->>'success'='false' THEN RAISE EXCEPTION '%',coalesce\(v_result->>'error','gift_delivery_failed'\);END IF;/,
  "IF v_result IS NULL OR (CASE WHEN p_operation='legacy_id' THEN v_result->>'status' IS DISTINCT FROM 'ok' ELSE v_result->>'success' IS DISTINCT FROM 'true' END) THEN RAISE EXCEPTION '%',coalesce(v_result->>'error',v_result->>'error_message','gift_delivery_failed');END IF;");
 }else return null;
 return s;
}
export async function installGiftAcceptance(db,{evidenceDir}={}){
 assert.equal(db.pool.options.host,'127.0.0.1');
 assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query('begin;set local role postgres');
  const authorityBefore=(await c.query(existingAuthoritySQL)).rows[0].value;
  const before=(await c.query(functionSnapshotSQL)).rows;
  const expected=JSON.parse(fs.readFileSync('docs/competitions/evidence/gift-design-2026-10-12/source-audit.json','utf8')).functions;
  const selected=expected.map(e=>{
   const f=before.find(f=>f.schema===e.schema&&f.name===e.name&&f.arguments===e.arguments);
   assert.ok(f,'missing baseline '+e.name);
   for(const k of ['definition_md5','acl','owner','security_definer','config'])if(k in e)assert.deepEqual(f[k],e[k],e.name+' predecessor '+k);
   return f;
  });
  await c.query(fs.readFileSync('server/competitions/local-candidate/gift-acceptance-v1.sql','utf8'));
  const patches=selected.map(f=>({f,sql:patchedGiftDefinition(f)})).filter(p=>p.sql);
  assert.equal(patches.length,8);
  for(const {sql} of patches)await c.query(sql);
  const after=(await c.query(functionSnapshotSQL)).rows;
  for(const f of before){
   const a=after.find(a=>a.schema===f.schema&&a.name===f.name&&a.arguments===f.arguments);
   assert.ok(a);
   for(const k of ['acl','owner','security_definer','config'])assert.deepEqual(a[k],f[k],f.name+' retained '+k);
   if(!patches.some(p=>p.f===f))assert.equal(a.definition,f.definition,f.name+' unrelated definition');
  }
  assert.deepEqual((await c.query(existingAuthoritySQL)).rows[0].value,authorityBefore,'existing RLS/ACL/owner/policies/triggers unchanged');
  await c.query('commit');
  if(evidenceDir){
   fs.mkdirSync(evidenceDir,{recursive:true});
   fs.writeFileSync(evidenceDir+'/gift-functions-before.sql',patches.map(p=>p.f.definition).join('\n'));
   fs.writeFileSync(evidenceDir+'/gift-functions-after.sql',patches.map(p=>p.sql).join('\n'));
   fs.writeFileSync(evidenceDir+'/function-verification.json',JSON.stringify({
    source:'archived 2026-10-12 audit; no remote query',baselineFunctionsVerified:selected.length,
    allExistingFunctionsChecked:before.length,
    changes:patches.map(p=>({schema:p.f.schema,name:p.f.name,arguments:p.f.arguments,before:p.f.definition_md5,
     after:after.find(a=>a.schema===p.f.schema&&a.name===p.f.name&&a.arguments===p.f.arguments).definition_md5,
     acl:p.f.acl,owner:p.f.owner})),allOtherDefinitionsAndAllExistingFunctionAuthorityUnchanged:true,existingRelationAuthorityPoliciesAndTriggersUnchanged:true
   },null,2)+'\n');
  }
  return {before,after,patches};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
