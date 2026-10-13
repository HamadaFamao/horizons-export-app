import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';
const dir='docs/competitions/evidence/trial-2026-10-14/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),d=read(dir+'production-deployment.json'),m=read(dir+'deployment-package.json');
const token=read(path.join(process.env.APPDATA,'com.vercel.cli/Data/auth.json')).token;
async function api(p){const r=await fetch('https://api.vercel.com'+p+'?teamId=team_iFFibe7dUbCD2e2XeGLFI0DC',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});assert.ok(r.ok);return r.json();}
const status=await api('/v13/deployments/'+d.id);d.state=status.readyState;fs.writeFileSync(dir+'production-deployment.json',JSON.stringify(d,null,2));console.log({state:d.state});if(d.state!=='READY')process.exit(2);
const a=await api('/v4/aliases/getfamo.com');assert.equal(a.deployment?.id||a.deploymentId,d.id);
const paths=['index.html',m.main,m.css,'sw.js','manifest.webmanifest'],evidence=[];
for(const p of paths){const r=await fetch('https://getfamo.com/'+(p==='index.html'?'championships/weekly-gift':p),{cache:'no-store',signal:AbortSignal.timeout(30000)});assert.equal(r.status,200);const h=crypto.createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex');assert.equal(h,m.files.find(f=>f.path==='dist/'+p).sha256,p);evidence.push({path:p,sha256:h,match:true});}
const env=fs.readFileSync('.vercel/competition-release/admin-details-source/.env.local','utf8'),key=env.match(/^VITE_SUPABASE_ANON_KEY=(.*)$/m)[1].trim().replace(/^["']|["']$/g,'');
const rpc=await fetch('https://wymywyrdahtahkfxxkkt.supabase.co/rest/v1/rpc/competition_admin_settings',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({p_op:'workspace',p_input:{}}),signal:AbortSignal.timeout(30000)});assert.ok([401,403].includes(rpc.status));const data=await rpc.json();assert.equal(data.code,'42501');
const result={deployment:d.id,state:d.state,main:m.main,css:m.css,alias:'https://getfamo.com',evidence,anonymousRPC:{status:rpc.status,code:data.code,denied:true},rewardMutation:false,competitionConfigurationMutation:true};
fs.writeFileSync(dir+'production-assets.json',JSON.stringify(result,null,2));console.log({deployment:d.id,verified:paths.length,anonymousDenied:true});
