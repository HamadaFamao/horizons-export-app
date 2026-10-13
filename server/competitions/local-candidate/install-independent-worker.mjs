import fs from 'node:fs';
import assert from 'node:assert/strict';
import {workerPredecessorsSQL} from './install-worker.mjs';
export const machineChanges=['famo_competition_ops.require_access(text)','famo_competition_rewards.require_authority()','activate_vip_plan(uuid,integer,integer)','guard_profile_vip_authority()'];
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,'Exact predecessor anchor');return s.replace(a,()=>b);};
const normalize=s=>s.replace(/\r\n/g,'\n');
export async function installIndependentWorker(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const c=await db.pool.connect();
 try{
  await c.query("begin;set local role postgres;set local lock_timeout='3s'");
  const before=(await c.query(workerPredecessorsSQL)).rows;
  const archive=JSON.parse(fs.readFileSync('tests/competitions/a11-archive/cloud-support.json','utf8'));
  const definitions={};
  for(const signature of machineChanges){
   const r=(await c.query('select pg_get_functiondef(oid) definition,prosrc from pg_proc where oid=$1::regprocedure',[signature])).rows[0];
   if(signature.startsWith('famo_')){
    const filename=signature.includes('_ops.')?'20261013071726_competition_admin_operations_local_candidate.sql':'20261013044135_competition_reward_execution_local_candidate.sql';
    const source=normalize(fs.readFileSync('server/competitions/local-candidate/'+filename,'utf8'));
    const name=signature.split('(')[0],part=source.slice(source.indexOf('create function '+name+'('));
    const body=part.slice(part.indexOf('as $$')+5,part.indexOf('end $$;')+4);
    assert.equal(normalize(r.prosrc),body,'Local authority predecessor '+signature);
   }else assert.equal(r.definition,archive.functions.find(x=>x.signature===signature).body,'Archived Security predecessor '+signature);
   definitions[signature]=normalize(r.definition);
  }
  await c.query(fs.readFileSync(new URL('./20261013132424_competition_independent_worker_local_candidate.sql',import.meta.url),'utf8'));
  for(const signature of machineChanges){
   let s=definitions[signature];
   if(signature.startsWith('famo_competition_ops.'))s=once(s,'begin\n','begin\n actor=famo_competition_machine.require_capability(p_capability);\n if actor is not null then return actor;end if;\n actor=auth.uid();\n');
   else if(signature.startsWith('famo_competition_rewards.'))s=once(s,'begin\n','begin\n actor=famo_competition_machine.context_actor();\n if actor is not null then return actor;end if;\n actor=auth.uid();\n');
   else if(signature.startsWith('activate_vip_plan')){
    s=once(s,"  IF auth.role() IS DISTINCT FROM 'service_role' AND",
     "  IF current_setting('role',true)='famo_competition_machine_host' THEN\n    PERFORM famo_competition_machine.allow_vip(p_user_id,p_tier,p_duration_days);\n  ELSE\n  IF auth.role() IS DISTINCT FROM 'service_role' AND");
    s=once(s,"  IF p_tier IS NULL","  END IF;\n  IF p_tier IS NULL");
   }else{
    s=once(s,'BEGIN\n',"BEGIN\n  IF current_setting('role',true)='famo_competition_machine_host' THEN\n    IF TG_OP<>'UPDATE' THEN RAISE insufficient_privilege;END IF;\n    PERFORM famo_competition_machine.allow_vip_change(OLD,NEW);\n    RETURN NEW;\n  END IF;\n");
   }
   await c.query(s);
  }
  const after=(await c.query(workerPredecessorsSQL)).rows;
  const changed=[];
  for(const old of before){
   const now=after.find(x=>x.schema===old.schema&&x.identity===old.identity);assert.ok(now);
   assert.equal(now.owner,old.owner);assert.equal(now.acl,old.acl);
   if(now.definition!==old.definition)changed.push(old.identity);
   else assert.deepEqual(now,old);
  }
  assert.deepEqual(changed.sort(),[...machineChanges].sort());
  await c.query('commit');
  return {localOnly:true,existingFunctions:before.length,unchangedFunctions:before.length-4,changedDefinitions:changed,existingOwnersAndACLsPreserved:true,newRole:'famo_competition_machine_host'};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
