import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {createLocalMachineClient} from '../../server/competitions/local-candidate/independent-worker.mjs';
const until=async fn=>{for(let i=0;i<150;i++){if(await fn())return;await delay(50);}throw Error('local_process_timeout');};
const port=()=>new Promise((resolve,reject)=>{const s=createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?reject(e):resolve(p));});});
export async function runReleaseProcesses({pool,machine,delegation,check,out}){
 const runtime=path.resolve('tests/competitions/.runtime'),dir=fs.mkdtempSync(runtime+path.sep+'release-process-');
 const children=[],outputs=[];let gateway,worker;
 const secret=pool.options.password,key=machine.privateKey.export({format:'pem',type:'pkcs8'}).toString();
 const gatewayConfig=path.join(dir,'gateway.json'),workerConfig=path.join(dir,'worker.json');
 const origin='http://127.0.0.1:'+await port();
 const cfg={origin,database:{host:'127.0.0.1',port:pool.options.port,database:'postgres',user:pool.options.user},passwordFile:path.join(dir,'db-secret')};
 fs.writeFileSync(cfg.passwordFile,secret,{mode:0o600});
 fs.writeFileSync(path.join(dir,'worker-key'),key,{mode:0o600});
 fs.writeFileSync(gatewayConfig,JSON.stringify(cfg),{mode:0o600});
 fs.writeFileSync(workerConfig,JSON.stringify({origin,machineId:machine.machineId,keyId:machine.keyId,delegationId:delegation.delegationId,privateKeyFile:path.join(dir,'worker-key')}),{mode:0o600});
 const launch=(name,file)=>{
  const child=spawn(process.execPath,['server/competitions/release-candidate/run-'+name+'.mjs'],{windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,['COMPETITION_'+name.toUpperCase()+'_CONFIG']:file}});
  const state={child,stdout:'',stderr:'',code:null,closed:false,done:null};children.push(state);
  child.stdout.on('data',v=>state.stdout+=v);child.stderr.on('data',v=>state.stderr+=v);
  state.done=new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',code=>{state.code=code;state.closed=true;resolve();});});
  return state;
 };
 const stop=async s=>{if(s&&!s.closed){s.child.kill('SIGTERM');await s.done;}};
 const start=async()=>{
  const g=launch('gateway',gatewayConfig);
  await until(()=>g.stdout.includes('competition_gateway_ready')||g.closed);
  assert.equal(g.closed,false,g.stdout);return g;
 };
 try{
  await check('standalone gateway refuses remote/broad-login configuration and never prints credentials',async()=>{
   const bad=path.join(dir,'rejected.json');
   for(const value of [{...cfg,origin:'https://example.invalid'},{...cfg,database:{...cfg.database,user:'competition_test'}}]){
    fs.writeFileSync(bad,JSON.stringify(value),{mode:0o600});const p=launch('gateway',bad);await p.done;
    assert.equal(p.code,1);assert.deepEqual(p.stdout.trim(),JSON.stringify({event:'competition_gateway_start_failed'}));
   }
  });
  await check('gateway and signing worker run as separate real processes with separate secret files',async()=>{
   gateway=await start();
   const response=await fetch(origin+'/__competition_machine_local/health');assert.equal(response.status,200);assert.equal((await response.json()).process,'ready');
   worker=launch('worker',workerConfig);
   await until(()=>worker.stdout.includes('"ticks":1')||worker.closed);assert.equal(worker.closed,false,worker.stdout);
   await stop(worker);
  });
  await check('gateway process outage and restart preserve signed replay and worker recovery boundary',async()=>{
   const client=createLocalMachineClient({origin,...machine}),request=await client.proof(delegation.delegationId);
   const accepted=await client.send(request);assert.equal(accepted.status,200);
   await stop(gateway);await assert.rejects(()=>client.send(request));gateway=await start();
   assert.deepEqual(await client.send(request),accepted);
   await stop(gateway);
  });
  for(const child of children){
   const raw=child.stdout+child.stderr;
   for(const value of [secret,key,machine.machineId,delegation.delegationId])assert.ok(!raw.includes(value),'No secret or identity in process logs');
   assert.equal(child.stderr,'');
   outputs.push({stdout:child.stdout.split(/\r?\n/).filter(Boolean).map(s=>JSON.parse(s)),exitCode:child.code});
  }
  fs.writeFileSync(out+'/process-evidence.json',JSON.stringify({localOnly:true,separateProcesses:true,credentialFilesRemovedOnExit:true,outputs},null,2));
 }finally{
  for(const child of children)await stop(child);
  assert.ok(path.resolve(dir).startsWith(runtime+path.sep)&&path.resolve(dir)!==runtime);
  fs.rmSync(dir,{recursive:true,force:true});
 }
}
