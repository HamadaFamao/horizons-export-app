// Synthetic local fixture. Real MessageItem/send callback and authority helpers;
// no account, production network, settlement, device or media connection.
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import {build} from 'esbuild';
const root=path.resolve(import.meta.dirname,'../..');
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const source=fs.readFileSync(path.join(root,'src/pages/ChatPage.jsx'),'utf8');
const item=source.slice(source.indexOf('const formatMessageTimestamp'),source.indexOf('export default function ChatPage'));
const send=source.slice(source.indexOf('  const handleSendMessage ='),source.indexOf('  const handleSendGift ='));
const entry=`import React,{useState,useEffect,useRef} from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {MoreVertical,Trash2} from 'lucide-react';
import SharedMessageText from './src/components/SharedMessageText.jsx';
import {messageAttachment,mergeMessage} from './src/lib/sharedContent.js';
import {getEmojiFromMessage,shouldTriggerBurst} from './src/lib/emojiUtils.js';
import {createChatInvalidator,roomBroadcastFields} from './src/lib/messageAuthority.js';
import {createRoomMessageReader} from './src/lib/roomMessageReader.js';
const SharedContentCard=()=>null;
${item}
function App(){
 const [messages,setMessages]=useState([]),[inputValue,setInputValue]=useState(''),[voice,setVoice]=useState([]),[room,setRoom]=useState({id:'a',owner_user_id:'host',chat_disabled:false});
 const sendInFlight=useRef(false),currentRoute=useRef('a'),inputRef=useRef(null);
 const currentUser={id:'actor'},thread={id:'a'},routeParamId='a',pendingContentShare=null,isBlocked=false,blockedByOther=false,otherUserDND=false,isChatUnlocked=true;
 const toast=()=>{},setIsSending=()=>{},setDeliveryUncertain=()=>{},setPendingContentShare=()=>{},setShowEmojiPicker=()=>{},handleInputClear=()=>{},forceScrollToBottom=()=>{};
 const supabase={from:()=>({insert:row=>({select:()=>({single:async()=>({data:{...row,id:++window.nextId}})})})})};
 ${send}
 useEffect(()=>{
  window.nextId=0;let active=true,pendingResolve;window.reads=0;
  const gate=createChatInvalidator({roomId:'a',isCurrent:()=>active,read:()=>{window.reads++;return new Promise(r=>{pendingResolve=r});},apply:value=>setRoom(prev=>({...prev,...value}))});
  const reader=createRoomMessageReader({roomId:'a',intervalMs:100000,client:{rpc:async()=>({data:true}),from:()=>{const q={select:()=>q,eq:()=>q,is:()=>q,order:()=>q,limit:async()=>({data:[{id:70,content:'Canonical Voice message',created_at:new Date().toISOString()}]})};return q;},channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeChannel:async()=>{}},onMessages:setVoice});
  void reader.start();
  window.fixture={hint:()=>gate.hint({room_id:'a',chat_disabled:true,messages:[]}),resolve:disabled=>pendingResolve({chat_disabled:disabled}),leave:()=>{active=false;gate.stop();reader.stop();},gift:()=>{const row={id:999,body:'SENT_GIFT_JSON:{"giftName":"Rose"}',created_at:new Date().toISOString(),sender_id:'actor'};setMessages(prev=>mergeMessage(mergeMessage(prev,row),row));},admin:()=>setRoom(prev=>({...prev,...roomBroadcastFields({room_id:'a',id:'b',owner_user_id:'actor',chat_disabled:true,background_url:'blue'})}))};
  window.ready=true;return()=>{active=false;gate.stop();reader.stop();};
 },[]);
 return <MemoryRouter><main className="max-w-xl mx-auto p-4"><h1>LOCAL SYNTHETIC — Message authority</h1><section aria-label="Direct Chat">{messages.map(m=><MessageItem key={m.id} message={m} currentUser={currentUser} userRole="user_a" onDelete={()=>{}} setContextMenu={()=>{}} contextMenu={null} setEmojiBurst={()=>{}}/>)}<input aria-label="Message" value={inputValue} onChange={e=>setInputValue(e.target.value)} ref={inputRef}/><button onClick={handleSendMessage}>Send</button></section><section aria-label="Voice messages">{voice.map(v=><p key={v.id}>{v.content}</p>)}</section><output id="room">{JSON.stringify(room)}</output></main></MemoryRouter>;
}createRoot(document.getElementById('root')).render(<App/>);`;
const bundle=await build({stdin:{contents:entry,loader:'jsx',resolveDir:root},bundle:true,write:false,format:'esm',alias:{'@':path.join(root,'src')},define:{'process.env.NODE_ENV':'"test"'}});
const css=fs.readFileSync(path.join(root,'dist/assets',fs.readdirSync(path.join(root,'dist/assets')).find(x=>x.endsWith('.css'))));
const server=http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':req.url==='/style.css'?'text/css':'text/html');res.end(req.url==='/app.js'?bundle.outputFiles[0].contents:req.url==='/style.css'?css:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/app.js"></script>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({channel:'chrome',headless:true});
 for(const width of [320,390,1366]){
  const page=await browser.newPage({viewport:{width,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.ready);
  await page.getByLabel('Message',{exact:true}).fill('🎁 ordinary message');await page.getByText('Send',{exact:true}).click();await page.getByText('🎁 ordinary message',{exact:true}).waitFor();
  await page.getByText('Canonical Voice message',{exact:true}).waitFor();
  await page.evaluate(()=>{void window.fixture.hint();void window.fixture.hint();});await page.waitForFunction(()=>window.reads===1);
  assert.match(await page.locator('#room').textContent(),/"chat_disabled":false/);
  await page.evaluate(()=>window.fixture.resolve(true));await page.waitForFunction(()=>document.querySelector('#room').textContent.includes('"chat_disabled":true'));
  await page.evaluate(()=>window.fixture.gift());assert.equal(await page.getByText('SENT_GIFT_JSON:{"giftName":"Rose"}',{exact:true}).count(),1);
  assert.equal(await page.getByText('✓ You sent a gift',{exact:true}).count(),0);
  await page.evaluate(()=>window.fixture.admin());assert.match(await page.locator('#room').textContent(),/"id":"a","owner_user_id":"host"/);
  await page.evaluate(()=>{void window.fixture.hint();});await page.waitForFunction(()=>window.reads===2);await page.evaluate(()=>{window.fixture.leave();window.fixture.resolve(false);});
  assert.match(await page.locator('#room').textContent(),/"chat_disabled":true/);
  await page.reload();await page.waitForFunction(()=>window.ready);await page.getByText('Canonical Voice message',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  console.log('PASS browser '+width+'px: real Direct Chat send/render, Voice reader, spoof/coalescing/canonical refresh, Gift dedupe/text fallback, identity preservation, leave/re-entry, no exception/overflow');await page.close();
 }
}finally{await browser?.close();await new Promise(r=>server.close(r));console.log('CLEANUP local browser and fixture server closed');}
