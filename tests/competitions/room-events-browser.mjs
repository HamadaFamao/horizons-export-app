import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
export async function roomEventsBrowser({f,rt,roomId,admin,renew,rpc}){
 const {chromium}=createRequire(import.meta.url)(process.env.COMPETITION_PLAYWRIGHT);
 const out=resolve('docs/competitions/evidence/room-events-2026-10-13'),cache=resolve('tests/competitions/.runtime/room-browser-cache');
 fs.mkdirSync(out+'/screenshots',{recursive:true});
 let vite,browser;const errors=[],external=[],layouts=[],frames=[],requests=[],consoleErrors=[];
 try{
  vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/room-events-preview'),publicDir:resolve('public'),cacheDir:cache,
   plugins:[react(),{name:'local-room-bootstrap',configureServer(s){s.middlewares.use((req,res,next)=>{
    if(req.url==='/__local/bootstrap'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({anonKey:rt.anonKey}));return;}
    if(req.url.startsWith('/functions/v1/')){res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"Local SFU not provisioned"}');return;}
    next();
   });}}],resolve:{alias:[{find:/^.*\/(?:customSupabaseClient|supabaseClient)(?:\.js)?$/,replacement:resolve('tests/competitions/room-events-preview/client.js')},{find:'@/lib/customSupabaseClient',replacement:resolve('tests/competitions/room-events-preview/client.js')},{find:'@',replacement:resolve('src')}]},
   server:{host:'127.0.0.1',port:0,proxy:{
    '/auth/v1':{target:f.authURL,changeOrigin:true,rewrite:p=>p.replace(/^\/auth\/v1/,'')},
    '/rest/v1':{target:f.restURL,changeOrigin:true,rewrite:p=>p.replace(/^\/rest\/v1/,'')},
    '/realtime/v1':{target:rt.url,ws:true,changeOrigin:false,headers:{host:rt.host},rewrite:p=>p.replace(/^\/realtime\/v1/,'/socket')}
   }}});
  await vite.listen();const base='http://127.0.0.1:'+vite.httpServer.address().port;
  browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const page=await context.newPage();
  page.on('pageerror',e=>{errors.push(e.message);console.log('BROWSER ERROR',e.message);});page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text().slice(0,300));});
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{try{const p=JSON.parse(String(payload));const x=Array.isArray(p)?{event:p[3],payload:p[4],topic:p[2]}:p;frames.push({event:x.event,status:x.payload?.status,table:x.payload?.data?.table,topic:x.topic,reason:x.payload?.response?.reason,postgres:x.payload?.response?.postgres_changes,system:x.event==='system'?x.payload:undefined});}catch{}}));
  page.on('response',r=>{if(r.url().includes('/rest/v1/')&&r.status()>=400)requests.push({path:new URL(r.url()).pathname,status:r.status()});});
  await context.route('**/*',r=>{const url=r.request().url();if(url.startsWith(base+'/')||url.startsWith('data:')||url.startsWith('blob:'))return r.continue();external.push(new URL(url).origin);return r.abort();});
  page.setDefaultTimeout(60000);
  await page.goto(base+'/rooms/'+roomId,{waitUntil:'domcontentloaded',timeout:120000});
  const login=async name=>{await page.getByLabel('Email',{exact:true}).fill(f.credentials[name].email);await page.getByLabel('Password',{exact:true}).fill(f.credentials[name].password);await page.getByRole('button',{name:'Sign in',exact:true}).click();};
  await login('viewer');console.log('Browser signed in');
  await page.getByText('Trusted changed title',{exact:true}).first().waitFor({timeout:60000});
  console.log('Full Room rendered');
  await page.getByTitle('People in room',{exact:true}).click();await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByPlaceholder('Write a message…',{exact:true}).fill('Browser server chat');await page.getByPlaceholder('Write a message…',{exact:true}).press('Enter');await page.getByText('Browser server chat',{exact:true}).first().waitFor();
  // A join ACK is not CDC readiness. Require a real delivered database event.
  const frameCount=()=>frames.filter(x=>x.event==='postgres_changes'&&x.table==='approved_room_events').length;
  const beforeTitle=frameCount();
  await admin("update live_rooms set title='SERVER ROOM UPDATE',welcome_message='Welcome from the trusted server' where id=$1",[roomId]);
  const readyEnd=Date.now()+45000;
  while(frameCount()<=beforeTitle){
   assert.equal(await page.locator('[data-room-access="denied"]').count(),0,'unexpected admission loss before test revocation');
   await admin("update live_rooms set title='SERVER ROOM UPDATE',welcome_message=$2 where id=$1",[roomId,'Trusted revision '+Date.now()]);
   if(Date.now()>readyEnd)throw Error('Browser CDC did not deliver a real database change');
   await page.waitForTimeout(500);
  }
  await page.getByText('SERVER ROOM UPDATE',{exact:true}).first().waitFor({timeout:20000});console.log('Browser actual CDC title update passed');
  await renew();
  const gift=await rpc('send_gift_request',{p_request_id:randomUUID(),p_operation:'room',p_payload:{p_room_id:roomId,p_receiver_id:f.users.owner.id,p_gift_id:1,p_quantity:1}},'editor');
  assert.equal(gift.status,200,JSON.stringify(gift));assert.equal(gift.data.result.success,true);
  await page.getByText(/Rose/).first().waitFor({timeout:20000});console.log('Browser canonical Gift passed');
  await page.getByTitle('Games',{exact:true}).click();await page.getByText('Spin Wheel',{exact:true}).waitFor();
  await page.getByText('Games',{exact:true}).locator('..').locator('..').getByRole('button').click();

  for(const width of [320,390,1280]){
   await page.setViewportSize({width,height:844});await page.waitForTimeout(300);
   const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,room:!!document.querySelector('[title="People in room"]'),inputWidth:document.querySelector('[aria-label="Room message"]')?.getBoundingClientRect().width,gameBottom:document.querySelector('[title="Games"]')?.getBoundingClientRect().bottom,inputTop:document.querySelector('[aria-label="Room message"]')?.getBoundingClientRect().top}));
   layouts.push(layout);assert.ok(layout.scroll<=width+1,JSON.stringify(layout));if(width<640)assert.ok(layout.inputWidth>=width/2,JSON.stringify(layout));assert.equal(layout.room,true);assert.ok(layout.gameBottom<=layout.inputTop,JSON.stringify(layout));
   await page.locator('[data-local-toolbar]').evaluate(n=>n.style.visibility='hidden');
   await page.screenshot({path:out+'/screenshots/full-room-'+width+'.png',fullPage:true});
   await page.locator('[data-local-toolbar]').evaluate(n=>n.style.visibility='visible');
  }
  console.log('Browser layouts passed',JSON.stringify(layouts));
  await page.getByRole('button',{name:'Refresh token',exact:true}).click();
  await page.getByText('SERVER ROOM UPDATE',{exact:true}).first().waitFor();
  await admin('update live_room_participants set left_at=clock_timestamp() where room_id=$1 and user_id=$2',[roomId,f.users.viewer.id]);
  await page.locator('[data-room-access="denied"]').waitFor({timeout:10000});
  assert.equal(await page.getByText('SERVER ROOM UPDATE',{exact:true}).count(),0);
  await page.screenshot({path:out+'/screenshots/admission-revoked.png',fullPage:true});
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await login('editor');await page.getByText('SERVER ROOM UPDATE',{exact:true}).first().waitFor({timeout:30000});
  await admin('insert into live_room_bans(room_id,user_id,banned_by,is_active) values($1,$2,$3,true)',[roomId,f.users.editor.id,f.users.owner.id]);
  await page.locator('[data-room-access="denied"]').waitFor({timeout:10000});
  assert.equal(await page.getByText('SERVER ROOM UPDATE',{exact:true}).count(),0);
  await page.screenshot({path:out+'/screenshots/room-ban.png',fullPage:true});
  await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
  await login('owner');await page.getByTitle('Settings',{exact:true}).waitFor();
  await page.getByTitle('Settings',{exact:true}).click();await page.getByText('Room Settings',{exact:true}).waitFor();await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByTitle('Music',{exact:true}).click();await page.getByText('Local song',{exact:true}).first().waitFor();await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  // Old room artwork/voice integrations are blocked, never redirected to Production.
  fs.writeFileSync(out+'/browser.json',JSON.stringify({surface:'actual LiveRoomPage with AuthProvider/MiniRoomProvider',actualAuth:true,actualCDC:true,layouts,errors,blockedExternalOrigins:[...new Set(external)],requests,consoleErrors,frames,revocation:true,ban:true,refresh:true,accountSwitch:true,roster:true,chat:true,canonicalGift:true,gamesMenu:true,ownerSettings:true,ownerPlaylist:true,media:'SFU not provisioned; local endpoint returns 503, no live audio claim'},null,2));
 }catch(e){
  if(browser){for(const c of browser.contexts())for(const p of c.pages()){await p.screenshot({path:out+'/screenshots/failure.png',fullPage:true}).catch(()=>{});fs.writeFileSync(out+'/transport-debug.json',JSON.stringify(await p.evaluate(()=>window.__roomRealtimeLog||[]),null,2));console.log('Browser channels',JSON.stringify(await p.evaluate(()=>window.__roomLab?.channels()).catch(()=>[])));}}
  fs.writeFileSync(out+'/browser-failure.json',JSON.stringify({errors,requests,consoleErrors,frames,external,layouts},null,2));throw e;
 }finally{
  if(browser)await browser.close();if(vite)await vite.close();
  const runtime=resolve('tests/competitions/.runtime');assert.ok(cache.startsWith(runtime+sep));// Retain only this ignored dependency cache for iterative local browser checks.
 }
}
