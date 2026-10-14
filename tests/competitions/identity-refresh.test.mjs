import {test} from 'node:test';import assert from 'node:assert/strict';import {competitionPollDelay} from '../../src/features/competitions/identity-refresh.js';
test('identity polling starts before the original deadline and includes elapsed transport time',()=>{
 assert.equal(competitionPollDelay({identity_state:'available',identity_valid_until:30000},2000),13000);
 assert.equal(competitionPollDelay({identity_state:'available',identity_valid_until:30000},10000),5000);
 assert.equal(competitionPollDelay({identity_state:'available',identity_valid_until:30000},31000),1000);
});
test('non-identity and unavailable reads preserve normal bounded polling',()=>{
 for(const data of [null,{}, {identity_state:'unavailable',identity_valid_until:0},{identity_state:'available',identity_valid_until:NaN}])assert.equal(competitionPollDelay(data,2000),30000);
});
