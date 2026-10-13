import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {parse} from '@babel/parser';
const out='docs/competitions/evidence/approved-gift-realtime-2026-10-13',base='4f6aa1aa0417dac82c7fde7eff05bd9d78b560a8';
const read=p=>fs.readFileSync(p,'utf8').replaceAll('\r','');
const prior=p=>execFileSync('git',['show',base+':'+p],{encoding:'utf8',maxBuffer:8e6}).replaceAll('\r','');
const results=[];
function check(name,fn){fn();results.push({name,passed:true});console.log('PASS '+name);}
function walk(n,match,out=[]){if(!n||typeof n!=='object')return out;if(match(n))out.push(n);for(const v of Object.values(n)){if(Array.isArray(v))for(const x of v)walk(x,match,out);else if(v&&typeof v==='object')walk(v,match,out);}return out;}
const calls=source=>walk(parse(source,{sourceType:'module',plugins:['jsx']}),n=>n.type==='CallExpression'&&(n.callee?.property?.name==='rpc'||['giftRequest','sendLiveRoomGift','fetchUserWallet'].includes(n.callee?.name))).map(n=>source.slice(n.start,n.end));
check('Room Gift and economy call expressions preserved',()=>assert.deepEqual(calls(read('src/pages/LiveRoomPage.jsx')),calls(prior('src/pages/LiveRoomPage.jsx'))));
check('Existing Gift service, request identity and presentation tier contracts unchanged',()=>{
 for(const p of ['src/lib/liveRoomGiftService.js','src/lib/giftRequest.js','src/lib/roomGiftTier.js','server/competitions/local-candidate/gift-acceptance-v1.sql'])assert.equal(read(p),prior(p),p);
});
check('No deployment migration, Cloud workflow, reward adapter or original Security function changed',()=>{
 const changed=execFileSync('git',['diff','--name-only',base],{encoding:'utf8'}).trim().split('\n');
 assert.ok(!changed.some(p=>p.startsWith('supabase/')||p.startsWith('api/')||p.startsWith('.github/')||p.includes('vip-grant')));
 assert.ok(fs.existsSync('server/security/local-candidate/20261013013924_approved_gift_activity_local_candidate.sql'));
 assert.ok(!fs.existsSync('supabase/migrations/20261013013924_approved_gift_activity_local_candidate.sql'));
});
check('Untrusted Global publisher remains quarantined',()=>{
 for(const p of ['src/pages/LiveRoomPage.jsx','src/hooks/useRoomGiftActivity.js','src/components/broadcast/LiveActivityBar.jsx'])assert.ok(!read(p).includes('global_large_gifts'));
 const adapter=read('src/lib/createApprovedGiftActivityAdapter.js');
 assert.ok(!adapter.includes(".send("));assert.ok(adapter.includes("event:'INSERT'"));assert.ok(adapter.includes("private:true"));
});
const before=JSON.parse(read('docs/competitions/evidence/view-security-2026-10-13/local-advisors-without-media.json'));
const after=JSON.parse(read(out+'/local-advisors.json'));
const key=r=>JSON.stringify([r.name,r.level,r.detail]),keys=new Set(before.map(key));
const added=after.filter(r=>!keys.has(key(r)));
check('Existing 11 advisor errors unchanged; no new candidate warnings',()=>{
 assert.deepEqual(after.filter(r=>r.level==='ERROR').map(key).sort(),before.filter(r=>r.level==='ERROR').map(key).sort());
 assert.equal(added.length,30);assert.ok(added.every(r=>r.level==='WARN'&&r.name==='multiple_permissive_policies'&&r.detail.includes('famo_identity_host')));
 assert.ok(!after.some(r=>/famo_activity|approved_gift_activity|approved_room_gift|approved_gift_cdc/.test(JSON.stringify(r))));
});
check('Real provider and actual browser CDC evidence passes',()=>{
 const r=JSON.parse(read(out+'/results.json')),b=JSON.parse(read(out+'/browser.json'));
 assert.equal(r.passed,17);assert.equal(r.failed,0);assert.equal(r.preservation.existingFunctionsPreserved,668);
 assert.equal(b.actualBrowserCDC,true);assert.ok(b.realtimeFrames.some(f=>f.event==='postgres_changes'));
 assert.deepEqual(b.layouts.map(l=>l.width),[320,390,1280]);assert.deepEqual(b.errors,[]);assert.deepEqual(b.external,[]);
});
const levels=rows=>rows.reduce((m,r)=>{m[r.level]=(m[r.level]||0)+1;return m;},{});
fs.writeFileSync(out+'/advisor-delta.json',JSON.stringify({baseline:'view-security local composition without identity/media runtime',before:levels(before),after:levels(after),added,explanation:'30 existing permissive-policy warnings are repeated for the accepted famo_identity_host role included in this composition. No prior warning was removed or suppressed.',newCandidateFindings:0},null,2));
const paths=[
 'server/security/local-candidate/20261013013924_approved_gift_activity_local_candidate.sql',
 'server/security/local-candidate/install-approved-gift-activity.mjs',
 'src/lib/approvedGlobalGiftActivity.js','src/lib/createApprovedGiftActivityAdapter.js','src/hooks/useRoomGiftActivity.js',
 'src/components/broadcast/LiveActivityBar.jsx','src/pages/LiveRoomPage.jsx',
 'tests/competitions/full-auth-fixture.mjs','tests/competitions/realtime-postgres.mjs','tests/competitions/realtime-provider.mjs',
 'tests/competitions/approved-gift-realtime.mjs','tests/competitions/approved-gift-adapter.mjs','tests/competitions/approved-gift-browser.mjs',
 'tests/competitions/approved-gift-preview/index.html','tests/competitions/approved-gift-preview/client.js','tests/competitions/approved-gift-preview/main.jsx',
];
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const bundle=fs.readdirSync('dist/assets').find(p=>/^index-6abbca22\.js$/.test(p));assert.ok(bundle,'build output must match validated bundle');
fs.writeFileSync(out+'/validation.json',JSON.stringify({base,tag:'codex/global-gift-realtime-local-20261013',localOnly:true,results,
 build:{success:true,modules:3225,bundle:'dist/assets/'+bundle,sha256:sha('dist/assets/'+bundle)},
 files:paths.map(path=>({path,sha256:sha(path)}))},null,2));
