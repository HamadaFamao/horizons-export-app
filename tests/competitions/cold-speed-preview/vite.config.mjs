import {defineConfig} from 'vite';import react from '@vitejs/plugin-react';import fs from 'node:fs';import {fileURLToPath} from 'node:url';
import {createRESTMemberCaller,createRESTMediaReader} from '../../../server/security/rest-candidate/rest-client.mjs';
import {createIdentityTransport} from '../../../server/security/hosted-candidate/identity-transport.mjs';
const root=fileURLToPath(new URL('../../../',import.meta.url)),png=fs.readFileSync(root+'tests/competitions/tab-speed-preview/candidate.png');
const users=Array.from({length:6},(_,i)=>'33333333-3333-4333-8333-'+String(i+1).padStart(12,'0')),cycle='22222222-2222-4222-8222-222222222222',seriesId=cycle;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
export default defineConfig({root:fileURLToPath(new URL('.',import.meta.url)),publicDir:false,cacheDir:root+'tests/competitions/.runtime/cold-speed-vite',resolve:{alias:{'@':root+'src'}},plugins:[react(),{name:'local-pipeline-and-slow-wire',configureServer(s){
 let hidden=false;const pending=[],metrics=[];
 const timer=setInterval(()=>{const live=pending.filter(p=>!p.res.destroyed&&!p.res.writableEnded),budget=Math.max(1,Math.floor(1000/Math.max(1,live.length)));for(const p of live){const end=Math.min(p.at+budget,p.bytes.length);p.res.write(p.bytes.subarray(p.at,end));p.at=end;if(end===p.bytes.length)p.res.end();}for(let i=pending.length-1;i>=0;i--)if(pending[i].res.destroyed||pending[i].res.writableEnded)pending.splice(i,1);},20);s.httpServer?.on('close',()=>clearInterval(timer));
 const verify=async auth=>{await wait(200);return {userId:'11111111-1111-4111-8111-'+(auth.includes('second')?'111111111112':'111111111111'),sessionId:'synthetic',expiresAt:2000000000}};
 const rpc=async(_,args)=>{await wait(400);if(args.p_op==='identities')return{available:true,viewer_id:args.p_actor,identities:users.map((user_id,i)=>({user_id,visible:!hidden,display_name:(args.p_actor.endsWith('2')?'Second ':'')+args.p_input.mode+' Fixture '+(i+1),avatar_url:'/competition-identity-media/'+cycle+'/'+args.p_input.mode+'/'+user_id+'/44444444-4444-4444-8444-'+String(i+1).padStart(12,'0')+'.png'}))};return hidden?null:{kind:'profile',asset_id:args.p_input.asset,reference:'synthetic.png'}};
 const call=createRESTMemberCaller({rpc,verify,seriesId}),readMedia=createRESTMediaReader({rpc,verify,seriesId});
 const handlers=Object.fromEntries(['baseline','candidate'].map(v=>[v,createIdentityTransport({call,...(v==='candidate'?{readMedia}:{}),store:{},profileStore:{read:async()=>{await wait(100);return png}},origin:'http://127.0.0.1:4193',validateRequest:()=>true})]));
 s.middlewares.use(async(req,res,next)=>{const path=req.url.split('?')[0];if(path==='/fixture/block'||path==='/fixture/reset'){hidden=path.endsWith('block');res.end('{}');return;}if(path==='/fixture/results'&&req.method==='POST'){let data='';req.on('data',c=>{data+=c;if(data.length>20000)req.destroy();});req.on('end',()=>{const result=JSON.parse(data);result.serverRequests=metrics;fs.writeFileSync(root+'docs/competitions/evidence/cold-speed-2026-10-15/'+(result.privacy?'browser-privacy':'browser-comparison')+'.json',JSON.stringify(result,null,2));res.end('{}');});return;}
 if(!path.startsWith('/__competition_local/api')&&!path.startsWith('/competition-identity-media/'))return next();
 const variant=req.headers.authorization?.includes('baseline')?'baseline':'candidate';req.url=path.replace('/__competition_local/api','/api/competitions/identity');await wait(600);if(res.destroyed)return;
 const headers={},start=performance.now();let status=200;
 const output={get destroyed(){return res.destroyed},setHeader(k,v){headers[k]=v},writeHead(s,h){status=s;Object.assign(headers,h)},end(value){metrics.push({variant,media:path.endsWith('.png'),status,serverMs:Math.round(performance.now()-start)});if(res.destroyed)return;const bytes=Buffer.from(value);res.writeHead(status,{...headers,'Content-Length':bytes.length});pending.push({res,bytes,at:0})}};
 await handlers[variant](req,output);
 });
}}],server:{host:'127.0.0.1',port:4193,strictPort:true,fs:{allow:[root]}}});
