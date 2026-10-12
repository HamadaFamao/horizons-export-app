import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
assert.ok(process.env.COMPETITION_PLAYWRIGHT);
const { chromium } = require(process.env.COMPETITION_PLAYWRIGHT);
const base = 'http://127.0.0.1:4178';
const out = resolve(process.env.COMPETITION_UI_EVIDENCE_DIR || 'docs/competitions/evidence/ui-2026-10-12/continuation');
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
const check = async (name, work) => { await work(); results.push({ name, passed: true }); console.log('PASS ' + name); };
const visit = async path => { await page.goto(base + path); };
const board = async () => page.locator('.champ-rank-list>li').first().waitFor();
const capture = async name => page.screenshot({ path: out + '/screenshots/' + name + '.png' });
const openResults = async (title = 'A golden week to remember') => {
  await page.getByRole('navigation', { name: 'Competition cycles' }).getByRole('button', { name: new RegExp(title) }).click();
  await page.getByRole('button', { name: 'View leaderboard', exact: true }).click();
};
const layout = async (surface, width) => {
  const sizes = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    overflow: [...document.querySelectorAll('main button,.champ-board,.champ-results-toolbar,.champ-admin-editor')].some(el => {
      const r = el.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1);
    }),
  }));
  assert.ok(sizes.width <= width + 1 && !sizes.overflow, surface + ' overflow at ' + width);
  layouts.push({ surface, width, documentWidth: sizes.width, overflow: false });
};
try {
  await check('Admin reads final Sender/Receiver rankings and configured rewards without grant actions', async () => {
    await visit('/admin/competitions');
    await page.getByLabel('Competition title', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'View leaderboard', exact: true }).count(), 0);
    await openResults(); await board();
    await page.getByRole('heading', { name: 'Final leaderboard', exact: true }).waitFor();
    assert.equal(await page.locator('.champ-rank-list>li').count(), 50);
    assert.equal(await page.locator('.champ-rank-list [data-prize=true]').count(), 10);
    assert.equal(await page.locator('.champ-rank-list [data-rank="11"]').getAttribute('data-prize'), 'false');
    assert.equal(await page.locator('.champ-person small').filter({ hasText: /^Winner$/ }).count(), 10);
    assert.ok(await page.locator('.champ-admin-results [data-reward-kind=coins]').count() > 0);
    await page.locator('.champ-admin-results').scrollIntoViewIfNeeded(); await capture('admin-final-1280');
    await page.getByRole('tab', { name: 'Receivers', exact: true }).click(); await board();
    assert.equal(await page.locator('.champ-rank-list [data-prize=true]').count(), 3);
    assert.equal(await page.locator('.champ-admin-results [data-reward-kind=coins]').count(), 0);
    assert.equal(await page.getByRole('button', { name: /^(Publish|Grant|Settle)/ }).count(), 0);
  });
  await check('Admin preserves pending and archived cancellation states without announcing winners', async () => {
    await openResults('Letters worth keeping'); await board();
    assert.equal(await page.locator('.champ-person small').filter({ hasText: /^Winner$/ }).count(), 0);
    assert.match(await page.locator('.champ-results').innerText(), /provisional/);
    await openResults('Cancelled cycle in history');
    await page.getByText('Competition history is preserved without awarding prizes.', { exact: true }).waitFor();
    assert.equal(await page.locator('.champ-rank-list').count(), 0);
    assert.equal(await page.locator('.champ-admin-results .champ-rewards').count(), 0);
  });
  await check('refresh failure keeps explicitly stale rankings and successful retry restores them', async () => {
    await visit('/championships/local-rose-week?lab=1'); await board();
    const stamp = await page.locator('.champ-results-toolbar time').getAttribute('datetime');
    await page.evaluate(() => window.__competitionPreviewLab.failNextBoard());
    await page.getByRole('button', { name: 'Refresh rankings', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: /Refresh failed/ }).waitFor();
    assert.equal(await page.locator('.champ-rank-list>li').count(), 50);
    assert.equal(await page.locator('.champ-results-toolbar time').getAttribute('datetime'), stamp);
    await page.locator('.champ-results').scrollIntoViewIfNeeded(); await capture('stale-rankings-1280');
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.champ-results [role=alert]'));
    assert.equal(await page.locator('.champ-rank-list>li').count(), 50);
  });
  await check('wrong-mode response cannot display Sender data as Receiver data', async () => {
    await page.evaluate(() => window.__competitionPreviewLab.mismatchNextMode());
    await page.getByRole('tab', { name: 'Receivers', exact: true }).click();
    await page.getByRole('heading', { name: 'Could not load championships' }).waitFor();
    assert.equal(await page.locator('.champ-rank-list').count(), 0);
    await page.getByRole('button', { name: 'Retry', exact: true }).click(); await board();
    assert.match(await page.locator('.champ-rank-head').innerText(), /GIFTS RECEIVED/i);
    assert.equal(await page.locator('.champ-own-rank [data-rank="7"]').count(), 1);
  });
  await check('late Sender refresh response is ignored after switching to Receiver', async () => {
    await page.getByRole('tab', { name: 'Senders', exact: true }).click(); await board();
    await page.evaluate(() => window.__competitionPreviewLab.pauseNextBoard());
    await page.getByRole('button', { name: 'Refresh rankings', exact: true }).click();
    await page.waitForFunction(() => window.__competitionPreviewLab.snapshot().pendingBoards === 1);
    await page.getByRole('tab', { name: 'Receivers', exact: true }).click(); await board();
    await page.evaluate(async () => { window.__competitionPreviewLab.releaseBoards(); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
    assert.match(await page.locator('.champ-rank-head').innerText(), /GIFTS RECEIVED/i);
    assert.equal(await page.locator('.champ-own-rank [data-rank="7"]').count(), 1);
  });
  await check('closed lifecycle does not turn a provisional response into final winners', async () => {
    await visit('/championships/local-rose-week?lab=1'); await board();
    await page.evaluate(() => window.__competitionPreviewLab.setProvisional(true));
    await page.getByRole('link', { name: 'All championships' }).click();
    await page.getByRole('link', { name: /A golden week to remember/ }).click(); await board();
    assert.equal(await page.getByRole('heading', { name: 'Final leaderboard', exact: true }).count(), 0);
    assert.equal(await page.locator('.champ-person small').filter({ hasText: /^Winner$/ }).count(), 0);
    assert.match(await page.locator('.champ-results').innerText(), /Final results have not arrived yet/);
  });
  await check('pending draft save locks cycle switching and duplicate form submissions', async () => {
    await visit('/admin/competitions?lab=1');
    await page.getByLabel('Competition title', { exact: true }).fill('Delayed local draft');
    await page.evaluate(() => window.__competitionPreviewLab.pauseNextSave());
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await page.waitForFunction(() => window.__competitionPreviewLab.snapshot().pendingSaves === 1);
    assert.equal(await page.getByRole('button', { name: 'New draft', exact: true }).isDisabled(), true);
    const cycles = page.getByRole('navigation', { name: 'Competition cycles' }).getByRole('button');
    for (let i = 0; i < await cycles.count(); i++) assert.equal(await cycles.nth(i).isDisabled(), true);
    await page.locator('form').evaluate(form => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    assert.equal(await page.evaluate(() => window.__competitionPreviewLab.snapshot().saves), 1);
    await page.evaluate(() => window.__competitionPreviewLab.releaseSaves());
    await page.getByText('Saved in local preview memory only.', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('Competition title', { exact: true }).inputValue(), 'Delayed local draft');
  });
  await check('replaced adapter discards old drafts and ignores a late old save result', async () => {
    await page.getByLabel('Competition title', { exact: true }).fill('Old workspace pending value');
    await page.evaluate(() => window.__competitionPreviewLab.pauseNextSave());
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await page.waitForFunction(() => window.__competitionPreviewLab.snapshot().pendingSaves === 1);
    await page.evaluate(() => window.__competitionPreviewLab.replaceWorkspace());
    await page.waitForFunction(() => document.querySelector('input[name=title]')?.value === 'Replacement sample draft');
    await page.evaluate(async () => { window.__competitionPreviewLab.releaseSaves(); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
    assert.equal(await page.getByLabel('Competition title', { exact: true }).inputValue(), 'Replacement sample draft');
    assert.equal(await page.getByText('Saved in local preview memory only.', { exact: true }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Save draft', exact: true }).isDisabled(), true);
  });
  for (const width of [320, 390, 1280]) await check('Admin results fit ' + width + 'px', async () => {
    await page.setViewportSize({ width, height: 900 });
    await visit('/admin/competitions'); await page.getByLabel('Competition title', { exact: true }).waitFor();
    await openResults(); await board();
    await layout('admin-results', width);
    await page.locator('.champ-results-toolbar').evaluate(el => el.scrollIntoView({ block: 'start' }));
    await capture('admin-results-' + width);
  });
  await check('Arabic RTL Admin results fit 320px', async () => {
    await page.setViewportSize({ width: 320, height: 900 });
    await visit('/admin/competitions?lang=ar');
    await page.getByRole('navigation', { name: 'دورات البطولة' }).getByRole('button', { name: /A golden week to remember/ }).click();
    await page.getByRole('button', { name: 'عرض ترتيب المنافسين', exact: true }).click(); await board();
    await page.getByRole('tab', { name: 'المُستقبلون', exact: true }).click(); await board();
    await layout('admin-results-rtl', 320);
    await page.locator('.champ-results-toolbar').evaluate(el => el.scrollIntoView({ block: 'start' })); await capture('admin-results-rtl-320');
  });
  assert.deepEqual(browserErrors, []); assert.deepEqual(externalRequests, []);
  const evidence = { scope: 'LOCAL synthetic component tests; no security authority emulation', generatedAt: new Date().toISOString(), browser: browser.version(), passed: results.length, results, layouts, browserErrors, externalRequests, productionMutations: 0 };
  writeFileSync(out + '/browser-results.json', JSON.stringify(evidence, null, 2) + '\n');
  console.log(JSON.stringify({ passed: results.length, layoutChecks: layouts.length, browserErrors, externalRequests }));
} catch (error) {
  await capture('failure');
  writeFileSync(out + '/browser-failure.json', JSON.stringify({ message: error.message, stack: error.stack, browserErrors, externalRequests }, null, 2));
  throw error;
} finally { await browser.close(); }
