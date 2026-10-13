import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {createLocalCompetitionHTTP} from '../../server/competitions/local-candidate/authenticated-http.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.COMPETITION_PLAYWRIGHT);
export async function runWorkerBrowser({f,out,check,competition}){
 const cache=resolve('tests/competitions/.runtime/worker-'+randomUUID());let vite,browser,handler,base,page;
 const errors=[],external=[],layouts=[];fs.mkdirSync(out+'/screenshots',{recursive:true});
 try{
  vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/full-auth-preview'),publicDir:resolve('public'),cacheDir:cache,
   define:{'import.meta.env.VITE_COMPETITION_A11':'true','import.meta.env.VITE_COMPETITION_OPERATIONS':'true'},
   plugins:[react(),{name:'worker-receipt-proof',configureServer(s){s.middlewares.use((req,res,next)=>req.url.startsWith('/__competition_local/api')?handler(req,res):next());}}],
   resolve:{alias:[{find:'@/lib/supabaseClient',replacement:resolve('tests/competitions/full-auth-preview/client.js')},{find:'@',replacement:resolve('src')}]},
   server:{host:'127.0.0.1',port:0,proxy:{'/auth/v1':{target:f.authURL,changeOrigin:true,rewrite:p=>p.replace(/^\/auth\/v1/,'')},'/rest/v1':{target:f.restURL,changeOrigin:true,rewrite:p=>p.replace(/^\/rest\/v1/,'')}}}});
  await vite.listen();base='http://127.0.0.1:'+vite.httpServer.address().port;
  handler=createLocalCompetitionHTTP({...f,pool:f.db.pool,origin:base,enableOperations:true,enablePublishedReads:true});
  browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
  const context=await browser.newContext({viewport:{width:1280,height:960},reducedMotion:'reduce'});
  await context.route('**/*',r=>{const u=r.request().url();if(u.startsWith(base+'/')||u.startsWith('data:'))return r.continue();external.push(new URL(u).origin);return r.abort();});
  page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/');
  const operations=()=>page.getByRole('region',{name:'Competition operations'}),button=name=>page.getByRole('button',{name,exact:true});
  await check('real Auth browser Admin shows worker-produced completion and separate Sender/Receiver receipts',async()=>{
   await page.getByLabel('Email',{exact:true}).fill(f.credentials.owner.email);await page.getByLabel('Password',{exact:true}).fill(f.credentials.owner.password);
   await button('Sign in').click();await page.getByRole('link',{name:'Open Admin',exact:true}).click();await page.locator('input[name=title]').waitFor();
   await page.getByRole('navigation',{name:'Competition cycles'}).getByRole('button',{name:new RegExp(competition.title)}).click();
   await page.getByTestId('operation-state').filter({hasText:'settled'}).waitFor();await page.getByTestId('grant-count').filter({hasText:'2 / 2'}).waitFor();
   assert.equal(await button('Grant locally / retry').count(),0);
   const text=await operations().innerText();assert.match(text,/Sender/);assert.match(text,/Receiver/);assert.match(text,/VIP/);
  });
  await check('worker receipt Admin layout fits English/Arabic at 320/390/1280 with no external calls or page errors',async()=>{
   for(const language of ['en','ar']){
    if(language==='ar')await button('العربية / English').click();
    for(const width of [320,390,1280]){
     await page.setViewportSize({width,height:960});await operations().scrollIntoViewIfNeeded();
     const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
     assert.ok(layout.scroll<=width+1,JSON.stringify(layout));layouts.push({language,...layout});
     await operations().screenshot({path:out+'/screenshots/worker-receipts-'+language+'-'+width+'.png'});
    }
   }
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  });
 }finally{
  fs.writeFileSync(out+'/browser.json',JSON.stringify({localOnly:true,layouts,errors,external},null,2));
  await browser?.close();await vite?.close();
  assert.ok(cache.startsWith(resolve('tests/competitions/.runtime')+sep));fs.rmSync(cache,{recursive:true,force:true});
 }
}
