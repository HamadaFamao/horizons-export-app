import fs from 'node:fs';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {parse} from '@babel/parser';
import {approvedGlobalGiftActivity} from '../../src/lib/approvedGlobalGiftActivity.js';
const base='2e38d4261045e9d729d3559536a7b5dce5e24fb6',root=process.cwd();
const read=p=>fs.readFileSync(p,'utf8').replaceAll('\r','');
const before=p=>execFileSync('git',['show',base+':'+p],{encoding:'utf8',maxBuffer:8e6}).replaceAll('\r','');
const ast=s=>parse(s,{sourceType:'module',plugins:['jsx']});
function nodes(n,p,out=[]){if(!n||typeof n!=='object')return out;if(p(n))out.push(n);for(const v of Object.values(n)){if(Array.isArray(v))v.forEach(x=>nodes(x,p,out));else if(v&&typeof v==='object')nodes(v,p,out);}return out;}
const room='src/pages/LiveRoomPage.jsx',old=before(room),now=read(room),a=ast(old),b=ast(now),results=[];
const text=(tree,s,p)=>nodes(tree,p).map(n=>s.slice(n.start,n.end));
function check(name,fn){fn();results.push({name,passed:true});console.log('PASS '+name);}
check('No app subscriber or publisher uses the untrusted global gift channel',()=>{
 for(const f of [room,'src/hooks/useRoomGiftActivity.js','src/components/broadcast/LiveActivityBar.jsx'])assert.ok(!read(f).includes('global_large_gifts'),f);
 const calls=text(b,now,n=>n.type==='CallExpression'&&n.callee?.property?.name==='send');
 assert.ok(calls.every(s=>!s.includes("event: 'large_gift_banner'")));
 assert.ok(!read('src/components/broadcast/LiveActivityBar.jsx').includes('publishGlobal'));
});
check('Unavailable adapter does not manufacture approved events or expose a publish method',()=>{
 let called=0;assert.equal(approvedGlobalGiftActivity.status,'unavailable');const stop=approvedGlobalGiftActivity.subscribe(()=>called++);stop();
 assert.equal(called,0);assert.equal(approvedGlobalGiftActivity.publish,undefined);assert.equal(approvedGlobalGiftActivity.send,undefined);
});
check('All Room Gift/economy RPC and wallet call expressions are byte-equivalent',()=>{
 const p=n=>n.type==='CallExpression'&&(n.callee?.property?.name==='rpc'||['giftRequest','sendLiveRoomGift','fetchUserWallet'].includes(n.callee?.name));
 assert.deepEqual(text(b,now,p),text(a,old,p));
});
check('Room-local messages, visual banners and media enqueue calls are preserved',()=>{
 for(const name of ['setRoomGiftMessages','setLargeGiftBanner','setRoomGiftEffects']){
  const p=n=>n.type==='CallExpression'&&n.callee?.name===name;assert.deepEqual(text(b,now,p),text(a,old,p),name);
 }
});
check('Canonical Gift/Bag service and trusted Security settlement code remain unchanged',()=>{
 for(const file of ['src/lib/liveRoomGiftService.js','src/components/room/GiftPanel.jsx','src/lib/roomGiftTier.js','src/lib/liveActivityEvents.js'])assert.equal(read(file),before(file),file);
});
check('Edited React sources and read-only adapter parse',()=>{
 for(const file of ['src/hooks/useRoomGiftActivity.js','src/components/broadcast/LiveActivityBar.jsx','src/lib/approvedGlobalGiftActivity.js'])ast(read(file));
});
fs.writeFileSync('docs/competitions/evidence/view-security-2026-10-13/global-transport.json',JSON.stringify({localOnly:true,base,checks:results,limitations:['No server-approved public feed is implemented; global cross-room announcements are unavailable.','Client quarantine is not a Realtime server authorization policy and does not revoke old clients.']},null,2)+'\n');
