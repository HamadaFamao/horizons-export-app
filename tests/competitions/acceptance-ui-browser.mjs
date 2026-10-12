import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.COMPETITION_PLAYWRIGHT);
const base = 'http://127.0.0.1:4178';
const out = resolve('docs/competitions/evidence/acceptance-ui-2026-10-12');
mkdirSync(out + '/screenshots', {recursive:true});
const browser = await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
const context = await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce',locale:'en-GB'});
const page = await context.newPage();
const errors=[],externalRequests=[],results=[],layouts=[];
page.on('pageerror',e=>errors.push(e.message));
await context.route('**/*',route=>{
  const url=route.request().url();
  if(url.startsWith(base+'/')||url.startsWith('data:'))return route.continue();
  externalRequests.push(url);return route.abort();
});
const visit=path=>page.goto(base+path+(path.includes('?')?'&':'?')+'contract=acceptance-v1&lab=1');
const board=()=>page.locator('.champ-rank-list>li').first().waitFor();
const check=async(name,work)=>{await work();results.push({name,passed:true});console.log('PASS '+name);};
const winners=()=>page.locator('.champ-rank-list .champ-person small').filter({hasText:/^Winner$/});
const capture=name=>page.screenshot({path:out+'/screenshots/'+name+'.png'});
const layout=async(surface,width)=>{
  const sizes=await page.evaluate(()=>({
    documentWidth:document.documentElement.scrollWidth,
    overflow:[...document.querySelectorAll('.champ-results,.champ-final-note,.champ-admin-editor,.champ-rules,main button')].some(el=>{
      const r=el.getBoundingClientRect();return r.width>0&&(r.left < -1||r.right>innerWidth+1);
    })
  }));
  assert.ok(sizes.documentWidth<=width+1&&!sizes.overflow,surface+' overflow at '+width);
  layouts.push({surface,width,...sizes});
};
const openAdmin=async(ar=false)=>{
  await visit('/admin/competitions'+(ar?'?lang=ar':''));
  await page.getByRole('navigation',{name:ar?'دورات البطولة':'Competition cycles'}).getByRole('button',{name:/A golden week to remember/}).click();
  await page.getByRole('button',{name:ar?'عرض ترتيب المنافسين':'View leaderboard',exact:true}).click();
  await board();
};
try {
  await check('Frozen v1 User rankings show 50 competitors, 10 winners and pending rewards',async()=>{
    await visit('/championships/local-finished-week');await board();
    await page.getByRole('heading',{name:'Final leaderboard',exact:true}).waitFor();
    assert.equal(await page.locator('.champ-rank-list>li').count(),50);
    assert.equal(await winners().count(),10);
    assert.equal(await page.locator('.champ-rank-list [data-rank="11"]').getAttribute('data-prize'),'false');
    assert.match(await page.locator('[data-reward-status=pending]').innerText(),/have not been granted/);
    assert.equal(await page.getByText('Ended · results pending',{exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:/^(Grant|Publish|Settle)/}).count(),0);
  });
  await check('V1 rules explain acceptance cutoff, late successful commit and provisional closing',async()=>{
    await page.locator('summary').click();
    const rules=await page.locator('.champ-rules').innerText();
    assert.match(rules,/Acceptance before the deadline counts even if saving completes afterwards/);
    assert.match(rules,/until Gifts already in acceptance have succeeded or failed/);
    assert.doesNotMatch(rules,/does not qualify it if settlement succeeds afterwards/);
    await page.setViewportSize({width:320,height:900});
    await layout('v1-rules',320);
    await page.locator('.champ-rules').scrollIntoViewIfNeeded();await capture('rules-320');
    await page.locator('summary').click();
  });
  await check('Receiver view has its own three winners and rewards without Coins',async()=>{
    await page.getByRole('tab',{name:'Receivers',exact:true}).click();await board();
    assert.equal(await winners().count(),3);
    await page.locator('summary').click();
    assert.equal(await page.locator('.champ-rewards [data-reward-kind=coins]').count(),0);
    assert.ok(await page.locator('.champ-rewards [data-reward-kind=vip]').count()>0);
  });
  await check('Closing v1 cycle stays provisional and active own rank remains outside Top 50',async()=>{
    await visit('/championships/local-pending-week');await board();
    assert.equal(await winners().count(),0);
    assert.equal(await page.locator('[data-reward-status]').count(),0);
    assert.match(await page.locator('.champ-results').innerText(),/rankings are provisional/);
    await visit('/championships/local-rose-week');await board();
    assert.equal(await page.locator('.champ-own-rank [data-rank="57"]').count(),1);
    assert.equal(await winners().count(),0);
  });
  await check('Unsupported contract response shows an error without leaking the previous mode board',async()=>{
    await visit('/championships/local-finished-week');await board();
    await page.evaluate(()=>window.__competitionPreviewLab.patchBoard({contract_version:'future-v2'}));
    await page.getByRole('tab',{name:'Receivers',exact:true}).click();
    await page.getByRole('alert').waitFor();
    assert.equal(await page.locator('.champ-rank-list').count(),0);
    await page.evaluate(()=>window.__competitionPreviewLab.patchBoard({}));
    await page.getByRole('button',{name:'Retry',exact:true}).click();await board();
    assert.equal(await winners().count(),3);
  });
  await check('Invalid closure refresh retains only the last valid board with stale feedback',async()=>{
    await page.evaluate(()=>window.__competitionPreviewLab.patchBoard({closed_at:null}));
    await page.getByRole('button',{name:'Refresh rankings',exact:true}).click();
    await page.getByRole('alert').waitFor();
    assert.match(await page.getByRole('alert').innerText(),/last available update/);
    assert.equal(await winners().count(),3);
    await page.evaluate(()=>window.__competitionPreviewLab.patchBoard({final:false,closed_at:null}));
    await page.getByRole('button',{name:'Retry',exact:true}).click();
    await page.getByText('Available rankings are provisional. Final results have not arrived yet.',{exact:true}).waitFor();
    assert.equal(await winners().count(),0);
    assert.equal(await page.locator('[data-reward-status]').count(),0);
  });
  await check('Archived cancellation never announces final winners or pending awards',async()=>{
    await visit('/championships/local-archived-cancelled');
    await page.getByText('This competition was cancelled. No winners are announced.',{exact:true}).waitFor();
    assert.equal(await page.locator('.champ-rank-list,[data-reward-status]').count(),0);
  });
  await check('New Admin draft inherits the read-only acceptance policy for rules preview',async()=>{
    await page.setViewportSize({width:1280,height:900});await visit('/admin/competitions');
    await page.getByRole('button',{name:'New draft',exact:true}).click();
    await page.getByRole('button',{name:'Preview rules & rewards',exact:true}).click();
    assert.match(await page.locator('.champ-rules').innerText(),/Acceptance before the deadline counts even if saving completes afterwards/);
    assert.equal(await page.getByRole('button',{name:/^(Grant|Publish|Settle)/}).count(),0);
  });
  for(const width of [320,390,1280]) {
    await check('User frozen results fit '+width+'px',async()=>{
      await page.setViewportSize({width,height:900});
      await visit('/championships/local-finished-week');await board();
      await layout('user-frozen',width);
      await page.locator('.champ-results-toolbar').evaluate(el=>el.scrollIntoView({block:'start'}));
      await capture('user-frozen-'+width);
    });
    await check('Admin frozen results fit '+width+'px with User parity',async()=>{
      await openAdmin();
      await page.getByRole('heading',{name:'Final leaderboard',exact:true}).waitFor();
      assert.equal(await winners().count(),10);
      assert.equal(await page.locator('[data-reward-status=pending]').count(),1);
      assert.equal(await page.getByRole('button',{name:/^(Grant|Publish|Settle)/}).count(),0);
      await layout('admin-frozen',width);
      await page.locator('.champ-results-toolbar').evaluate(el=>el.scrollIntoView({block:'start'}));
      await capture('admin-frozen-'+width);
      await page.getByRole('tab',{name:'Receivers',exact:true}).click();await board();
      assert.equal(await winners().count(),3);
      assert.equal(await page.locator('.champ-admin-results [data-reward-kind=coins]').count(),0);
    });
  }
  await check('Arabic User and Admin final/pending states fit 320px',async()=>{
    await page.setViewportSize({width:320,height:900});
    for(const surface of ['user','admin']){
      if(surface==='admin')await openAdmin(true);
      else {await visit('/championships/local-finished-week?lang=ar');await board();}
      await page.getByRole('heading',{name:'الترتيب النهائي',exact:true}).waitFor();
      assert.match(await page.locator('[data-reward-status=pending]').innerText(),/الجوائز لم تُصرف بعد/);
      await layout(surface+'-rtl',320);
      await page.locator('.champ-results-toolbar').evaluate(el=>el.scrollIntoView({block:'start'}));
      await capture(surface+'-rtl-320');
    }
  });
  assert.deepEqual(errors,[]);assert.deepEqual(externalRequests,[]);
  writeFileSync(out+'/browser-results.json',JSON.stringify({scope:'LOCAL synthetic UI; no Auth/Staff/grants',generatedAt:new Date().toISOString(),browser:browser.version(),passed:results.length,results,layouts,errors,externalRequests},null,2)+'\n');
  console.log(JSON.stringify({passed:results.length,layouts:layouts.length,errors,externalRequests}));
} catch(error) {
  await capture('failure');
  writeFileSync(out+'/browser-failure.json',JSON.stringify({message:error.message,stack:error.stack,errors,externalRequests},null,2));
  throw error;
} finally {await browser.close();}
