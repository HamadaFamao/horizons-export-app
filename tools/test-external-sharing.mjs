import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { externalSharePayload, shareText } from '../src/lib/contentShare.js';
import { anonymousConfig, postIdFromRequest, safeImageUrl, resolvePostPreview, renderPreviewHtml, FALLBACK_IMAGE } from '../server/socialPreview.mjs';
const origin='https://getfamo.com',api='https://example.supabase.co';
const anon='x.'+Buffer.from(JSON.stringify({role:'anon'})).toString('base64url')+'.x';
const env={VITE_SUPABASE_URL:api,VITE_SUPABASE_ANON_KEY:anon};
const photo=api+'/storage/v1/object/public/posts/photo.jpg';
const post={available:true,kind:'post',id:'60',type:'video',is_active:true,visibility:'public',user_name:'Laila',caption:'A lovely day',media_url:api+'/storage/v1/object/public/posts/video.mp4',thumbnail_url:photo};
const imageBytes=fs.readFileSync('public/branding/logo-primary.png');
function fake(data=post, imageResponse=new Response(imageBytes,{headers:{'content-type':'image/png'}})) {
 const calls=[]; const fetcher=async(url,options)=>{calls.push({url,options});return options.method==='GET'?imageResponse:new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}});};
 return {calls,fetcher};
}
test('external native payload contains canonical URL exactly once and no private caption',()=>{
 for(const content of [{kind:'post',id:60,caption:'secret'},{kind:'room',id:'12345678-1234-4234-8234-123456789012'},{kind:'studio',id:'12345678-1234-4234-8234-123456789012'}]){
 const p=externalSharePayload(content,origin); assert.equal(JSON.stringify(p).split(p.url).length-1,1);assert.ok(!p.text.includes('http'));assert.ok(!JSON.stringify(p).includes('secret'));
 }
 assert.equal(externalSharePayload({kind:'post',id:'../admin'},origin),null);
 assert.equal(shareText({kind:'post',id:60},origin),'Famo post\nhttps://getfamo.com/post/60');
});
test('canonical request ID validation ignores hostile origin and query spoofing',()=>{
 assert.equal(postIdFromRequest('/post/60?postId=99'), '60');assert.equal(postIdFromRequest('/api/social-preview?postId=60'),'60');
 for(const url of ['/post/0','/post/1234567890123456789','/api/social-preview?postId=%3Cscript%3E','/rooms/60'])assert.equal(postIdFromRequest(url),null);
});
test('privileged API key is rejected before any lookup',async()=>{
 const service='x.'+Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')+'.x';
 assert.throws(()=>anonymousConfig({...env,VITE_SUPABASE_ANON_KEY:service}));
 const f=fake();assert.equal((await resolvePostPreview('60',{...env,VITE_SUPABASE_ANON_KEY:service},f.fetcher)).public,false);assert.equal(f.calls.length,0);
});
test('public video resolves current poster and identity using anon only, never downloads video',async()=>{
 const f=fake();const p=await resolvePostPreview('60',env,f.fetcher);
 assert.ok(p.public);assert.match(p.title,/Laila.*Video on Famo/);assert.equal(p.description,post.caption);assert.match(p.image.url,/^https:\/\/getfamo.com\/share-image\/post\/60\/[a-f0-9]{16}$/);assert.equal(p.image.type,'image/png');assert.equal(p.image.width,1024);assert.equal(p.image.height,1024);
 assert.equal(f.calls.length,2);assert.equal(f.calls[0].options.headers.Authorization,'Bearer '+anon);assert.equal(f.calls[0].options.headers.Cookie,undefined);assert.equal(f.calls[0].options.cache,'no-store');assert.equal(f.calls[1].options.method,'GET');assert.equal(f.calls[1].options.headers.Range,'bytes=0-65535');
});
test('photo uses original image rather than an unrelated thumbnail',async()=>{
 const f=fake({...post,type:'photo',media_url:photo,thumbnail_url:api+'/storage/v1/object/public/posts/other.jpg'});
 await resolvePostPreview('60',env,f.fetcher);assert.equal(f.calls[1].url,photo);
});
test('missing video poster is branded fallback, never the video file',async()=>{
 const f=fake({...post,thumbnail_url:null});const p=await resolvePostPreview('60',env,f.fetcher);assert.deepEqual(p.image,FALLBACK_IMAGE);assert.equal(f.calls.length,1);assert.ok(p.public);
});
test('unavailable/private/friends/followers/inactive/incorrect identity fail closed without image fetch',async()=>{
 for(const data of [{available:false},null,{...post,visibility:'private'},{...post,visibility:'friends'},{...post,visibility:'followers'},{...post,is_active:false},{...post,id:'61'}]){
 const f=fake(data);const p=await resolvePostPreview('60',env,f.fetcher);assert.equal(p.public,false);assert.equal(p.title,'Famo');assert.equal(f.calls.length,1);assert.ok(!JSON.stringify(p).includes(photo));assert.ok(!JSON.stringify(p).includes('Laila'));
 }
});
test('metadata is reauthorized on every request; visibility change cannot reuse a warm preview',async()=>{
 const f=fake();assert.equal((await resolvePostPreview('60',env,f.fetcher)).public,true);
 const denied=fake({available:false});assert.equal((await resolvePostPreview('60',env,denied.fetcher)).public,false);assert.equal(denied.calls.length,1);
});
test('API errors, malformed responses and network failure serve generic fallback',async()=>{
 for(const fetcher of [async()=>new Response('denied',{status:403}),async()=>new Response('bad-json'),async()=>{throw Error('offline')}])assert.equal((await resolvePostPreview('60',env,fetcher)).public,false);
});
test('only existing public storage objects can be fetched; no SSRF or signed token exposure',async()=>{
 for(const url of ['http://127.0.0.1/x','https://evil.test/a.png',api+'/storage/v1/object/sign/posts/a.png?token=secret',photo+'?token=secret','data:image/png;base64,secret','https://user:pass@example.supabase.co/storage/v1/object/public/posts/x']){
 assert.equal(safeImageUrl(url,api),null);const f=fake({...post,thumbnail_url:url});assert.deepEqual((await resolvePostPreview('60',env,f.fetcher)).image,FALLBACK_IMAGE);assert.equal(f.calls.length,1);
 }
});
test('broken/redirected/nonimage/oversized poster falls back safely',async()=>{
 for(const response of [new Response(null,{status:404}),new Response(null,{status:302}),new Response(null,{headers:{'content-type':'video/mp4'}}),new Response(null,{headers:{'content-type':'image/jpeg','content-length':'99999999'}})]){
 const f=fake(post,response);assert.deepEqual((await resolvePostPreview('60',env,f.fetcher)).image,FALLBACK_IMAGE);assert.equal(f.calls[1].options.redirect,'error');
 }
 const f=fake();const fetcher=async(...args)=>args[1].method==='GET'?Promise.reject(Error('timeout')):f.fetcher(...args);assert.deepEqual((await resolvePostPreview('60',env,fetcher)).image,FALLBACK_IMAGE);
});
test('rendered HTML has one crawler-readable metadata set and unchanged application body',async()=>{
 const shell=fs.readFileSync('index.html','utf8');const f=fake();const p=await resolvePostPreview('60',env,f.fetcher);const html=renderPreviewHtml(shell,p);
 assert.equal((html.match(/property="og:title"/g)||[]).length,1);assert.equal((html.match(/<title>/g)||[]).length,1);assert.equal((html.match(/name="description"/g)||[]).length,1);assert.ok(!html.includes('/og-image.png'));assert.match(html,/rel="canonical" href="https:\/\/getfamo.com\/post\/60"/);assert.equal(html.split('<body>')[1],shell.split('<body>')[1]);assert.ok(html.indexOf('property="og:image"')<2000);assert.ok(html.indexOf('property="og:image"')<html.indexOf('<script'));assert.ok(html.includes('twitter:card'));assert.ok(!html.includes('og:video'));
});
test('untrusted captions/names cannot inject scripts or metadata',async()=>{
 const f=fake({...post,user_name:'"><script>alert(1)</script>',caption:'</title><meta property="og:title" content="fake">'});const p=await resolvePostPreview('60',env,f.fetcher);const html=renderPreviewHtml('<head></head><body></body>',p);
 assert.ok(!html.includes('<script>'));assert.ok(!html.includes('content="fake"'));assert.ok(html.includes('&lt;script&gt;'));assert.equal((html.match(/property="og:title"/g)||[]).length,1);
});
test('fallback PNG dimensions match the actual shipped logo',()=>{
 const b=fs.readFileSync('public/branding/logo-primary.png');assert.equal(b.readUInt32BE(16),FALLBACK_IMAGE.width);assert.equal(b.readUInt32BE(20),FALLBACK_IMAGE.height);
});
test('generic previews do not expose existence, caption, author or protected media',async()=>{
 const f=fake({available:false});const html=renderPreviewHtml('<head></head><body></body>',await resolvePostPreview('60',env,f.fetcher));assert.match(html,/noindex, noarchive/);assert.ok(!html.includes('Laila'));assert.ok(!html.includes(post.media_url));assert.ok(html.includes(FALLBACK_IMAGE.url));
});
test('deployment routes intercept canonical posts before the SPA without changing other routes',()=>{
 const c=JSON.parse(fs.readFileSync('vercel.json'));assert.match(c.routes[0].src,/share-image/);assert.match(c.routes[1].src,/post/);assert.equal(c.routes[2].handle,'filesystem');assert.equal(c.routes[3].dest,'/index.html');
 const handler=fs.readFileSync('api/social-preview.mjs','utf8');assert.ok(handler.includes('private, no-store'));assert.ok(!handler.includes('req.headers'));assert.ok(!handler.includes('service_role'));
});
