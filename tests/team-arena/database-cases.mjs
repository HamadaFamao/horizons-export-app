import {preparationCases} from './preparation-database.mjs';
import assert from 'node:assert/strict';import {teamArenaCommand} from '../../supabase/functions/famo-live-pk/arena.mjs';
export async function arenaCases({sql,cmd,uid,bids,readyBody,read,refresh,cancel,versions}){
 const controller=teamArenaCommand({enabled:()=>true,command:(actor,action,body)=>cmd(Number(actor.slice(-12)),action,body)});
 const arena=p=>controller(uid(1),'team_arena_read',{broadcastId:bids[0],pkId:p.id});
 async function pending(){await refresh();const invitation=await cmd(1,'lobby_invite',{rivalId:bids[1],duration:60});await cmd(2,'accept',{pkId:invitation.session.id});let p=(await read(1))[0];await cmd(1,'lobby_expand',{pkId:p.id,revision:p.revision});p=(await read(1))[0];for(const n of [3,4]){const slot=p.slots.find(q=>q.status==='empty').slot;await cmd(1,'team_invite',{pkId:p.id,revision:p.revision,slot,rivalId:bids[n-1]});p=(await read(1))[0];const q=p.slots.find(q=>q.host_id===uid(n));await cmd(n,'team_accept',{pkId:p.id,revision:p.revision,slot:q.slot,invitationId:q.invitation_id});p=(await read(1))[0];}await cmd(1,'lobby_assign',{pkId:p.id,revision:p.revision,teamA:[uid(1),uid(4)]});p=(await read(1))[0];await cmd(1,'lobby_start_team',{pkId:p.id,revision:p.revision});p=(await read(1))[0];for(let n=1;n<=4;n++)await cmd(n,'team_ready',readyBody(p,n));p=(await read(1))[0];await sql("update famo_private.live_pk_sessions set team_countdown_until=clock_timestamp()-interval '1 second' where id='"+p.id+"'");return (await read(1))[0];}
 if(process.env.D2_ONLY){await preparationCases({sql,cmd,uid,bids,pending,read,cancel,versions});return;}
 let p=await pending(),m=await arena(p);assert.equal(m.state,'media_pending');assert.equal(m.hosts.length,4);assert.equal(m.rosterRevision,p.revision);assert.equal(m.battle.startsAt,null);assert.equal(m.scoring.teamTotals,null);
 const concurrent=await Promise.all(Array.from({length:6},()=>arena(p)));assert.equal(concurrent.every(x=>x.pkId===p.id),true);
 for(const t of ['pk_shared_exports','pk_shared_observers','live_pk_exports','live_pk_observers','live_pk_gifts'])assert.equal(await sql('select count(*) from famo_private.'+t),'0');
 await assert.rejects(controller(uid(6),'team_arena_read',{broadcastId:bids[5],pkId:p.id}),/pk_(?:arena_)?unavailable/);
 versions.set(uid(2),'arenaNewSid');await assert.rejects(arena(p),/pk_(?:arena_)?unavailable/);assert.equal((await read(1))[0].state,'assembled');await cancel(1,(await read(1))[0]);
 p=await pending();await sql("insert into public.blocks values('"+uid(2)+"','"+uid(3)+"')");await assert.rejects(arena(p),/pk_(?:arena_)?unavailable/);assert.equal(await sql("select state from famo_private.live_pk_sessions where id='"+p.id+"'"),'cancelled');await sql('delete from public.blocks');
 p=await pending();await sql("update famo_private.live_pk_sessions set setup_until=clock_timestamp()-interval '1 second' where id='"+p.id+"'");await assert.rejects(arena(p),/pk_(?:arena_)?unavailable/);assert.equal(await sql('select count(*) from famo_private.live_pk_reservations'),'0');
 await preparationCases({sql,cmd,uid,bids,pending,read,cancel,versions});
 console.log('PASS D1 installed Stage B authority: exact media_pending projection, concurrent reads, outsider denial, SID invalidation, pairwise revocation, TTL, zero media/scoring resources');
}
