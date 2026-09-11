// Isolated UI review with synthetic records; no production auth or network client.
import { createServer, transformWithEsbuild } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
const entry = `import React from 'react';import{createRoot}from'react-dom/client';import{BrowserRouter,useLocation}from'react-router-dom';import Management from '/src/components/family/FamilyManagement.jsx';import Chat from '/src/components/AgencyChatSection.jsx';import HQ from '/src/components/family/FamilyHeadquarters.jsx';import{people,actor}from'/family-fixture-data.js';import'/src/index.css';
function Preview(){const location=useLocation();const q=new URLSearchParams(location.search);return <main style={{maxWidth:1100,margin:'auto',padding:16}}><p style={{padding:12,background:'#faf4e9'}}>Local UI fixture · synthetic Family · no live messages or role changes</p><nav style={{display:'flex',gap:16,padding:12,flexWrap:'wrap'}}><a href='/?view=management'>Leader management</a><a href='/?view=chat'>Leader chat</a><a href='/?view=chat&role=member'>Member chat</a><a href='/?view=chat&role=member&restricted'>Member restricted</a><a href='/?view=chat&role=moderator&restricted'>Moderator restricted</a></nav>{q.get('view')==='chat'?<Chat embedded={false} profile={people[actor()]}/>:q.get('space')==='family-hq'?<HQ family={{id:'fixture',name:'The Kindred Family'}}/>:<Management profile={{...people[actor()],family_code:'123456'}}/>}</main>};createRoot(document.getElementById('root')).render(<BrowserRouter><Preview/></BrowserRouter>);`;
const data = `export const actor=()=>({member:2,moderator:1}[new URLSearchParams(location.search).get('role')]??0);
export const people=[{id:'leader',user_id:'leader',profile_id:1,name:'Alex',avatar_url:null},{id:'mod',user_id:'mod',profile_id:2,name:'Noor',avatar_url:null},{id:'member',user_id:'member',profile_id:3,name:'Sam',avatar_url:null}];
let mods=['mod'];let restricted=new URLSearchParams(location.search).has('restricted');
const family={id:'fixture',name:'The Kindred Family',owner_user_id:'leader',ownerUserId:'leader',agency_code:'123456',is_active:true};
const role=p=>p.id==='leader'?'leader':mods.includes(p.id)?'moderator':'member';
let messages=[{id:1,chat_id:'chat',sender_profile_id:3,content_type:'text',content:'Which idea should we work on together?',created_at:new Date().toISOString()},{id:2,chat_id:'chat',sender_profile_id:2,content_type:'text',content:'Let’s share our sketches here.',created_at:new Date().toISOString()}];
const listeners=new Set();const notify=payload=>{for(const listener of listeners)if(listener.filter.table==='agency_messages'&&listener.filter.event===payload.event)listener.fn({new:payload.row});else if(listener.filter.table!=='agency_messages')listener.fn({new:payload.row});};
export const useAuth=()=>({user:people[actor()],family:{...family,isLeader:actor()===0},refreshFamily:async()=>{},familyLoading:false});
const memberRows=()=>people.map((p,i)=>({...p,joined_at:'2026-08-01',withdrawal_method:'agent',total_gems:25000+i*15000,gems_before_join:5000,carried_over_gems:2000,gems_after_join:18000+i*15000,agent_share_gems:i*3000,withdrawable_gems:20000+i*10000,payout_usd:11}));
export const supabase={auth:{getUser:async()=>({data:{user:people[actor()]}})},removeChannel:ch=>{for(const l of ch.rows)listeners.delete(l);},channel:()=>({rows:[],on(event,filter,fn){const l={filter,fn};this.rows.push(l);listeners.add(l);return this;},subscribe(){return this;}}),
async rpc(name,args={}){let result=null;
if(name==='get_family_chat_context')result={family_id:'fixture',chat_id:'chat',role:role(people[actor()]),moderators_only:restricted,members:people.map(p=>({...p,role:role(p)}))};
if(name==='set_family_moderator'){mods=args.p_enabled?[...new Set([...mods,args.p_user_id])]:mods.filter(m=>m!==args.p_user_id);notify({event:'UPDATE',row:{}});}
if(name==='set_family_chat_mode'){restricted=args.p_moderators_only;notify({event:'UPDATE',row:{}});}
if(name==='get_my_agency_chat_id'||name==='get_or_create_agency_chat')result='chat';
if(name==='delete_agency_message'){messages=messages.map(m=>m.id===args.p_message_id?{...m,deleted_at:new Date().toISOString(),content:null}:m);notify({event:'UPDATE',row:messages.find(m=>m.id===args.p_message_id)});result={success:true};}
if(['get_agency_members_breakdown','get_agency_members_public'].includes(name))result=memberRows();
if(name==='list_agency_join_requests_for_dashboard')result=[];
if(name==='get_withdrawable_gems')result=[{withdrawable_gems:10000,payout_usd:5,next_tier_gems:15000,gems_needed:3000,next_tier_usd:8}];
return {data:result,error:null};},
from(table){let filters=[],single=false,action=null;const q={select(){return q},eq(k,v){filters.push(row=>row[k]===v);return q},is(k,v){filters.push(row=>(row[k]??null)===v);return q},in(k,v){filters.push(row=>v.includes(row[k]));return q},order(){return q},limit(){return q},maybeSingle(){single=true;return q},single(){single=true;return q},insert(row){action=row;return q},then(resolve,reject){let rows=[];
if(table==='profiles')rows=people;
if(table==='agencies')rows=[family];
if(table==='agency_memberships')rows=people.map(p=>({agency_id:'fixture',user_id:p.id,left_at:null}));
if(table==='agency_messages'){if(action){const row={...action,id:messages.length+1,created_at:new Date().toISOString()};messages.push(row);notify({event:'INSERT',row});rows=[row];}else rows=[...messages].reverse();}
if(table==='agency_withdrawal_cycles')rows=[{id:'cycle',agency_user_id:'leader',status:'open',cycle_month:'2026-09-01',locked_gems:12500,locked_usd:5,agent_earned_gems:12000,agent_earned_usd:6,members_gems:50000}];
if(table==='agency_payout_tiers')rows=[{id:1,is_active:true,min_gems:10000,max_gems:14999,payout_usd:5},{id:2,is_active:true,min_gems:15000,max_gems:19999,payout_usd:8},{id:3,is_active:true,min_gems:20000,max_gems:null,payout_usd:11}];
rows=rows.filter(row=>filters.every(f=>f(row)));return Promise.resolve({data:single?rows[0]||null:rows,error:null}).then(resolve,reject);}};return q;}};`;
const server=await createServer({configFile:false,root:process.cwd(),cacheDir:'node_modules/.vite-family-ux-preview',server:{host:'127.0.0.1',port:3007,strictPort:true},resolve:{alias:{'@':path.resolve('src')}},optimizeDeps:{entries:[],include:['react','react-dom/client','react-router-dom']},plugins:[{name:'family-ux-fixture',enforce:'pre',resolveId(source){
  if(source==='/family-fixture.jsx')return '\0family-fixture.jsx';
  if(source==='/family-fixture-data.js'||/[/\\](supabaseClient|AuthContext)(\.jsx?)?$/.test(source))return '\0family-fixture-data';
  if(source==='react-i18next')return '\0fixture-language';
},load(id){if(id==='\0family-fixture.jsx')return entry;if(id==='\0family-fixture-data')return data;if(id==='\0fixture-language')return "export const useTranslation=()=>({t:x=>x,i18n:{language:'en'}})";},async transform(code,id){if(id==='\0family-fixture.jsx')return transformWithEsbuild(code,'fixture.jsx',{loader:'jsx'});},configureServer(server){server.middlewares.use(async(req,res,next)=>{if(!['/','/profile'].includes(req.url?.split('?')[0]))return next();res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/','<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Family UX — local fixture</title></head><body><div id="root"></div><script type="module" src="/family-fixture.jsx"></script></body></html>'));});}},react()]});
await server.listen();console.log('Family UX isolated fixture: http://127.0.0.1:3007/?view=management');
