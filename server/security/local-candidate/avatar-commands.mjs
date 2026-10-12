import {normalizeAvatar} from './normalize-avatar.mjs';
import {sha256} from './private-object-store.mjs';
function local(pool){if(pool?.options?.host!=='127.0.0.1'||pool.options.user!=='competition_test')throw Error('identity_local_pool_required');}
export function createLocalAvatarCommands({pool,store}){
 local(pool);
 async function run(sql,args,{write=false}={}){
  const c=await pool.connect();let broken;
  try{
   await c.query(write?'begin isolation level read committed':'begin isolation level read committed read only');
   await c.query("set local statement_timeout='5s';set local lock_timeout='3s';set local role famo_identity_host");
   const value=(await c.query(sql,args)).rows[0].value;
   // A separate statement rechecks account/session after writes or lock waits.
   await c.query('select famo_identity.my_avatar() /* avatar_final_check */');
   await c.query('reset role');await c.query('commit');return value;
  }catch(e){try{await c.query('rollback');}catch(r){broken=r;}throw e;}
  finally{c.release(broken);}
 }
 const head=()=>run('select famo_identity.my_avatar() value',[]);
 return Object.freeze({
  head,
  async image(asset){
   const sql='select famo_identity.read_my_avatar_object($1) value';
   const before=await run(sql,[asset]);if(!before)return null;
   const png=await store.read(before.object_key),after=await run(sql,[asset]);
   if(!after||after.object_key!==before.object_key||after.sha256!==before.sha256||sha256(png)!==after.sha256)return null;
   return png;
  },
  async upload({bytes,type,key,expected}){
   await head();
   const png=await normalizeAvatar(bytes,type),digest=sha256(png);
   const pending=await run('select famo_identity.begin_avatar_upload($1,$2,$3,$4) value',[key,expected,sha256(bytes),digest],{write:true});
   if(pending.complete)return pending.receipt;
   await store.put(pending.object_key,png,digest);
   return run('select famo_identity.finish_avatar_upload($1,$2) value',[key,pending.asset_id],{write:true});
  },
  remove:({key,expected})=>run('select famo_identity.delete_avatar($1,$2) value',[key,expected],{write:true}),
 });
}
export function createLocalMediaCleanup({pool,store}){
 local(pool);
 async function run(sql,args=[]){
  const c=await pool.connect();try{
   await c.query("begin;set local statement_timeout='5s';set local lock_timeout='3s';set local role famo_identity_gc");
   const value=(await c.query(sql,args)).rows[0]?.value;
   await c.query('commit');return value;
  }catch(e){await c.query('rollback');throw e;}finally{c.release();}
 }
 return async({signal}={})=>{
  if(signal?.aborted)return {claimed:0,removed:0,failed:0};
  const rows=await run('select famo_identity.claim_media_cleanup() value');let removed=0,failed=0;
  for(const row of rows){
   if(signal?.aborted)break; // Unprocessed claims retain their durable retry lease.
   try{await store.remove(row.object_key);await run('select famo_identity.finish_media_cleanup($1)',[row.asset_id]);removed++;}
   catch{failed++;/* Durable lease is retried; no current reference is resurrected. */}
  }
  return {claimed:rows.length,removed,failed};
 };
}
