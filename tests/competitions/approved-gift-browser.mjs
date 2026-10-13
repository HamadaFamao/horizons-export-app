import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
export async function approvedGiftBrowser({f,rt,send}){
 const {chromium}=createRequire(import.meta.url)(process.env.COMPETITION_PLAYWRIGHT);
 const out=resolve('docs/competitions/evidence/approved-gift-realtime-2026-10-13'),cache=resolve('tests/competitions/.runtime/gift-browser-'+randomUUID());
 fs.mkdirSync(out+'/screenshots',{recursive:true});
 let vite,browser;const errors=[],external=[],layouts=[],frames=[];
 try{
  vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/approved-gift-preview'),publicDir:resolve('public'),cacheDir:cache,
   plugins:[react(),{name:'local-gift-bootstrap',configureServer(s){s.middlewares.use((req,res,next)=>{
    if(req.url==='/__local/bootstrap'){res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');res.end(JSON.stringify({anonKey:rt.anonKey}));return;}next();
   });}}],resolve:{alias:{'@':resolve('src')}},server:{host:'127.0.0.1',port:0,proxy:{
    '/auth/v1':{target:f.authURL,changeOrigin:true,rewrite:p=>p.replace(/^\/auth\/v1/,'')},
    '/rest/v1':{target:f.restURL,changeOrigin:true,rewrite:p=>p.replace(/^\/rest\/v1/,'')},
    '/realtime/v1':{target:rt.url,ws:true,changeOrigin:false,headers:{host:rt.host},rewrite:p=>p.replace(/^\/realtime\/v1/,'/socket')},
   }}});
  await vite.listen();const base='http://127.0.0.1:'+vite.httpServer.address().port;
  browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const page=await context.newPage();page.on('websocket',ws=>ws.on('framereceived',({payload})=>{try{const p=JSON.parse(String(payload));frames.push({event:p.event,status:p.payload?.status,error:p.payload?.response?.reason});}catch{}}));page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',r=>{const url=r.request().url();if(url.startsWith(base+'/')||url.startsWith('data:')||url.startsWith('blob:'))return r.continue();external.push(new URL(url).origin);return r.abort();});
  await page.goto(base);await page.getByLabel('Email',{exact:true}).fill(f.credentials.ordinary.email);await page.getByLabel('Password',{exact:true}).fill(f.credentials.ordinary.password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByLabel('Session identity').filter({hasText:'ordinary@'}).waitFor();
  const until=async(fn,label)=>{const end=Date.now()+20000;while(Date.now()<end){if(fn())return;await new Promise(r=>setTimeout(r,100));}throw Error(label+': '+JSON.stringify(frames));};
  await until(()=>frames.some(f=>f.event==='phx_reply'&&f.status==='ok'),'browser private channel join');
  await send();await until(()=>frames.some(f=>f.event==='postgres_changes'),'browser actual CDC delivery');await page.locator('[data-event-id]').first().waitFor({timeout:20000});
  for(const width of [320,390,1280]){
   await page.setViewportSize({width,height:844});const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,items:document.querySelectorAll('[data-event-id]').length}));
   assert.ok(layout.scroll<=width);assert.ok(layout.items>0);layouts.push(layout);
   // Freeze only the existing ticker's decorative CSS for a readable evidence frame.
   await page.locator('[style*="bannerScroll"]').evaluateAll(nodes=>nodes.forEach(n=>{n.style.animation='none';n.style.transform='none';}));
   await page.screenshot({path:out+'/screenshots/global-ticker-'+width+'.png',fullPage:true});
  }
  await page.getByRole('button',{name:'Refresh token',exact:true}).click();await page.getByLabel('Session identity').filter({hasText:'ordinary@'}).waitFor();
  await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
  assert.equal(await page.locator('[data-event-id]').count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  const result={actualProviders:true,surface:'local harness uses application hook, adapter and GiftActivityBanner',layouts,errors,external,realtimeFrames:frames,actualBrowserCDC:true,logoutCleared:true};
  fs.writeFileSync(out+'/browser.json',JSON.stringify(result,null,2));return result;
 }finally{
  if(browser)await browser.close();if(vite)await vite.close();
  const runtime=resolve('tests/competitions/.runtime');assert.ok(cache.startsWith(runtime+sep));fs.rmSync(cache,{recursive:true,force:true});
 }
}
