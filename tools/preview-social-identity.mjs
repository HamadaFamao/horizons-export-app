// Isolated frontend contract fixtures. Never connects to Supabase or Production.
import { createServer, transformWithEsbuild } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
const profile = {id:'22222222-2222-4222-8222-222222222222',profile_id:'123456',name:'Nour Hassan',avatar_url:'/branding/logo-primary.png',age:28,gender:'Female',country_code:'EG',bio:'Music, meaningful conversations and a little adventure.',interests:['Music','Travel','Art'],is_vip:true,vip_number:3,vip_until:'2099-01-01',xp:57000,last_seen:new Date().toISOString(),memberships:{family:{name:'Famo Creators'},agency:{name:'Famo Creators'}}};
const data = `export const profile=${JSON.stringify(profile)};`;
const social = `${data}
const params=new URLSearchParams(location.search);const mode=params.get('mode')||'full';
export const socialApiEnabled=true;export const privacyApiEnabled=params.has('enforced');
const members=Array.from({length:30},(_,i)=>({...profile,id:'member-'+i,profile_id:String(120000+i),name:'Famo member '+(i+1)}));
const check=()=>{if(params.has('error'))throw new Error('Fixture: connection interrupted');};
export async function getSharedIdentities(ids){return ids.map(id=>({...profile,id}));}
export async function getSocialConnections(id,kind,offset=0){check();return {available:true,display:mode,items:mode==='full'?members.slice(offset,offset+24):[],total:30,has_more:mode==='full'&&offset+24<30,next_offset:offset+24};}
export async function getSocialProfile(){check();return {profile,access:Object.fromEntries(['photos','videos','saved','liked','friends','followers','following'].map(s=>[s,{display:mode}])),social:{followers:30,following:12,friends:8,is_following:false,friend_status:'pending_received'}};}
export async function getProfileSection(id,section){check();return {display:mode,total:3,has_more:false,items:mode==='full'?(section==='photos'?[{id:'a',url:'/branding/logo-primary.png',type:'photo',album_id:'memories',album_name:'Memories'},{id:'b',url:'/default-avatar.svg',type:'photo',album_id:'portraits',album_name:'Portraits'}]:[{id:1,user_id:profile.id,user_name:profile.name,user_profile_id:profile.profile_id,type:'video',media_url:'/room-backgrounds/neon.mp4',caption:'Local video fixture',created_at:'2026-09-08T00:00:00Z',view_count:7}]):[]};}
let saved={};export async function getPrivacy(){check();return saved;}export async function savePrivacy(value){check();saved=value;return saved;}
`;
const db = `${data}
export const supabase={from(table){const q={then(resolve){return Promise.resolve({data:table==='profiles'?{profile_id:'987654'}:table==='v_user_profile_with_wallet'?profile:[],error:null}).then(resolve)}};for(const method of ['select','eq','order','maybeSingle','single','range','in','limit','insert','is'])q[method]=()=>q;return q;},rpc:async(name)=>({data:name==='get_user_active_room'?{own_room_id:'fixture-room'}:name==='toggle_follow'?{success:true,following:true,follower_count:31}:name==='handle_friend_request'?{success:true,status:'accepted'}:{success:true,incremented:false},error:null})};`;
const mocks = {
 '@/lib/socialIdentity':social,
 '@/lib/supabaseClient':db,
 '@/contexts/AuthContext':`export const useAuth=()=>({user:{id:'11111111-1111-4111-8111-111111111111',profile_id:'987654'}});`,
 '@/components/Layout':`export default function Layout({children}){return children;}`,
 '@/components/ui/use-toast':`export const useToast=()=>({toast:()=>{}});`,
 '@/components/GiftPanel':`import React from 'react';export default function GiftPanel({onClose}){return <div><p>Gift panel fixture · no purchases</p><button onClick={onClose}>Close gifts</button></div>;}`,
 '@/lib/messagingUtils':`export const getOrCreateThread=async()=> 'fixture-thread';export const sendMessage=async()=>({id:'fixture-message'});`,
};
const entry=`import React from 'react';import{createRoot}from'react-dom/client';import{BrowserRouter,Routes,Route}from'react-router-dom';import Visitor from '/src/pages/UserProfilePage.jsx';import Connections from '/src/pages/SocialConnectionsPage.jsx';import Privacy from '/src/components/profile/ProfilePrivacySettings.jsx';import '/src/index.css';
createRoot(document.getElementById('root')).render(<BrowserRouter><p style={{padding:8,background:'#fff7ed',fontSize:12}}>LOCAL FIXTURES — no Production data or writes</p><Routes><Route path="/user/:profileId/connections/:kind" element={<Connections/>}/><Route path="/user/:profileId" element={<Visitor/>}/><Route path="*" element={<div className="max-w-3xl mx-auto p-3"><Privacy/></div>}/></Routes></BrowserRouter>);`;
const server=await createServer({configFile:false,root:process.cwd(),cacheDir:'node_modules/.vite-social-preview',server:{host:'127.0.0.1',port:3002,strictPort:true},resolve:{alias:{'@':path.resolve('src')}},optimizeDeps:{entries:[],include:['react','react-dom/client','react-router-dom'],esbuildOptions:{loader:{'.js':'jsx'}}},plugins:[{
 name:'social-contract-fixtures',enforce:'pre',resolveId(source){if(source==='/social-fixture.jsx')return '\0social:entry.jsx';const normalized=source.replaceAll('\\','/').replace(/\.(jsx?|tsx?)$/,'');const key=Object.keys(mocks).find(key=>source===key||normalized===path.resolve('src',key.slice(2)).replaceAll('\\','/'));if(key)return '\0social:'+key+'.jsx';},
 load(id){if(id==='\0social:entry.jsx')return entry;if(id.startsWith('\0social:'))return mocks[id.slice(8,-4)];},
 async transform(code,id){if((id.startsWith('\0social:')&&id.endsWith('.jsx'))||(id.replaceAll('\\','/').includes('/src/')&&id.endsWith('.js')))return transformWithEsbuild(code,'fixture.jsx',{loader:'jsx'});},
 configureServer(server){server.middlewares.use(async(req,res,next)=>{if(req.url?.includes('.')||req.url?.startsWith('/@'))return next();const html=await server.transformIndexHtml('/',`<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Social Identity — local fixtures</title></head><body><div id="root"></div><script type="module" src="/social-fixture.jsx"></script></body></html>`);res.setHeader('Content-Type','text/html');res.end(html);});}
},react()]});await server.listen();console.log('Social frontend fixtures: http://127.0.0.1:3002/user/123456 · /privacy · /user/123456/connections/friends');
