import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import crypto from 'node:crypto';
import {imageInfo,readImageResponse} from '../server/socialImage.mjs';
import imageHandler from '../api/social-image.mjs';
import {generateVideoPoster,posterFrameTime,posterBounds} from '../src/lib/videoPoster.js';
const png=fs.readFileSync('public/branding/logo-primary.png');const anon='x.'+Buffer.from(JSON.stringify({role:'anon'})).toString('base64url')+'.x';
const api='https://example.supabase.co',source=api+'/storage/v1/object/public/posts/poster.png';
const post={available:true,kind:'post',id:'66',type:'video',visibility:'public',is_active:true,thumbnail_url:source};
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
test('binary inspection reads actual PNG and JPEG dimensions; rejects HTML and truncated headers',()=>{
 assert.deepEqual(imageInfo(png),{type:'image/png',width:1024,height:1024});
 const jpg=Buffer.from('ffd8ffc0001108027604b003011100021101031101ffd9','hex');assert.deepEqual(imageInfo(jpg),{type:'image/jpeg',width:1200,height:630});
 for(const bad of [Buffer.from('<html>login</html>'),png.subarray(0,20),jpg.subarray(0,10)])assert.equal(imageInfo(bad),null);
});
test('wrong Content-Type/magic, body overflow and missing bytes fail closed',async()=>{
 await assert.rejects(readImageResponse(new Response('<html>login</html>',{headers:{'content-type':'image/jpeg'}})));
 await assert.rejects(readImageResponse(new Response(png,{headers:{'content-type':'image/jpeg'}})));
 await assert.rejects(readImageResponse(new Response(png,{headers:{'content-type':'image/png'}}),{maxBytes:20}));
});
test('prefix inspection stops at 64KB even when origin ignores Range',async()=>{
 const data=Buffer.concat([png,Buffer.alloc(100000)]);const r=await readImageResponse(new Response(data,{headers:{'content-type':'image/png'}}),{prefix:true});assert.equal(r.bytes.length,65536);assert.equal(r.width,1024);
});
function result(){return {headers:{},statusCode:0,setHeader(k,v){this.headers[k.toLowerCase()]=v;},end(b){this.bytes=b;}};}
test('image gateway reauthorizes public then private; never forwards browser token or Storage headers',async()=>{
 const previous=globalThis.fetch,oldUrl=process.env.VITE_SUPABASE_URL,oldKey=process.env.VITE_SUPABASE_ANON_KEY;process.env.VITE_SUPABASE_URL=api;process.env.VITE_SUPABASE_ANON_KEY=anon;
 let allowed=true,images=0;const jpeg=Buffer.from('ffd8ffc0001108027604b003011100021101031101ffd9','hex');
 globalThis.fetch=async(url,options)=>{if(url.includes('/rpc/')){assert.equal(options.headers.Authorization,'Bearer '+anon);assert.equal(options.headers.cookie,undefined);return new Response(JSON.stringify(allowed?post:{available:false}));}images++;assert.equal(url,source);return new Response(jpeg,{headers:{'content-type':'image/jpeg','x-robots-tag':'none','set-cookie':'secret=1'}});};
 try{
 const publicResult=result();await imageHandler({method:'GET',url:'/share-image/post/66/0123456789abcdef',headers:{authorization:'Bearer PRIVATE',cookie:'session=PRIVATE'}},publicResult);
 assert.equal(publicResult.statusCode,200);assert.equal(publicResult.headers['content-type'],'image/jpeg');assert.equal(hash(publicResult.bytes),hash(jpeg));assert.equal(publicResult.headers['x-robots-tag'],undefined);assert.equal(publicResult.headers['set-cookie'],undefined);assert.match(publicResult.headers['cache-control'],/no-store/);
 allowed=false;const locked=result();await imageHandler({method:'GET',url:'/share-image/post/66/0123456789abcdef'},locked);assert.equal(hash(locked.bytes),hash(png));assert.equal(images,1);
 const missing=result();await imageHandler({method:'GET',url:'/api/social-image?postId=invalid&url=http://127.0.0.1/'},missing);assert.equal(hash(missing.bytes),hash(png));
 const mutation=result();await imageHandler({method:'POST',url:'/api/social-image?postId=66'},mutation);assert.equal(mutation.statusCode,405);
 }finally{globalThis.fetch=previous;if(oldUrl===undefined)delete process.env.VITE_SUPABASE_URL;else process.env.VITE_SUPABASE_URL=oldUrl;if(oldKey===undefined)delete process.env.VITE_SUPABASE_ANON_KEY;else process.env.VITE_SUPABASE_ANON_KEY=oldKey;}
});
test('representative frame skips start; aspect fit preserves vertical/landscape content',()=>{
 assert.equal(posterFrameTime(20),3);assert.equal(posterFrameTime(2),0.5);assert.throws(()=>posterFrameTime(NaN));assert.throws(()=>posterBounds(0,0));
 assert.deepEqual(posterBounds(1080,1920),{width:354,height:630,x:423,y:0});assert.deepEqual(posterBounds(1920,1080),{width:1120,height:630,x:40,y:0});
});
function browserFixture({error=false,timeout=false}={}) {
 const listeners=new Map();let revoked=false,paused=false,cleared=false;
 const video={videoWidth:1080,videoHeight:1920,duration:12,addEventListener(k,f){listeners.set(k,f);},removeEventListener(k){listeners.delete(k);},load(){if(this.src&&!timeout)queueMicrotask(()=>listeners.get(error?'error':'loadedmetadata')?.());},pause(){paused=true;},removeAttribute(){this.src=null;cleared=true;},set currentTime(value){this.seek=value;queueMicrotask(()=>listeners.get('seeked')?.());}};
 const canvas={getContext(){return{fillRect(){},drawImage(){}};},toBlob(callback,type){callback(new Blob(['frame'],{type}));}};
 return{video,document:{createElement:type=>type==='video'?video:canvas},urlApi:{createObjectURL:()=> 'blob:local',revokeObjectURL:()=>{revoked=true;}},check(){assert.ok(revoked&&paused&&cleared);assert.equal(listeners.size,0);}};
}
test('browser frame generation seeks without playing and always releases media resources',async()=>{
 const fixture=browserFixture();const blob=await generateVideoPoster(new Blob(['video']),fixture);assert.equal(blob.type,'image/jpeg');assert.equal(fixture.video.seek,3);fixture.check();
});
test('browser decode failure/timeout preserves error and releases object URL/listeners',async()=>{
 for(const options of [{error:true},{timeout:true}]){const fixture=browserFixture(options);await assert.rejects(generateVideoPoster(new Blob(['video']),{...fixture,timeout:5}));fixture.check();}
});
