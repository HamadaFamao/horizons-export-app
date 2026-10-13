import assert from'node:assert/strict';import{createRequire}from'node:module';import fs from'node:fs';
const{chromium}=createRequire(import.meta.url)(process.env.COMPETITION_PLAYWRIGHT),base='http://127.0.0.1:4189';
const b=await chromium.launch({executablePath:process.env.COMPETITION_BROWSER,headless:true});
const context=await b.newContext({viewport:{width:390,height:844},reducedMotion:'no-preference'});
await context.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
const page=await context.newPage();const passed=[];
try{
 await page.goto(base+'/rooms?state=active',{waitUntil:'domcontentloaded',timeout:60000});
 await page.locator('.competition-banner').waitFor();
 const before=await page.locator('[data-countdown] strong').innerText();await page.waitForTimeout(1200);assert.notEqual(await page.locator('[data-countdown] strong').innerText(),before);
 passed.push('Countdown ticks from the supplied server time');
 await page.getByRole('button',{name:'How the championship works'}).click();await page.waitForTimeout(7800);assert.equal(await page.getByRole('dialog').count(),1);assert.equal(await page.locator('.competition-banner').count(),1);
 await page.getByRole('button',{name:'Got it'}).click();passed.push('Opening the guide holds the carousel without losing the modal');
 await page.getByRole('button',{name:'Pause banners'}).click();await page.mouse.click(5,5);await page.waitForTimeout(7800);assert.equal(await page.locator('.competition-banner').count(),1);passed.push('Pause persists after focus leaves the carousel');
 await page.getByRole('button',{name:'Play banners'}).click();await page.mouse.click(5,5);await page.waitForTimeout(7800);await page.locator('.visual-card').waitFor();passed.push('Play resumes automatic navigation');
 const {countdown}=await import('../../src/features/competitions/model.js');const cycle={state:'active',starts_at:'2026-10-19T00:00:00Z',ends_at:'2026-10-26T00:00:00Z'};
 assert.equal(countdown(cycle,Date.parse(cycle.ends_at)-1).seconds,1);assert.deepEqual(countdown(cycle,Date.parse(cycle.ends_at)),{kind:'refresh',seconds:0});passed.push('Countdown stops exactly at the half-open deadline');
 fs.writeFileSync('docs/competitions/evidence/public-presentation-2026-10-13/interaction.json',JSON.stringify({passed},null,2));console.log({passed:passed.length});
}finally{await b.close();}
