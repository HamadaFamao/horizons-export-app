import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {createProtectedIdentitySource} from '../../src/features/competitions/protected-identity-source.js';
import {compactDeliveryWebP} from '../../server/security/local-candidate/normalize-avatar.mjs';
import {createIdentityTransport} from '../../server/security/hosted-candidate/identity-transport.mjs';
import {createRESTMediaReader} from '../../server/security/rest-candidate/rest-client.mjs';
const sharp=createRequire(new URL('../../server/security/package.json',import.meta.url))('sharp');
const viewer='11111111-1111-4111-8111-111111111111',cycle='22222222-2222-4222-8222-222222222222';
const path=i=>'/competition-identity-media/'+cycle+'/sender/'+viewer+'/33333333-3333-4333-8333-'+String(i).padStart(12,'0')+'.png';
const source=()=>createProtectedIdentitySource({viewerId:viewer,accessToken:'fixture',origin:'https://getfamo.com'});
const png=()=>new Response(new Uint8Array([137,80,78,71,13,10,26,10,0]),{headers:{'content-type':'image/png'}});
const tick=()=>new Promise(r=>setImmediate(r));
test('lower rows wait for all podium reads; metadata remains independent',async t=>{
 const calls=[];t.mock.method(globalThis,'fetch',(u,o)=>new Promise(resolve=>calls.push({u,o,resolve})));
 const s=source(),top=[1,2,3].map(i=>s.getAvatar(path(i),{priority:'podium'})),low=[4,5,6].map(i=>s.getAvatar(path(i)));
 assert.equal(calls.length,3);assert(calls.every(c=>c.o.priority==='high'));
 calls[0].resolve(png());await top[0];assert.equal(calls.length,3);
 const metadata=s.read([],{competitionId:cycle,mode:'sender'});assert.equal(calls.length,4);calls[3].resolve(Response.json({}));await metadata;
 calls[1].resolve(png());await top[1];assert.equal(calls.length,4);
 calls[2].resolve(png());await top[2];assert.equal(calls.length,7);for(const c of calls.slice(4))c.resolve(png());await Promise.all(low);
});
test('failed podium does not starve lower rows; cancelled queued target never starts',async t=>{
 const calls=[];t.mock.method(globalThis,'fetch',(u,o)=>new Promise(resolve=>calls.push({u,o,resolve})));
 const s=source(),a=s.getAvatar(path(1),{priority:'podium'}),c=new AbortController(),cancelled=s.getAvatar(path(4),{signal:c.signal}),b=s.getAvatar(path(5));
 const denied=assert.rejects(a,{status:403}),aborted=assert.rejects(cancelled,{name:'AbortError'});c.abort();await aborted;
 calls[0].resolve(new Response('{}',{status:403}));await denied;await tick();assert.equal(calls.length,2);assert(calls[1].u.endsWith('000000000005.png'));calls[1].resolve(png());await b;
});
test('WebP delivery strips metadata, bounds size, and PNG fallback remains usable',async t=>{
 const input=await sharp({create:{width:256,height:256,channels:3,background:'#953265'}}).withMetadata().png().toBuffer(),webp=await compactDeliveryWebP(input),meta=await sharp(webp).metadata();
 assert.equal(meta.format,'webp');assert.equal(meta.width,128);assert.equal(meta.exif,undefined);assert.equal(meta.icc,undefined);assert(webp.length<16384);
 let calls=0;t.mock.method(globalThis,'fetch',async(u,o)=>{assert.equal(o.headers.Accept,'image/webp, image/png');return ++calls===1?new Response(webp,{headers:{'content-type':'image/webp'}}):new Response(input,{headers:{'content-type':'image/png'}})});
 const s=source();assert.equal((await s.getAvatar(path(1))).type,'image/webp');assert.equal((await s.getAvatar(path(2))).type,'image/png');
});
test('wrong magic and oversize negotiated media cannot display',async t=>{
 t.mock.method(globalThis,'fetch',async()=>new Response('not webp',{headers:{'content-type':'image/webp'}}));await assert.rejects(source().getAvatar(path(1)));
 await assert.rejects(compactDeliveryWebP(Buffer.alloc(65537)),{status:415});
});
for(const deny of [false,true])test('transport negotiates WebP and holds it for post-read privacy check: '+deny,async()=>{
 const bytes=await sharp({create:{width:128,height:128,channels:3,background:'#995533'}}).png().toBuffer();let d=0,read=false,status,headers={},out;
 const p={userId:viewer,sessionId:'s',expiresAt:2000000000},object={kind:'profile',asset_id:'a',reference:'fixture.png'};
 const readMedia=createRESTMediaReader({seriesId:cycle,verify:async()=>p,rpc:async()=>{d++;return d===2&&deny?null:object}});
 const handler=createIdentityTransport({readMedia,call:()=>assert.fail(),store:{},profileStore:{read:async()=>{read=true;return bytes}},origin:'https://getfamo.com',validateRequest:()=>true});
 await handler({url:path(1),method:'GET',headers:{authorization:'Bearer fixture',accept:'image/webp, image/png'}},{destroyed:false,setHeader:(k,v)=>headers[k]=v,writeHead:(s,h)=>{status=s;Object.assign(headers,h)},end:b=>out=b});
 assert(read);assert.equal(d,2);assert.equal(status,deny?404:200);assert.equal(headers['Cache-Control'],'private, no-store');assert(headers.Vary.includes('Accept'));
 if(deny)assert.equal(typeof out,'string');else{assert.equal(headers['Content-Type'],'image/webp');assert.equal((await sharp(out).metadata()).format,'webp')}
});
