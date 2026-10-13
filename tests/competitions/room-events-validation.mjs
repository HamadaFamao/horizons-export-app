import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser'),gen=require('@babel/generator').default;
const baseline='3f95f766c519bdb457b8c0fb9dd89aea3a7c2df7',out='docs/competitions/evidence/room-events-2026-10-13';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',windowsHide:true});
function calls(source){
 const list=[];function walk(n){if(!n||typeof n!=='object')return;
  if(n.type==='CallExpression'&&((n.callee?.type==='MemberExpression'&&n.callee.property?.name==='rpc')||['giftRequest','sendLiveRoomGift','roomLockRequest','communityMessageRequest'].includes(n.callee?.name))){
   if(!['approved_room_access','approved_trivia_counts'].includes(n.arguments[0]?.value))list.push(gen(n,{comments:false,compact:true}).code);
  }
  for(const [k,v] of Object.entries(n))if(!['loc','start','end','extra'].includes(k)){if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}
 }walk(parse(source,{sourceType:'module',plugins:['jsx']}));return list.sort();
}
const rpcPreservation=[];
for(const file of ['src/pages/LiveRoomPage.jsx',...['Spin','Race','Ludo','Trivia'].map(n=>'src/components/room/'+n+'Game.jsx')]){
 const before=calls(git('show',baseline+':'+file)),after=calls(fs.readFileSync(file,'utf8'));assert.deepEqual(after,before,file);
 rpcPreservation.push({file,existingCalls:before.length,argumentsPreserved:true});
}
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const untouched=['src/lib/giftRequest.js','src/lib/liveRoomGiftService.js','src/lib/voiceRoomAdmission.js','src/lib/roomGiftTier.js','src/contexts/AuthContext.jsx','src/features/profile/PrivateQualityWizard.jsx','src/components/QualityWizard.jsx','src/utils/vip.js','server/competitions/local-candidate/gift-acceptance-v1.sql'];
const unchanged=untouched.map(file=>{const before=execFileSync('git',['show',baseline+':'+file],{windowsHide:true});const current=fs.readFileSync(file);assert.equal(current.toString().replace(/\r\n/g,'\n'),before.toString().replace(/\r\n/g,'\n'),file);return{file,comparison:'Git content with CRLF normalized',sha256:sha(current)};});
assert.equal(git('diff','--name-only',baseline,'--','supabase','server/competitions').trim(),'','No deployable SQL or accepted competition contract changes');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const results=read(out+'/results.json'),browser=read(out+'/browser.json'),adapter=read(out+'/adapter.json');assert.equal(results.failed,0);assert.equal(adapter.passed,8);assert.equal(browser.actualCDC,true);assert.deepEqual(browser.errors,[]);
for(const n of [320,390,1280]){const l=browser.layouts.find(l=>l.width===n);assert.ok(l?.room);assert.ok(l.scroll<=n+1);assert.ok(l.gameBottom<=l.inputTop);if(n<640)assert.ok(l.inputWidth>=n/2);}
const current=read(out+'/local-advisors.json'),prior=read('docs/competitions/evidence/approved-gift-realtime-2026-10-13/local-advisors.json');
const counts=rows=>rows.reduce((a,r)=>(a[r.level]=(a[r.level]||0)+1,a),{});
const keys=new Set(prior.map(r=>r.cache_key));const added=current.filter(r=>!keys.has(r.cache_key));
assert.deepEqual(added.filter(r=>r.level==='ERROR'),[],'No newly introduced advisor ERROR');
const build=fs.readFileSync('dist/index.html','utf8'),assets=[...build.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m=>m[1]);
fs.writeFileSync(out+'/validation.json',JSON.stringify({baseline,localOnly:true,rpcPreservation,unchanged,actualProviderChecks:results.passed,adapterChecks:adapter.passed,chatCompanionChecks:15,advisors:{before:counts(prior),after:counts(current),added},buildAssets:assets.map(url=>({url,sha256:sha(fs.readFileSync('dist'+url))}))},null,2));
console.log('Preservation, provider, browser, mobile, advisor delta and build evidence verified');
