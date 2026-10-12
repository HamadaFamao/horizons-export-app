import {test} from 'node:test';
import assert from 'node:assert/strict';
import {quantityText,leaderboardCycle,validateLeaderboardResponse} from '../../src/features/competitions/model.js';
test('bigint score and rank presentation never rounds through Number',()=>{
 assert.equal(quantityText('9007199254740993'),'9,007,199,254,740,993');
 assert.equal(quantityText('9223372036854775807'),'9,223,372,036,854,775,807');
 assert.equal(quantityText(12),'12');assert.throws(()=>quantityText(9007199254740992));
 for(const v of [-1,'1.5','NaN',null])assert.throws(()=>quantityText(v));
});
test('frozen board uses its own atomic cycle/tier projection across a lifecycle change',()=>{
 const old={id:'a',state:'active',contract_version:'gift_acceptance_v1',reward_tiers:[]};
 const snapshot={...old,state:'settlement_pending',reward_tiers:[{rank_from:1,rank_to:10}]};
 const result={available:true,competition:snapshot,contract_version:'gift_acceptance_v1',state:'settlement_pending',
  mode:'sender',final:true,closed_at:'2026-10-12T12:00:00.123456Z',rewards_granted:false};
 assert.equal(validateLeaderboardResponse(leaderboardCycle(old,result),result,'sender'),result);
 assert.throws(()=>leaderboardCycle(old,{competition:{...snapshot,id:'another'}}));
 assert.throws(()=>leaderboardCycle(old,{competition:{...snapshot,contract_version:'unknown'}}));
 assert.throws(()=>validateLeaderboardResponse(snapshot,{...result,mode:'receiver'},'sender'));
});
