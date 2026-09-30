import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
const base=path.dirname(fileURLToPath(import.meta.url)),repo=process.env.SECURITY_SOURCE_DIR||path.resolve(base,'../..');const read=p=>fs.readFileSync(path.join(repo,p),'utf8');let passed=0;
const test=(n,f)=>{f();passed++;console.log('PASS '+n);};
const pred=JSON.parse(fs.readFileSync(path.join(base,'source-predecessors.json')));
for(const f of pred.sources)test('accepted source exact '+f.file,()=>assert.equal(createHash('sha256').update(fs.readFileSync(path.join(repo,f.file))).digest('hex'),f.sha256));
const app=read('src/App.jsx'),active=read('src/pages/LiveRoomPage.jsx'),legacy=read('src/pages/LandingPage.jsx');
test('current /rooms route uses LiveRoomPage',()=>{assert.match(app,/import LiveRoomPage from '@\/pages\/LiveRoomPage'/);assert.match(app,/path="\/rooms\/:roomId"/);assert.doesNotMatch(app,/LandingPage/);});
for(const [name,s]of [['LiveRoomPage',active],['LandingPage',legacy]]){
 for(const table of ['live_room_pk_sessions','live_room_pk_participants'])test(name+' exact existing SELECT shape '+table,()=>assert.match(s,new RegExp('\\.from\\("'+table+'"\\)\\s*\\.select\\("\\*"\\)')));
 test(name+' latest PK and seat ordering retained',()=>{assert.match(s,/\.order\("created_at", \{ ascending: false \}\)/);assert.match(s,/\.order\("seat_no", \{ ascending: true \}\)/);});
 test(name+' no mic ledger or retired invoker dependency',()=>assert.doesNotMatch(s,/live_room_mic_sessions|["'](?:decide_live_room_mic_request|force_remove_from_mic|leave_live_room_mic|get_my_live_room_mic_counter)["']/));
}
for(const rpc of ['request_live_room_mic','approve_mic_request','frontend_reject_live_room_mic_request','leave_mic_seat','remove_user_from_mic','create_and_start_live_room_pk','start_live_room_pk_session','cancel_live_room_pk_session','finish_live_room_pk_session'])test('current authoritative RPC retained '+rpc,()=>assert.ok(active.includes(rpc)));
test('unrouted LandingPage direct create remains documented preexisting denied path',()=>{assert.match(legacy,/\.from\("live_room_pk_sessions"\)\s*\.insert\(/);assert.doesNotMatch(active,/\.from\("live_room_pk_sessions"\)\s*\.insert\(/);});
const sql=read('supabase/migrations/20260930014212_security_phase3b_voice_data_authority.sql');
test('table correction has no data mutation or new function definitions',()=>{const tail=sql.slice(sql.indexOf('-- Read shapes'));assert.doesNotMatch(tail,/CREATE (?:OR REPLACE )?FUNCTION|^\s*(?:INSERT|UPDATE|DELETE|TRUNCATE)\s/im);assert.doesNotMatch(tail,/broadcast_|live_pk_|wallet|gift_catalog/);});
test('no historical migrations replayed',()=>{assert.match(sql,/phase3b_admission_predecessor_mismatch/);assert.match(sql,/phase3b_views_predecessor_mismatch/);assert.match(sql,/lock_timeout='5s'/);});
console.log(JSON.stringify({status:'PASS',passed,frontendChanged:false,edgeChanged:false,physicalAcceptance:false}));
