import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';
import { build } from 'esbuild';
import { mkdir, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
await mkdir('.vercel',{recursive:true});
const output=path.resolve('.vercel/family-meeting-render.mjs');
await build({stdin:{contents:"export {default,FamilyMeetingView} from './src/components/family/FamilyMeetingRoom.jsx'; export {default as Install} from './src/components/PwaInstallButton.jsx';",resolveDir:process.cwd(),loader:'js'},outfile:output,bundle:true,format:'esm',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'isolated-meeting-view',setup(b){
  const fixtures={
    '@/hooks/useMeetingPreparation':'export default ()=>({data:null,loading:true});',
    '@/lib/supabaseClient':'export const supabase={};',
    '@/contexts/AuthContext':'export const useAuth=()=>({user:{id:"leader"}});',
    '@/hooks/useFamilyMeeting':'export default ()=>({data:null,loading:false});',
    'react-i18next':'export const useTranslation=()=>({i18n:{language:"en"}});',
    'react-helmet':'export const Helmet=()=>null;',
  };
  b.onResolve({filter:/.*/},a=>fixtures[a.path]?{path:a.path,namespace:'fixture'}:undefined);
  b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:fixtures[a.path],loader:'js'}));
  b.onResolve({filter:/^@\//},a=>{const base=path.resolve('src',a.path.slice(2));return {path:[base,base+'.jsx',base+'.js'].find(p=>existsSync(p))||base};});
}}]});
const {FamilyMeetingView,default:Room,Install}=await import(pathToFileURL(output)); await unlink(output);
const family={id:'f',name:'Famo1'};
const members=[{user_id:'leader',name:'Joe',role:'leader'},{user_id:'member',name:'Member',role:'member'},{user_id:'moderator',name:'Moderator',role:'moderator'}];
const state=(role='member',active=false)=>({data:{role,meeting:active?{id:'m',title:'Family Meeting'}:null,participants:active?members:[],self:{joined:false}},loading:false,pending:'',error:null,run:()=>{},refresh:()=>{}});
const render=(s,ar=false)=>renderToStaticMarkup(React.createElement(StaticRouter,null,React.createElement(FamilyMeetingView,{family,userId:s.data?.role==='leader'?'leader':'member',state:s,ar,onBack:()=>{}})));
test('waiting leader can start; members and moderators wait without leader actions',()=>{
  assert.match(render(state('leader')),/>Start Meeting</);
  for(const role of ['member','moderator']) {const html=render(state(role));assert.match(html,/Waiting for the Family Leader/);assert.ok(!html.includes('>Start Meeting<'));}
});
test('active meeting renders real profile cards and leader-only controls',()=>{
  const leader=render(state('leader',true));assert.match(leader,/>End meeting</);assert.match(leader,/aria-label="Mute Member"/);assert.match(leader,/aria-label="Remove Moderator"/);
  for(const role of ['member','moderator']) {const html=render(state(role,true));assert.equal((html.match(/class="meeting-person"/g)||[]).length,3);assert.ok(!html.includes('>End meeting<')&&!html.includes('aria-label="Mute '));assert.match(html,/>Join meeting</);}
});
test('custom meeting titles survive Arabic rendering and stale invitation links cannot join another meeting',()=>{
  const s=state('member',true);s.data.meeting.title='مراجعة التصميم';assert.match(render(s,true),/مراجعة التصميم/);
  const html=renderToStaticMarkup(React.createElement(StaticRouter,null,React.createElement(FamilyMeetingView,{family,userId:'member',state:s,invitationMeetingId:'old-meeting'})));
  assert.match(html,/This meeting has finished or changed/);assert.ok(!html.includes('>Join meeting<'));
});
test('joined, removed and unavailable states render without guessing membership',()=>{
  const joined=state('member',true);joined.data.self.joined=true;joined.media={status:'connected',participants:[],canPlayAudio:true};assert.match(render(joined),/>Leave meeting</);
  const removed=state('member',true);removed.data.self.removed=true;assert.match(render(removed),/removed you from this meeting/);
  assert.match(render({data:null,loading:true}),/Opening your meeting room/);
  assert.match(render({data:null,loading:false,error:{message:'family_membership_required'}}),/Your Family access has changed/);
  const noFamily=renderToStaticMarkup(React.createElement(StaticRouter,null,React.createElement(Room,{family:null})));assert.match(noFamily,/Every Family deserves a home/);
});
test('live controls expose sharing requests, background and recording controls in Arabic',()=>{
  const s=state('member',true);s.media={status:'connected',participants:[{user_id:'member',microphone:true,camera:false,speaking:true}],canPlayAudio:true};
  const html=render(s);assert.match(html,/>Speaking</);assert.match(html,/>Microphone On</);assert.match(html,/>\s*Camera Off</);assert.match(html,/aria-pressed="true"/);assert.match(html,/>Request Screen Sharing</);assert.ok(!html.includes('>Record meeting<'));assert.match(html,/This browser cannot share its screen/);
  assert.match(render(state('member'),true),/dir="rtl"/);
});

test('screen sharing gives the presenter the main stage without changing member roles',()=>{
  const s=state('leader',true);s.data.screen={active:{id:'grant',identity:'family-screen:grant',user_id:'member',name:'Maya'}};
  s.media={status:'connected',participants:members,canPlayAudio:true,screens:[{identity:'family-screen:grant',track:{}}]};
  const html=render(s);assert.match(html,/family-meeting--sharing/);assert.match(html,/aria-label="Maya — shared screen"/);assert.match(html,/>Stop sharing</);assert.match(html,/>Invite Member to Share</);assert.equal((html.match(/class="meeting-person"/g)||[]).length,3);
});
test('other members can watch but cannot stop or invite; a presenter can stop their own screen',()=>{
  const s=state('member',true);s.media={status:'connected',participants:members,canPlayAudio:true};s.data.screen={active:{id:'grant',identity:'family-screen:grant',user_id:'leader',name:'Joe'}};
  const viewer=render(s);assert.ok(!viewer.includes('>Stop sharing<'));assert.ok(!viewer.includes('>Invite Member to Share<'));assert.match(viewer,/Request Screen Sharing/);
  s.data.screen.active.user_id='member';assert.match(render(s),/>Stop sharing</);
});
test('after screen stop the normal room and microphone/camera controls stay available',()=>{
  const s=state('member',true);s.media={status:'connected',participants:members,canPlayAudio:true};s.data.screen={active:null,event:{reason:'leader_stopped',at:new Date().toISOString()}};
  const html=render(s);assert.ok(!html.includes('family-meeting--sharing'));assert.match(html,/The meeting host stopped screen sharing/);assert.match(html,/>Leave meeting</);assert.match(html,/>Microphone</);assert.match(html,/>Camera</);
});
test('pending device permission is explained and Leave remains available during an API failure',()=>{
  const s=state('member',true);s.error={message:'meeting_media_unavailable'};s.media={status:'connected',participants:[],devicePending:'microphone',canPlayAudio:true};
  const html=render(s);assert.match(html,/Starting your microphone/);assert.match(html,/keep listening/);assert.ok(!/disabled[^>]*>[^<]*Leave meeting/.test(html));
});
test('the floating install prompt never covers meeting controls and remains available elsewhere',()=>{
  const install=location=>renderToStaticMarkup(React.createElement(StaticRouter,{location},React.createElement(Install)));
  assert.equal(install('/profile?space=family-meeting'),'');
  assert.match(install('/profile'),/Install Famo app/);
  assert.match(install('/profile?space=family-studio'),/Install Famo app/);
});
