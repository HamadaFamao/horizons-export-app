import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {createLocalCompetitionHTTP} from '../../server/competitions/local-candidate/authenticated-http.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.COMPETITION_PLAYWRIGHT);
export async function runOperationsBrowser({f,out,check,until,rewards,createHTTP=createLocalCompetitionHTTP}){
 const cache=resolve('tests/competitions/.runtime/operations-'+randomUUID());
 let vite,browser,handler,base,page,release;
 const errors=[],external=[],layouts=[],requests=[];let holdRead=false,held=false,gate;
 fs.mkdirSync(out+'/screenshots',{recursive:true});
 try{
  vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/full-auth-preview'),publicDir:resolve('public'),cacheDir:cache,
   define:{'import.meta.env.VITE_COMPETITION_A11':'true','import.meta.env.VITE_COMPETITION_OPERATIONS':'true'},
   plugins:[react(),{name:'local-admin-operations',configureServer(server){server.middlewares.use((req,res,next)=>{
    if(req.url.startsWith('/__competition_local/api')){
     const logged={path:req.url,method:req.method};requests.push(logged);res.once('finish',()=>{logged.status=res.statusCode;});
     if(holdRead&&req.method==='GET'&&req.url.includes('/operations/')){
      holdRead=false;held=true;const end=res.end.bind(res);res.end=(...args)=>{gate.then(()=>{if(!res.destroyed)end(...args);});return res;};
     }
     return handler(req,res);
    }next();
   });}}],
   resolve:{alias:[{find:'@/lib/supabaseClient',replacement:resolve('tests/competitions/full-auth-preview/client.js')},{find:'@',replacement:resolve('src')}]},
   server:{host:'127.0.0.1',port:0,proxy:{'/auth/v1':{target:f.authURL,changeOrigin:true,rewrite:p=>p.replace(/^\/auth\/v1/,'')},'/rest/v1':{target:f.restURL,changeOrigin:true,rewrite:p=>p.replace(/^\/rest\/v1/,'')}}}});
  await vite.listen();base='http://127.0.0.1:'+vite.httpServer.address().port;
  handler=createHTTP({...f,pool:f.db.pool,origin:base,enableOperations:true,enablePublishedReads:true});
  const token=await f.login();
  const request=async(path,data)=>{
   // Global browser logout revokes setup sessions too. Use the current real browser session after login.
   const authorization=page?await page.evaluate(async()=>'Bearer '+(await window.__fullAuthLab.getSession()).data.session.access_token):token;
   const r=await fetch(base+'/__competition_local/api'+path,{method:data?'POST':'GET',
   headers:{Origin:base,Authorization:authorization,...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});assert.equal(r.status,200,await r.clone().text());return r.json();};
  let created=(await request('/drafts',{cycleDate:'2030-01-20'})).draft;
  let d=(await request('/save',{draft:{...created,title:'Browser local championship',featured_gift_id:1,gift_override_id:1,reward_tiers:rewards()},expectedRevision:created.revision,expectedPool:created.gift_pool})).draft;
  browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
  const context=await browser.newContext({viewport:{width:1280,height:960},reducedMotion:'reduce'});
  page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',r=>{const u=r.request().url();if(u.startsWith(base+'/')||u.startsWith('data:'))return r.continue();external.push(new URL(u).origin);return r.abort();});
  const title=()=>page.locator('input[name=title]');
  const operations=()=>page.getByRole('region',{name:'Competition operations'}); // section has an accessible label.
  const button=name=>page.getByRole('button',{name,exact:true});
  const session=()=>page.evaluate(async()=>(await window.__fullAuthLab.getSession()).data.session);
  const waitBoundSession=()=>page.waitForFunction(async()=>{const sdk=(await window.__fullAuthLab.getSession()).data.session;return !!sdk&&window.__fullAuthLab.getContextSession()?.access_token===sdk.access_token&&window.__fullAuthAccess?.status==='ready'&&window.__fullAuthAccess.owner?.token===sdk.access_token;});
  const signIn=async name=>{
   await page.getByLabel('Email',{exact:true}).fill(f.credentials[name].email);
   await page.getByLabel('Password',{exact:true}).fill(f.credentials[name].password);
   await button('Sign in').click();await page.getByRole('link',{name:'Open Admin',exact:true}).waitFor();
   await page.getByRole('link',{name:'Open Admin',exact:true}).click();await title().waitFor();
   await page.getByRole('navigation',{name:'Competition cycles'}).getByRole('button',{name:/Browser local championship/}).click();
   await operations().waitFor();await page.getByTestId('operation-state').waitFor();
  };
  const ready=async name=>{await until(()=>button(name).isEnabled(),name+' enabled');};
  const refresh=async()=>{await button('Refresh status').click();await until(async()=>await page.getByTestId('operation-state').textContent()!=='','status visible');};
  await page.goto(base+'/');
  await check('browser real password login exposes local budget approval and blocks publishing an unapproved draft',async()=>{
   await signIn('owner');await page.getByTestId('budget-state').filter({hasText:'Budget not approved yet'}).waitFor();
   assert.equal(await button('Publish locally').isEnabled(),false);
   await ready('Approve local budget');await button('Approve local budget').click();
   await page.getByTestId('budget-state').filter({hasText:'Budget approved for this version'}).waitFor();await ready('Publish locally');
  });
  await check('browser preserves dirty draft through provider refresh and invalidates approval after save',async()=>{
   await title().fill('Browser local championship edited');
   assert.equal(await button('Publish locally').isEnabled(),false);
   const before=await session();await button('Refresh token').click();
   await until(async()=> (await session())?.access_token!==before.access_token,'new provider access token');await waitBoundSession();
   await until(async()=> await title().inputValue()==='Browser local championship edited','restored dirty title');
   assert.equal(await button('Publish locally').isEnabled(),false);
   await button('Save draft').click();await page.getByText('Draft saved.',{exact:true}).waitFor();
   await page.getByTestId('budget-state').filter({hasText:'Approval is stale'}).waitFor();
   await ready('Approve local budget');
  });
  await check('Admin budget and lifecycle layout fits 320/390/1280 in English and Arabic',async()=>{
   for(const language of ['en','ar']){
    if(language==='ar')await button('العربية / English').click();
    for(const width of [320,390,1280]){
     await page.setViewportSize({width,height:960});await operations().scrollIntoViewIfNeeded();
     const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,
      boxes:[...document.querySelectorAll('.champ-operations button,.champ-operations input')].map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width};})}));
     assert.ok(layout.scroll<=width+1,JSON.stringify(layout));
     assert.ok(layout.boxes.every(r=>r.left>=-1&&r.right<=width+1),JSON.stringify(layout));
     layouts.push({language,...layout});
     await operations().screenshot({path:out+'/screenshots/budget-'+language+'-'+width+'.png'});
    }
   }
   await button('العربية / English').click();
  });
  await check('browser account switch discards a delayed privileged operation status',async()=>{
   gate=new Promise(r=>release=r);holdRead=true;await button('Refresh status').click();await until(()=>Promise.resolve(held),'held status');
   await button('Sign out').click();await page.getByLabel('Email',{exact:true}).waitFor();
   await signIn('viewer');release();release=null;
   await page.getByTestId('operation-state').waitFor();
   assert.equal(await button('Approve local budget').count(),0);assert.equal(await button('Publish locally').count(),0);
   assert.equal(await page.getByLabel('Coin budget limit').count(),0);
   await button('Sign out').click();await page.getByLabel('Email',{exact:true}).waitFor();await signIn('owner');
  });
  await check('browser approval, publish, activation and freeze use real server lifecycle',async()=>{
   // Renew the real session before this timed lifecycle scenario; prior layout/account tests
   // may consume most of the short fixture JWT lifetime. Wait for the verified UI lease.
   const priorToken=(await session()).access_token;await button('Refresh token').click();
   await until(async()=>(await session())?.access_token!==priorToken,'lifecycle session refresh');await waitBoundSession();
   // Saved future schedule comes through the authenticated API; no disabled trigger or fake state.
   const workspace=await request('/workspace');d={...workspace.competitions.find(c=>c.id===d.id),gift_pool:workspace.gift_pool};
   d=(await request('/save',{draft:{...d,starts_at:new Date(Date.now()+15000).toISOString(),ends_at:new Date(Date.now()+30000).toISOString()},
    expectedRevision:d.revision,expectedPool:d.gift_pool})).draft;
   await refresh();await page.getByTestId('budget-state').filter({hasText:'Approval is stale'}).waitFor();
   await ready('Approve local budget');await button('Approve local budget').click();
   await ready('Publish locally');await button('Publish locally').click();
   await page.getByTestId('operation-state').filter({hasText:'scheduled'}).waitFor();
   await ready('Start cycle');await button('Start cycle').click();
   await page.getByTestId('operation-state').filter({hasText:'active'}).waitFor();
   const activeToken=(await session()).access_token;await button('Refresh token').click();
   await until(async()=> (await session())?.access_token!==activeToken,'active-cycle token refresh');await waitBoundSession();
   await page.getByTestId('operation-state').filter({hasText:'active'}).waitFor();
   assert.equal(await title().inputValue(),'Browser local championship edited');
   const c=await f.db.pool.connect();try{
    await c.query('begin;set local role authenticated');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[f.users.ordinary.id]);
    const r=(await c.query('select send_gift_request($1,$2,$3) value',[randomUUID(),'profile',JSON.stringify({p_gift_id:1,p_receiver_id:f.users.editor.id})])).rows[0].value;
    assert.equal(r.success??r.result?.success,true);await c.query('commit');
   }finally{await c.query('rollback');c.release();}
   await ready('Freeze results');await button('Freeze results').click();
   await page.getByTestId('operation-state').filter({hasText:'settlement_pending'}).waitFor();
   assert.equal(await button('Confirm rewards complete').isEnabled(),false);
  });
  await check('browser shows separate Sender/Receiver pending receipts then actual Coins/VIP grants and archive',async()=>{
   await ready('Prepare reward records');await button('Prepare reward records').click();
   await page.getByTestId('grant-count').filter({hasText:'0 / 2'}).waitFor();
   // The expected total exists before preparation; wait for the server-created grant rows.
   await until(async()=>await button('Grant locally / retry').count()===2,'prepared grant rows');
   await until(()=>button('Grant locally / retry').first().isEnabled(),'grant enabled');await button('Grant locally / retry').first().click();
   await page.getByTestId('grant-count').filter({hasText:'1 / 2'}).waitFor();
   await until(()=>button('Grant locally / retry').isEnabled(),'last grant enabled');await button('Grant locally / retry').click();
   await page.getByTestId('grant-count').filter({hasText:'2 / 2'}).waitFor();
   await ready('Confirm rewards complete');await button('Confirm rewards complete').click();
   await page.getByTestId('operation-state').filter({hasText:'settled'}).waitFor();
   for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:960});await operations().scrollIntoViewIfNeeded();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await operations().screenshot({path:out+'/screenshots/receipts-'+width+'.png'});
   }
   await ready('Archive cycle');await button('Archive cycle').click();
   await page.getByTestId('operation-state').filter({hasText:'archived'}).waitFor();
   await button('View leaderboard').click();await page.getByRole('tab',{name:/Sender/}).waitFor();
  });
  await check('browser permission revocation removes local operations and cannot resurrect old draft state',async()=>{
   await f.setPermission('owner',{can_view_competitions:false});
   await button('Refresh access').click();await until(async()=>await operations().count()===0,'revoked operations hidden');
   assert.equal(await button('Grant locally / retry').count(),0);
   await f.setPermission('owner',{can_view_competitions:true});
  });
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }catch(error){
  if(page){
   await page.screenshot({path:out+'/screenshots/failure.png',fullPage:true}).catch(()=>{});
   fs.writeFileSync(out+'/browser-failure.json',JSON.stringify({message:error.message,visibleText:await page.locator('body').innerText().catch(()=>''),localOnly:true},null,2));
  }
  throw error;
 }finally{
  release?.();
  fs.writeFileSync(out+'/browser.json',JSON.stringify({layouts,errors,external,requests,localOnly:true},null,2));
  if(page&&errors.length)await page.screenshot({path:out+'/screenshots/error.png',fullPage:true}).catch(()=>{});
  await browser?.close();await vite?.close();
  assert.ok(cache.startsWith(resolve('tests/competitions/.runtime')+sep));fs.rmSync(cache,{recursive:true,force:true});
 }
}
