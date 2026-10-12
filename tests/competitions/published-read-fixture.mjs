// Synthetic lifecycle/account/wallet setup only. Every score comes from a real Gift call.
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installGiftAcceptance,functionSnapshotSQL,existingAuthoritySQL} from '../../server/competitions/local-candidate/install-gift-acceptance.mjs';
import {createLocalAcceptedCompetitionAdapter} from '../../server/competitions/local-candidate/accepted-adapter.mjs';
export async function publishedReadFixture({activeDurationMs=90000}={}){
 const f=await fullAuthFixture(),q=(s,p)=>f.db.pool.query(s,p);
 try{
  const installed=await installGiftAcceptance(f.db);
  const authority=await q(existingAuthoritySQL),functions=await q(functionSnapshotSQL);
  const actors=[];
  for(let n=0;n<52;n++){
   const result=await f.auth('/signup',{data:{email:'rival'+n+'@competition.test',password:randomBytes(24).toString('base64url')}});
   assert.equal(result.status,200);actors.push(result.data.user.id);
   await f.auth('/logout',{token:result.data.access_token,method:'POST'});
  }
  const c=await f.db.pool.connect();
  try{
   await c.query('begin;set local session_replication_role=replica');
   for(const [n,id]of actors.entries())await c.query('insert into profiles(id,profile_id,name,isadmin,is_blocked) values($1,$2,$3,false,false)',[id,95000+n,'Private rival '+n]);
   for(const id of [...actors,...Object.values(f.users).map(u=>u.id)])await c.query('insert into wallets(user_id,coins,gems,level,xp) values($1,100000,100,1,0)',[id]);
   await c.query("insert into famo_private.quality_gate_config(singleton,enabled) values(true,false) on conflict(singleton) do nothing");
   await c.query('commit');
  }finally{await c.query('rollback');c.release();}
  const cycle=async({title,state='active',start=-60000,end=3600000,gift=1,date})=>{
   const id=randomUUID(),c=await f.db.pool.connect();
   try{
    await c.query('begin');
    await c.query(`insert into famo_competitions.cycles(id,series_id,cycle_date,title,timezone,starts_at,ends_at,featured_gift_id,gift_snapshot,banner)
     values($1,$2,$3,$4,'UTC',clock_timestamp()+$5*interval '1 millisecond',clock_timestamp()+$6*interval '1 millisecond',$7,$8,
     '{}')`,
     [id,f.seriesId,date,title,start,end,gift,JSON.stringify({name_en:gift===1?'Rose':'Star',name_ar:gift===1?'وردة':'نجمة',icon_url:null,private_catalog_field:'must not leak'})]);
    for(const mode of ['sender','receiver'])await c.query('insert into famo_competitions.reward_tiers(competition_id,mode,rank_from,rank_to,rewards) values($1,$2,1,10,$3)',
     [id,mode,JSON.stringify(mode==='sender'?[{kind:'coins',amount:100}]:[{kind:'vip',tier:2,days:7}])]);
    // There is no publish endpoint. Prepare synthetic lifecycle rows only, then restore guard.
    await c.query('alter table famo_competitions.cycles disable trigger competition_cycle_guard');
    await c.query('update famo_competitions.cycles set state=$2 where id=$1',[id,state]);
    await c.query('alter table famo_competitions.cycles enable trigger competition_cycle_guard');
    await c.query('insert into famo_competitions.acceptance_windows(competition_id) values($1)',[id]);
    await c.query('commit');return id;
   }catch(e){await c.query('rollback');throw e;}finally{c.release();}
  };
  const active=await cycle({title:'Local Weekly Rose',date:'2031-01-05',end:activeDurationMs});
  const upcoming=await cycle({title:'Next week · Star',state:'scheduled',start:3600000,end:7200000,gift:2,date:'2031-01-12'});
  const send=async(actor,key=randomUUID(),{gift=1,rollback=false}={})=>{
   const c=await f.db.pool.connect();
   try{
    await c.query('begin;set local role authenticated');
    await c.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);
    const result=(await c.query('select public.send_gift_request($1,$2,$3::jsonb) result',
     [key,'profile',JSON.stringify({p_gift_id:gift,p_receiver_id:f.users.editor.id})])).rows[0].result;
    await c.query(rollback?'rollback':'commit');return result;
   }catch(e){await c.query('rollback');throw e;}finally{c.release();}
  };
  for(const actor of actors)await send(actor);
  await send(f.users.ordinary.id);
  const adapter=createLocalAcceptedCompetitionAdapter(f.db,{seriesId:f.seriesId});
  return {...f,active,upcoming,actors,cycle,send,adapter,installedGift:installed,
   assertAuthority:async()=>{assert.deepEqual((await q(existingAuthoritySQL)).rows,authority.rows);
    const sorted=rows=>rows.sort((a,b)=>(a.schema+a.name+a.arguments).localeCompare(b.schema+b.name+b.arguments));
    assert.deepEqual(sorted((await q(functionSnapshotSQL)).rows),sorted(functions.rows));}};
 }catch(e){await f.stop();throw e;}
}
