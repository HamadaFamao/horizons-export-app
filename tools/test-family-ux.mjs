import test from 'node:test';
import assert from 'node:assert/strict';
import { maySend, mayDelete, mentionSuggestions, insertMention, replyPreview } from '../src/lib/familyChat.js';
import { payoutProgress, familyReportRows, reportTotals } from '../src/lib/familyFinance.js';

test('chat affordances match current role, mode and revoked state', () => {
  for(const role of ['leader','moderator','member']) {
    assert.equal(maySend({role,moderators_only:false}),true);
    assert.equal(maySend({role,moderators_only:true}),role!=='member');
    assert.equal(mayDelete({role},{sender_profile_id:2},1),role!=='member');
    assert.equal(mayDelete({role},{sender_profile_id:1},1),true);
    assert.equal(mayDelete({role},{sender_profile_id:1,deleted_at:'now'},1),false);
  }
  assert.equal(maySend(null),false); assert.equal(mayDelete(null,{sender_profile_id:1},1),false);
});
test('mentions handle names, profile IDs, Arabic and multiple selections', () => {
  const members=[{profile_id:1,name:'Joe.'},{profile_id:2,name:'Hamada علي'},{profile_id:3,name:'عيلتنا'}];
  assert.equal(mentionSuggestions('hello',members).length,0);
  assert.equal(mentionSuggestions('hello @2',members)[0].profile_id,2);
  assert.equal(mentionSuggestions('@HAM',members)[0].profile_id,2);
  assert.equal(mentionSuggestions('hello @عي',members)[0].profile_id,3);
  assert.equal(insertMention('Hi @Joe. and @Ham',members[1]),'Hi @Joe. and @Hamada علي ');
  assert.equal(mentionSuggestions('email@site',members).length,0);
});
test('reply previews never reveal a deleted parent and handle attachments', () => {
  assert.equal(replyPreview({content:'secret',deleted_at:'now'}),'Message deleted');
  assert.equal(replyPreview({content_type:'audio'}),'Voice message');
  assert.equal(replyPreview(null),'Earlier message');
  assert.equal(replyPreview({content:'x'.repeat(500)}).length,120);
});
const tiers=[{min_gems:10000,max_gems:14999,payout_usd:5},{min_gems:15000,max_gems:19999,payout_usd:8},{min_gems:20000,max_gems:null,payout_usd:11}];
test('payout cards handle below minimum, exact boundary, intermediate and highest tiers', () => {
  assert.equal(payoutProgress(tiers,0).current,null); assert.equal(payoutProgress(tiers,0).remaining,10000);
  assert.equal(payoutProgress(tiers,10000).current.payout_usd,5); assert.equal(payoutProgress(tiers,10000).percent,0);
  assert.equal(payoutProgress(tiers,12500).percent,50); assert.equal(payoutProgress(tiers,14999).remaining,1);
  assert.equal(payoutProgress(tiers,15000).current.payout_usd,8);
  assert.equal(payoutProgress(tiers,25000).next,null); assert.equal(payoutProgress(tiers,25000).percent,100);
  assert.equal(payoutProgress([],100).percent,0); assert.equal(payoutProgress(tiers,-1).amount,0);
  assert.deepEqual(payoutProgress([...tiers].reverse(),15000),payoutProgress(tiers,15000));
});
test('earnings cards preserve server balances, owner exclusion, commission and report totals', () => {
  const rows=familyReportRows([
    {user_id:'owner',current_gems:999999},
    {user_id:'a',profile:{profile_id:2,name:'A'},current_gems:'20000',gems_before_join:'5000',carried_over_gems:2000,gems_after_join:13000,agent_share_gems:2600,withdrawable_gems:15000},
    {user_id:'b',withdrawal_method:'self',current_gems:1000,agent_share_gems:0,withdrawable_gems:0},
  ],'owner');
  assert.equal(rows.length,2); assert.equal(rows[0].before,5000); assert.equal(rows[0].after,13000); assert.equal(rows[0].carried,2000);
  assert.equal(rows[0].agentShare,2600); assert.equal(rows[0].memberUsd,7.5); assert.equal(rows[1].method,'self');
  assert.deepEqual(reportTotals(rows),{total:21000,commission:2600,withdrawable:15000});
});
