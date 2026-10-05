import fs from 'node:fs';import assert from 'node:assert/strict';import vm from 'node:vm';import {execFileSync} from 'node:child_process';import {profileInteractionAvailable} from '../../src/lib/profileInteraction.js';
const results=[];async function test(name,fn){await fn();results.push({name,result:'PASS'});}
let calls=[];const client=response=>({rpc:(name,args)=>{calls.push({name,args});return {maybeSingle:async()=>response};}});
await test('derived true only',async()=>{assert.equal(await profileInteractionAvailable(client({data:{interaction_available:true}}),'target'),true);assert.deepEqual(calls[0],{name:'profile_interaction_status',args:{p_id:'target'}});});
for(const response of [{data:{interaction_available:false}},{data:null},{data:{interaction_available:'true'}},{data:{interaction_available:true},error:{code:'42501'}}])await test('unavailable or invalid status fails closed '+JSON.stringify(response),async()=>assert.equal(await profileInteractionAvailable(client(response),'target'),false));
await test('absent target makes no request',async()=>{calls=[];assert.equal(await profileInteractionAvailable(client({}),null),false);assert.equal(calls.length,0);});
const source=fs.readFileSync('src/pages/ChatPage.jsx','utf8');const start=source.indexOf('    if (!recipientId) return;',source.indexOf('// Realtime is only')),end=source.indexOf('\n  }, [recipientId]);',start);const effect=source.slice(start,end);
await test('realtime payload cannot grant access; newer refresh wins; cleanup fences result',async()=>{
 let callback,focus,removed=false;
 const deferred=[],states=[];
 const scope={
  recipientId:'target',
  profileInteractionAvailable:()=>new Promise(resolve=>deferred.push(resolve)),
  setOtherUserDND:x=>states.push(x),
  supabase:{
   channel:()=>({on:(_event,_filter,cb)=>{callback=cb;return {subscribe:()=>({id:'channel'})};}}),
   removeChannel:()=>{removed=true;}
  },
  window:{addEventListener:(_name,cb)=>{focus=cb;},removeEventListener:()=>{}}
 };
 const cleanup=vm.runInNewContext('(function(){'+effect+'})()',scope);
 assert.equal(states[0],true);
 callback({new:{do_not_disturb:false}});
 deferred[1](false);await new Promise(r=>setTimeout(r,0));
 deferred[0](true);await new Promise(r=>setTimeout(r,0));
 assert.equal(states.at(-1),true);
 focus();cleanup();deferred[2](true);await new Promise(r=>setTimeout(r,0));
 assert.equal(states.at(-1),true);assert(removed);
});
for(const file of ['src/components/ChatGiftModal.jsx','src/components/GiftPanel.jsx'])await test(file+' only approved recipient presentation gate changes',()=>{let now=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');const old=execFileSync('git',['show','1248898c1c993be0d1902605a8a502d221e3957f:'+file],{encoding:'utf8'}).replace(/\r\n/g,'\n');const name=file.includes('ChatGift')?'recipientProfile':'recipientCheck';const id=file.includes('ChatGift')?'recipientId':'resolvedReceiverUserId';const prior=old.match(new RegExp('const \\{ data: '+name+' \\} = await supabase\\s*\\.from\\(\'profiles\'\\)\\s*\\.select\\(\'[^\']+\'\\)\\s*\\.eq\\(\'id\', '+id+'\\)\\s*\\.maybeSingle\\(\\);'))[0];now=now.replace("import { profileInteractionAvailable } from '@/lib/profileInteraction';\n",'').replace('const recipientAvailable = await profileInteractionAvailable(supabase, '+id+');',prior).replace('if (!recipientAvailable)','if ('+name+'?.do_not_disturb)');assert.equal(now,old);});
fs.writeFileSync(new URL('./frontend-results.json',import.meta.url),JSON.stringify({results,scope:'Actual helper/effect and Gift rest-of-source equality with mock SDK; no real Gift or Realtime service'},null,2)+'\n');console.log(results.length+'/'+results.length+' PASS');
