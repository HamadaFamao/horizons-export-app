import test from 'node:test';import assert from 'node:assert/strict';
import {stageDiscoveryPeople} from '../../src/lib/liveStageDiscovery.js';
const viewer=(id,more={})=>({user_id:id,role:'viewer',joined_at:'2026-09-29',...more});
const state={broadcast:{host_id:'host'},guests:[{user_id:'guest'}],requests:[{user_id:'pending',status:'pending'}]};
test('present non-friend viewer is discoverable without friendship metadata',()=>assert.deepEqual(stageDiscoveryPeople([viewer('nonfriend')],state).map(p=>p.user_id),['nonfriend']));
test('Host, seats, pending requests/invites and unjoined viewers are excluded',()=>assert.deepEqual(stageDiscoveryPeople([viewer('host'),viewer('guest'),viewer('pending'),viewer('unjoined',{joined_at:null}),viewer('otherGuest',{role:'guest'})],state),[]));
test('duplicate audience entries cannot produce duplicate invitation controls',()=>assert.equal(stageDiscoveryPeople([viewer('a'),viewer('a')],state).length,1));
test('expired request does not permanently hide an otherwise present viewer',()=>assert.equal(stageDiscoveryPeople([viewer('a')],{...state,requests:[{user_id:'a',status:'expired'}]}).length,1));
test('presentation preserves server audience ordering and does not mutate snapshots',()=>{const source=[viewer('b'),viewer('a')],copy=JSON.stringify(source);assert.deepEqual(stageDiscoveryPeople(source,state).map(p=>p.user_id),['b','a']);assert.equal(JSON.stringify(source),copy);});
