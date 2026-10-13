import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {quiesceLocalAdmin} from '../../server/competitions/release-candidate/admin-quiesce.mjs';
const principal=s=>{const p=JSON.parse(Buffer.from(s.access_token.split('.')[1],'base64url'));return [p.sub,p.session_id,new Date(p.exp*1000)];};
export async function checkAdminRevocation({f,pool,check,api}){
 const request=async(c,name,op,input={},expiry)=>c.query('select famo_competition_admin.request($1,$2,$3,$4,$5,$6::jsonb) value',
  [...principal(f.sessions[name]).map((v,i)=>i===2&&expiry?expiry:v),f.seriesId,op,JSON.stringify(input)]);
 const snapshot=async()=>{const r=await api('/workspace');assert.equal(r.status,200);return {...r.data.competitions.find(c=>c.state==='draft'),gift_pool:r.data.gift_pool};};
 await check('private draft creation retries preserve rotation; stale save cannot overwrite a newer revision',async()=>{
  const data={cycleDate:'2030-02-03'},a=await api('/drafts',{data}),b=await api('/drafts',{data});
  assert.equal(a.status,200);assert.deepEqual(a.data,b.data);
  const d=a.data.draft,payload={draft:{...d,title:'Private retry draft'},expectedRevision:d.revision,expectedPool:d.gift_pool};
  assert.equal((await api('/save',{data:payload})).status,200);
  assert.equal((await api('/save',{data:payload})).status,409);
 });
 await check('revocation committed after SQL success but before COMMIT rolls draft and revision back',async()=>{
  await f.login('editor');const d=await snapshot(),c=await pool.connect();
  try{
   await c.query('begin isolation level read committed');
   await request(c,'editor','save',{draft:{...d,title:'Must roll back'},expectedRevision:d.revision,expectedPool:d.gift_pool});
   await f.setPermission('editor',{can_manage_competitions:false});
   await assert.rejects(()=>c.query('commit'),e=>e.code==='42501');
   const after=await snapshot();assert.equal(after.title,d.title);assert.equal(after.revision,d.revision);
  }finally{await c.query('rollback');c.release();await f.setPermission('editor',{can_manage_competitions:true});}
 });
 await check('provider logout between SQL result and COMMIT vetoes all writes',async()=>{
  await f.login('editor');const d=await snapshot(),c=await pool.connect();
  try{
   await c.query('begin isolation level read committed');await request(c,'editor','save',{draft:{...d,title:'Logged-out write'},expectedRevision:d.revision,expectedPool:d.gift_pool});
   assert.equal((await f.auth('/logout',{method:'POST',token:f.sessions.editor.access_token})).status,204);
   await assert.rejects(()=>c.query('commit'),e=>e.code==='28000');
   const after=await snapshot();assert.equal(after.title,d.title);assert.equal(after.revision,d.revision);
  }finally{await c.query('rollback');c.release();await f.login('editor');}
 });
 await check('final seal checks expiry and rolls back instead of accepting an expired trusted deadline',async()=>{
  const d=await snapshot(),c=await pool.connect();
  try{
   await c.query('begin isolation level read committed');await request(c,'editor','save',{draft:{...d,title:'Expired write'},expectedRevision:d.revision,expectedPool:d.gift_pool},new Date(Date.now()+5000));
   await delay(5100);await assert.rejects(()=>c.query('commit'),e=>e.code==='28000');assert.equal((await snapshot()).revision,d.revision);
  }finally{await c.query('rollback');c.release();}
 });
 await check('mismatched real session ownership and attempts to call unknown private operations fail closed',async()=>{
  const c=await pool.connect();try{
   await c.query('begin');const p=principal(f.sessions.editor);p[0]=f.users.owner.id;
   await assert.rejects(()=>c.query('select famo_competition_admin.request($1,$2,$3,$4,$5,$6) value',[...p,f.seriesId,'workspace',{}]),e=>e.code==='28000');
   await c.query('rollback');await c.query('begin');await assert.rejects(()=>request(c,'editor','arbitrary_sql'),e=>e.code==='22023');
  }finally{await c.query('rollback');c.release();}
 });
 await check('profile blocking invalidates a still-signed session and restoration permits safe retry',async()=>{
  const c=await f.db.pool.connect();try{await c.query('begin;set local role postgres');await c.query('update profiles set is_blocked=true where id=$1',[f.users.editor.id]);await c.query('commit');
   assert.equal((await api('/workspace',{name:'editor'})).status,401);
  }finally{await c.query('rollback');await c.query('begin;set local role postgres');await c.query('update profiles set is_blocked=false where id=$1',[f.users.editor.id]);await c.query('commit');c.release();}
  assert.equal((await api('/workspace',{name:'editor'})).status,200);
 });
 await check('disabling the Admin credential terminates pooled transactions, preserves receipts, and restored access can retry',async()=>{
  const d=await snapshot(),c=await pool.connect();c.on('error',()=>{});
  const count=(await f.q('select count(*)::int n from famo_competition_rewards.receipts')).rows[0].n;
  try{
   await c.query('begin');await request(c,'editor','save',{draft:{...d,title:'Terminated write'},expectedRevision:d.revision,expectedPool:d.gift_pool});
   const result=await quiesceLocalAdmin(f.db);assert.equal(result.loginDisabled,true);assert.ok(result.terminated>0);
   await assert.rejects(()=>c.query('commit'));
   assert.equal((await api('/workspace')).status,503);
  }finally{
   c.release(true);await f.q('alter role famo_competition_admin_login login;grant execute on function famo_competition_admin.request(uuid,uuid,timestamptz,uuid,text,jsonb) to famo_competition_admin_login');
  }
  assert.equal((await snapshot()).revision,d.revision);assert.equal((await f.q('select count(*)::int n from famo_competition_rewards.receipts')).rows[0].n,count);
 });
 await check('private commit-check rows are consumed atomically; no Auth token or persistent session context is stored',async()=>{
  assert.equal((await f.q('select count(*)::int n from famo_competition_admin.commit_checks')).rows[0].n,0);
 });
}
