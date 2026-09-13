// Explicit local fixtures. No production account, media device or backend request.
import {createServer,transformWithEsbuild} from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
const server=await createServer({configFile:false,root:process.cwd(),cacheDir:'node_modules/.vite-family-phase5-preview',server:{host:'127.0.0.1',port:3013,strictPort:true},resolve:{alias:{'@':path.resolve('src')}},optimizeDeps:{entries:[],include:['react','react-dom/client','react-router-dom','livekit-client','@livekit/track-processors']},plugins:[{name:'collaboration-fixtures',enforce:'pre',resolveId(source){
 if(source==='/collaboration-fixture.jsx')return '\0collaboration-fixture.jsx';
 if(source.includes('lib/supabaseClient'))return '\0collaboration-client';
 if(source.includes('contexts/AuthContext'))return '\0collaboration-auth';
 if(source==='react-i18next')return '\0collaboration-language';
},async load(id){
 if(id==='\0collaboration-fixture.jsx')return readFile('tools/preview-family-phase5.jsx','utf8');
 if(id==='\0collaboration-client')return readFile('tools/preview-phase5-client.js','utf8');
 if(id==='\0collaboration-auth')return 'export const useAuth=()=>({user:{id:"leader"}});';
 if(id==='\0collaboration-language')return 'export const useTranslation=()=>({i18n:{language:"en"}});';
},async transform(code,id){if(id==='\0collaboration-fixture.jsx')return transformWithEsbuild(code,'fixture.jsx',{loader:'jsx'});},configureServer(s){s.middlewares.use(async(req,res,next)=>{if(req.url?.split('?')[0]!=='/')return next();res.setHeader('Content-Type','text/html');res.end(await s.transformIndexHtml('/','<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Collaboration local fixture</title></head><body><div id="root"></div><script type="module" src="/collaboration-fixture.jsx"></script></body></html>'));});}},react()]});
await server.listen();console.log('Collaboration fixture: http://127.0.0.1:3013/');
