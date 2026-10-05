// Real share handlers with synthetic browser APIs; no external sharing or Cloud.
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import {build} from 'esbuild';
const root=path.resolve(import.meta.dirname,'../..');
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const src=fs.readFileSync(path.join(root,'src/components/ContentShareDialog.jsx'),'utf8');
const handlers=src.slice(src.indexOf(' async function copy()'),src.indexOf(' const shareActions='));
const card=fs.readFileSync(path.join(root,'src/components/PostCard.jsx'),'utf8');
assert.ok(!card.includes('add_post_share'));assert.ok(!card.match(/<ContentShareDialog[^>]*onShared/));
const entry=`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
function App(){const [notice,setNotice]=useState('');const t=x=>x,url='https://example.invalid/post/1',payload={url},onShared=undefined;
${handlers}
return <main><button onClick={copy}>Copy Link</button><button onClick={external}>Share externally</button><p role="status">{notice}</p></main>}
createRoot(document.getElementById('root')).render(<App/>);`;
const out=await build({stdin:{contents:entry,loader:'jsx',resolveDir:root},bundle:true,write:false,format:'esm',define:{'process.env.NODE_ENV':'"test"'}});
const server=http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?out.outputFiles[0].contents:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/app.js"></script>');});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({channel:'chrome',headless:true});
 for(const width of [320,390,1366]){
  const page=await browser.newPage({viewport:{width,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  await page.addInitScript(()=>{window.copies=0;window.shares=0;window.mode='success';Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{window.copies++;if(window.mode==='fail')throw Error('copy failed');}}});Object.defineProperty(navigator,'share',{configurable:true,value:async()=>{window.shares++;if(window.mode==='cancel')throw new DOMException('cancel','AbortError');if(window.mode==='fail')throw Error('share failed');}});});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.getByText('Copy Link',{exact:true}).click();assert.equal(await page.getByRole('status').textContent(),'Link copied.');
  await page.getByText('Share externally',{exact:true}).click();assert.equal(await page.evaluate(()=>window.shares),1);
  await page.evaluate(()=>window.mode='cancel');await page.getByText('Share externally',{exact:true}).click();assert.equal(await page.getByRole('status').textContent(),'Link copied.');
  await page.evaluate(()=>window.mode='fail');await page.getByText('Share externally',{exact:true}).click();assert.match(await page.getByRole('status').textContent(),/Sharing did not finish/);
  await page.evaluate(()=>{window.mode='success';Object.defineProperty(navigator,'share',{value:undefined});});await page.getByText('Share externally',{exact:true}).click();assert.equal(await page.getByRole('status').textContent(),'Link copied.');
  assert.deepEqual(errors,[]);console.log('PASS SHARE '+width+' copy/native/cancel/error/fallback without recording callback');await page.close();
 }
}finally{await browser?.close();await new Promise(r=>server.close(r));console.log('CLEANUP browser and loopback server closed');}
