import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
const port=()=>new Promise((resolve,reject)=>{const s=createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p));});});
export async function runAdminProcess({f,check,out}){
 const runtime=path.resolve('tests/competitions/.runtime'),dir=fs.mkdtempSync(runtime+path.sep+'admin-process-'),children=[];
 const pool=f.adminPool,origin='http://127.0.0.1:'+await port(),secret=pool.options.password;
 const cfg={origin,seriesId:f.seriesId,issuer:f.issuer,jwksFile:path.join(dir,'jwks.json'),passwordFile:path.join(dir,'db-secret'),database:{host:'127.0.0.1',database:'postgres',user:pool.options.user,port:pool.options.port}};
 fs.writeFileSync(cfg.passwordFile,secret,{mode:0o600});fs.writeFileSync(cfg.jwksFile,JSON.stringify(f.jwks));
 const configFile=path.join(dir,'admin.json');fs.writeFileSync(configFile,JSON.stringify(cfg));
 const launch=file=>{
  const child=spawn(process.execPath,['server/competitions/release-candidate/run-admin.mjs'],{windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,COMPETITION_ADMIN_CONFIG:file}});
  const state={child,stdout:'',stderr:'',closed:false,code:null};children.push(state);
  child.stdout.on('data',v=>state.stdout+=v);child.stderr.on('data',v=>state.stderr+=v);
  state.done=new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',code=>{state.closed=true;state.code=code;resolve();});});return state;
 };
 const stop=async s=>{if(s&&!s.closed){s.child.kill('SIGTERM');await s.done;}};
 const start=async()=>{const s=launch(configFile);for(let i=0;i<160;i++){if(s.stdout.includes('competition_admin_ready'))return s;assert.equal(s.closed,false,s.stdout);await delay(50);}throw Error('Admin process start timeout');};
 let token;
 const api=async(path,data)=>{const r=await fetch(origin+'/__competition_local/api'+path,{method:data?'POST':'GET',headers:{Origin:origin,Authorization:token,...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(15000)});assert.equal(r.status,200,await r.clone().text());return r.json();};
 try{
  await check('standalone Admin refuses broad database login and remote origin/issuer without logging credentials',async()=>{
   const bad=path.join(dir,'invalid.json');
   for(const value of [{...cfg,database:{...cfg.database,user:'competition_test'}},{...cfg,origin:'https://example.invalid'},{...cfg,issuer:'https://example.invalid'}]){
    fs.writeFileSync(bad,JSON.stringify(value));const s=launch(bad);await s.done;assert.equal(s.code,1);assert.equal(s.stdout.trim(),JSON.stringify({event:'competition_admin_start_failed'}));
   }
  });
  await check('real standalone Admin process reconnects after restart and preserves draft/approval retry receipts',async()=>{
   token=await f.login();let process=await start();
   const d=(await api('/drafts',{cycleDate:'2030-02-10'})).draft;
   const request={operation:'approve_budget',competitionId:d.id,expectedRevision:d.revision,coinsLimit:'0'};
   const approved=await api('/operations',request);
   await stop(process);await assert.rejects(()=>api('/workspace'));process=await start();
   assert.deepEqual((await api('/drafts',{cycleDate:'2030-02-10'})).draft,d);
   assert.deepEqual(await api('/operations',request),approved);await stop(process);
  });
  for(const s of children){assert.equal(s.stderr,'');for(const secretValue of [secret,token,f.users.owner.id,f.seriesId])assert.ok(!s.stdout.includes(secretValue));}
  fs.writeFileSync(out+'/admin-process.json',JSON.stringify({localOnly:true,realProcess:true,logs:children.map(s=>({events:s.stdout.trim().split(/\r?\n/).filter(Boolean).map(x=>JSON.parse(x)),exitCode:s.code})),credentialsRemoved:true},null,2));
 }finally{
  for(const s of children)await stop(s);assert.ok(path.resolve(dir).startsWith(runtime+path.sep));fs.rmSync(dir,{recursive:true,force:true});
 }
}
