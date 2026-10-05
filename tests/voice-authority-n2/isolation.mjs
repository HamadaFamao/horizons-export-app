import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';
const root=path.resolve(import.meta.dirname,'../..'),base='79b26b77611d507d436f3582171e8ecc5294d0fd',accepted='e3976e8dd1631d9ce7e9f5eaaf1fd96678207193';
const git=(...a)=>execFileSync('git',['-c','safe.directory='+root,'-C',root,...a],{maxBuffer:32*1024*1024});
const text=(ref,f)=>git('show',ref+':'+f).toString();
for(const page of ['LiveRoomPage','LandingPage']){
 const f='src/pages/'+page+'.jsx',old=text(base,f);let actual=fs.readFileSync(path.join(root,f),'utf8');
 const remove=s=>{assert.equal(actual.split(s).length,2,'unique approved delta '+s);actual=actual.replace(s,'');};
 remove("import { createVoiceSeatCleanupGate } from '@/lib/voiceSeatCleanup';\n");
 remove('  const seatCleanupGateRef = useRef(null);\n  if (!seatCleanupGateRef.current) seatCleanupGateRef.current = createVoiceSeatCleanupGate();\n  seatCleanupGateRef.current.setContext(roomId, user?.id);\n  useEffect(() => () => seatCleanupGateRef.current.leave(roomId, user?.id), [roomId, user?.id]);\n');
 for(const s of ['    const cleanupTicket = seatCleanupGateRef.current.begin(roomId, user.id);\n','      seatCleanupGateRef.current.accept(cleanupTicket);\n','      seatCleanupGateRef.current.reject(cleanupTicket);\n','    seatCleanupGateRef.current.leave(roomId, user?.id);\n'])remove(s);
 const next='  const cleanupStaleMicSeats = async () => {\n    await seatCleanupGateRef.current.cleanup(supabase, roomId, user?.id);\n  };\n';assert.equal(actual.split(next).length,2);actual=actual.replace(next,old.slice(old.indexOf('  const cleanupStaleMicSeats ='),old.indexOf('  const loadMicSeats =')).trimEnd()+'\n');assert.equal(actual,old,f+' exact original bytes after reversing approved additions');
 const a=fs.readFileSync(path.join(root,f),'utf8'),n=text(accepted,f);
 for(const [start,end] of [['  const cleanupStaleMicSeats =','  const loadMicSeats ='],['  const ensureJoinedToRoom =','  const touchPresence =']])assert.equal(a.slice(a.indexOf(start),a.indexOf(end)),n.slice(n.indexOf(start),n.indexOf(end)),f+' accepted callback equivalence');
 console.log('PASS exact hunk reversal and accepted N2 callbacks '+f);
}
for(const f of ['src/lib/voiceSeatCleanup.js','tests/voice-authority-n2/frontend.mjs','tests/voice-authority-n2/browser.mjs'])assert.deepEqual(fs.readFileSync(path.join(root,f)),git('show',accepted+':'+f));
const allowed=new Set(['src/lib/voiceSeatCleanup.js','src/pages/LiveRoomPage.jsx','src/pages/LandingPage.jsx']);const changed=git('diff','--name-only',base).toString().trim().split('\n').filter(Boolean);for(const f of changed)assert.ok(allowed.has(f)||f.startsWith('tests/voice-authority-n2/')||f==='baseline/N2-FRONTEND-PRODUCTION.md',f);
console.log('PASS accepted helper/tests bytes; no unrelated tracked source delta');
if(fs.existsSync(path.join(root,'dist'))){const forbidden=['famo_c2_2031b47f','synthetic-c2/','gift_draft_permission_audit','voice_media_open','voice_media_snapshot','createVoiceMediaContext','B-AUTH1','N2 local timing fixture','Admin Gifts V2'];for(const f of fs.readdirSync(path.join(root,'dist/assets')).filter(f=>f.endsWith('.js'))){const s=fs.readFileSync(path.join(root,'dist/assets',f),'utf8');for(const marker of forbidden)assert.ok(!s.includes(marker),f+' contains '+marker);}console.log('PASS build excludes unpublished/test markers');}
