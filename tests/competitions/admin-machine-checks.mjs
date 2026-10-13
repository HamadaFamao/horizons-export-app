import assert from 'node:assert/strict';
import {randomUUID,generateKeyPairSync} from 'node:crypto';
import {createServer} from 'node:http';
import {provisionLocalGateway} from './gateway-login.fixture.mjs';
import {createIsolatedLocalMachineGateway} from '../../server/competitions/local-candidate/machine-gateway.mjs';
import {createLocalMachineClient} from '../../server/competitions/local-candidate/independent-worker.mjs';
export async function checkRestrictedMachineAdmin({f,api,check,competitionId}){
 await f.login();let pool,server;
 const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),machineId=randomUUID(),keyId=randomUUID();
 const registration={operation:'machine_register',machineId,keyId,jwk:{...keys.publicKey.export({format:'jwk'}),alg:'ES256'},expiresAt:new Date(Date.now()+3600000).toISOString()};
 const call=(data,name='owner')=>api('/machines',{data,name});
 const delegation={operation:'machine_delegate',machineId,delegationId:randomUUID(),competitionId,expiresAt:new Date(Date.now()+1800000).toISOString()};
 try{
  await check('worker registration/delegation require real Admin plus publish/review authority through restricted login',async()=>{
   for(const name of ['ordinary','viewer','editor'])assert.equal((await call(registration,name)).status,403);
   assert.equal((await call({...registration,actor_id:f.users.owner.id})).status,400);
   assert.equal((await call({...registration,jwk:{...registration.jwk,d:'private'}})).status,400);
   const a=await call(registration),b=await call(registration);assert.equal(a.status,200,JSON.stringify(a));assert.deepEqual(a.data,b.data);
   assert.equal((await call({...registration,expiresAt:new Date(Date.now()+3500000).toISOString()})).status,409);
   const d=await call(delegation);assert.equal(d.status,200,JSON.stringify(d));assert.deepEqual((await call(delegation)).data,d.data);
   assert.equal((await call({...delegation,seriesId:randomUUID()})).status,400);
  });
  await check('restricted human approval connects to the real isolated signed worker; revocation blocks replay',async()=>{
   pool=await provisionLocalGateway(f.db);let handler;
   server=createServer((req,res)=>handler(req,res));await new Promise(r=>server.listen(0,'127.0.0.1',r));
   const origin='http://127.0.0.1:'+server.address().port;
   handler=createIsolatedLocalMachineGateway({pool,origin});
   const client=createLocalMachineClient({origin,machineId,keyId,privateKey:keys.privateKey});
   const proof=await client.proof(delegation.delegationId);const first=await client.send(proof);assert.equal(first.status,200,JSON.stringify(first));assert.deepEqual(await client.send(proof),first);
   const revoke={operation:'machine_revoke',machineId,delegationId:delegation.delegationId};
   assert.equal((await call(revoke,'editor')).status,403);assert.equal((await call(revoke)).status,200);assert.equal((await call(revoke)).status,200);
   assert.equal((await client.send(proof)).status,403);
   assert.equal((await call({operation:'machine_revoke',machineId})).status,200);
   assert.equal((await call(registration)).status,409);
  });
  await check('Admin grant authority withdrawn before worker registration COMMIT leaves no machine or event',async()=>{
   const c=await f.adminPool.connect(),fresh=randomUUID(),p=JSON.parse(Buffer.from(f.sessions.owner.access_token.split('.')[1],'base64url'));
   try{
    await c.query('begin');await c.query('select famo_competition_admin.request($1,$2,$3,$4,$5,$6)',[p.sub,p.session_id,new Date(p.exp*1000),f.seriesId,'machine_register',{...registration,machineId:fresh,keyId:randomUUID()}]);
    await f.setPermission('owner',{can_review_competition_results:false});await assert.rejects(()=>c.query('commit'),e=>e.code==='42501');
    assert.equal((await f.q('select count(*)::int n from famo_competition_machine.machines where id=$1',[fresh])).rows[0].n,0);
    assert.equal((await f.q('select count(*)::int n from famo_competition_machine.events where machine_id=$1',[fresh])).rows[0].n,0);
   }finally{await c.query('rollback');c.release();await f.setPermission('owner',{can_review_competition_results:true});}
  });
 }finally{
  if(server)await new Promise(r=>{server.close(r);server.closeAllConnections();});await pool?.end();
 }
}
