import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { countdown, durationText, groupCompetitions, newDraft, safeArtwork, tierForRank, validateDraft, visibleLeaderboard, winnerCount } from '../../src/features/competitions/model.js';
import { unavailableCompetitionAdapter } from '../../src/features/competitions/adapter.js';
import { createMockCompetitionAdapter, SAMPLE_GIFTS, SAMPLE_REWARDS } from './mock-adapter.mjs';
const cycle = { state: 'active', starts_at: '2026-10-04T00:00:00Z', ends_at: '2026-10-11T00:00:00Z', leaderboard_display_limit: 50 };
const ranks = [{ mode: 'sender', rank_from: 1, rank_to: 10 }, { mode: 'receiver', rank_from: 1, rank_to: 3 }];
test('50 displayed positions do not turn into 50 prize positions', () => {
  const rows = Array.from({ length: 65 }, (_, i) => ({ rank: i + 1, score: 650 - i }));
  const own = { rank: 57, score: 593 };
  const board = visibleLeaderboard({ rows, my_entry: own }, cycle);
  assert.equal(board.rows.length, 50); assert.equal(board.my_entry.rank, 57);
  assert.ok(tierForRank(ranks, 'sender', 10)); assert.equal(tierForRank(ranks, 'sender', 11), null);
  assert.equal(winnerCount(ranks, 'sender'), 10); assert.equal(winnerCount(ranks, 'receiver'), 3);
});
test('non-contiguous configured prize ranges count winners rather than last rank', () => {
  const tiers = [{ mode: 'sender', rank_from: 1, rank_to: 1 }, { mode: 'sender', rank_from: 10, rank_to: 12 }];
  assert.equal(winnerCount(tiers, 'sender'), 4); assert.equal(tierForRank(tiers, 'sender', 9), null);
});
test('countdown uses supplied server sample with a half-open end; never finalizes', () => {
  assert.equal(countdown(cycle, Date.parse(cycle.starts_at) - 1000).kind, 'starts');
  assert.equal(countdown(cycle, Date.parse(cycle.starts_at)).kind, 'ends');
  assert.equal(countdown(cycle, Date.parse(cycle.ends_at) - 1000).seconds, 1);
  assert.deepEqual(countdown(cycle, Date.parse(cycle.ends_at)), { kind: 'refresh', seconds: 0 });
  assert.equal(cycle.state, 'active'); assert.equal(countdown(cycle, NaN).kind, 'syncing');
  assert.equal(durationText(90061), '1d 01:01:01');
  assert.equal(countdown({...cycle,state:'archived',cancellation_reason:'Cancelled'},Date.parse(cycle.ends_at)).kind,'cancelled');
});
test('all server lifecycle presentation states remain distinct', () => {
  for (const state of ['draft', 'settlement_pending', 'settled', 'archived', 'cancelled']) assert.equal(countdown({ ...cycle, state }, Date.now()).kind, state);
  assert.equal(countdown({ ...cycle, state: 'scheduled' }, Date.parse(cycle.starts_at)).kind, 'refresh');
  const groups = groupCompetitions(['draft','scheduled','active','settlement_pending','settled','archived','cancelled'].map(state => ({ state })));
  assert.equal(groups.active.length, 1); assert.equal(groups.upcoming.length, 1); assert.equal(groups.finished.length, 4);
});
test('artwork paths reject scripts, protocol-relative and credential URLs', () => {
  for (const value of ['javascript:alert(1)', '//other.test/image', 'https://name:password@host/a', 'http://host/image', '/path with spaces']) assert.equal(safeArtwork(value), null);
  assert.equal(safeArtwork('/gift.webp'), '/gift.webp'); assert.equal(safeArtwork('https://host/gift.webp'), 'https://host/gift.webp');
});
test('initial draft has editable 1,2,3,4–10 tiers without invented production rewards', () => {
  const draft = newDraft('2026-10-04T00:00:00Z', SAMPLE_GIFTS);
  assert.equal(draft.state, 'draft'); assert.equal(draft.leaderboard_display_limit, 50);
  assert.deepEqual(draft.reward_tiers.map(t => [t.rank_from,t.rank_to]), [[1,1],[2,2],[3,3],[4,10]]);
  assert.ok(draft.reward_tiers.every(t => t.rewards.length===0));
  assert.deepEqual(validateDraft(draft, SAMPLE_GIFTS), []);
});
test('draft validation rejects overlapping tiers, wrong pool, reversed dates and low display limit', () => {
  const draft = newDraft('2026-10-04T00:00:00Z', SAMPLE_GIFTS);
  draft.reward_tiers[1].rank_from = 1; draft.gift_pool = []; draft.ends_at = draft.starts_at; draft.leaderboard_display_limit = 10;
  const errors = validateDraft(draft, SAMPLE_GIFTS).join(' ');
  assert.match(errors, /overlap/); assert.match(errors, /pool/); assert.match(errors, /after start/); assert.match(errors, /50 and 200/);
});
test('all six configured reward families validate without requiring Receiver Coins', () => {
  const draft = newDraft('2026-10-04T00:00:00Z', SAMPLE_GIFTS);
  draft.reward_tiers.push({ id:'receiver-test',mode:'receiver',rank_from:1,rank_to:1,rewards:[
    { kind:'vip',tier:4,days:7 },
    ...SAMPLE_REWARDS.map(item => ({kind:item.kind,item_id:item.id,revision:item.revision,duration_days:7})),
  ]});
  draft.reward_tiers[0].rewards=[{kind:'coins',amount:42}];
  assert.deepEqual(validateDraft(draft, SAMPLE_GIFTS), []);
  draft.reward_tiers[0].rewards[0].amount=-1;
  assert.match(validateDraft(draft, SAMPLE_GIFTS).join(' '), /Coin amount/);
});
test('real default adapter is unavailable and cannot save, publish or grant', async () => {
  assert.equal((await unavailableCompetitionAdapter.listCompetitions()).available, false);
  assert.equal((await unavailableCompetitionAdapter.getDraftWorkspace()).available, false);
  await assert.rejects(unavailableCompetitionAdapter.saveDraft({}), /authority is not connected/);
  assert.equal(unavailableCompetitionAdapter.publish, undefined);
  assert.equal(unavailableCompetitionAdapter.grant, undefined);
});
test('mock read model supplies different Sender/Receiver ranks and separate final status', async () => {
  const adapter = createMockCompetitionAdapter({delay:0});
  const sender = await adapter.getLeaderboard('local-rose-week','sender');
  const receiver = await adapter.getLeaderboard('local-rose-week','receiver');
  assert.equal(sender.rows.length,50); assert.equal(sender.my_entry.rank,57); assert.equal(receiver.my_entry.rank,7);
  assert.equal(sender.final,false);
  assert.equal((await adapter.getLeaderboard('local-finished-week','sender')).final,true);
  assert.equal((await adapter.getLeaderboard('local-star-week','sender')).rows.length,0);
});
test('local draft edit and pool update preserve historical Gift snapshots', async () => {
  const adapter = createMockCompetitionAdapter({delay:0}), w = await adapter.getDraftWorkspace();
  const before = await adapter.getCompetition('local-finished-week');
  const draft = {...w.competitions.find(c=>c.state==='draft'),gift_pool:w.gift_pool};
  draft.title='Edited local title'; draft.gift_pool=draft.gift_pool.map(p=>({...p,enabled:p.gift_id===910002}));
  draft.featured_gift_id=910002; draft.gift_override_id=910002;
  const saved=await adapter.saveDraft(draft,{expectedRevision:draft.revision,expectedPool:w.gift_pool});
  assert.equal(saved.draft.revision,2); assert.equal(saved.draft.gift_snapshot.name_en,'Golden star');
  assert.deepEqual((await adapter.getCompetition('local-finished-week')).competition.gift_snapshot,before.competition.gift_snapshot);
  await assert.rejects(adapter.saveDraft(draft,{expectedRevision:1,expectedPool:w.gift_pool}),/changed/);
});
test('local draft mock rejects editing active cycle and returns independent clones', async () => {
  const adapter=createMockCompetitionAdapter({delay:0}),w=await adapter.getDraftWorkspace();
  await assert.rejects(adapter.saveDraft({...w.competitions[0],gift_pool:w.gift_pool},{expectedRevision:1,expectedPool:w.gift_pool}),/Only drafts/);
  w.competitions[0].title='mutated response';
  assert.notEqual((await adapter.getDraftWorkspace()).competitions[0].title,'mutated response');
});
test('aborted mock request does not deliver stale leaderboard data', async () => {
  const adapter=createMockCompetitionAdapter({delay:100}), controller=new AbortController();
  const request=adapter.getLeaderboard('local-rose-week','sender',{signal:controller.signal});
  controller.abort(); await assert.rejects(request,{name:'AbortError'});
});
test('application wiring retains protected Admin route and existing Rooms carousel', () => {
  const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
  const app=read('src/App.jsx');
  assert.ok(app.includes('path="/championships"')); assert.ok(app.includes('path="/championships/:competitionId"'));
  assert.ok(app.includes('path="competitions" element={<AdminCompetitions'));
  assert.ok(app.includes('<ProtectedRoute adminOnly={true}>'));
  assert.ok(read('src/components/home/HomeShowcaseView.jsx').includes("item.key==='championships'?'/championships'"));
  assert.ok(read('src/components/visual/DisplayLocation.jsx').includes('CompetitionRoomsCarousel'));
  assert.ok(read('src/features/competitions/CompetitionRoomsBanner.jsx').includes('<RoomsBannerCarousel'));
});
