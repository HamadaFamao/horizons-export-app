import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fullAuthFixture} from './full-auth-fixture.mjs';
export async function viewSecurityFixture(options={}){
 const f=await fullAuthFixture({a11FullComposition:true,a11AdvisorFixes:true,...options});
 try{
  const ids={rooms:{public:randomUUID(),locked:randomUUID(),hidden:randomUUID(),archived:randomUUID()},family:randomUUID(),bannedFamily:randomUUID(),chat:randomUUID()};
  const c=await f.db.pool.connect();
  try{
   await c.query('begin;set local role postgres');
   await c.query("update profiles set avatar_url='https://synthetic.invalid/avatar/'||profile_id::text,name='Synthetic '||profile_id::text");
   await c.query("update profiles set avatar_url=null,is_vip=true,vip_number=2,vip_until=now()+interval '7 days' where id=$1",[f.users.viewer.id]);
   for(const [name,id] of Object.entries(ids.rooms)){
    await c.query("insert into live_rooms(id,owner_user_id,title,status,visibility,is_locked,max_mics,avatar_url) values($1,$2,$3,$4,$5,$6,4,'https://synthetic.invalid/room-cover')",[id,f.users[name==='locked'?'expiry':name==='hidden'?'ordinary':'owner'].id,'Synthetic '+name,name==='archived'?'archived':'active',name==='hidden'?'hidden':'public',name==='locked']);
    if(name!=='archived')await c.query("insert into live_room_participants(room_id,user_id,admitted_at) values($1,$2,clock_timestamp())",[id,f.users.editor.id]);
    await c.query("insert into live_room_mic_requests(room_id,user_id,note,status) values($1,$2,$3,'pending')",[id,f.users.editor.id,'PRIVATE_NOTE_'+name]);
    await c.query("insert into live_room_gift_events(room_id,sender_id,receiver_id,gift_id,coins_spent,gems_awarded) values($1,$2,$3,1,10,5)",[id,f.users.editor.id,f.users.viewer.id]);
   }
   await c.query("insert into agencies(id,name,owner_user_id,is_active,banned_at,ban_reason) values($1,'Synthetic active',$3,true,null,null),($2,'Synthetic banned',$4,false,now(),'PRIVATE_BAN_REASON')",[ids.family,ids.bannedFamily,f.users.owner.id,f.users.owner.id]);
   await c.query("insert into agency_memberships(agency_id,user_id) values($1,$2),($1,$3),($4,$5)",[ids.family,f.users.owner.id,f.users.editor.id,ids.bannedFamily,f.users.expiry.id]);
   await c.query('insert into agency_chats(id,agency_id,agent_profile_id) select $1,$2,profile_id from profiles where id=$3',[ids.chat,ids.family,f.users.owner.id]);
   await c.query("insert into recharge_agents(id,user_id,profile_id,name,contact_info,is_active) overriding system value select 7001,id,profile_id,'Synthetic agent','PRIVATE_CONTACT',true from profiles where id=$1",[f.users.editor.id]);
   await c.query("insert into posts(id,user_id,type,caption,visibility,is_public) overriding system value values(7001,$1,'text','PUBLIC_POST','public',true),(7002,$1,'text','PRIVATE_POST','private',false)",[f.users.editor.id]);
   await c.query("insert into live_room_messages(room_id,sender_user_id,content_type,content) values($1,$2,'text','PRIVATE_ROOM_MESSAGE')",[ids.rooms.locked,f.users.editor.id]);
   await c.query("insert into famo_private.quality_gate_config(singleton,enabled,existing_before) values(true,true,'2000-01-01') on conflict(singleton) do update set enabled=true,existing_before='2000-01-01'");
   await c.query('commit');
  }finally{await c.query('rollback');c.release();}
  const sessions={};
  const login=async name=>{const r=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(r.status,200);sessions[name]=r.data;};
  for(const n of ['owner','editor','ordinary','viewer','expiry'])await login(n);
  const rest=async(path,name='ordinary',method='GET',data)=>{
   const r=await fetch(f.restURL+path,{method,headers:{...(name?{Authorization:'Bearer '+sessions[name].access_token}:{}),'Content-Type':'application/json',Prefer:'return=representation'},
    body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(15000)});
   const raw=await r.text();return {status:r.status,data:raw?JSON.parse(raw):null};
  };
  return {...f,ids,sessions,rest,login};
 }catch(e){await f.stop();throw e;}
}
