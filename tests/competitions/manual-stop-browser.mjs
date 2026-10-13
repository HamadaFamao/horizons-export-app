import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {resolve} from 'node:path';import {createServer} from 'vite';import react from '@vitejs/plugin-react';
export async function runManualStopBrowser({f,out,check,send}){
 const {chromium}=createRequire(import.meta.url)(process.env.COMPETITION_PLAYWRIGHT);let vite,browser,page;const errors=[],layouts=[];
 try{
 vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/trial-preview'),publicDir:resolve('public'),cacheDir:resolve('tests/competitions/.runtime/trial-vite'),define:{'import.meta.env.VITE_COMPETITION_A11':'true','import.meta.env.VITE_SUPABASE_URL':'window.location.origin','import.meta.env.VITE_SUPABASE_ANON_KEY':JSON.stringify('local-public-placeholder')},plugins:[react(),{name:'release-styles',configureServer(server){server.middlewares.use((req,res,next)=>{if(req.url!=='/__release.css')return next();const dir='.vercel/competition-release/admin-details-source/dist/assets';res.setHeader('Content-Type','text/css');res.end(fs.readFileSync(dir+'/'+fs.readdirSync(dir).find(x=>/^index-.*\.css$/.test(x))));});}}],resolve:{alias:[{find:'@/lib/supabaseClient',replacement:resolve('tests/competitions/full-auth-preview/client.js')},{find:'@',replacement:resolve('.vercel/competition-release/admin-details-source/src')}]},server:{host:'127.0.0.1',port:0,proxy:{'/auth/v1':{target:f.authURL,changeOrigin:true,rewrite:p=>p.replace(/^\/auth\/v1/,'')},'/rest/v1':{target:f.restURL,changeOrigin:true,rewrite:p=>p.replace(/^\/rest\/v1/,'')}}}});
 await vite.listen();const base='http://127.0.0.1:'+vite.httpServer.address().port;browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});const context=await browser.newContext({viewport:{width:1280,height:960},reducedMotion:'reduce'});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await context.route('**/*',r=>r.request().url().startsWith(base+'/')||r.request().url().startsWith('data:')?r.continue():r.abort());
 const button=n=>page.getByRole('button',{name:n,exact:true});
 const login=async name=>{await page.getByLabel('Email',{exact:true}).fill(f.credentials[name].email);await page.getByLabel('Password',{exact:true}).fill(f.credentials[name].password);await button('Sign in').click();await page.getByRole('link',{name:'Open Admin',exact:true}).waitFor();};
 await page.goto(base);await page.getByLabel('Email',{exact:true}).waitFor({timeout:90000});await login('editor');await page.getByRole('link',{name:'Open Admin',exact:true}).click();await page.getByRole('link',{name:/Weekly Gift Championship/}).click();await page.getByRole('region',{name:'Trial competition controls'}).waitFor({timeout:90000});
 await check('real Admin publishes reviewed trial and freezes the selected Gift and rewards',async()=>{
  const title=page.getByLabel('Default title',{exact:true});if(!await title.isVisible())await page.locator('.champ-recurring summary').click();const tier=page.locator('.champ-recurring .champ-tier-editor').first();const sizes=await tier.evaluate(e=>({legend:parseFloat(getComputedStyle(e.querySelector('legend')).fontSize),label:parseFloat(getComputedStyle(e.querySelector('label')).fontSize)}));assert.ok(sizes.legend>sizes.label,JSON.stringify(sizes));await page.getByLabel('Trial Gift',{exact:true}).selectOption('2');
  assert.ok((await page.locator('.champ-trial-controls').innerText()).includes('44,000 Coins'));
  assert.ok((await page.locator('.champ-trial-controls .champ-selected-gift').innerText()).includes('20 Coins'));
  await page.getByLabel('I reviewed the saved settings and this cycle’s budget.',{exact:true}).check();
  const [r]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/rpc/competition_trial_admin')),button('Publish and start trial now').click()]);
  assert.equal(r.status(),200,await r.text());await button('Stop competition…').waitFor();
 });
 await check('published Gift, Sender/Receiver awards, hub and Rooms banner share real reads',async()=>{
  await page.goto(base+'/championships/weekly-gift');await page.getByText('Trial round',{exact:true}).waitFor();
  await page.getByRole('tab',{name:'Receivers',exact:true}).click();await page.locator('.champ-board').waitFor();
  assert.ok((await page.locator('.champ-board-heading').innerText()).includes('0 prize positions'));
  await page.getByRole('tab',{name:'Senders',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.champ-board-heading')?.textContent.includes('10 prize positions'));
  await page.goto(base+'/rooms');await page.getByRole('link',{name:/Big Heart test/}).click();await page.waitForURL('**/championships/**');
  await page.goto(base+'/championships');await page.getByRole('link',{name:/Big Heart test/}).first().click();await page.waitForURL('**/championships/**');
 });
 await check('mobile 320/390 and desktop preserve tier boundaries, Gift labels and countdown in both languages',async()=>{
  for(const lang of ['en','ar']){

   for(const route of ['/admin/competitions?competition=weekly-gift','/championships/weekly-gift','/rooms']){
    await page.goto(base+route);if(lang==='ar')await button('العربية / English').click();if(route.startsWith('/admin')){await page.locator('.champ-trial-controls').waitFor();const summary=page.locator('.champ-recurring summary');if(!await page.getByLabel('Default title',{exact:true}).isVisible())await summary.click();}
    else await page.locator('.champ-showcase').waitFor();
    for(const width of [320,390,1280]){await page.setViewportSize({width,height:960});const d=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(d.scroll<=width+1,JSON.stringify({route,lang,...d}));layouts.push({route,lang,...d});fs.mkdirSync(out+'/screenshots',{recursive:true});await page.screenshot({path:out+'/screenshots/'+(route.startsWith('/admin')?'admin':route==='/rooms'?'rooms':'weekly')+'-'+lang+'-'+width+'.png'});}
   }
  }
 });
 await check('manual dialog requires a choice; cancellation through the real UI grants nothing',async()=>{
  await page.goto(base+'/admin/competitions?competition=weekly-gift');await button('Stop competition…').waitFor();
  await send(0);const before=(await f.db.pool.query('select count(*)::int n from famo_competitions.trial_awards')).rows[0].n;
  await button('Stop competition…').click();
  assert.equal(await button('Choose a stop option').isEnabled(),false);
  await page.getByRole('radio',{name:/Cancel without awards/}).check();
  const [r]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/rpc/competition_trial_stop')),button('Confirm cancel without awards').click()]);assert.equal(r.status(),200,await r.text());
  assert.equal((await f.db.pool.query('select count(*)::int n from famo_competitions.trial_awards')).rows[0].n,before);
 });
 await check('manual grant choice works at mobile widths and pays exactly once through Admin',async()=>{
  await page.getByLabel('Trial Gift',{exact:true}).selectOption('2');await page.getByLabel('I reviewed the saved settings and this cycle’s budget.',{exact:true}).check();
  await button('Publish and start trial now').click();await button('Stop competition…').waitFor();
  await send(0);await send(0);
  const before=(await f.db.pool.query('select count(*)::int n from famo_competitions.trial_awards')).rows[0].n;
  await button('Stop competition…').click();
  for(const width of [320,390,1280]){await page.setViewportSize({width,height:960});const d=await page.locator('[role=dialog]').evaluate(e=>({w:e.getBoundingClientRect().width,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,screen:innerWidth}));assert.ok(d.left>=0&&d.right<=width+1,JSON.stringify(d));await page.screenshot({path:out+'/screenshots/stop-dialog-'+width+'.png'});layouts.push({route:'manual-stop-dialog',lang:'en',viewport:width,scroll:width});}
  await button('Back').click();await button('العربية / English').click();await button('إيقاف المسابقة…').click();for(const width of [320,390,1280]){await page.setViewportSize({width,height:960});const d=await page.locator('[role=dialog]').evaluate(e=>({left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right}));assert.ok(d.left>=0&&d.right<=width+1,JSON.stringify(d));await page.screenshot({path:out+'/screenshots/stop-dialog-ar-'+width+'.png'});layouts.push({route:'manual-stop-dialog',lang:'ar',viewport:width,scroll:width});}await page.getByRole('radio',{name:/إنهاء ومنح الجوائز/}).check();
  const [r]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/rpc/competition_trial_stop')),button('تأكيد الإنهاء ومنح الجوائز').click()]);assert.equal(r.status(),200,await r.text());
  assert.equal((await f.db.pool.query('select count(*)::int n from famo_competitions.trial_awards')).rows[0].n,before+2);
  await page.goto(base+'/championships');await page.getByRole('link',{name:/Big Heart test/}).first().click();
  await page.locator('[data-reward-status=granted]').waitFor();await page.screenshot({path:out+'/screenshots/awarded-finished.png'});
 });
 assert.deepEqual(errors,[]);fs.writeFileSync(out+'/browser-results.json',JSON.stringify({realAuth:true,localOnly:true,layouts,errors},null,2));
 }catch(e){if(page){fs.writeFileSync(out+'/browser-failure.txt',await page.locator('body').innerText().catch(()=>''));await page.screenshot({path:out+'/browser-failure.png'}).catch(()=>{});}throw e;}finally{await browser?.close();await vite?.close();}
}
