import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createVoiceSeatCleanupGate} from '../../src/lib/voiceSeatCleanup.js';
const g=createVoiceSeatCleanupGate();g.setContext('r','u');g.accept(g.begin('r','u'));let calls=0;
const client={rpc:async()=>{calls++;return{error:{code:'42501'}};}};
await g.cleanup(client,'r','u');await g.cleanup(client,'r','u');assert.equal(calls,1);
g.accept(g.begin('r','u'));await g.cleanup(client,'r','u');assert.equal(calls,2);
console.log('PASS new admission resets denial suppression');
for(const page of ['LiveRoomPage','LandingPage']){const s=fs.readFileSync(new URL('../../src/pages/'+page+'.jsx',import.meta.url),'utf8');assert.ok(s.includes('useEffect(() => () => seatCleanupGateRef.current.leave(roomId, user?.id), [roomId, user?.id]);'));g.setContext('r','u');const ticket=g.begin('r','u');const teardown=()=>g.leave('r','u');teardown();g.accept(ticket);assert.equal(await g.cleanup(client,'r','u'),false);console.log('PASS '+page+' unmount fences pending admission');}
