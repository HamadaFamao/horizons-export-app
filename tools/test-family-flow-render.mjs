import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';
import { build } from 'esbuild';
import { mkdir,unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
await mkdir('.vercel',{recursive:true});const output=path.resolve('.vercel/flow-render.mjs');
await build({stdin:{contents:"export {FamilyMeetingAnnouncementsView as View} from './src/components/family/FamilyMeetingAnnouncements.jsx';export {default as Entry} from './src/components/family/FamilyChatEntry.jsx';",resolveDir:process.cwd(),loader:'js'},outfile:output,bundle:true,format:'esm',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'preparation-render',setup(b){
  const fixtures={'@/contexts/AuthContext':'export const useAuth=()=>({family:globalThis.flowFamily??null});','@/hooks/useMeetingPreparation':'export default ()=>({});','@/lib/supabaseClient':'export const supabase={};','react-i18next':'export const useTranslation=()=>({i18n:{language:"en"}});'};
  b.onResolve({filter:/.*/},a=>fixtures[a.path]?{path:a.path,namespace:'fixture'}:undefined);b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:fixtures[a.path],loader:'js'}));
  b.onResolve({filter:/^@\//},a=>{const base=path.resolve('src',a.path.slice(2));return{path:[base,base+'.jsx',base+'.js'].find(p=>existsSync(p))||base};});
}}]});

const {View,Entry}=await import(pathToFileURL(output));await unlink(output);
const family={id:'f',name:'Famo1'},plan={id:'p',title:'Creative planning',creator_name:'Joe',starts_at:'2026-09-12T12:30:00Z',time_zone:'UTC',mode:'scheduled',status:'upcoming',pinned:true};
const render=(props={})=>renderToStaticMarkup(React.createElement(StaticRouter,null,React.createElement(View,{family,state:{plans:[plan],server_now:'2026-09-12T12:00:00Z'},...props})));
test('system announcement shows creator/title/time/countdown and remains pinned for every pending plan',()=>{
 const html=render({state:{plans:[plan,{...plan,id:'p2'},{...plan,id:'p3'}],server_now:'2026-09-12T12:00:00Z'}});assert.match(html,/Joe scheduled a meeting/);assert.match(html,/System announcement/);assert.match(html,/Meeting starts in 30 minutes/);assert.equal((html.match(/meeting-invitation--upcoming/g)||[]).length,3);assert.match(html,/disabled=""[^>]*>Join meeting/);
});
test('live system announcement opens exact room; ended meetings unpin but remain in Events',()=>{
 const live=render({state:{plans:[{...plan,status:'live',meeting_id:'room-id'}]}});assert.match(live,/family-meeting&amp;meeting=room-id/);
 const state={plans:[{...plan,pinned:false,status:'finished'}]};assert.equal(render({state}),'');const events=render({state,events:true});assert.match(events,/Family Events/);assert.match(events,/Meeting Finished/);assert.ok(!events.includes('>Join meeting<'));
});
test('Events null Family/loading/error states and Arabic titles render safely',()=>{
 assert.equal(render({family:null}),'');assert.match(render({family:null,events:true}),/Join a Family/);assert.match(render({state:{loading:true},events:true}),/Loading meetings/);assert.match(render({state:{error:new Error('offline')},events:true}),/Try again/);
 assert.match(render({ar:true}),/dir="rtl"/);assert.ok(!render({state:{plans:[{...plan,title:'<script>bad</script>'}]}}).includes('<script>'));
});
test('Messages Family entry is exactly one direct Chat link and absent for no-Family users',()=>{
 const entry=()=>renderToStaticMarkup(React.createElement(StaticRouter,null,React.createElement(Entry)));
 globalThis.flowFamily=family;const html=entry();assert.match(html,/href="\/profile\?space=family-chat"/);assert.match(html,/Family Chat/);assert.match(html,/Famo1/);assert.ok(!html.includes('family-hq'));globalThis.flowFamily=null;assert.equal(entry(),'');
});
