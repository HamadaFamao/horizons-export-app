import assert from 'node:assert/strict';
import fs from 'node:fs';import {createRequire} from 'node:module';import {setTimeout as delay} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';import WS from 'ws';
const origin=process.argv[2],port=Number(process.argv[3]);assert.equal(new URL(origin).hostname,'127.0.0.1');assert(Number.isInteger(port)&&port>1024);
const {Pool}=createRequire(new URL('../../server/competitions/package.json',import.meta.url))('pg');
const pool=new Pool({host:'127.0.0.1',port,user:'competition_test',database:'postgres',password:'',max:2});
const bootstrap=await (await fetch(origin+'/__local/bootstrap')).json();assert(bootstrap.realtime);
const results=[],clients=[],subscriptions=[];
const until=async(fn,label)=>{const end=Date.now()+12000;while(Date.now()<end){if(await fn())return;await delay(60);}throw Error('Timed out: '+label);};
const check=async(name,fn)=>{try{await fn();results.push({name,passed:true});console.log('PASS '+name);}catch(e){results.push({name,passed:false,error:e.message});throw e;}};
const client=()=>{const sockets=[];class Transport extends WS{constructor(...args){super(...args);sockets.push(this);}}const c=createClient(origin,bootstrap.anonKey,{realtime:{transport:Transport,timeout:8000},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});c.testSockets=sockets;clients.push(c);return c;};
const a=client(),b=client(),anonymous=client();
const login=async(c,key)=>{const r=await c.auth.signInWithPassword(bootstrap.credentials[key]);assert.equal(r.error,null);return r.data;};
const A=await login(a,'ordinary'),B=await login(b,'expiry');
const read=(c,surface='profile',context=A.user.id,targets=[A.user.id])=>c.rpc('cosmetic_appearance_watch',{p_surface:surface,p_context:context,p_targets:targets});
const control=async action=>{const r=await fetch(origin+'/__local/control',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action})});assert.equal(r.status,200);};
const subscribe=async(c,user,topic='cosmetic_viewer_v1:'+user)=>{
 await c.realtime.setAuth((await c.auth.getSession()).data.session?.access_token||bootstrap.anonKey);
 const events=[],statuses=[];const channel=c.channel(topic,{config:{private:true}}).on('postgres_changes',{event:'*',schema:'public',table:'cosmetic_invalidations',filter:'viewer_id=eq.'+user},p=>events.push(p));subscriptions.push(channel);
 const status=await new Promise(resolve=>channel.subscribe((s,e)=>{statuses.push({status:s,error:e?.message});if(['SUBSCRIBED','CHANNEL_ERROR','TIMED_OUT'].includes(s))resolve(s);}));
 if(status!=='SUBSCRIBED')await c.removeChannel(channel);return {channel,events,status,statuses};
};
const equip=async(slot,award)=>{const bag=await a.rpc('cosmetic_inventory_read');assert.equal(bag.error,null);const r=await a.rpc('cosmetic_inventory_equip',{p_slot:slot,p_award:award,p_expected_revision:bag.data.revision});assert.equal(r.error,null,JSON.stringify(r.error));return r.data;};
let sa,sb,frame,bubble;
try{
 assert.equal((await pool.query("select current_setting('wal_level') v")).rows[0].v,'logical');
 await check('two independent GoTrue sessions subscribe through the real private Realtime socket',async()=>{
  assert.notEqual(A.session.access_token,B.session.access_token);assert.notEqual(A.user.id,B.user.id);
  assert.equal((await read(a)).error,null);assert.equal((await read(b)).error,null);
  sa=await subscribe(a,A.user.id);sb=await subscribe(b,B.user.id);
  assert.equal(sa.status,'SUBSCRIBED',JSON.stringify(sa.statuses));assert.equal(sb.status,'SUBSCRIBED',JSON.stringify(sb.statuses));
  const bag=(await a.rpc('cosmetic_inventory_read')).data;frame=bag.items.find(x=>x.slot==='frame');bubble=bag.items.find(x=>x.slot==='chat_bubble');assert.equal(bag.purchase_enabled,false);
 });
 await check('equip and unequip commit emits an opaque CDC hint to both authorized viewers',async()=>{
  const before=sb.events.length,start=Date.now();await equip('frame',null);await until(()=>sb.events.length>before,'remote unequip CDC');
  const row=sb.events.at(-1).new;assert.deepEqual(Object.keys(row).sort(),['revision','signal_id','viewer_id']);assert.equal(row.viewer_id,B.user.id);
  const r=await read(b);assert.equal(r.error,null);assert(!r.data.items.some(x=>x.slot==='frame'));
  results.push({observation:'remote CDC latency ms',value:Date.now()-start});
  const n=sb.events.length;await equip('frame',frame.award_id);await until(()=>sb.events.length>n,'remote equip CDC');assert((await read(b)).data.items.some(x=>x.slot==='frame'));
 });
 await check('block invalidates an already connected viewer, denies current cosmetics and stops later target hints',async()=>{
  const n=sb.events.length;await control('block');await until(()=>sb.events.length>n,'block CDC');assert.deepEqual((await read(b)).data.items,[]);
  const count=sb.events.length;await equip('chat_bubble',null);await delay(800);assert.equal(sb.events.length,count);
  await control('unblock');assert.equal((await read(b)).error,null);const next=sb.events.length;await equip('chat_bubble',bubble.award_id);await until(()=>sb.events.length>next,'authorized reread resumes CDC');
 });
 await check('room admission revocation reaches the personal socket even though room reads are denied',async()=>{
  assert.equal((await read(b,'room',bootstrap.room)).error,null);const n=sb.events.length;await control('revoke-room');await until(()=>sb.events.length>n,'revocation CDC');
  assert.equal((await read(b,'room',bootstrap.room)).error.code,'42501');
  const count=sb.events.length;await equip('frame',null);await delay(800);assert.equal(sb.events.length,count);
  await control('restore-room');assert.equal((await read(b,'room',bootstrap.room)).error,null);await equip('frame',frame.award_id);
 });
 await check('rollback never publishes an invalidation',async()=>{
  await delay(500);const n=sb.events.length,c=await pool.connect();try{await c.query('begin;set local role postgres');await c.query('update famo_private.cosmetic_loadouts set slots=slots where user_id=$1',[A.user.id]);await c.query('rollback');}finally{c.release();}
  await delay(800);assert.equal(sb.events.length,n);
 });
 await check('other-user and anonymous topics fail; REST and writes cannot bypass RLS',async()=>{
  assert.notEqual((await subscribe(b,A.user.id)).status,'SUBSCRIBED');assert.notEqual((await subscribe(anonymous,B.user.id)).status,'SUBSCRIBED');
  const wrong=await b.from('cosmetic_invalidations').select('*').eq('viewer_id',A.user.id);assert.equal(wrong.error,null);assert.deepEqual(wrong.data,[]);
  assert((await b.from('cosmetic_invalidations').insert({viewer_id:B.user.id})).error);
  assert((await anonymous.rpc('cosmetic_appearance_watch',{p_surface:'profile',p_context:A.user.id,p_targets:[A.user.id]})).error);
 });
 await check('refresh rotates the actual token and retains authorized CDC delivery',async()=>{
  const before=(await b.auth.getSession()).data.session.access_token;const r=await b.auth.refreshSession();assert.equal(r.error,null);assert.notEqual(r.data.session.access_token,before);
  await b.realtime.setAuth(r.data.session.access_token);assert.equal((await read(b)).error,null);const n=sb.events.length;await equip('frame',null);await until(()=>sb.events.length>n,'refreshed CDC');await equip('frame',frame.award_id);
 });
 await check('disconnected receiver can rejoin and obtain the current authoritative appearance',async()=>{
  const statusCount=sb.statuses.length;b.testSockets.at(-1).terminate();await equip('chat_bubble',null);await until(()=>sb.statuses.slice(statusCount).some(x=>x.status==='SUBSCRIBED'),'socket reconnect');assert(!(await read(b)).data.items.some(x=>x.slot==='chat_bubble'));
  const n=sb.events.length;await equip('chat_bubble',bubble.award_id);await until(()=>sb.events.length>n,'reconnected CDC');
 });
 await check('signed-out session with its old JWT cannot read the private signal',async()=>{
  const old=(await b.auth.getSession()).data.session.access_token;await b.auth.signOut();
  const r=await fetch(origin+'/rest/v1/cosmetic_invalidations?select=*',{headers:{apikey:bootstrap.anonKey,Authorization:'Bearer '+old}});const body=await r.json();assert(r.status>=400||(Array.isArray(body)&&body.length===0));
 });
}finally{
 for(const c of clients){await c.removeAllChannels();await c.auth.signOut().catch(()=>{});}
 await pool.end();fs.mkdirSync('docs/competitions/evidence/cosmetic-release-2026-10-15',{recursive:true});fs.writeFileSync('docs/competitions/evidence/cosmetic-release-2026-10-15/provider-checks.json',JSON.stringify({transport:'real local GoTrue + PostgREST + Realtime CDC',results},null,2));
}
