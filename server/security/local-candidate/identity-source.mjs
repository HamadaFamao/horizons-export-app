// Private source over a verified request-bound local pool. No caller-supplied viewer.
import {sha256} from './private-object-store.mjs';
export function createLocalIdentityAuthority({pool,seriesId,store=null}){
 if(pool?.options?.host!=='127.0.0.1'||pool.options.user!=='competition_test'||!/^[0-9a-f-]{36}$/i.test(seriesId))
  throw Error('competition_local_candidate_only');
 async function run(sql,args,{write=false}={}){
  const c=await pool.connect();let broken;
  try{
   await c.query(write?'begin isolation level read committed':'begin isolation level read committed read only');
   await c.query("set local statement_timeout='5s';set local lock_timeout='3s';set local role famo_identity_host");
   const initial=(await c.query(sql+' /* identity_initial */',args)).rows[0].value;
   // A fresh statement rechecks profile/privacy/ban/media state after an in-flight pause.
   const value=write?initial:(await c.query(sql+' /* identity_final */',args)).rows[0].value;
   await c.query('reset role');
   await c.query('commit');return value;
  }catch(e){try{await c.query('rollback');}catch(r){broken=r;}throw e;}
  finally{c.release(broken);}
 }
 return Object.freeze({
  read:(cycle,mode)=>run('select famo_identity.read_identities($1,$2,$3) value',[seriesId,cycle,mode]),
  async avatar(cycle,mode,target,asset){
   const args=[seriesId,cycle,mode,target,asset];
   if(!store)return run('select famo_identity.read_avatar($1,$2,$3,$4,$5) value',args);
   const sql='select famo_identity.read_avatar_object($1,$2,$3,$4,$5) value';
   const before=await run(sql,args);if(!before)return null;
   const png=await store.read(before.object_key);
   const after=await run(sql,args);
   if(!after||after.object_key!==before.object_key||after.sha256!==before.sha256||sha256(png)!==after.sha256)return null;
   return png;
  },
  privacy:()=>run('select famo_identity.my_visibility() value',[]),
  setPrivacy:({audience,display})=>run('select famo_identity.set_visibility($1,$2) value',[audience,display],{write:true}),
 });
}
