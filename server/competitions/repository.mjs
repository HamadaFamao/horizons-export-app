// Internal database component only: no HTTP/RPC entry, credentials, Auth or grants.
// Trusted server composition must authorize every call; authorizeTransaction binds
// its checks to this transaction. Without it, this is an unguarded privileged component.
// Deliberately not imported by the browser application or its preview.
import { randomUUID } from 'node:crypto';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function fail(code) { throw Object.assign(new Error(code), { code }); }
function requireValue(ok, code = 'competition_draft_invalid') { if (!ok) fail(code); }
function requireId(value) { requireValue(typeof value === 'string' && uuid.test(value), 'competition_identity_invalid'); }
function integer(value, min, max) { return Number.isSafeInteger(value) && value >= min && value <= max; }
function artwork(value) {
  if (value === '') return true;
  if (typeof value !== 'string' || /[\\\s]/.test(value)) return false;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; }
}
export function normalizePool(value) {
  requireValue(Array.isArray(value) && value.length <= 10000, 'competition_pool_invalid');
  const rows = value.map(p => {
    requireValue(p && integer(p.gift_id, 1, Number.MAX_SAFE_INTEGER) && typeof p.enabled === 'boolean'
      && integer(p.rotation_order, -2147483648, 2147483647), 'competition_pool_invalid');
    return { gift_id: p.gift_id, enabled: p.enabled, rotation_order: p.rotation_order };
  }).sort((a, b) => a.gift_id - b.gift_id);
  requireValue(new Set(rows.map(p => p.gift_id)).size === rows.length, 'competition_pool_invalid');
  return rows;
}
export function validateDraft(d) {
  requireValue(d && typeof d === 'object'); requireId(d.id);
  requireValue(d.state === 'draft', 'competition_config_frozen');
  requireValue(d.competition_type === 'weekly_gift');
  requireValue(typeof d.title === 'string' && d.title.trim().length > 0 && d.title.trim().length <= 160);
  requireValue(typeof d.eligibility_text === 'string' && typeof d.timezone === 'string' && d.timezone.length > 0);
  for (const at of [d.starts_at, d.ends_at])
    requireValue(typeof at === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(at) && Number.isFinite(Date.parse(at)));
  requireValue(Date.parse(d.starts_at) < Date.parse(d.ends_at));
  requireValue(integer(d.leaderboard_display_limit, 50, 200));
  requireValue(integer(d.featured_gift_id, 1, Number.MAX_SAFE_INTEGER));
  requireValue(d.gift_override_id == null || d.gift_override_id === d.featured_gift_id, 'competition_override_conflict');
  requireValue(d.banner && artwork(d.banner.image_url ?? '') && typeof (d.banner.alt ?? '') === 'string');
  requireValue(Array.isArray(d.reward_tiers) && d.reward_tiers.length <= 20000);
  for (const t of d.reward_tiers)
    requireValue(t && ['sender', 'receiver'].includes(t.mode) && integer(t.rank_from, 1, 10000)
      && integer(t.rank_to, t.rank_from, 10000) && Array.isArray(t.rewards) && t.rewards.length <= 32);
  return normalizePool(d.gift_pool);
}
const cycleProjection = "to_jsonb(c) || jsonb_build_object('competition_type',s.competition_type,'gift_override_id',null," +
  "'reward_tiers',coalesce((select jsonb_agg(to_jsonb(t)-'competition_id' order by t.mode,t.rank_from)" +
  " from famo_competitions.reward_tiers t where t.competition_id=c.id),'[]'::jsonb))";
const poolProjection = "coalesce((select jsonb_agg(jsonb_build_object('gift_id',p.gift_id,'enabled',p.enabled," +
  "'rotation_order',p.rotation_order) order by p.gift_id) from famo_competitions.gift_pool p where p.series_id=$1),'[]'::jsonb)";
async function cycle(client, seriesId, id) {
  const r = await client.query('select ' + cycleProjection + ' as value from famo_competitions.cycles c' +
    ' join famo_competitions.series s on s.id=c.series_id where c.series_id=$1 and c.id=$2', [seriesId, id]);
  return r.rows[0]?.value ?? null;
}

// pool: node-postgres-compatible, supplied by trusted server composition.
// validateRewardReferences(client, rewards): approved catalog validation in this transaction.
// It must reject unknown/mismatched pinned cosmetic revisions; it never grants anything.
export function createCompetitionRepository({ pool, seriesId, validateRewardReferences, authorizeTransaction } = {}) {
  requireId(seriesId);
  requireValue(typeof pool?.connect === 'function', 'competition_database_required');
  requireValue(authorizeTransaction === undefined || typeof authorizeTransaction === 'function', 'competition_authorizer_invalid');
  async function transaction(write, operation, fn) {
    const client = await pool.connect();
    let broken;
    try {
      await client.query(write ? 'begin isolation level read committed' : 'begin isolation level repeatable read read only');
      await client.query("set local time zone 'UTC'");
      await client.query("set local statement_timeout='10s'");
      await client.query("set local lock_timeout='5s'");
      // Trusted server composition only. Authorization runs inside this transaction,
      // before any Competition query; a final check may veto and roll back all writes.
      const recheck = authorizeTransaction && await authorizeTransaction(client, operation);
      requireValue(authorizeTransaction === undefined || typeof recheck === 'function', 'competition_authorizer_invalid');
      const value = await fn(client);
      if (recheck) await recheck();
      await client.query('commit');
      return value;
    } catch (error) {
      try { await client.query('rollback'); } catch (rollbackError) { broken = rollbackError; }
      throw error;
    } finally { client.release(broken); }
  }
  async function lockSeries(client) {
    const r = await client.query('select id from famo_competitions.series where id=$1 for update', [seriesId]);
    requireValue(r.rowCount === 1, 'competition_series_missing');
  }
  async function currentPool(client) {
    const r = await client.query('select ' + poolProjection + ' as value', [seriesId]);
    return normalizePool(r.rows[0].value);
  }
  return Object.freeze({
    // Privileged workspace data, not a public DTO or an authorization decision.
    async readDraftWorkspace() {
      return transaction(false, 'readDraftWorkspace', async client => {
        const r = await client.query("select jsonb_build_object('server_time',statement_timestamp(),'series',to_jsonb(s)," +
          "'gift_pool'," + poolProjection + ",'gift_catalog',coalesce((select jsonb_agg(jsonb_build_object(" +
          "'id',g.id,'name_en',g.name_en,'name_ar',g.name_ar,'icon_url',g.icon_url,'is_active',g.is_active) order by g.id)" +
          " from public.gift_catalog g),'[]'::jsonb),'competitions',coalesce((select jsonb_agg(" + cycleProjection +
          " order by c.starts_at desc,c.id) from famo_competitions.cycles c where c.series_id=s.id),'[]'::jsonb)) as value" +
          " from famo_competitions.series s where s.id=$1", [seriesId]);
        requireValue(r.rowCount === 1, 'competition_series_missing');
        return r.rows[0].value;
      });
    },
    // Existing foundation calendar/rotation is the only automatic selection algorithm.
    // Retries for the same series/date reuse its stored selection. No pool edit here.
    async createWeeklyDraft({ cycleDate, overrideId = null }) {
      requireValue(typeof cycleDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cycleDate));
      requireValue(overrideId === null || integer(overrideId, 1, Number.MAX_SAFE_INTEGER));
      return transaction(true, 'createWeeklyDraft', async client => {
        await lockSeries(client);
        const r = await client.query('select famo_competitions.create_cycle($1,$2::date,$3::bigint) as id',
          [seriesId, cycleDate, overrideId]);
        return { draft: await cycle(client, seriesId, r.rows[0].id), gift_pool: await currentPool(client) };
      });
    },
    // Updates an existing draft aggregate; creation has an explicit weekly anchor above.
    async saveDraft(input, { expectedRevision, expectedPool } = {}) {
      // Detach caller-owned objects before the first await.
      const draft = structuredClone(input);
      const nextPool = validateDraft(draft), originalPool = normalizePool(structuredClone(expectedPool));
      requireValue(integer(expectedRevision, 1, 2147483646), 'competition_revision_invalid');
      return transaction(true, 'saveDraft', async client => {
        // Same ordering as create_cycle: series, cycle, catalog, tiers.
        await lockSeries(client);
        const locked = await client.query('select state,revision,cycle_date::text from famo_competitions.cycles' +
          ' where series_id=$1 and id=$2 for update', [seriesId, draft.id]);
        const prior = locked.rows[0];
        requireValue(prior, 'competition_missing');
        requireValue(prior.state === 'draft', 'competition_config_frozen');
        requireValue(prior.revision === expectedRevision, 'competition_revision_conflict');
        requireValue(draft.series_id === seriesId && draft.cycle_date === prior.cycle_date, 'competition_cycle_identity_immutable');
        requireValue(JSON.stringify(await currentPool(client)) === JSON.stringify(originalPool), 'competition_pool_conflict');
        const catalog = await client.query('select id::text,name_en,name_ar,icon_url,is_active from public.gift_catalog' +
          ' where id=any($1::bigint[]) order by id for share', [nextPool.map(p => p.gift_id)]);
        requireValue(catalog.rows.length === nextPool.length, 'competition_pool_gift_missing');
        const gift = catalog.rows.find(g => g.id === String(draft.featured_gift_id));
        requireValue(gift?.is_active && nextPool.some(p => p.gift_id === draft.featured_gift_id && p.enabled),
          'competition_eligible_gift_required');
        for (const t of draft.reward_tiers) {
          const valid = await client.query('select famo_competitions.valid_rewards($1::jsonb) as valid', [JSON.stringify(t.rewards)]);
          requireValue(valid.rows[0].valid, 'competition_reward_invalid');
        }
        const cosmetics = draft.reward_tiers.flatMap(t => t.rewards).filter(r => !['coins', 'vip'].includes(r.kind));
        if (cosmetics.length) {
          requireValue(typeof validateRewardReferences === 'function', 'competition_reward_catalog_not_connected');
          requireValue(await validateRewardReferences(client, cosmetics) === true, 'competition_reward_catalog_reference_invalid');
        }
        // Client-supplied snapshot is never a catalog authority.
        const snapshot = { id: draft.featured_gift_id, name_en: gift.name_en, name_ar: gift.name_ar, icon_url: gift.icon_url };
        await client.query('update famo_competitions.cycles set title=$3,timezone=$4,starts_at=$5::timestamptz,' +
          'ends_at=$6::timestamptz,featured_gift_id=$7,gift_snapshot=$8::jsonb,banner=$9::jsonb,' +
          'eligibility_text=$10,leaderboard_display_limit=$11 where series_id=$1 and id=$2',
        [seriesId,draft.id,draft.title.trim(),draft.timezone,draft.starts_at,draft.ends_at,draft.featured_gift_id,
          JSON.stringify(snapshot),JSON.stringify({image_url:draft.banner.image_url ?? '',alt:draft.banner.alt ?? ''}),
          draft.eligibility_text,draft.leaderboard_display_limit]);
        await client.query('delete from famo_competitions.gift_pool where series_id=$1', [seriesId]);
        await client.query('insert into famo_competitions.gift_pool(series_id,gift_id,enabled,rotation_order)' +
          ' select $1,p.gift_id,p.enabled,p.rotation_order from jsonb_to_recordset($2::jsonb)' +
          ' as p(gift_id bigint,enabled boolean,rotation_order integer)', [seriesId,JSON.stringify(nextPool)]);
        // Retain IDs belonging to this draft. Never reuse a rule from another competition.
        const previous = await client.query('select id from famo_competitions.reward_tiers where competition_id=$1', [draft.id]);
        const ids = new Set(previous.rows.map(t => t.id)), used = new Set();
        const tiers = draft.reward_tiers.map(t => {
          const id = ids.has(t.id) ? t.id : randomUUID();
          requireValue(!used.has(id), 'competition_rule_identity_conflict'); used.add(id);
          return {id,mode:t.mode,rank_from:t.rank_from,rank_to:t.rank_to,rewards:t.rewards};
        });
        await client.query('delete from famo_competitions.reward_tiers where competition_id=$1', [draft.id]);
        await client.query('insert into famo_competitions.reward_tiers(id,competition_id,mode,rank_from,rank_to,rewards)' +
          ' select t.id,$1,t.mode,t.rank_from,t.rank_to,t.rewards from jsonb_to_recordset($2::jsonb)' +
          ' as t(id uuid,mode text,rank_from integer,rank_to integer,rewards jsonb) order by t.mode,t.rank_from',
        [draft.id,JSON.stringify(tiers)]);
        return { draft: {...await cycle(client,seriesId,draft.id),gift_pool:nextPool} };
      });
    },
    // Internal raw ranking. viewerId must be server-derived at the future approved Auth boundary.
    // No names/visibility authorization; never forward this raw object directly to clients.
    async readLeaderboard({ competitionId, mode, viewerId = null }) {
      requireId(competitionId); requireValue(['sender','receiver'].includes(mode), 'competition_mode_invalid');
      if (viewerId !== null) requireId(viewerId);
      return transaction(false, 'readLeaderboard', async client => {
        const found = await client.query('select id from famo_competitions.cycles where series_id=$1 and id=$2',
          [seriesId,competitionId]);
        requireValue(found.rowCount === 1, 'competition_missing');
        // Raw JSON text retains bigint and timestamp precision. Approved DTO formatting must not
        // implicitly round database integers or strip sub-millisecond settlement ordering.
        const r = await client.query('select famo_competitions.leaderboard($1,$2,$3)::text as json',
          [competitionId,mode,viewerId]);
        return r.rows[0].json;
      });
    },
  });
}
