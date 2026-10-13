import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
assert.ok(process.env.COMPETITION_PLAYWRIGHT, 'Set COMPETITION_PLAYWRIGHT to the installed Playwright package directory.');
const { chromium } = require(process.env.COMPETITION_PLAYWRIGHT);
const base = 'http://127.0.0.1:4178';
const out = resolve(process.env.COMPETITION_UI_EVIDENCE_DIR || 'docs/competitions/evidence/ui');
mkdirSync(out + '/screenshots', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.COMPETITION_BROWSER, headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', locale: 'en-GB' });
const page = await context.newPage();
const browserErrors = [], externalRequests = [], results = [], layouts = [];
page.on('pageerror', error => browserErrors.push(error.message));
await context.route('**/*', route => {
  const url = route.request().url();
  if (url.startsWith(base + '/') || url.startsWith('data:')) return route.continue();
  externalRequests.push(url); return route.abort();
});
const check = async (name, work) => {
  await work(); results.push({ name, passed: true }); console.log('PASS ' + name);
};
const visit = async path => { await page.goto(base + path); if(path.startsWith('/admin/competitions')) await page.locator('.champ-admin-hub .champ-admin-hub-card').click(); };
const editor=()=>page.locator('.champ-admin-editor');
const loadedBoard = async () => { await page.locator('.champ-rank-list>li').first().waitFor(); };
const capture = async (name, fullPage = false) => page.screenshot({ path: out + '/screenshots/' + name + '.png', fullPage });
const layout = async (surface, width) => {
  const dimensions = await page.evaluate(() => ({
    viewport: innerWidth, document: document.documentElement.scrollWidth,
    offending: [...document.querySelectorAll('main input,main select,main textarea,main button,.champ-hero,.champ-board,.competition-banner')].filter(el => {
      const r=el.getBoundingClientRect(); return r.width>0 && (r.left < -1 || r.right > innerWidth+1);
    }).map(el=>el.outerHTML.slice(0,130)),
  }));
  assert.ok(dimensions.document <= width + 1, surface + ' document overflow at ' + width);
  assert.deepEqual(dimensions.offending, [], surface + ' control overflow at ' + width);
  layouts.push({ surface, width, documentWidth: dimensions.document, overflow: false });
};
try {
  await check('existing Home Championships card opens the actual hub component', async () => {
    await visit('/'); await page.getByRole('link', { name: /Championships.*Explore championships/ }).click();
    await page.getByRole('heading', { name: 'Small Gifts. Big moments.' }).waitFor();
    await page.getByRole('heading', { name: 'A week in bloom', exact: true }).waitFor();
    assert.ok(page.url().endsWith('/championships'));
    for (const name of ['ACTIVE','UPCOMING','FINISHED & ARCHIVE']) assert.equal(await page.getByRole('region',{name,exact:true}).count(),1);
    await capture('hub-1280', true);
  });
  await check('50 competitors, exactly 10 prize positions, own rank 57, quantity-based copy', async () => {
    await page.getByRole('link',{name:/A week in bloom/}).click(); await loadedBoard();
    assert.equal(await page.locator('.champ-rank-list>li').count(),50);
    assert.equal(await page.locator('.champ-rank-list [data-prize=true]').count(),10);
    assert.equal(await page.locator('.champ-rank-list [data-rank="11"]').getAttribute('data-prize'),'false');
    assert.match(await page.locator('.champ-own-rank').innerText(),/57/);
    assert.match(await page.locator('.champ-own-rank').innerText(),/633/);
    assert.match(await page.locator('.champ-quantity-note').innerText(),/settled Gift quantity/);
    assert.match(await page.locator('.champ-hero').innerText(),/Rose/);
    assert.equal(await page.locator('.champ-countdown').getAttribute('data-countdown'),'ends');
    assert.equal(await page.getByRole('img',{name:'Sample artwork: Rose'}).count(),1);
    await capture('weekly-1280');
  });
  await check('Sender/Receiver tabs replace ranks and rewards without Receiver Coins', async () => {
    await page.getByRole('tab',{name:'Receivers',exact:true}).click(); await loadedBoard();
    assert.equal(await page.getByRole('tab',{name:'Receivers',exact:true}).getAttribute('aria-selected'),'true');
    assert.match(await page.locator('.champ-own-rank').innerText(),/7/);
    assert.equal(await page.locator('.champ-rank-list [data-prize=true]').count(),3);
    assert.match(await page.locator('.champ-rank-head').innerText(),/GIFTS RECEIVED/i);
    await page.locator('.champ-info summary').click();
    assert.equal(await page.locator('.champ-rewards [data-reward-kind=coins]').count(),0);
    assert.ok(await page.locator('.champ-rewards [data-reward-kind=vehicle]').count()>0);
    await page.getByRole('tab',{name:'Senders',exact:true}).focus();
    await page.keyboard.press('Enter'); await loadedBoard();
    await page.keyboard.press('ArrowRight'); await loadedBoard();
    assert.equal(await page.getByRole('tab',{name:'Receivers',exact:true}).getAttribute('aria-selected'),'true');
  });
  await check('rules show x10 quantities, settlement deadline, tier ranges and VIP duration', async () => {
    await page.getByRole('tab',{name:'Senders',exact:true}).click(); await loadedBoard();
    await page.locator('.champ-info summary').click();
    assert.match(await page.locator('.champ-rules').innerText(),/x10.*10 points/);
    assert.doesNotMatch(await page.locator('.champ-hero').innerText(),/Oslo|UTC|GMT|2026-10/);
    assert.doesNotMatch(await page.locator('.champ-rules').innerText(),/Oslo|UTC|GMT|2026-10/);
    assert.match(await page.locator('.champ-rules').innerText(),/settlement succeeds afterwards/);
    assert.equal(await page.getByRole('heading',{name:'Rank 4–10',exact:true}).count(),1);
    assert.match(await page.locator('[data-reward-kind=vip]').first().innerText(),/7 days/);
    await capture('rules-rewards-1280');
  });
  await check('upcoming, ended-pending, final, archive and cancelled presentation', async () => {
    await visit('/championships/local-star-week');
    await page.locator('[data-countdown=starts]').waitFor();
    await page.getByRole('heading',{name:'A fresh start awaits'}).waitFor();
    assert.equal(await page.locator('.champ-rank-list>li').count(),0);
    await visit('/championships/local-pending-week'); await loadedBoard();
    assert.match(await page.locator('.champ-warning').innerText(),/provisional/);
    assert.equal(await page.locator('.champ-rank-list .champ-person small').filter({hasText:/^Winner$/}).count(),0);
    await visit('/championships/local-finished-week'); await loadedBoard();
    await page.getByRole('heading',{name:'Final leaderboard',exact:true}).waitFor();
    assert.equal(await page.locator('.champ-rank-list .champ-person small').filter({hasText:/^Winner$/}).count(),10);
    assert.match(await page.locator('.champ-rank-list [data-rank="11"]').innerText(),/Outside prize/);
    assert.equal(await page.locator('.champ-finished-rewards').count(),1);
    await capture('finished-1280');
    await visit('/championships/local-archive-week'); await loadedBoard(); await page.locator('[data-countdown=archived]').waitFor();
    await visit('/championships/local-cancelled-week'); await page.locator('[data-countdown=cancelled]').waitFor();
    assert.equal(await page.locator('.champ-rank-list').count(),0);
    await visit('/championships/local-archived-cancelled');await page.locator('[data-countdown=cancelled]').waitFor();
    assert.equal(await page.locator('.champ-rank-list').count(),0);
    assert.equal(await page.locator('.champ-finished-rewards').count(),0);
  });
  await check('Admin draft editing, Gift pool, override, display limit, banner and all six reward types', async () => {
    await visit('/admin/competitions'); await page.getByLabel('Competition title',{exact:true}).waitFor();
    await page.getByLabel('Competition title',{exact:true}).fill('My local Championship draft');
    await page.getByLabel('Leaderboard display limit',{exact:true}).fill('75');
    await page.getByLabel('Banner image URL',{exact:true}).fill('/creator-photos/competitions.webp');
    await page.getByLabel('Banner artwork description',{exact:true}).fill('Sample local banner');
    await editor().getByRole('checkbox',{name:/Rose/}).uncheck();
    assert.equal(await editor().getByRole('checkbox',{name:/Sunflower/}).isDisabled(),true);
    await page.getByLabel('Specific-week Gift override',{exact:true}).selectOption('910002');
    assert.equal(await page.getByLabel('Featured Gift',{exact:true}).inputValue(),'910002');
    const first=editor().locator('.champ-tier-editor').first();
    for (const [index,kind] of ['coins','vip','vehicle','accessory','profile_frame','title_badge'].entries()) {
      await first.getByLabel('Reward type sender tier 1',{exact:true}).selectOption(kind);
      await first.getByRole('button',{name:'Add reward',exact:true}).click();
      const label='sender tier 1 reward '+(index+1);
      if(kind==='coins') await first.getByLabel('Coin amount '+label,{exact:true}).fill('250');
      else if(kind==='vip') { await first.getByLabel('VIP level '+label,{exact:true}).selectOption('2'); await first.getByLabel('VIP days '+label,{exact:true}).fill('7'); }
      else {
        const select=first.getByLabel('Catalog item '+label,{exact:true});
        await select.selectOption(await select.locator('option').nth(1).getAttribute('value'));
      }
    }
    await page.getByRole('button',{name:'Save draft',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Saved in local preview memory only.'}).waitFor();
    assert.equal(await page.getByLabel('Competition title',{exact:true}).inputValue(),'My local Championship draft');
    await page.getByRole('button',{name:'Preview rules & rewards',exact:true}).click();
    assert.equal(await page.locator('.champ-admin-preview [data-reward-kind]').count(),6);
    assert.match(await page.locator('.champ-admin-preview').innerText(),/Golden star/);
    await capture('admin-reward-preview-1280',true);
    await page.getByRole('button',{name:'Back to editor',exact:true}).click();
  });
  await check('Admin rejects overlapping reward ranges and preserves separate Receiver editor', async () => {
    await editor().getByLabel('Through rank sender tier 1',{exact:true}).fill('2');
    await page.getByRole('button',{name:'Save draft',exact:true}).click();
    await page.getByRole('alert').filter({hasText:/cannot overlap/}).waitFor();
    await editor().getByLabel('Through rank sender tier 1',{exact:true}).fill('1');
    await page.getByRole('button',{name:'Receiver rewards',exact:true}).click();
    assert.equal(await editor().locator('.champ-tier-editor').count(),0);
    await page.getByRole('button',{name:'Add winner tier',exact:true}).click();
    const tier=editor().locator('.champ-tier-editor').first();
    await tier.getByLabel('Reward type receiver tier 1',{exact:true}).selectOption('title_badge');
    await tier.getByRole('button',{name:'Add reward',exact:true}).click();
    const catalog=tier.getByLabel('Catalog item receiver tier 1 reward 1',{exact:true});
    await catalog.selectOption(await catalog.locator('option').nth(1).getAttribute('value'));
    await page.getByRole('button',{name:'Save draft',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Saved in local preview memory only.'}).waitFor();
    await capture('admin-editor-1280');
  });
  await check('Admin read-only lifecycle and new draft; no Publish/Grant controls', async () => {
    await page.getByRole('navigation',{name:'Competition cycles'}).getByRole('button',{name:/^A week in bloom/}).click();
    assert.equal(await page.getByLabel('Competition title',{exact:true}).isDisabled(),true);
    assert.equal(await page.getByRole('button',{name:/^(Publish|Grant|Settle)( |$)/}).count(),0);
    await page.getByRole('button',{name:'New draft',exact:true}).click();
    await page.getByLabel('Week start date',{exact:true}).fill('2026-11-02');
    await page.getByRole('button',{name:'Create weekly draft',exact:true}).click();
    await page.getByLabel('Competition title',{exact:true}).fill('Another local draft');
    await page.getByRole('button',{name:'Save draft',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Saved in local preview memory only.'}).waitFor();
    await page.getByRole('navigation',{name:'Competition cycles'}).getByRole('button',{name:/Another local draft/}).waitFor();
    assert.equal(await page.getByRole('navigation',{name:'Competition cycles'}).getByRole('button',{name:/Another local draft/}).count(),1);
  });
  await check('Rooms promotion uses the existing carousel and opens the active championship', async () => {
    await visit('/rooms'); await page.locator('.competition-banner').waitFor();
    assert.equal(await page.locator('.rooms-banner-carousel').count(),1);
    assert.equal(await page.getByRole('button',{name:'Banner 2',exact:true}).count(),1);
    await page.locator('.competition-banner').click(); await loadedBoard();
    assert.ok(page.url().endsWith('/championships/local-rose-week'));
  });
  for (const width of [320,390,1280]) await check('mobile/reference layout matrix at '+width, async () => {
    await page.setViewportSize({width,height:900});
    await visit('/championships'); await page.getByRole('heading',{name:'A week in bloom',exact:true}).waitFor();
    await layout('hub',width);
    if(width===390)await capture('hub-390',true);
    await visit('/championships/local-rose-week'); await loadedBoard(); await layout('weekly',width);
    if(width<1000)await capture('weekly-'+width);
    await page.locator('.champ-own-rank').scrollIntoViewIfNeeded();
    if(width<1000)await capture('own-rank-'+width);
    await page.locator('.champ-rank-list [data-rank="8"]').scrollIntoViewIfNeeded();
    if(width===390)await capture('winner-boundary-390');
    await visit('/admin/competitions'); await page.getByLabel('Competition title',{exact:true}).waitFor(); await layout('admin',width);
    await page.locator('.champ-admin-editor').scrollIntoViewIfNeeded();
    if(width<1000)await capture('admin-'+width);
    await page.getByLabel('Competition title',{exact:true}).fill('Mobile '+width+' draft');
    await page.getByRole('button',{name:'Save draft',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Saved in local preview memory only.'}).waitFor();
    await visit('/rooms');await page.locator('.competition-banner').waitFor();await layout('rooms',width);
    const safe=await page.locator('.competition-banner').evaluate(el=>{
      const box=el.getBoundingClientRect();return [...el.querySelectorAll('strong,small,b')].every(n=>{const r=n.getBoundingClientRect();return r.left>=box.left+20&&r.right<=box.right-20&&r.top>=box.top+20&&r.bottom<=box.bottom-20;});
    });
    assert.equal(safe,true,'Rooms text must stay inside safe margins');
    assert.equal(await page.locator('.competition-banner strong').evaluate(el=>getComputedStyle(el).color),'rgb(255, 243, 228)','Title must remain light on the dark banner in parent containers');
    if(width<1000)await capture('rooms-'+width);
  });
  await check('Arabic RTL at 320px keeps user/Admin surfaces within viewport', async () => {
    await page.setViewportSize({width:320,height:900});
    await visit('/championships/local-rose-week?lang=ar');await loadedBoard();await layout('weekly-rtl',320);
    assert.equal(await page.locator('main').getAttribute('dir'),'rtl');
    await page.getByRole('tab',{name:'المُستقبلون',exact:true}).click();await loadedBoard();
    await page.locator('.champ-own-rank').scrollIntoViewIfNeeded();await capture('receiver-rtl-320');
    await visit('/admin/competitions?lang=ar');await page.locator('input[name=title]').waitFor();await layout('admin-rtl',320);
  });
  await check('unavailable real adapter, network errors and missing competition stay honest', async () => {
    await visit('/championships?adapter=unavailable');await page.getByRole('heading',{name:'Championships are on their way'}).waitFor();
    assert.equal(await page.locator('.champ-card').count(),0);
    await visit('/admin/competitions?adapter=unavailable');await page.getByRole('heading',{name:'Championships are on their way'}).waitFor();
    assert.equal(await page.locator('input').count(),0);assert.equal(await page.getByRole('button',{name:'New draft'}).count(),0);
    await visit('/championships?adapter=error');await page.getByRole('heading',{name:'Could not load championships'}).waitFor();
    await page.getByRole('button',{name:'Retry',exact:true}).click();
    await page.getByRole('heading',{name:'Could not load championships'}).waitFor();
    await visit('/championships/missing');await page.getByRole('heading',{name:'Competition not found'}).waitFor();
  });
  assert.deepEqual(browserErrors,[]);assert.deepEqual(externalRequests,[]);
  const report={scope:'Isolated LOCAL synthetic preview; real shared components, no Auth bypass or Cloud adapter',browser:await browser.version(),engine:'Headless Microsoft Edge via Playwright',generatedAt:new Date().toISOString(),passed:results.length,results,layouts,browserErrors,externalRequests,productionMutations:0};
  writeFileSync(out+'/browser-results.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({passed:results.length,layoutChecks:layouts.length,browserErrors,externalRequests}));
} catch(error) {
  await capture('failure').catch(()=>{});
  writeFileSync(out+'/browser-failure.json',JSON.stringify({message:error.message,results,layouts,browserErrors,externalRequests},null,2));
  throw error;
} finally { await browser.close(); }
