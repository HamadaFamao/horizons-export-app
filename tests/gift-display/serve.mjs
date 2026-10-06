import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const assetRoot=process.env.FAMO_GIFT_FIXTURES;
const formatRoot=process.env.FAMO_GIFT_FORMATS;
if(!assetRoot||!formatRoot)throw Error('Set FAMO_GIFT_FIXTURES and FAMO_GIFT_FORMATS to read-only QA media directories');
const out=path.join(root,'tests/gift-display/.preview.js');
await build({entryPoints:[path.join(root,'tests/gift-display/preview.jsx')],bundle:true,mainFields:['module','browser','main'],format:'esm',outfile:out,define:{'process.env.NODE_ENV':'"development"'}});
const html='<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gift display local QA</title><style>*{box-sizing:border-box}body{margin:0;background:#10131c;color:#fff;font:14px system-ui}header{position:relative;z-index:100;padding:10px;display:flex;gap:8px;flex-wrap:wrap;background:#202838}header strong{width:100%}button,select{padding:7px;max-width:185px}main{position:relative;height:calc(100dvh - 135px);min-height:260px;background:linear-gradient(150deg,#17172c,#27464d);overflow:hidden}.seats{display:flex;gap:12px;padding:22px}.seats span{width:64px;height:64px;border:1px solid #fff6;border-radius:50%;display:grid;place-items:center}.safe-label{padding:12px;color:#acbdcc}.chat{position:absolute;bottom:0;height:100px;width:100%;padding:20px;background:#0006}section{padding:12px}p[data-pass=true]{color:#92e3b0}p[data-pass=false]{color:#ff7777}</style><div id="root"></div><script type="module" src="/preview.js?v=5"></script></html>';
const server=http.createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname;
 if(name==='/'){res.setHeader('Content-Type','text/html');return res.end(html);}
 if(name==='/slow-icon.png'){return setTimeout(()=>{res.setHeader('Content-Type','image/png');res.end(fs.readFileSync(path.join(assetRoot,'production/gifts/sparkling-soda/sparkling-soda-icon.png')));},900);}
 const target=name==='/preview.js'?out:(name.startsWith('/production/gifts/')||name.startsWith('/tests/gift-display/fixtures/'))?path.resolve(assetRoot,'.'+name):name.startsWith('/qa/')?path.resolve(formatRoot,name.slice(4)):null;
 if(!target||![root,assetRoot,formatRoot].some(base=>target.startsWith(base+path.sep))||!fs.existsSync(target)){res.statusCode=404;return res.end();}
 const types={'.js':'text/javascript','.png':'image/png','.gif':'image/gif','.mp4':'video/mp4','.webm':'video/webm','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.lottie':'application/zip'};
 res.setHeader('Content-Type',types[path.extname(target)]||'application/octet-stream');res.setHeader('Cache-Control', name==='/preview.js'?'no-store':'public, max-age=3600');res.end(fs.readFileSync(target));
});
server.listen(4318,'127.0.0.1',()=>console.log('Local gift renderer QA: http://127.0.0.1:4318'));
