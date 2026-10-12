import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GIFT_ACCEPTANCE_V1, rankingPresentation, scoringContract, validateLeaderboardResponse } from '../../src/features/competitions/model.js';
import { createAcceptancePreviewAdapter } from './acceptance-preview-adapter.mjs';
const cycle = { state: 'settlement_pending', contract_version: GIFT_ACCEPTANCE_V1 };
const frozen = { available: true, mode: 'sender', state: cycle.state, contract_version: GIFT_ACCEPTANCE_V1, final: true, closed_at: '2026-10-04T00:00:00.000001Z', rewards_granted: false };
test('acceptance-v1 frozen rankings are final while reward execution is pending', () => {
  assert.equal(validateLeaderboardResponse(cycle, frozen, 'sender'), frozen);
  assert.deepEqual(rankingPresentation(cycle, frozen), { final: true, rewards: 'pending' });
});
test('closing rankings stay provisional; a countdown or lifecycle cannot finalize them', () => {
  for (const state of ['settlement_pending','settled','archived']) {
    const c = { ...cycle, state }, r = { ...frozen, state, final: false, closed_at: null };
    validateLeaderboardResponse(c, r, 'sender');
    assert.equal(rankingPresentation(c, r).final, false);
  }
});
test('cancelled, draft, scheduled and active cycles never announce final winners', () => {
  for (const state of ['draft','scheduled','active','cancelled']) {
    assert.equal(rankingPresentation({ ...cycle, state }, { ...frozen, state }).final, false);
  }
  assert.equal(rankingPresentation({ ...cycle, cancellation_reason: 'cancelled before archive' }, frozen).final, false);
});
test('mismatched or unknown contracts cannot reuse final markers', () => {
  for (const patch of [{contract_version:null},{contract_version:'future-v2'}]) {
    assert.throws(() => validateLeaderboardResponse(cycle,{...frozen,...patch},'sender'), /contract/);
    assert.equal(rankingPresentation(cycle,{...frozen,...patch}).final,false);
  }
  assert.throws(() => validateLeaderboardResponse({state:'settled'},frozen,'sender'),/contract/);
  const unknown = {...cycle,contract_version:'future-v2'};
  assert.equal(scoringContract(unknown),'unknown');
  assert.equal(rankingPresentation(unknown,{...frozen,contract_version:'future-v2'}).final,false);
});
test('invalid closure, mode, state and unsupported grant claims are rejected', () => {
  for(const patch of [
    {closed_at:null}, {closed_at:'invalid'}, {final:false}, {final:'true'},
    {mode:'receiver'}, {state:'active'}, {rewards_granted:true}, {rewards_granted:undefined}
  ]) assert.throws(()=>validateLeaderboardResponse(cycle,{...frozen,...patch},'sender'));
  assert.equal(rankingPresentation(cycle,{...frozen,closed_at:null}).final,false);
});
test('legacy final presentation remains supported without claiming rewards were delivered', () => {
  const legacy = {available:true,mode:'sender',final:true};
  validateLeaderboardResponse({state:'settled'},legacy,'sender');
  assert.deepEqual(rankingPresentation({state:'settled'},legacy),{final:true,rewards:'unconfirmed'});
  assert.equal(rankingPresentation({state:'settlement_pending'},legacy).final,false);
});
test('versioned read previews agree for Hub, User, Admin and both boards', async () => {
  const adapter = createAcceptancePreviewAdapter({delay:0});
  const listed = (await adapter.listCompetitions()).competitions.find(c=>c.id==='local-finished-week');
  const detail = (await adapter.getCompetition(listed.id)).competition;
  const admin = (await adapter.getDraftWorkspace()).competitions.find(c=>c.id===listed.id);
  assert.deepEqual(listed,detail);assert.deepEqual(admin,detail);
  assert.equal(detail.state,'settlement_pending');
  for(const mode of ['sender','receiver']) {
    const board=await adapter.getLeaderboard(detail.id,mode);
    validateLeaderboardResponse(detail,board,mode);
    assert.equal(rankingPresentation(detail,board).final,true);
    assert.equal(board.rows.length,50);
    assert.equal(board.rows.filter(r=>r.rule_id).length,mode==='sender'?10:3);
    assert.equal(board.rewards_granted,false);
  }
  assert.equal(adapter.freeze,undefined);assert.equal(adapter.grant,undefined);assert.equal(adapter.publish,undefined);
});
