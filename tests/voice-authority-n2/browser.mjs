// Synthetic local browser harness for cleanup timing, not physical Voice/media acceptance.
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
if(!process.env.PLAYWRIGHT_MODULE)throw Error('PLAYWRIGHT_MODULE must point to an existing local Playwright install');
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const moduleSource=fs.readFileSync(new URL('../../src/lib/voiceSeatCleanup.js',import.meta.url),'utf8');
const html=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>N2 local timing fixture</title>
<style>body{font:16px sans-serif;margin:16px}button{padding:12px;margin:4px}#seats{padding:16px}</style>
<h1>Voice cleanup timing — synthetic only</h1><button id="enter">Enter</button><button id="leave">Leave</button><button id="load">Load seats</button><button id="deny">Revoke admission</button><p id="status">Not admitted</p><div id="seats"></div>
<script type="module">
import {createVoiceSeatCleanupGate} from '/gate.js';const gate=createVoiceSeatCleanupGate();gate.setContext('room','actor');let denied=false;window.calls=0;window.reads=0;
const client={rpc:async()=>{window.calls++;return denied?{error:{code:'42501'}}:{data:0};}};
const load=async()=>{await gate.cleanup(client,'room','actor');window.reads++;document.querySelector('#seats').textContent='Seats loaded '+window.reads;};
document.querySelector('#load').onclick=load;
document.querySelector('#enter').onclick=async()=>{const ticket=gate.begin('room','actor');await Promise.resolve();gate.accept(ticket);denied=false;document.querySelector('#status').textContent='Admitted';await load();};
document.querySelector('#leave').onclick=()=>{gate.leave('room','actor');document.querySelector('#status').textContent='Left';};
document.querySelector('#deny').onclick=()=>{denied=true;};window.ready=true;
</script>`;
const server=http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/gate.js'?'text/javascript':'text/html');res.end(req.url==='/gate.js'?moduleSource:html);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({channel:'chrome',headless:true});
 for(const width of [390,1366]){
  const page=await browser.newPage({viewport:{width,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.ready);
  await page.click('#load');await page.waitForFunction(()=>window.reads===1);assert.equal(await page.evaluate(()=>window.calls),0);
  await page.click('#enter');await page.waitForFunction(()=>window.calls===1);
  await page.click('#leave');await page.click('#load');await page.waitForFunction(()=>window.reads===3);assert.equal(await page.evaluate(()=>window.calls),1);
  await page.click('#enter');await page.waitForFunction(()=>window.calls===2);
  await page.click('#deny');await page.click('#load');await page.waitForFunction(()=>window.calls===3);await page.click('#load');await page.waitForFunction(()=>window.reads===6);assert.equal(await page.evaluate(()=>window.calls),3);
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  console.log('PASS browser '+width+'px: pre-admission, seat reads, enter, leave/re-enter, denied cleanup, no retry/error/overflow');await page.close();
 }
}finally{await browser?.close();await new Promise(r=>server.close(r));console.log('CLEANUP browser and loopback fixture server closed');}
