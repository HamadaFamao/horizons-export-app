import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleInstant, scheduleFields, invitationStatus, preparationError, watchMeetingPreparation } from '../src/lib/familyMeetingPreparation.js';
import { meetingRequest } from '../supabase/functions/family-meeting/core.mjs';
const now=Date.parse('2026-09-12T12:00:00Z');
const plan={id:'plan',title:'Weekly Planning',starts_at:'2026-09-12T12:30:00Z',time_zone:'Europe/Oslo',status:'upcoming'};
test('schedules convert IANA local time to UTC and back in different seasons and half-hour zones',()=>{
  assert.equal(scheduleInstant('2026-09-13','14:00','Europe/Oslo',now),'2026-09-13T12:00:00Z');
  assert.equal(scheduleInstant('2026-12-13','14:00','Europe/Oslo',now),'2026-12-13T13:00:00Z');
  assert.equal(scheduleInstant('2026-09-13','14:00','Asia/Kolkata',now),'2026-09-13T08:30:00Z');
  assert.deepEqual(scheduleFields('2026-12-13T13:00:00Z','Europe/Oslo'),{date:'2026-12-13',time:'14:00'});
});
test('invalid, skipped, repeated and past local times cannot be silently shifted',()=>{
  for(const [date,time,zone] of [['2027-03-28','02:30','Europe/Oslo'],['2026-10-25','02:30','Europe/Oslo'],['2027-02-30','12:00','UTC'],['2027-01-01','25:00','UTC'],['2027-01-01','12:00','bad/zone']])assert.throws(()=>scheduleInstant(date,time,zone,now),/meeting_schedule_invalid/);
  assert.throws(()=>scheduleInstant('2026-09-12','12:00','UTC',now),/meeting_schedule_past/);
});
test('visual reminders cross 30-minute and 5-minute boundaries without starting the room',()=>{
  assert.equal(invitationStatus(plan,now,false,'UTC').detail,'Meeting starts in 30 minutes.');
  assert.equal(invitationStatus(plan,now+25*60000,false,'UTC').detail,'Meeting starts in 5 minutes.');
  assert.equal(invitationStatus(plan,now+30*60000,false,'UTC').label,'Ready to begin');
  assert.equal(invitationStatus(plan,now+86400000,false,'UTC').kind,'upcoming');
});
test('Today and Tomorrow use calendar days in the viewer timezone, including midnight',()=>{
  const midnight=Date.parse('2026-09-12T23:50:00Z');
  const next={...plan,starts_at:'2026-09-13T01:00:00Z'};
  assert.equal(invitationStatus(next,midnight,false,'UTC').label,'Tomorrow');
  assert.equal(invitationStatus(next,midnight,false,'Europe/Oslo').label,'Today');
});
test('live and finished states come from the server lifecycle; errors remain friendly in both languages',()=>{
  assert.equal(invitationStatus({...plan,status:'live'},now).label,'Live Now');
  assert.equal(invitationStatus({...plan,status:'finished'},now,true).label,'اللقاء انتهى');
  for(const key of ['meeting_schedule_invalid','meeting_plan_changed','meeting_already_active'])assert.ok(preparationError({message:key},true));
  assert.ok(!preparationError({message:'private SQL information'}).includes('SQL'));
});
function feedFixture(){
  const calls=[],pending=[],states=[],listeners=new Map();let tick,aborted=false;
  const page={hidden:false,addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n)};
  const view={addEventListener:page.addEventListener,removeEventListener:page.removeEventListener,setInterval:f=>{tick=f;return 1;},clearInterval:()=>{},setTimeout:()=>2,clearTimeout:()=>{}};
  const client={rpc:(_,args)=>({abortSignal:signal=>{signal.addEventListener('abort',()=>{aborted=true;});calls.push(args);return new Promise(resolve=>pending.push(resolve));}})};
  const controller=watchMeetingPreparation({client,familyId:'family',onState:s=>states.push(s),page,view,now:()=>now});
  return{controller,calls,states,page,listeners,tick:()=>tick(),aborted:()=>aborted,async reply(data,error=null){pending.shift()({data,error});await new Promise(r=>setImmediate(r));}};
}
const feed={family_id:'family',role:'leader',plans:[plan],server_now:new Date(now).toISOString()};
test('preparation polls serialize with edits so stale reads cannot undo a save',async()=>{
  const f=feedFixture();const saving=f.controller.run('create',{p_plan_id:'new'});assert.equal(f.calls.length,1);
  await f.reply(feed);assert.equal(f.calls[1].p_action,'create');f.tick();assert.equal(f.calls.length,2);
  await f.reply({...feed,plans:[plan,{...plan,id:'new'}]});assert.equal((await saving).plans.length,2);assert.equal(f.states.at(-1).data.plans.length,2);f.controller.stop();
});
test('hidden feeds pause, focus refreshes, errors clear revoked Family data, and unmount aborts requests',async()=>{
  const f=feedFixture();await f.reply(feed);f.page.hidden=true;f.tick();assert.equal(f.calls.length,1);
  f.page.hidden=false;f.listeners.get('focus')();await f.reply(null,{message:'family_membership_required'});assert.equal(f.states.at(-1).data,null);
  f.tick();f.controller.stop();const count=f.states.length;await f.reply(feed);assert.equal(f.states.length,count);assert.equal(f.aborted(),true);assert.equal(f.listeners.size,0);
});
test('gateway sends plan ID only to the start transaction and rejects malformed or non-start plan requests',async()=>{
  const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;const calls=[];
  const deps={actor:id(1),body:{familyId:id(101),action:'start',planId:id(201)},db:async args=>{calls.push(args);return{state:{role:'leader',meeting:null,participants:[],self:{}},jobs:[]};},live:async()=>({}),sign:()=>{throw Error('unexpected token');}};
  await meetingRequest(deps);assert.equal(calls.find(c=>c.p_action==='start').p_plan_id,id(201));assert.equal(calls[0].p_plan_id,undefined);
  for(const body of [{...deps.body,planId:'bad'},{...deps.body,action:'connect'}])await assert.rejects(()=>meetingRequest({...deps,body}),/meeting_action_invalid/);
});
