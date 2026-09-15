import { defaultPrivacy } from '../src/lib/socialIdentityModel.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
let sequence = 0;
async function loadApi(client, enabled = false, privacy = false) {
  const slot = `socialApiTest${++sequence}`;
  globalThis[slot] = client;
  try {
    const result = await build({entryPoints:['src/lib/socialIdentity.js'],bundle:true,write:false,format:'esm',platform:'node',logLevel:'silent',
      define:{'import.meta.env.VITE_SOCIAL_IDENTITY_API_ENABLED':JSON.stringify(String(enabled)),'import.meta.env.VITE_PROFILE_PRIVACY_ENFORCED':JSON.stringify(String(privacy))},
      plugins:[{name:'isolated-supabase-test',setup(builder){builder.onResolve({filter:/^@\/lib\/supabaseClient$/},()=>({path:'test-client',namespace:'fixture'}));builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`export const supabase=globalThis[${JSON.stringify(slot)}];`,loader:'js'}));}}]});
    return await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
  } finally { delete globalThis[slot]; }
}
test('Connections is active independently while privacy remains a local draft',async()=>{
  const api=await loadApi({rpc:async(name)=>{assert.equal(name,'connections_v1');return {data:{success:true,items:[],display:'full'}};}});
  assert.equal((await api.getSocialConnections('123456','friends')).display,'full');
  assert.equal(await api.getPrivacy(),null);
  await assert.rejects(()=>api.savePrivacy({}),/awaiting activation/);
});
test('RPC failure does not fall back to raw tables',async()=>{
  const calls=[];
  const api=await loadApi({rpc:async(name)=>{calls.push(name);return {error:new Error('permission denied')};},from(){throw Error('Unsafe fallback');}},true);
  await assert.rejects(()=>api.getSocialConnections('123456','friends'),/permission denied/);
  assert.deepEqual(calls,['connections_v1']);
});
test('invalid connection kind is rejected before making an RPC',async()=>{
  const api=await loadApi({rpc(){throw Error('Unexpected RPC');}},true);
  await assert.rejects(()=>api.getSocialConnections('123456','wallet'),/Unknown connection list/);
});
test('privacy requires the server enforcement gate even when frontend flag is true',async()=>{
  const api=await loadApi({rpc:async()=>({data:{enforced:false,settings:{}},error:null})},false,true);
  assert.equal(api.socialApiEnabled,true);
  await assert.rejects(()=>api.getPrivacy(),/not been activated/);
  await assert.rejects(()=>api.savePrivacy({}),/not been activated/);
});
test('privacy saves only through the validated RPC',async()=>{
  const calls=[];const settings={...defaultPrivacy(),friends:{audience:'mutual',display:'count'}};
  const api=await loadApi({rpc:async(name,args)=>{calls.push([name,args]);return {data:{enforced:true,settings},error:null};}},true,true);
  assert.deepEqual(await api.savePrivacy(settings),settings);
  assert.deepEqual(calls,[['profile_privacy_set_v1',{p_settings:settings}]]);
});
test('identity requests are bounded to 100 users per batch',async()=>{
  const sizes=[];
  const api=await loadApi({rpc:async(name,args)=>{assert.equal(name,'social_identities_v1');sizes.push(args.p_user_ids.length);return {data:args.p_user_ids.map(id=>({id})),error:null};}},true);
  assert.equal((await api.getSharedIdentities(Array.from({length:101},(_,i)=>String(i)))).length,101);
  assert.deepEqual(sizes,[100,1]);
});
test('incomplete profile response fails closed',async()=>{
  const api=await loadApi({rpc:async()=>({data:{profile:{id:'one'}},error:null})},true);
  await assert.rejects(()=>api.getSocialProfile('123456'),/incomplete response/);
});

test('legacy partial privacy response cannot confirm the expanded milestone',async()=>{
 const api=await loadApi({rpc:async()=>({data:{enforced:true,settings:{friends:{audience:'everyone',display:'full'}}}})},true,true);
 await assert.rejects(()=>api.getPrivacy(),/all sections/);
});
test('hidden profile response never returns identity or relationship payloads',async()=>{
 const api=await loadApi({rpc:async()=>({data:{profile:{id:'private',name:'Must not leak'},social:{friends:10},access:{profile:{display:'hidden'}}}})},true);
 assert.deepEqual(await api.getSocialProfile('123456'),{profile:null,social:{},access:{profile:{display:'hidden'}}});
});
