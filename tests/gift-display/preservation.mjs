import fs from 'node:fs';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {parse} from '@babel/parser';
const base='662cfdaf225c2adbc0c4b1eee1faf41c15d62ffa',root=process.cwd();
const git=(...args)=>execFileSync('git',['-c','safe.directory='+root.replaceAll('\\','/'),...args],{encoding:'utf8',maxBuffer:10e6});
const source=p=>fs.readFileSync(p,'utf8').replaceAll('\r','');const old=p=>git('show',base+':'+p).replaceAll('\r','');
const room='src/pages/LiveRoomPage.jsx',before=old(room),after=source(room);
const ast=s=>parse(s,{sourceType:'module',plugins:['jsx']});
function nodes(n,p,out=[]){if(!n||typeof n!=='object')return out;if(p(n))out.push(n);for(const v of Object.values(n)){if(Array.isArray(v))v.forEach(x=>nodes(x,p,out));else if(v&&typeof v==='object')nodes(v,p,out);}return out;}
const b=ast(before),a=ast(after),results=[];
function check(name,fn){fn();results.push({name,result:'PASS'});console.log('PASS '+name);}
const texts=(tree,s,p)=>nodes(tree,p).map(n=>s.slice(n.start,n.end));
for(const name of ['giftMsg','giftNotifMsg','getEventTotalCoins','getPkEventCoins'])check(name+' identity/accounting expression preserved',()=>assert.deepEqual(texts(a,after,n=>n.type==='VariableDeclarator'&&n.id.name===name),texts(b,before,n=>n.type==='VariableDeclarator'&&n.id.name===name)));
check('Canonical RPC, send, wallet refresh calls and argument expressions',()=>{
 const financial=n=>n.type==='CallExpression'&&(n.callee?.property?.name==='rpc'||['giftRequest','sendLiveRoomGift','fetchUserWallet'].includes(n.callee?.name));
 assert.deepEqual(texts(a,after,financial),texts(b,before,financial));
});
check('Room chat message state updates remain exact',()=>{
 const predicate=n=>n.type==='CallExpression'&&n.callee?.name==='setRoomGiftMessages';
 assert.deepEqual(texts(a,after,predicate),texts(b,before,predicate));
});
check('Global eligibility and primary-key format are unchanged',()=>{
 const p='src/lib/liveActivityEvents.js',x=old(p),y=source(p);
 assert.equal(x.slice(x.indexOf('export function globalGiftPayload'),x.indexOf('return {event_id:')),y.slice(y.indexOf('export function globalGiftPayload'),y.indexOf('return {event_id:')));
 assert.equal(source('src/lib/roomGiftTier.js'),old('src/lib/roomGiftTier.js'));
 const pred=n=>n.type==='ObjectProperty'&&n.key.name==='event_id';
 assert.deepEqual(texts(ast(y),y,pred),texts(ast(x),x,pred));
});
check('Gift service/event construction, Bag, Admin, financial and Security source unchanged',()=>{
 const changed=git('diff','--name-only',base,'--','src','supabase','api','server','public').trim().split('\n').filter(Boolean);
 const permitted=git('diff','--name-only',base,'cfcc599','--','src').trim().split('\n');
 assert(changed.every(p=>permitted.includes(p)),changed.join(','));
 assert.equal(source('src/lib/liveRoomGiftService.js'),old('src/lib/liveRoomGiftService.js'));
 assert.equal(source('src/components/room/GiftPanel.jsx'),old('src/components/room/GiftPanel.jsx'));
});
check('All eight runtime files exactly match approved cfcc599 content',()=>{
 const files=git('diff','--name-only',base,'cfcc599','--','src').trim().split('\n');assert.equal(files.length,8);
 for(const p of files)assert.equal(source(p),git('show','cfcc599:'+p).replaceAll('\r',''),p);
});
check('Browser queue fixture uses exact current Room JSX',()=>{
 const start=after.indexOf('{roomGiftEffects[0] &&'),end=after.indexOf('\n\n',start);
 assert(source('tests/gift-display/room-queue.jsx').includes(after.slice(start,end)));
});
fs.writeFileSync(process.env.FAMO_GIFT_REVIEW+'/preservation-results.json',JSON.stringify({base,checks:results},null,2));
