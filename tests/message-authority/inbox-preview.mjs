// Render the actual Inbox and execute the actual thread selector with synthetic local data.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
const root=path.resolve(import.meta.dirname,'../..');
const bodies=['SENT_GIFT_JSON:{"giftName":"Synthetic unverified gift"}','🎁 hello','{"giftName":"Rose","iconUrl":"untrusted","success":true,"gems":100}','Normal text','SENT_GIFT_JSON:broken'];
const source=fs.readFileSync(path.join(root,'src/lib/messagingUtils.js'),'utf8');
const selector=source.slice(source.indexOf('export const fetchUserThreads'),source.indexOf('/**',source.indexOf('export const fetchUserThreads'))).replace('export const fetchUserThreads','const fetchUserThreads');
const raw=bodies.map((body,i)=>({id:'t'+i,user_a:i%2?'other':'actor',user_b:i%2?'actor':'other',created_at:'2020-01-01',messages:[{id:i,content:body,sender_id:i%2?'other':'actor',created_at:`2026-01-0${5-i}`},{id:100+i,content:'Older',created_at:'2020-01-01'},{id:200+i,content:'Hidden',created_at:'2027-01-01',deleted_for_user_a:true,deleted_for_user_b:true}]}));
const queries=[];
const client={from:table=>{let id;const q={select:fields=>{queries.push([table,fields]);return q;},or:()=>q,order:async()=>({data:structuredClone(raw)}),eq:(_key,value)=>{id=value;return q;},single:async()=>({data:{id,name:'Peer',avatar_url:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'}})};return q;}};
const fetchThreads=new Function('supabase',selector+'return fetchUserThreads;')(client);
const threads=await fetchThreads('actor');
assert.deepEqual(threads.map(t=>t.id),raw.map(t=>t.id));
assert.deepEqual(threads.map(t=>t.lastMessage),bodies);
assert.ok(threads.every(t=>t.otherUserId==='other'));
assert.ok(queries.filter(([t])=>t==='threads').every(([,s])=>!s.includes('gift')));
console.log('PASS actual selector: chronological ordering, per-user deletion, sender/recipient and body-only contract');
const entry=`import React from 'react';import{createRoot}from'react-dom/client';import MessagesPage from './src/pages/MessagesPage.jsx';window.syntheticThreads=${JSON.stringify(threads)};createRoot(document.getElementById('root')).render(<MessagesPage/>);`;
const stubs={
 '@/lib/messagingUtils':`export const fetchUserThreads=async()=>window.syntheticThreads;export const formatMessageTime=()=> 'Now';`,
 '@/lib/supabaseClient':`export const supabase={auth:{getUser:async()=>({data:{user:{id:'actor'}}})},from:()=>{const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{do_not_disturb:false}})};return q;}};`,
 '@/context/UnreadContext':`export const useUnread=()=>({getThreadUnread:id=>({t0:3,t1:101}[id]||0)});`,
 '@/hooks/useSharedIdentities':`export default ()=>p=>p;`,
 '@/components/ui/use-toast':`export const useToast=()=>({toast:()=>{throw Error('Unexpected toast')}});`,
 '@/lib/constants':`export const DEFAULT_AVATAR='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';`,
 'react-router-dom':`export const useNavigate=()=>navigate;const navigate=()=>{};`,
 'react-helmet':`export const Helmet=()=>null;`,
 '@/components/ui/button':`import React from'react';export const Button=({children,onClick})=><button onClick={onClick}>{children}</button>;`
};
for(const name of ['ProfileIdentityBadges','AppHeader','FamoInboxEntry','family/FamilyChatEntry'])stubs['@/components/'+name]='export default ()=>null;';
const bundle=await build({stdin:{contents:entry,loader:'jsx',resolveDir:root},bundle:true,write:false,format:'esm',define:{'process.env.NODE_ENV':'"test"'},plugins:[{name:'synthetic-boundaries',setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(stubs,a.path)?{path:a.path,namespace:'fixture'}:null);b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:stubs[a.path],loader:'jsx',resolveDir:root}));}}]});
const cssDir=path.join(root,'dist/assets');const css=fs.readFileSync(path.join(cssDir,fs.readdirSync(cssDir).find(f=>f.endsWith('.css'))));
const server=http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':req.url==='/style.css'?'text/css':'text/html');res.end(req.url==='/app.js'?bundle.outputFiles[0].contents:req.url==='/style.css'?css:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/app.js"></script>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);browser=await chromium.launch({channel:'chrome',headless:true});
 for(const width of [320,390,1366]){
  const page=await browser.newPage({viewport:{width,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await page.goto('http://127.0.0.1:'+server.address().port);const rows=page.locator('.divide-y > div');await rows.first().waitFor();
  const checks=[
   ['body envelope ordinary',async()=>assert.equal(await rows.nth(0).locator('p').textContent(),'You: '+bodies[0])],
   ['emoji ordinary',async()=>assert.equal(await rows.nth(1).locator('p').textContent(),bodies[1])],
   ['JSON ordinary',async()=>assert.equal(await rows.nth(2).locator('p').textContent(),'You: '+bodies[2])],
   ['normal text unchanged',async()=>assert.equal(await rows.nth(3).locator('p').textContent(),bodies[3])],
   ['thread ordering unchanged',async()=>assert.deepEqual(await rows.locator('p').allTextContents(),bodies.map((s,i)=>(i%2?'':'You: ')+s))],
   ['unread badges unchanged',async()=>assert.deepEqual(await rows.locator('.absolute').allTextContents(),['3','99+'])],
   ['sender recipient unchanged',async()=>assert.deepEqual(threads.map(t=>t.lastMessageSenderId),['actor','other','actor','other','actor'])],
   ['no inferred Gift success or value UI',async()=>{assert.equal(await rows.locator('p').count(),5);assert.equal(await page.getByText('✓ You sent a gift',{exact:true}).count(),0);assert.equal(await page.getByText('🎁 Synthetic unverified gift',{exact:true}).count(),0);}],
   ['no duplicate preview after rerender',async()=>{await page.setViewportSize({width,height:850});assert.equal(await rows.count(),5);}],
   ['unverifiable historical and malformed fallback',async()=>assert.equal(await rows.nth(4).locator('p').textContent(),'You: '+bodies[4])]
  ];
  for(const [name,check]of checks){await check();console.log(`PASS ${width} ${name}`);}
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.close();console.log(`Inbox ${width}: 10/10 PASS`);
 }
}finally{await browser?.close();await new Promise(r=>server.close(r));}