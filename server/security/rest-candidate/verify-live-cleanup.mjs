import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
const token=JSON.parse(fs.readFileSync(path.join(process.env.APPDATA,'com.vercel.cli/Data/auth.json'))).token,project='prj_Ee0QjuQ8xSneGASHsYutIJGchDqD',team='team_iFFibe7dUbCD2e2XeGLFI0DC';
async function api(p){const r=await fetch('https://api.vercel.com'+p+'?teamId='+team,{headers:{Authorization:'Bearer '+token}});assert.equal(r.status,200);return r.json();}
const envs=(await api('/v10/projects/'+project+'/env')).envs,slot=envs.find(e=>e.key==='CRON_SECRET'&&e.target?.includes('production'));assert.ok(slot);
const secret=(await api('/v1/projects/'+project+'/env/'+slot.id)).value;
const deployed=JSON.parse(fs.readFileSync('docs/competitions/evidence/identity-rest-2026-10-14/production-deployment-v5.json'));
const results=[];
for(const host of ['getfamo.com',deployed.url]){
 const r=await fetch('https://'+host+'/api/competition-identity-cleanup',{headers:{Authorization:'Bearer '+secret},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(60000)});
 let body;try{body=await r.json();}catch{body={};}
 const result={host,status:r.status,claimed:body.claimed,removed:body.removed,failed:body.failed};results.push(result);
 if(r.status!==200){console.log({host,status:r.status,handlerConfirmed:false});throw Error('Scheduled-host cleanup not verified');}
 assert.equal(body.failed,0);assert.ok(body.claimed<=50);
}
const projectState=await api('/v9/projects/'+project);assert.equal(projectState.crons?.deploymentId,deployed.id);assert.ok(projectState.crons.definitions.some(c=>c.host===deployed.url&&c.path==='/api/competition-identity-cleanup'&&c.schedule==='17 3 * * *'));
const result={at:new Date().toISOString(),manualAuthorizedRun:true,actualSchedulerHostVerified:true,cronSchedule:'17 3 * * * UTC',results};
fs.writeFileSync('docs/competitions/evidence/identity-rest-2026-10-14/live-cleanup-final.json',JSON.stringify(result,null,2));console.log(result);
