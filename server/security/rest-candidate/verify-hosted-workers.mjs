import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {createNativeMediaCredential,mediaIssuer} from '../hosted-candidate/native-media-credential.mjs';
import {createIdentityREST} from './rest-client.mjs';
const project='prj_Ee0QjuQ8xSneGASHsYutIJGchDqD',team='team_iFFibe7dUbCD2e2XeGLFI0DC',dir='docs/competitions/evidence/identity-rest-2026-10-14';
const token=JSON.parse(fs.readFileSync(path.join(process.env.APPDATA,'com.vercel.cli/Data/auth.json'))).token;
async function vc(p){const r=await fetch('https://api.vercel.com'+p+'?teamId='+team,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});assert.equal(r.status,200,'Vercel configuration read');return r.json();}
const envs=(await vc('/v10/projects/'+project+'/env')).envs;
async function config(key){const env=envs.find(e=>e.key===key&&e.target?.includes('production'));assert.ok(env);const v=await vc('/v1/projects/'+project+'/env/'+env.id);assert.equal(v.decrypted,true);return JSON.parse(v.value);}
const identity=await config('FAMO_COMPETITION_IDENTITY_CONFIG'),cleanup=await config('FAMO_COMPETITION_IDENTITY_CLEANUP_CONFIG');
const checks=[],resources=[];
try{
 for(const [purpose,worker] of [['identity',identity.identityWorker],['media',identity.mediaWorker],['cleanup',cleanup.cleanupWorker]]){
  const c=createNativeMediaCredential({...worker,publishableKey:identity.publishableKey});resources.push(c);const t=await c.getToken();
  const headers={apikey:identity.publishableKey,Authorization:'Bearer '+t};
  const endpoint=mediaIssuer.replace('/auth/v1','/rest/v1');
  const net=await fetch(endpoint+'/http_request_queue?select=id&limit=0',{headers:{...headers,'Accept-Profile':'net'}}),n=await net.json();
  assert.equal(net.status,406);assert.equal(n.code,'PGRST106');
  const pub=await fetch(endpoint+'/profiles?select=id&limit=0',{headers:{...headers,'Accept-Profile':'public'}});assert.equal(pub.status,403);
  checks.push({purpose,nativeLogin:true,netHidden:true,publicForbidden:true});
  const rpc=createIdentityREST({workerId:worker.workerId,getToken:c.getToken,publishableKey:identity.publishableKey});
  if(purpose==='cleanup'){const rows=await rpc('cleanup',{p_op:'claim',p_asset:null});assert.deepEqual(rows,[]);checks.push({cleanupEmptyClaim:true});}
  else await assert.rejects(rpc('cleanup',{p_op:'claim',p_asset:null}),{code:'42501'});
 }
 fs.writeFileSync(dir+'/live-worker-checks.json',JSON.stringify({at:new Date().toISOString(),checks,noHumanDataRead:true,noMediaWritten:true},null,2));console.log({passed:checks});
}finally{for(const c of resources)c.close();}
