import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {resolve} from 'node:path';import {createServer} from 'vite';import react from '@vitejs/plugin-react';
export async function runPausedBrowser({f,out,check}) {
 const {chromium}=createRequire(import.meta.url)(process.env.COMPETITION_PLAYWRIGHT);
 let vite,browser,page;const errors=[],layouts=[];fs.mkdirSync(out+'/screenshots',{recursive:true});
 try{
 vite=await createServer({configFile:false,envDir:false,root:resolve('tests/competitions/paused-preview'),publicDir:resolve('public'),cacheDir:resolve('tests/competitions/.runtime/paused-vite'),define:{'import.meta.env.VITE_COMPETITION_A11':'true','import.meta.env.VITE_SUPABASE_URL':'window.location.origin','import.meta.env.VITE_SUPABASE_ANON_KEY':JSON.stringify('local-auth-test-public-placeholder')},plugins:[react(),{name:'release-styles',configureServer(server){server.middlewares.use((req,res,next)=>{if(req.url!=='/__release.css')return next();const dir='.vercel/competition-release/paused-source/dist/assets';res.setHeader('Content-Type','text/css');res.end(fs.readFileSync(dir+'/'+fs.readdirSync(dir).find(x=>/^index-.*\.css$/.test(x))));});}}],resolve:{alias:[{find:'@/lib/supabaseClient',replacement:resolve('tests/competitions/full-auth-preview/client.js')},{find:'@',replacement:resolve('.vercel/competition-release/paused-source/src')}]},server:{host:'127.0.0.1',port:0,proxy:{'/auth/v1':{target:f.authURL,changeOrigin:true,rewrite:p=>p.replace(/^\/auth\/v1/,'')},'/rest/v1':{target:f.restURL,changeOrigin:true,rewrite:p=>p.replace(/^\/rest\/v1/,'')}}}});
 await vite.listen();const base='http://127.0.0.1:'+vite.httpServer.address().port;
 browser=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});const context=await browser.newContext({viewport:{width:1280,height:960},reducedMotion:'reduce'});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await context.route('**/*',r=>r.request().url().startsWith(base+'/')||r.request().url().startsWith('data:')?r.continue():r.abort());
 const button=name=>page.getByRole('button',{name,exact:true}),title=()=>page.getByLabel('Default title',{exact:true});
 const login=async name=>{await page.getByLabel('Email',{exact:true}).fill(f.credentials[name].email);await page.getByLabel('Password',{exact:true}).fill(f.credentials[name].password);await button('Sign in').click();await page.getByRole('link',{name:'Open Admin',exact:true}).waitFor();};
 const open=async()=>{await page.getByRole('link',{name:'Open Admin',exact:true}).click();await page.getByRole('link',{name:/Weekly Gift Championship/}).click();await page.locator('.champ-recurring').waitFor();if(!await title().isVisible())await page.locator('.champ-recurring summary').click();await title().waitFor();};
 await f.db.pool.query("update public.profiles set staff_role='manager' where id=$1",[f.users.owner.id]);
 await f.db.pool.query("insert into public.admin_role_permissions(role,can_manage_rewards,can_manage_staff) values('manager',true,true) on conflict(role) do update set can_manage_rewards=true,can_manage_staff=true");
 await f.db.pool.query("update public.admin_role_permissions set can_manage_rewards=false where role='moderator'");
 await f.db.pool.query("update public.staff_user_permissions set can_manage_rewards=false where user_id=$1",[f.users.editor.id]);
 await page.goto(base+'/',{waitUntil:'domcontentloaded',timeout:60000});await page.getByLabel('Email',{exact:true}).waitFor({timeout:90000});await login('owner');
 await check('actual Staff page exposes Championships & Rewards and saves its existing Rewards permission',async()=>{
  await page.goto(base+'/admin/staff');await page.getByRole('heading',{name:'Staff Management'}).waitFor({timeout:90000});
  const card=page.locator('.rounded-2xl').filter({has:page.getByText('Local Auth editor',{exact:true})});
  const toggle=card.getByRole('button',{name:/Championships & Rewards/});await toggle.waitFor();assert.ok((await toggle.innerText()).includes('⬜'));await toggle.click();
  await card.getByRole('button',{name:/Save Changes/}).click();await page.waitForFunction(()=>!document.body.textContent.includes('Save Changes'));
  assert.equal((await f.db.pool.query('select can_manage_rewards v from public.staff_user_permissions where user_id=$1',[f.users.editor.id])).rows[0].v,true);
  await toggle.waitFor();assert.ok((await toggle.innerText()).includes('✅'));await page.screenshot({path:out+'/screenshots/staff-permission.png'});
 });
 await button('Sign out').click();await page.getByLabel('Email',{exact:true}).waitFor();await login('editor');await open();
 await check('real Admin form survives token refresh, then saves with the Staff-granted permission',async()=>{
  await title().fill('Browser retained title');const previous=await page.evaluate(async()=>(await window.__fullAuthLab.getSession()).data.session.access_token);await button('Refresh token').click();await page.waitForFunction(async previous=>{const sdk=(await window.__fullAuthLab.getSession()).data.session;return sdk?.access_token!==previous&&window.__fullAuthAccess?.status==='ready'&&window.__fullAuthAccess?.owner?.token===sdk?.access_token;},previous);
  if(!await title().isVisible())await page.locator('.champ-recurring summary').click();assert.equal(await title().inputValue(),'Browser retained title');
  const response=page.waitForResponse(r=>r.url().endsWith('/rpc/competition_admin_settings')&&r.request().postDataJSON()?.p_op==='defaults');await button('Save defaults for all cycles').click();const r=await response;assert.equal(r.status(),200,await r.text());await page.getByText('Defaults saved for new cycles. No cycle has started.',{exact:true}).waitFor();
 });
 await check('mobile 320/390 and desktop keep real settings usable in Arabic and English',async()=>{
  for(const lang of ['en','ar']){if(lang==='ar')await button('العربية / English').click();for(const width of [320,390,1280]){await page.setViewportSize({width,height:960});if(!await title().isVisible())await page.locator('.champ-recurring summary').click();await title().waitFor();await page.locator('.champ-recurring').scrollIntoViewIfNeeded();const d=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth,over:[...document.querySelectorAll('.champ-recurring input,.champ-recurring select,.champ-recurring textarea')].filter(e=>{const b=e.getBoundingClientRect();return b.width>0&&(b.left< -1||b.right>innerWidth+1)}).length}));assert.equal(d.over,0);assert.ok(d.scroll<=width+1,JSON.stringify(d));layouts.push({lang,...d});await page.screenshot({path:out+'/screenshots/admin-'+lang+'-'+width+'.png'});}}
  await button('العربية / English').click();
 });
 await check('revoked Rewards removes the form and buffers; regrant starts from saved data',async()=>{
  if(!await title().isVisible())await page.locator('.champ-recurring summary').click();await title().fill('Private discarded edit');
  await f.db.pool.query('update public.staff_user_permissions set can_manage_rewards=false where user_id=$1',[f.users.editor.id]);await button('Refresh access').click();await page.getByText('Competition access denied.',{exact:true}).waitFor();assert.equal(await title().count(),0);
  await f.db.pool.query('update public.staff_user_permissions set can_manage_rewards=true where user_id=$1',[f.users.editor.id]);await button('Refresh access').click();await page.locator('.champ-recurring').waitFor();if(!await title().isVisible())await page.locator('.champ-recurring summary').click();assert.equal(await title().inputValue(),'Browser retained title');
 });
 await check('account switch denies ordinary user and clears the previous draft',async()=>{
  await title().fill('Account A only');await button('Sign out').click();await page.getByLabel('Email',{exact:true}).waitFor();await login('ordinary');await page.getByRole('link',{name:'Open Admin',exact:true}).click();await page.waitForFunction(()=>window.__fullAuthAccess?.status==='denied');assert.equal(await title().count(),0);
 });
 assert.deepEqual(errors,[]);fs.writeFileSync(out+'/browser.json',JSON.stringify({localOnly:true,realAuth:true,actualStaffPage:true,layouts,errors},null,2));
 }catch(e){if(page){fs.writeFileSync(out+'/browser-failure.txt',await page.locator('body').innerText().catch(()=>''));await page.screenshot({path:out+'/browser-failure.png',fullPage:true}).catch(()=>{});}throw e;}
 finally{await browser?.close();await vite?.close();}
}
