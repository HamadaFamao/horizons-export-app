// Disposable QA accounts only. No credentials are written to disk or logged.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createClient} from '@supabase/supabase-js';
const env=Object.fromEntries(['.env','.env.local'].flatMap(p=>fs.readFileSync(p,'utf8').split(/\r?\n/).filter(s=>/^[A-Z_]+=/.test(s)).map(s=>{const i=s.indexOf('=');return[s.slice(0,i),s.slice(i+1).replace(/^['"]|['"]$/g,'')];})));
const url=env.VITE_SUPABASE_URL;assert.equal(new URL(url).hostname,'wymywyrdahtahkfxxkkt.supabase.co');
const keys=JSON.parse(execFileSync(process.execPath,[`${process.env.APPDATA}/npm/node_modules/supabase/dist/supabase.js`,'projects','api-keys','--project-ref','wymywyrdahtahkfxxkkt','--output','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));
const key=(Array.isArray(keys)?keys:keys.api_keys).find(k=>k.name==='service_role')?.api_key;
const options={auth:{persistSession:false,autoRefreshToken:false}},admin=createClient(url,key,options),run=randomUUID(),users=[],root='.vercel/connections-release',events=[];
let passed=0;fs.mkdirSync(root,{recursive:true});
const record=()=>fs.writeFileSync(root+'/live-fixtures.json',JSON.stringify({run,users:users.map(({id,email})=>({id,email}))}));
const check=(value,title)=>{assert.ok(value,title);passed++;console.log('PASS '+title);};
const must=r=>{if(r.error)throw r.error;return r.data;};
const api=async(u,action,body={})=>must(await u.client.rpc('connections_v1',{p_action:action,p_body:body}));
const follow=(u,v,value)=>api(u,'follow',{target:v.id,following:value});
async function subscribe(u){await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Realtime timeout')),20000);u.client.channel('connections-qa-'+u.id).on('postgres_changes',{event:'*',schema:'public',table:'connection_signals',filter:`user_id=eq.${u.id}`},event=>events.push({viewer:u.id,row:event.new})).subscribe(status=>{if(status==='SUBSCRIBED'){clearTimeout(timer);resolve();}});});}
async function signal(u,offset){const until=Date.now()+15000;while(Date.now()<until){if(events.slice(offset).some(e=>e.viewer===u.id))return;await new Promise(r=>setTimeout(r,100));}throw Error('No realtime signal');}
try{
 for(let n=0;n<3;n++){
  const password=randomUUID()+'Aa1!',email=`famo-connections-qa-${run}-${n}@example.com`;
  const data=must(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{name:`Connections QA ${n}`}}));const u={id:data.user.id,email};users.push(u);record();
  must(await admin.from('profiles').update({name:`Connections QA ${n}`,avatar_url:'https://getfamo.com/branding/logo-primary.png',country:'EG',last_seen_at:new Date().toISOString()}).eq('id',u.id));
  u.profile=must(await admin.from('profiles').select('profile_id').eq('id',u.id).single()).profile_id;
  u.client=createClient(url,env.VITE_SUPABASE_ANON_KEY,options);u.token=must(await u.client.auth.signInWithPassword({email,password})).session.access_token;
 }
 const[a,b,c]=users;await Promise.all(users.map(subscribe));let offset=events.length;
 check((await api(a,'stats')).friends===0,'new account starts with zero connections');
 await follow(a,b,true);await signal(b,offset);check(true,'follow arrives through real Supabase Realtime');
 await follow(a,b,true);check((await api(b,'stats')).followers===1,'retry does not duplicate follow or counters');
 check((await api(a,'stats',{profileId:String(b.profile)})).friend_status==='none','one-way follow is not friendship');
 await follow(b,a,true);check((await api(a,'stats')).friends===1,'reciprocal follow creates Friends');
 const list=await api(a,'list',{kind:'friends'});check(list.items[0].id===b.id&&list.items[0].country==='EG'&&list.items[0].is_following,'Friends list returns shared identity and authoritative relationship');
 await follow(a,b,false);check((await api(b,'stats')).following===1&&(await api(b,'stats')).friends===0,'unfollow removes only actor edge');
 must(await admin.from('user_friends').insert({requester_id:a.id,addressee_id:c.id,status:'pending'}));
 check((await api(c,'requests')).items.some(x=>x.requester_id===a.id),'pending legacy request remains accessible');
 check(!!(await a.client.rpc('connections_v1',{p_action:'legacy',p_body:{target:c.id,action:'accept'}})).error,'sender cannot accept their own request');
 await api(c,'legacy',{target:a.id,action:'accept'});await api(c,'legacy',{target:a.id,action:'accept'});check((await api(c,'stats')).friends===1,'recipient acceptance creates mutual follows idempotently');
 check(!!(await a.client.from('user_follows').insert({follower_id:a.id,following_id:b.id})).error,'direct browser follow writes denied');
 check(!!(await a.client.from('user_friends').update({status:'accepted'}).eq('requester_id',a.id)).error,'direct browser friendship forgery denied');
 check(!!(await a.client.rpc('connections_v1',{p_action:'follow',p_body:{target:a.id,following:true}})).error,'self follow denied');
 must(await a.client.from('blocks').insert({blocker:a.id,blocked:c.id}));
 check((await api(a,'stats')).friends===0,'Block removes both follow directions');
 check(!!(await c.client.rpc('connections_v1',{p_action:'follow',p_body:{target:a.id,following:true}})).error,'blocked peer cannot follow');
 check(must(await c.client.from('connection_signals').select('*').eq('user_id',a.id)).length===0,'RLS hides blocked profile signals');
 const anonymous=createClient(url,env.VITE_SUPABASE_ANON_KEY,options);check(!!(await anonymous.rpc('connections_v1',{p_action:'stats',p_body:{profileId:String(a.profile)}})).error,'anonymous Connections access denied');
 const response=await fetch(url+'/functions/v1/creator-collaboration',{method:'POST',headers:{Authorization:'Bearer '+b.token,apikey:env.VITE_SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({action:'creator'}),signal:AbortSignal.timeout(30000)});assert.equal(response.status,200);await follow(a,b,true);
 check((await api(a,'list',{kind:'friends'})).items.find(x=>x.id===b.id)?.creator===true,'Creator badge uses actual Creator Profile');
 const notices=must(await admin.from('notifications').select('id').eq('actor_id',a.id).eq('user_id',b.id).eq('type','follow'));check(notices.length===2,'idempotent retry creates no extra follow notification');
 fs.writeFileSync(root+'/live-results.json',JSON.stringify({passed,run,completed:true},null,2));
}finally{
 for(const u of users){await u.client?.removeAllChannels();await u.client?.auth.signOut();}
 // Delete only exact authenticated QA identities created by this run.
 for(const u of users){const found=must(await admin.auth.admin.getUserById(u.id));assert.equal(found.user.email,u.email);assert.ok(u.email.startsWith('famo-connections-qa-'+run));}
 for(const u of users){for(const [table,column] of [['user_follows','follower_id'],['user_follows','following_id'],['user_friends','requester_id'],['user_friends','addressee_id'],['blocks','blocker'],['blocks','blocked'],['notifications','user_id'],['notifications','actor_id']])must(await admin.from(table).delete().eq(column,u.id));}
 // The private schema is intentionally unavailable through REST. Execute this
 // bounded cleanup using the authenticated Supabase SQL operator, then verify it.
 const ids=users.map(u=>{assert.match(u.id,/^[0-9a-f-]{36}$/);return `'${u.id}'`;}).join(',');
 fs.writeFileSync(root+'/live-cleanup.sql',`begin; do $$begin if exists(select 1 from auth.users where id in (${ids}) and email not like 'famo-connections-qa-${run}-%@example.com') or exists(select 1 from public.profiles where id in (${ids}) and name not like 'Connections QA %') then raise exception 'QA identity mismatch';end if;end$$; delete from famo_private.creator_profiles where user_id in (${ids}); delete from famo_private.collaboration_limits where actor in (${ids}); delete from auth.users where id in (${ids}); delete from public.profiles where id in (${ids}); commit;`);
 assert.equal(fs.readFileSync('supabase/.temp/project-ref','utf8').trim(),'wymywyrdahtahkfxxkkt');
 execFileSync(process.execPath,[`${process.env.APPDATA}/npm/node_modules/supabase/dist/supabase.js`,'db','query','--linked','--file',root+'/live-cleanup.sql'],{stdio:['ignore','pipe','pipe']});
 assert.equal(must(await admin.from('profiles').select('id').in('id',users.map(u=>u.id))).length,0);
 fs.writeFileSync(root+'/live-cleanup.json',JSON.stringify({run,removed:users.map(u=>u.id)}));
 console.log('PASS disposable QA accounts and private dependencies removed');
}
