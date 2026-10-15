import {DESIGN_REWARD_CATALOG} from '../../src/features/accessories/catalog.js';
import { weeklyWindow, recurringConfiguration } from '../../src/features/competitions/weekly-calendar.js';
// Synthetic presentation adapter, imported ONLY by the separate local preview/test entry.
// No Auth context, Supabase client, RPC, ledger, VIP mutation or fake Staff verification.
import { clone, newDraft, validateDraft } from '../../src/features/competitions/model.js';
export const SAMPLE_GIFTS = [
  { id: 910001, name_en: 'Rose', name_ar: 'وردة', icon_url: null, preview_symbol: '🌹', is_active: true },
  { id: 910002, name_en: 'Golden star', name_ar: 'نجمة ذهبية', icon_url: null, preview_symbol: '🌟', is_active: true },
  { id: 910003, name_en: 'Love letter', name_ar: 'رسالة حب', icon_url: null, preview_symbol: '💌', is_active: true },
  { id: 910004, name_en: 'Sunflower', name_ar: 'دوار الشمس', icon_url: null, preview_symbol: '🌻', is_active: false },
];
const LEGACY_SAMPLE_REWARDS = ['vehicle', 'accessory', 'profile_frame', 'title_badge'].map((kind, i) => ({
  id: 'aaaaaaaa-0000-4000-8000-' + String(i + 1).padStart(12, '0'), revision: 1, kind,
  name: ['Celebration vehicle', 'Golden charm', 'Champion frame', 'Weekly champion'][i],
  name_ar: ['مركبة الاحتفال', 'إكسسوار ذهبي', 'إطار البطل', 'بطل الأسبوع'][i], image_url: null,
}));
export const SAMPLE_REWARDS=[...LEGACY_SAMPLE_REWARDS,...DESIGN_REWARD_CATALOG];
const item = kind => { const r = SAMPLE_REWARDS.find(x => x.kind === kind); return { kind, item_id: r.id, revision: r.revision, duration_days: 7 }; };
const tiers = [
  { id: 'sender-1', mode: 'sender', rank_from: 1, rank_to: 1, rewards: [{ kind: 'coins', amount: 1200 }, item('vehicle'), { kind: 'vip', tier: 2, days: 7 }, item('profile_frame')] },
  { id: 'sender-2', mode: 'sender', rank_from: 2, rank_to: 2, rewards: [{ kind: 'coins', amount: 800 }, item('vehicle'), { kind: 'vip', tier: 1, days: 7 }] },
  { id: 'sender-3', mode: 'sender', rank_from: 3, rank_to: 3, rewards: [{ kind: 'coins', amount: 500 }, item('accessory')] },
  { id: 'sender-4-10', mode: 'sender', rank_from: 4, rank_to: 10, rewards: [{ kind: 'coins', amount: 100 }, item('accessory')] },
  { id: 'receiver-1', mode: 'receiver', rank_from: 1, rank_to: 1, rewards: [item('vehicle'), item('profile_frame'), item('title_badge')] },
  { id: 'receiver-2-3', mode: 'receiver', rank_from: 2, rank_to: 3, rewards: [item('accessory'), { kind: 'vip', tier: 1, days: 7 }] },
];
export function createMockCompetitionAdapter({ failure = false, delay = 30 } = {}) {
  const origin = performance.now(), baseTime = Date.parse('2026-10-06T12:00:00Z');
  const now = () => baseTime + performance.now() - origin;
  let pool = SAMPLE_GIFTS.filter(g => g.is_active).map((g, i) => ({ gift_id: g.id, enabled: true, rotation_order: i }));
  const cycle = (id, title, state, gift, start, end) => ({
    id, title, state, competition_type: 'weekly_gift', series_id: 'local-weekly-series', cycle_date: start.slice(0, 10), timezone: 'UTC',
    starts_at: start, ends_at: end, featured_gift_id: gift.id, gift_snapshot: clone(gift), leaderboard_display_limit: 50,
    revision: 1, gift_override_id: null, banner: { image_url: '', alt: '' }, eligibility_text: 'Local sample only. No actual participation or rewards.',
    reward_tiers: clone(tiers),
  });
  let cycles = [
    cycle('local-rose-week', 'A week in bloom', 'active', SAMPLE_GIFTS[0], '2026-10-04T00:00:00Z', '2026-10-11T00:00:00Z'),
    cycle('local-star-week', 'Your next shining moment', 'scheduled', SAMPLE_GIFTS[1], '2026-10-11T00:00:00Z', '2026-10-18T00:00:00Z'),
    cycle('local-pending-week', 'Letters worth keeping', 'settlement_pending', SAMPLE_GIFTS[2], '2026-09-27T00:00:00Z', '2026-10-04T00:00:00Z'),
    cycle('local-finished-week', 'A golden week to remember', 'settled', SAMPLE_GIFTS[1], '2026-09-20T00:00:00Z', '2026-09-27T00:00:00Z'),
    cycle('local-archive-week', 'From the championship archive', 'archived', SAMPLE_GIFTS[3], '2026-09-13T00:00:00Z', '2026-09-20T00:00:00Z'),
    { ...cycle('local-cancelled-week', 'Cancelled sample cycle', 'cancelled', SAMPLE_GIFTS[2], '2026-09-06T00:00:00Z', '2026-09-13T00:00:00Z'), cancellation_reason: 'Synthetic cancelled fixture' },
    { ...cycle('local-archived-cancelled', 'Cancelled cycle in history', 'archived', SAMPLE_GIFTS[2], '2026-08-30T00:00:00Z', '2026-09-06T00:00:00Z'), cancellation_reason: 'Synthetic cancelled archive' },
  ];
  const draft = { ...newDraft('2026-10-18T00:00:00Z', SAMPLE_GIFTS), id: 'local-draft-week', revision: 1, title: 'Prepare the next chapter', gift_snapshot: clone(SAMPLE_GIFTS[0]), series_id: 'local-weekly-series' };
  delete draft.gift_pool;
  cycles.push(draft);
  let weeklySettings={revision:0,configuration:null,launch_enabled:false};
  const names = ['Maya', 'Omar', 'Lina', 'Youssef', 'Nour', 'Adam', 'Salma', 'Rayan', 'Jana', 'Amir', 'Sara', 'Ziad'];
  const rows = (mode, ownRank) => Array.from({ length: 65 }, (_, i) => ({
    user_id: i + 1 === ownRank ? 'local-viewer' : 'local-' + mode + '-' + (i + 1),
    display_name: i + 1 === ownRank ? 'Alex' : names[i % names.length] + ' · ' + (i + 1),
    rank: i + 1, score: (mode === 'sender' ? 2400 : 3300) - (i + 1) * 31,
  }));
  async function wait(signal) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    await new Promise((resolve, reject) => {
      const done = () => { signal?.removeEventListener('abort', abort); resolve(); };
      const timer = setTimeout(done, delay);
      const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(new DOMException('Aborted', 'AbortError')); };
      signal?.addEventListener('abort', abort, { once: true });
    });
    if (failure) throw new Error('Synthetic read failure');
  }
  const response = data => ({ available: true, server_time: new Date(now()).toISOString(), ...clone(data) });
  return {
    kind: 'local-preview',
    async listCompetitions({ signal } = {}) { await wait(signal); return response({ competitions: cycles.filter(c => c.state !== 'draft') }); },
    async getCompetition(id, { signal } = {}) { await wait(signal); return response({ competition: cycles.find(c => c.id === id && c.state !== 'draft') || null, reward_catalog: SAMPLE_REWARDS }); },
    async getLeaderboard(id, mode, { signal } = {}) {
      await wait(signal); const c = cycles.find(c => c.id === id);
      if (!c || !['sender', 'receiver'].includes(mode)) throw new Error('Competition/mode missing');
      const final = ['settled', 'archived'].includes(c.state), ownRank = final ? 12 : mode === 'sender' ? 57 : 7;
      const ranking = ['active', 'settlement_pending', 'settled', 'archived'].includes(c.state) ? rows(mode, ownRank) : [];
      return response({ mode, final, rows: ranking.slice(0, c.leaderboard_display_limit), my_entry: ranking.find(r => r.user_id === 'local-viewer') || null });
    },
    async getDraftWorkspace({ signal } = {}) {
      await wait(signal); return response({ can_edit_drafts: true, weekly_settings:weeklySettings,series:{timezone:'Europe/Oslo',week_day:1,start_local:'00:00'},competitions: cycles, gift_pool: pool, gift_catalog: SAMPLE_GIFTS, reward_catalog: SAMPLE_REWARDS });
    },
    async saveWeeklyDefaults(input) {
      await wait();
      if(weeklySettings.revision!==input.expectedRevision||JSON.stringify(pool)!==JSON.stringify(input.expectedPool))throw Error('Settings changed. Reload before saving.');
      weeklySettings={revision:weeklySettings.revision+1,configuration:clone(input.configuration),launch_enabled:false};pool=clone(input.gift_pool);
      return clone({...weeklySettings,gift_pool:pool});
    },
    async createWeeklyDraft({cycleDate,overrideId}) {
      await wait();const dates=weeklyWindow(cycleDate), prior=cycles.find(c=>c.cycle_date===cycleDate);
      if(prior){if(overrideId&&prior.featured_gift_id!==overrideId)throw Error('Weekly Gift conflict.');return {draft:{...clone(prior),gift_pool:clone(pool)}};}
      const eligible=pool.filter(p=>p.enabled&&SAMPLE_GIFTS.some(g=>g.id===p.gift_id&&g.is_active)).sort((a,b)=>a.rotation_order-b.rotation_order||a.gift_id-b.gift_id);
      const previous=cycles.filter(c=>c.starts_at<dates.starts_at&&c.state!=='cancelled').sort((a,b)=>b.starts_at.localeCompare(a.starts_at))[0];
      const next=eligible[(eligible.findIndex(p=>p.gift_id===previous?.featured_gift_id)+1)%eligible.length];
      const gift=SAMPLE_GIFTS.find(g=>g.id===(overrideId||next?.gift_id));if(!gift)throw Error('Select an active Gift pool.');
      const d={...newDraft(new Date(now()).toISOString(),SAMPLE_GIFTS),...clone(weeklySettings.configuration||{}),...dates,id:'local-draft-'+crypto.randomUUID(),series_id:'local-weekly-series',revision:1,defaults_revision:weeklySettings.revision,featured_gift_id:gift.id,gift_snapshot:clone(gift),gift_override_id:overrideId||null};
      d.reward_tiers=d.reward_tiers.map(t=>({...t,id:crypto.randomUUID()}));delete d.gift_pool;cycles.push(d);return {draft:{...clone(d),gift_pool:clone(pool)}};
    },
    async saveDraft(input, { expectedRevision, expectedPool } = {}) {
      await wait(); const current = cycles.find(c => c.id === input.id);
      if (input.state !== 'draft' || current && current.state !== 'draft') throw new Error('Only drafts can be edited.');
      if (current && current.revision !== expectedRevision || JSON.stringify(expectedPool) !== JSON.stringify(pool)) throw new Error('This draft or pool changed. Reload before saving.');
      const errors = validateDraft(input, SAMPLE_GIFTS); if (errors.length) throw new Error(errors.join(' '));
      const saved = { ...clone(input), id: current?.id || 'local-draft-' + crypto.randomUUID(), revision: (current?.revision || 0) + 1, gift_snapshot: clone(SAMPLE_GIFTS.find(g => g.id === input.featured_gift_id)) };
      pool = clone(saved.gift_pool); const stored = clone(saved); delete stored.gift_pool;
      cycles = current ? cycles.map(c => c.id === saved.id ? stored : c) : [...cycles, stored];
      return { draft: saved };
    },
  };
}
