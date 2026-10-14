import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createNativeMediaCredential} from '../hosted-candidate/native-media-credential.mjs';
const token=JSON.parse(fs.readFileSync(path.join(process.env.APPDATA,'com.vercel.cli/Data/auth.json'))).token,project='prj_Ee0QjuQ8xSneGASHsYutIJGchDqD',team='team_iFFibe7dUbCD2e2XeGLFI0DC';
async function api(p){const r=await fetch('https://api.vercel.com'+p+'?teamId='+team,{headers:{Authorization:'Bearer '+token}});assert.equal(r.status,200);return r.json();}
const env=(await api('/v10/projects/'+project+'/env')).envs.find(e=>e.key==='FAMO_COMPETITION_IDENTITY_CONFIG'),config=JSON.parse((await api('/v1/projects/'+project+'/env/'+env.id)).value);
const cred=createNativeMediaCredential({...config.mediaWorker,publishableKey:config.publishableKey});
try{const bearer=await cred.getToken();for(const [method,p,body] of [['GET','/bucket/competition-private-avatars'],['POST','/object/list/competition-private-avatars',{prefix:'__no_object__',limit:1}]]){
const r=await fetch('https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1'+p,{method,headers:{apikey:config.publishableKey,Authorization:'Bearer '+bearer,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const v=await r.json();console.log({method,path:p,status:r.status,error:v.error,message:v.message,statusCode:v.statusCode,empty:Array.isArray(v)&&v.length===0});}
}finally{cred.close();}
