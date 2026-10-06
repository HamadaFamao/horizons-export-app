import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import {parse} from '@babel/parser';
import {transformSync} from 'esbuild';
import {giftPresentation,giftFrame,giftMediaKind} from '../../src/lib/giftPresentation.js';
let checks=0;const check=(label,fn)=>{fn();checks++;console.log('PASS '+label);};
check('URL / explicit video types',()=>{
 for(const url of ['https://media/a.MP4?token=x','/asset.webm#v'])assert.equal(giftMediaKind(url),'video');
 assert.equal(giftMediaKind('/signed/asset','video/mp4'),'video');
 assert.equal(giftMediaKind('/gift.gif'),'image');assert.equal(giftMediaKind('/gift.json'),'legacy');
});
check('Price-independent sizing and bounded catalog duration',()=>{
 const input={animation_asset_url:'/a.gif',icon_url:'/i.png',animation_duration_ms:7000};
 assert.deepEqual(giftPresentation({...input,cost:1}),giftPresentation({...input,cost:100000}));
 for(const d of [3000,6000,7000,8000])assert.equal(giftPresentation({...input,animation_duration_ms:d}).durationMs,d);
 for(const d of [0,-1,'bad',Infinity])assert.equal(giftPresentation({...input,animation_duration_ms:d}).durationMs,3000);
 assert.equal(giftPresentation({...input,animation_duration_ms:90000}).durationMs,8000);
});
check('All media fits mobile/landscape/desktop safe areas',()=>{
 for(const [w,h] of [[320,568],[360,640],[390,844],[844,390],[1280,720],[240,260]])
 for(const surface of ['room','broadcast'])for(const animated of [true,false]){
  const f=giftFrame(w,h,animated,surface);
  assert(f.size>0&&f.size<=w-32);assert(f.left-f.size/2>=0&&f.left+f.size/2<=w);
  assert(f.top-f.size/2>=0&&f.top+f.size/2<=h);
  assert.equal(f.left,w/2);
 }
});
const page=fs.readFileSync(new URL('../../src/pages/LiveRoomPage.jsx',import.meta.url),'utf8');
const ast=parse(page,{sourceType:'module',plugins:['jsx']});
function nodes(root,predicate,out=[]){if(!root||typeof root!=='object')return out;if(predicate(root))out.push(root);
 for(const v of Object.values(root)){if(Array.isArray(v))v.forEach(x=>nodes(x,predicate,out));else if(v&&typeof v==='object')nodes(v,predicate,out);}return out;}
function listener(event){return nodes(ast,n=>n.type==='CallExpression'&&n.callee?.object?.name==='ch'&&n.callee?.property?.name==='on'&&n.arguments[1]?.properties?.some(p=>p.key.name==='event'&&p.value.value===event))[0].arguments[2];}
function compileCallback(node,context){return new Function(...Object.keys(context),'return ('+page.slice(node.start,node.end)+');')(...Object.values(context));}
const calls=[],processed=new Set();
const incoming=compileCallback(listener('gift'),{console:{log(){},error(e){throw e;}},roomId:'r',user:{id:'sender'},processedRoomGiftIdsRef:{current:processed},handleIncomingRoomGiftEvent:async(...args)=>calls.push(args)});
await incoming({payload:{event_id:'one',room_id:'r',sender_id:'sender',quantity:1}});
await incoming({payload:{event_id:'two',room_id:'r',sender_id:'other',quantity:1}});
processed.add('done');await incoming({payload:{event_id:'done',room_id:'r'}});await incoming({payload:{event_id:'wrong',room_id:'elsewhere'}});
check('Actual room gift listener admits sender and receiver with effects enabled',()=>{
 assert.deepEqual(calls.map(v=>[v[0],v[5]]),[['one',false],['two',false]]);
});
check('Actual gift_sent path has no DOM or price-selected local renderer',()=>{
 const n=listener('gift_sent'),source=page.slice(n.start,n.end);
 assert(!/document\.|showRoomGiftEffect|setSeatEmojiEffects|setRoomGiftEffects/.test(source));
 assert(source.includes("['large', 'global'].includes(tier)"));
 assert(source.includes('String(payload.sender_id) === String(user?.id)'));
});
check('All room tiers share one bounded renderer and queue completion',()=>{
 const renders=nodes(ast,n=>n.type==='JSXOpeningElement'&&n.name.name==='GiftPresentation');
 assert.equal(renders.length,1);
 assert(page.includes('gift={roomGiftEffects[0]}'));
 assert(page.includes('onComplete={() => setRoomGiftEffects(prev => prev.slice(1))}'));
 assert(!page.includes('isSmallRoomGift'));assert(!page.includes('showRoomGiftEffect'));
});
check('Queued confirmed media is not expired by an admission timer',()=>{
 const start=page.indexOf('if (effect && !skipEffects'),end=page.indexOf('const giftMsg',start);
 const source=page.slice(start,end);
 assert(!source.includes('setTimeout'));assert(source.includes('effect.show_in_room_overlay !== false'));
 assert(source.includes('slice(-20)'));
});
check('Broadcast tiers use catalog-reviewed media and a shared bounded renderer',()=>{
 const bar=fs.readFileSync(new URL('../../src/components/broadcast/LiveActivityBar.jsx',import.meta.url),'utf8');
 assert(!bar.includes('showRoomGiftEffect'));assert(!bar.includes('!large'));assert(bar.includes('<CatalogGiftPresentation'));
});
// Compare exact source expressions against the prior local candidate. Display
// cleanup must not alter RPC arguments, wallet reads, reward or score formulas.
const {execFileSync}=await import('node:child_process');
const baseline=execFileSync('git',['-c','safe.directory='+process.cwd().replaceAll('\\','/'),'show','662cfdaf225c2adbc0c4b1eee1faf41c15d62ffa:src/pages/LiveRoomPage.jsx'],{encoding:'utf8'});
const oldAst=parse(baseline,{sourceType:'module',plugins:['jsx']});
function economicCalls(tree,text){return nodes(tree,n=>n.type==='CallExpression'&&(n.callee?.property?.name==='rpc'||n.callee?.name==='giftRequest')).map(n=>text.slice(n.start,n.end).replaceAll('\r',''));}
check('All economic/security RPC calls and arguments remain byte-for-byte identical',()=>assert.deepEqual(economicCalls(ast,page),economicCalls(oldAst,baseline)));
check('Totals and PK score computation remain unchanged',()=>{
 const segment=text=>text.slice(text.indexOf('const enrichedEvent ='),text.indexOf('const seatTarget =')).replaceAll('\r','');
 assert.equal(segment(page),segment(baseline));
 for(const name of ['createVoiceSeatCleanupGate','createChatInvalidator','admitVoiceRoom','getPkEventCoins','getEventTotalCoins'])assert(page.includes(name));
});
check('Portrait media grows vertically within the same safe area',()=>{
 for(const [w,h] of [[320,568],[390,844],[844,390]])for(const surface of ['room','broadcast']){
  const f=giftFrame(w,h,true,surface,360/640);
  assert(f.width<=w-32);assert(f.height<=420);assert(f.top-f.height/2>=0&&f.top+f.height/2<=h);
  assert(Math.abs(f.width/f.height-360/640)<.001);
 }
});
const handlerNode=nodes(ast,n=>n.type==='VariableDeclarator'&&n.id.name==='handleIncomingRoomGiftEvent')[0].init;
const service=fs.readFileSync(new URL('../../src/lib/liveRoomGiftService.js',import.meta.url),'utf8');
const buildEffect=new Function(service.slice(service.indexOf('export function buildLiveRoomGiftEffect')).replace('export ','')+';return buildLiveRoomGiftEffect;')();
const totalsNode=nodes(ast,n=>n.type==='VariableDeclarator'&&n.id.name==='getEventTotalCoins')[0].init;
const totalCoins=new Function('return '+page.slice(totalsNode.start,totalsNode.end))();
let effects=[],totals={},fetched=0; const handlerProcessed=new Set();
const canonical=compileCallback(handlerNode,{
 console:{log(){},error(...v){throw Error(String(v));}},
 admittedGiftVisualsRef:{current:new Set()},processedRoomGiftIdsRef:{current:handlerProcessed},processingRoomGiftIdsRef:{current:new Set()},
 fetchLiveRoomGiftEventFull:async id=>{fetched++;return {id,gift_id:84,receiver_id:'receiver',coins_spent:199,animation_asset_url:'/firework.gif',animation_duration_ms:3000,show_in_room_overlay:true,display_size:'large',effect_level:'global'};},
 buildLiveRoomGiftEffect:buildEffect,getEventTotalCoins:totalCoins,
 setMicGiftTotalsReady(){},micGiftTotalsHydratedRef:{current:false},setMicGiftTotals:fn=>{totals=fn(totals);},
 pkSessionRef:{current:null},pkParticipantsRef:{current:[]},pkDisplaySidesRef:{current:{A:[],B:[]}},
 getSeatScreenPosition:()=>null,setRoomGiftEffects:fn=>{effects=fn(effects);},scheduleLeaderboardRefresh(){},
 setTimeout(){throw Error('Unexpected retry or premature expiration');},
});
await Promise.all([canonical('same',0,1,true,true,false),canonical('same',0,1,false,true,false)]);
await canonical('same',0,1,false,true,false);await canonical('next',0,1,true,true,false);
check('Actual canonical handler deduplicates racing delivery and admits large GIF media',()=>{
 assert.equal(fetched,2);assert.equal(effects.length,2);assert.equal(totals.receiver,398);
 assert.equal(effects[0].animation_asset_url,'/firework.gif');assert.equal(effects[0].animation_duration_ms,3000);
});
handlerProcessed.clear(); await canonical('same',0,1,true,true,false);
check('Counter refresh cannot replay an already presented gift',()=>assert.equal(effects.length,2));
for(let index=0;index<25;index++)await canonical('flood-'+index,0,1,true,true,false);
check('Actual visual queue caps at 20 and retains FIFO order',()=>{assert.equal(effects.length,20);assert.deepEqual(effects.map(e=>e.event_id),Array.from({length:20},(_,i)=>'flood-'+(i+5)));});
check('Actual Broadcast lane admission and completion preserve FIFO and stale-callback safety',()=>{
 const source=fs.readFileSync(new URL('../../src/components/broadcast/LiveActivityBar.jsx',import.meta.url),'utf8');
 const tree=parse(source,{sourceType:'module',plugins:['jsx']});
 const admission=nodes(tree,n=>n.type==='CallExpression'&&n.callee.name==='useEffect'&&source.slice(n.start,n.end).includes('!activity&&queue.length'))[0].arguments[0];
 const opening=nodes(tree,n=>n.type==='JSXOpeningElement'&&n.name.name==='CatalogGiftPresentation')[0];
 const completion=opening.attributes.find(n=>n.name?.name==='onComplete').value.expression;
 let queue=[{key:'A'},{key:'B'}],activity=null;
 const admit=()=>new Function('ended','announcement','activity','queue','setActivity','setQueue','return ('+source.slice(admission.start,admission.end)+')')
  (false,null,activity,queue,v=>{activity=v;},fn=>{queue=fn(queue);})();
 const done=key=>new Function('activity','setActivity','return ('+source.slice(completion.start,completion.end)+')')({key},fn=>{activity=fn(activity);})();
 admit();assert.equal(activity.key,'A');assert.equal(queue.length,1);admit();assert.equal(queue.length,1);
 done('A');admit();assert.equal(activity.key,'B');done('A');assert.equal(activity.key,'B');done('B');assert.equal(activity,null);assert.equal(queue.length,0);
});
console.log(JSON.stringify({passed:checks}));
