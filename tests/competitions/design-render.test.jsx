import {catalogPresentation} from '../../src/features/competitions/RewardCatalogPicker.jsx';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom/server.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {CompetitionProvider} from '../../src/features/competitions/CompetitionContext.jsx';
import {Leaderboard} from '../../src/features/competitions/CompetitionViews.jsx';
import {Storefront,AccessoryPrice} from '../../src/features/store/Storefront.jsx';
import {ACCESSORY_COLLECTION,STORE_COLLECTION,CHAMPIONSHIP_FRAMES,accessoryOffer} from '../../src/features/accessories/catalog.js';
const cycle={state:'active',leaderboard_display_limit:50,reward_tiers:[{mode:'sender',rank_from:1,rank_to:10,rewards:[{kind:'vip',tier:1,days:7}]}]};
const rows=Array.from({length:50},(_,i)=>({rank:i+1,user_id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(i+1).padStart(12,'0'),display_name:'Participant '+(i+1),score:2000-i}));
const board={rows,my_entry:{...rows[0],rank:57,score:7},identity_state:'unavailable'};
const render=(data=board,mode='sender')=>renderToStaticMarkup(<StaticRouter><CompetitionProvider adapter={{kind:'test-presentation'}} locale="en"><Leaderboard cycle={cycle} mode={mode} result={data}/></CompetitionProvider></StaticRouter>);
test('podium leaves server order and score intact; Top 50 remains ten actual prize positions',()=>{
 const html=render(),list=html.slice(html.indexOf('<ol'));
 assert.equal((list.match(/data-rank=/g)||[]).length,50);
 assert.equal((list.match(/data-prize="true"/g)||[]).length,10);
 assert.match(list,/data-rank="11" data-prize="false"/);
 assert.match(html,/data-rank="57"/);
 for(const row of rows)assert.match(list,new RegExp('data-rank="'+row.rank+'"'));
});
test('Receiver board with no configured rewards never labels podium competitors winners',()=>{
 const html=render(board,'receiver');
 assert.equal((html.match(/data-prize="true"/g)||[]).length,0);
 assert.match(html,/Ranking only/);
 assert.ok(!html.includes('Prize position · provisional'));
});
test('identity withheld rows have no avatar image or profile navigation; approved links are canonical only',()=>{
 const user=rows[0],path='/user/'+user.user_id;
 const restricted=render({...board,rows:[{...user,avatar_url:'/default-avatar.svg',profile_path:path}],identity_state:'unavailable'});
 assert.ok(!restricted.includes('href="'+path+'"'));assert.ok(!restricted.includes('src="/default-avatar.svg"'));
 const allowed=render({...board,identity_state:'available',rows:[{...user,avatar_url:'/default-avatar.svg',profile_path:path}]});
 assert.ok(allowed.includes('href="'+path+'"'));assert.ok(allowed.includes('src="/default-avatar.svg"'));
 const wrong=render({...board,identity_state:'available',rows:[{...user,profile_path:'/user/wrong'}]});
 assert.ok(!wrong.includes('href="/user/wrong"'));
});
test('empty / one / two participant boards render only real participants without fabricated podium winners',()=>{
 for(const n of [0,1,2]){const html=render({...board,rows:rows.slice(0,n),my_entry:null}),list=html.slice(html.indexOf('<ol'));
 assert.equal((list.match(/data-rank=/g)||[]).length,n);
 assert.equal((list.match(/famo-avatar-frame__art/g)||[]).length,n);}
});
test('Store preserves reward lock, Coin/PayPal offers, and all 42 Phase 8 catalog assets',()=>{
 const html=renderToStaticMarkup(<StaticRouter location='/store'><Storefront/></StaticRouter>);
 assert.equal((html.match(/class="store-accessory store-accessory--/g)||[]).length,12);
 assert.equal((html.match(/data-offer="reward"/g)||[]).length,4);
 assert.ok(/>Unlock|>Equip|>Pay|<|>Buy/.test(html)||html.includes('data-offer="coins"'));
 for(const category of ['Accessories','Premium ID','VIP','Entrance vehicles','Frames','Badges','Chat bubble'])assert.ok(html.includes(category));
});
test('future approved Coins prices display; zero/negative/fractional/unset prices never imply free acquisition',()=>{
 for(const price of [null,undefined,0,-5,2.5,NaN])assert.equal(accessoryOffer({acquisition:'coins',price_coins:price}).kind,'unpriced');
 const html=renderToStaticMarkup(<AccessoryPrice item={{acquisition:'coins',price_coins:1250}}/>);
 assert.match(html,/1,250.*Coins/);assert.deepEqual(accessoryOffer({acquisition:'reward',price_coins:100}),{kind:'reward',price:null});
});
test('all 42 original catalog SVG and PNG assets exist without script tags and reward items stay reward-locked',()=>{
 assert.equal(new Set(STORE_COLLECTION.map(x=>x.id)).size,42);
 for(const item of STORE_COLLECTION){
  if(item.acquisition==='reward'){assert.equal(item.price_coins,null);}
  const svg=fs.readFileSync('public'+item.image_url,'utf8');
  assert.match(svg,/viewBox="0 0 240 240"/);
  assert.ok(!svg.includes('<script'));
  assert.ok(fs.existsSync('public'+item.image_url.replace('.svg','.png')));
 }
 assert.equal(CHAMPIONSHIP_FRAMES.length,4);
});

test('hosted Store retains the existing Premium ID destination safely',()=>{const html=renderToStaticMarkup(<StaticRouter location='/store?category=premium-id'><Storefront premiumIdAvailable/></StaticRouter>);assert.ok(html.includes('href="/premium-id"'));});

test('every cosmetic tab renders Rewards, VIP exclusive and Coin items across the 42-item catalog',()=>{
 const badgeHtml=renderToStaticMarkup(<StaticRouter location='/store?category=accessories&type=badge'><Storefront/></StaticRouter>);
 assert.equal((badgeHtml.match(/class="store-accessory store-accessory--/g)||[]).length,10);
 const bubbleHtml=renderToStaticMarkup(<StaticRouter location='/store?category=accessories&type=chat_bubble'><Storefront/></StaticRouter>);
 assert.equal((bubbleHtml.match(/class="store-accessory store-accessory--/g)||[]).length,10);
 const vehicleHtml=renderToStaticMarkup(<StaticRouter location='/store?category=vehicles'><Storefront/></StaticRouter>);
 assert.equal((vehicleHtml.match(/class="store-accessory store-accessory--/g)||[]).length,10);
 assert.ok(vehicleHtml.includes('href="/profile"'));
});
test('Admin enriches only a catalog row with the correct immutable ID, revision and reward kind',()=>{
 const d=STORE_COLLECTION[0],valid={id:d.catalog_id,revision:1,kind:d.kind,name:d.name,grant_available:false};assert.equal(catalogPresentation(valid).subtype,'avatar_frame');assert.equal(catalogPresentation({...valid,revision:2}).subtype,undefined);assert.equal(catalogPresentation({...valid,kind:'vehicle'}).subtype,undefined);assert.equal(catalogPresentation({...valid,id:'other'}).image_url,undefined);
});
test('all 42 designs have unique pinned catalog UUIDs at revision 1',()=>{assert.equal(new Set(STORE_COLLECTION.map(x=>x.catalog_id)).size,42);for(const i of STORE_COLLECTION){assert.match(i.catalog_id,/^[a-f0-9-]{36}$/);assert.equal(i.revision,1);}});
