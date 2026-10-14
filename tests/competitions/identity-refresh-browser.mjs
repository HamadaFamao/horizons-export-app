import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {resolve} from 'node:path';import {createServer} from 'vite';import react from '@vitejs/plugin-react';
const require=createRequire(import.meta.url),{chromium}=require(process.env.COMPETITION_PLAYWRIGHT),out='docs/competitions/evidence/identity-stability-2026-10-14',results=[];
let vite,browser,context,page;
async function boot(){
 await context?.close();context=await browser.newContext();page=await context.newPage();await page.clock.install();
 await page.goto(vite.resolvedUrls.local[0]);await page.getByRole('heading',{name:'LOCAL PRESENTATION TEST — NO AUTHORITY'}).waitFor();await page.clock.fastForward(2500);await page.locator('.champ-avatar img').waitFor();
 assert.equal(await page.getByTestId('row-name').innerText(),'Alice');
}
async function check(name,fn){await fn();results.push({name,passed:true});console.log('PASS '+name);}
const click=name=>page.getByRole('button',{name,exact:true}).click();
try{
 vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/identity-refresh-preview'),publicDir:false,cacheDir:resolve('tests/competitions/.runtime/identity-refresh-vite'),
 plugins:[react(),{name:'synthetic-private-bytes',configureServer(s){s.middlewares.use((req,res,next)=>{if(req.url==='/fixture-avatar.png'){res.setHeader('Content-Type','image/png');res.end(fs.readFileSync('docs/competitions/evidence/identity-rest-2026-10-14/hamada-private-test.png'));}else next();});}}],
 resolve:{alias:{'@':resolve('src')}},server:{host:'127.0.0.1',port:0}});await vite.listen();browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
 await check('early revalidation retains currently authorized name/photo while both new reads wait',async()=>{
  await boot();await click('Hold next metadata');await click('Hold next media');await page.clock.fastForward(15000);
  assert.equal(await page.getByTestId('refresh-state').innerText(),'refreshing');assert.equal(await page.getByTestId('row-name').innerText(),'Alice');assert.equal(await page.locator('.champ-avatar img').count(),1);
  await click('Release metadata');await page.getByTestId('refresh-state').filter({hasText:'ready'}).waitFor();await page.clock.fastForward(5000);
  assert.equal(await page.getByTestId('row-name').innerText(),'Alice');assert.equal(await page.locator('.champ-avatar img').count(),1);
 });
 await check('pending new media never extends the old photo deadline; only fresh bytes restore it',async()=>{
  await page.clock.fastForward(8000);assert.equal(await page.locator('.champ-avatar img').count(),0);assert.equal(await page.getByTestId('score').innerText(),'1');
  await click('Release media');await page.locator('.champ-avatar img').waitFor();assert.equal(await page.locator('.champ-avatar img').evaluate(i=>i.naturalWidth),256);
 });
 await check('fresh hidden decision removes name/photo immediately and late protected result cannot restore it',async()=>{
  await boot();await click('Hold next media');await click('Refresh');await page.clock.fastForward(2500);
  await click('Hide identity');await click('Refresh');await page.clock.fastForward(2500);assert.equal(await page.getByTestId('row-name').innerText(),'Competitor');assert.equal(await page.locator('.champ-avatar img').count(),0);
  await click('Release media');await page.getByTestId('score').filter({hasText:'1'}).waitFor();assert.equal(await page.locator('.champ-avatar img').count(),0);
 });
 await check('account change cancels ownership of pending reads even when the mocked transport ignores abort',async()=>{
  await boot();await click('Hold next media');await click('Refresh');await page.clock.fastForward(2500);await click('Hold next metadata');await click('Refresh');await click('Switch account');
  assert.equal(await page.locator('.champ-avatar img').count(),0);assert.notEqual(await page.getByTestId('row-name').innerText(),'Alice');
  await page.clock.fastForward(2500);await click('Release metadata');await click('Release media');await page.getByTestId('row-name').filter({hasText:'Bob'}).waitFor();assert.equal(await page.getByTestId('row-name').innerText(),'Bob');
 });
 await check('failed revalidation hides identities immediately while preserving rank facts',async()=>{
  await boot();await click('Fail metadata');await click('Refresh');await page.clock.fastForward(2500);assert.equal(await page.getByTestId('row-name').innerText(),'Competitor');assert.equal(await page.locator('.champ-avatar img').count(),0);assert.equal(await page.getByTestId('score').innerText(),'1');
 });
 await check('expired metadata is hidden while a delayed refresh remains pending',async()=>{
  await boot();await click('Hold next metadata');await page.clock.fastForward(31000);assert.equal(await page.getByTestId('row-name').innerText(),'Competitor');assert.equal(await page.locator('.champ-avatar img').count(),0);assert.equal(await page.getByTestId('score').innerText(),'1');
 });
}finally{
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/presentation-browser-tests.json',JSON.stringify({localOnly:true,presentationMocksOnly:true,noSecurityAuthorityMockedOrModified:true,passed:results.length,expected:6,results},null,2));
 await context?.close();await browser?.close();await vite?.close();
}
assert.equal(results.length,6);
