import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
let id=0;
async function api(client,enabled=false){
 const key='postPrivacyTest'+(++id);globalThis[key]=client;
 const result=await build({entryPoints:['src/lib/postPrivacy.js'],bundle:true,write:false,format:'esm',define:{'import.meta.env.VITE_POST_PRIVACY_ENFORCED':JSON.stringify(String(enabled))},plugins:[{name:'client',setup(b){b.onResolve({filter:/^@\/lib\/supabaseClient$/},()=>({path:'client',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:`export const supabase=globalThis.${key};`}));}}]});
 const module=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));delete globalThis[key];return module;
}
test('post permission drafts never call an inactive backend',async()=>{
 const p=await api({rpc(){throw Error('Unexpected request');}});
 assert.deepEqual(p.normalizePostPrivacy({comments:'mutual',gifts:'admin',owner:'forged'}),{visibility:'everyone',comments:'mutual',gifts:'everyone',sharing:'everyone',saving:'everyone'});
 await assert.rejects(()=>p.loadPostPrivacy(1),/awaiting activation/);
 await assert.rejects(()=>p.savePostPrivacy(1,{}),/awaiting activation/);
});
test('post permission API refuses partial or unconfirmed protection',async()=>{
 for(const data of [{enforced:false,version:1,settings:{}},{enforced:true,version:1,settings:{visibility:'everyone'}},{enforced:true,version:2,settings:{}}]){
  const p=await api({rpc:async()=>({data})},true);await assert.rejects(()=>p.loadPostPrivacy(1),/No protection has been confirmed/);
 }
});
test('post permission saving uses only owner-validated future RPC contract',async()=>{
 const calls=[];let p;
 p=await api({rpc:async(name,args)=>{calls.push([name,args]);return {data:{version:1,enforced:true,settings:p.normalizePostPrivacy(args.p_settings)}};}},true);
 const settings=p.normalizePostPrivacy({comments:'friends',saving:'nobody'});
 assert.deepEqual(await p.savePostPrivacy(17,settings),settings);
 assert.deepEqual(calls,[['post_privacy_set_v1',{p_post_id:17,p_settings:settings}]]);
});
