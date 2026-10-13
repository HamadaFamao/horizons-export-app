import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateLeaderboardResponse,rankingPresentation,GIFT_ACCEPTANCE_V1} from '../../src/features/competitions/model.js';
const cycle={state:'settled',contract_version:GIFT_ACCEPTANCE_V1};
const result={available:true,mode:'sender',contract_version:GIFT_ACCEPTANCE_V1,state:'settled',final:true,closed_at:'2026-10-13T07:00:00Z',rewards_granted:true,rewards_completed_at:'2026-10-13T07:01:00Z'};
test('explicit server completion evidence supports settled and archived award presentation',()=>{
 for(const state of ['settled','archived']){
  const c={...cycle,state},r={...result,state};
  assert.equal(validateLeaderboardResponse(c,r,'sender'),r);
  assert.deepEqual(rankingPresentation(c,r),{final:true,rewards:'granted'});
 }
});
test('completion cannot be inferred from final rankings, lifecycle, or an unsupported claim',()=>{
 for(const patch of [{rewards_completed_at:null},{rewards_completed_at:'invalid'},{final:false},{state:'settlement_pending'},{state:'active'}]){
  const r={...result,...patch},c={...cycle,state:r.state};
  assert.throws(()=>validateLeaderboardResponse(c,r,'sender'));
  assert.notEqual(rankingPresentation(c,r).rewards,'granted');
 }
 const pending={...result,state:'settlement_pending',rewards_granted:false,rewards_completed_at:null};
 assert.deepEqual(rankingPresentation({...cycle,state:pending.state},pending),{final:true,rewards:'pending'});
 assert.throws(()=>validateLeaderboardResponse({...cycle,cancellation_reason:'Cancelled'},result,'sender'));
});
