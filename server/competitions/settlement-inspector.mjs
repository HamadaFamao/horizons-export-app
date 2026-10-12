// Read-only Competition inspection. Not a source of Gift success, settled_at or authorization.
// No HTTP/RPC entry and no browser import. A future approved server host owns source/auth binding.
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const instantPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
function fail(code) { throw Object.assign(new Error(code), { code }); }
function check(ok, code = 'competition_settlement_fact_invalid') { if (!ok) fail(code); }
function identity(value) { return typeof value === 'string' && value.length > 0 && value.length <= 160 && !/[\u0000-\u001f]/.test(value); }
function exactKeys(value, names) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name));
}
function validateFact(value, requestedId) {
  check(exactKeys(value, ['settlement_id','settled_at','units']));
  check(value.settlement_id === requestedId, 'competition_settlement_identity_conflict');
  check(typeof value.settled_at === 'string' && instantPattern.test(value.settled_at));
  check(Array.isArray(value.units) && value.units.length > 0 && value.units.length <= 10000);
  const identities = new Set();
  for (const unit of value.units) {
    check(exactKeys(unit, ['unit_id','gift_id','sender_id','recipient_id','quantity']));
    check(identity(unit.unit_id) && !identities.has(unit.unit_id), 'competition_settlement_unit_identity_invalid');
    identities.add(unit.unit_id);
    check(typeof unit.gift_id === 'string' && /^[1-9]\d{0,18}$/.test(unit.gift_id)
      && BigInt(unit.gift_id) <= 9223372036854775807n);
    check(typeof unit.sender_id === 'string' && idPattern.test(unit.sender_id));
    check(typeof unit.recipient_id === 'string' && idPattern.test(unit.recipient_id)
      && unit.sender_id.toLowerCase() !== unit.recipient_id.toLowerCase());
    check(Number.isSafeInteger(unit.quantity) && unit.quantity > 0 && unit.quantity <= 2147483647);
  }
  return value;
}

export const unavailableSettlementSource = Object.freeze({
  async readSettlement() { fail('competition_settlement_authority_unavailable'); },
});

// readSettlement(id): proposed INTERNAL read interface, not an approved Gift authority contract.
// It must eventually be implemented by the reviewed Gift owner. A test fixture is not that owner.
// null means the source fact is not available; it never means the Gift failed or missed cutoff.
export function createSettlementInspector({ pool, seriesId, source = unavailableSettlementSource } = {}) {
  check(typeof seriesId === 'string' && idPattern.test(seriesId), 'competition_identity_invalid');
  check(typeof pool?.connect === 'function', 'competition_database_required');
  check(typeof source?.readSettlement === 'function', 'competition_settlement_source_required');
  return Object.freeze({
    async inspect(input) {
      check(exactKeys(input, ['competition_id','settlement_id']), 'competition_settlement_request_invalid');
      const { competition_id: competitionId, settlement_id: settlementId } = input;
      check(typeof competitionId === 'string' && idPattern.test(competitionId), 'competition_identity_invalid');
      check(identity(settlementId), 'competition_identity_invalid');
      // Fetch before opening a Competition DB transaction. No source write, clock or transport ACK.
      const value = await source.readSettlement(settlementId);
      if (value === null) return { status:'source_unavailable', competition_id:competitionId, settlement_id:settlementId };
      // Detach provider-owned mutable data before awaiting a database connection.
      const fact = validateFact(structuredClone(value), settlementId);
      const client = await pool.connect();
      let broken;
      try {
        await client.query('begin isolation level repeatable read read only');
        await client.query("set local time zone 'UTC'");
        await client.query("set local statement_timeout='5s'");
        const cycle = (await client.query(
          'select c.state,exists(select 1 from famo_competitions.results r where r.competition_id=c.id) as frozen ' +
          'from famo_competitions.cycles c where c.series_id=$1 and c.id=$2', [seriesId,competitionId]
        )).rows[0];
        check(cycle, 'competition_missing');
        // PostgreSQL compares timestamps, including microseconds and offsets. Never Date.parse().
        // Existing entries are checked BEFORE exclusion so a changed replay cannot hide outside the window.
        const result = (await client.query(
          "with units as (select * from jsonb_to_recordset($3::jsonb) " +
          "as u(unit_id text,gift_id text,sender_id uuid,recipient_id uuid,quantity integer)), " +
          "decisions as (select u.unit_id,u.gift_id,u.sender_id::text,u.recipient_id::text,u.quantity," +
          "case when e.settlement_id is not null and not(e.gift_id=u.gift_id::bigint and e.sender_id=u.sender_id " +
          "and e.recipient_id=u.recipient_id and e.quantity=u.quantity and e.settled_at=$4::timestamptz) then 'conflict' " +
          "when e.settlement_id is not null then 'duplicate' " +
          "when u.gift_id::bigint<>c.featured_gift_id then 'excluded_gift' " +
          "when not($4::timestamptz>=c.starts_at and $4::timestamptz<c.ends_at) then 'excluded_window' " +
          "when exists(select 1 from famo_competitions.results r where r.competition_id=c.id) then 'results_frozen' " +
          "when c.state not in ('scheduled','active','settlement_pending') then 'scoring_closed' " +
          "else 'eligible' end as decision from units u " +
          "cross join famo_competitions.cycles c left join famo_competitions.gift_entries e " +
          "on e.competition_id=c.id and e.settlement_id=u.unit_id where c.series_id=$1 and c.id=$2) " +
          "select jsonb_build_object('settled_at',$4::timestamptz,'units'," +
          "(select jsonb_agg(to_jsonb(d) order by unit_id) from decisions d)," +
          "'eligible_quantity',(select coalesce(sum(quantity),0)::text from decisions where decision='eligible')," +
          "'blocking_issues',(select coalesce(jsonb_agg(distinct decision),'[]'::jsonb) from decisions " +
          "where decision in ('conflict','results_frozen','scoring_closed'))) as value",
          [seriesId,competitionId,JSON.stringify(fact.units),fact.settled_at]
        )).rows[0].value;
        const end = await client.query('commit');
        check(end.command === 'COMMIT', 'competition_review_not_committed');
        return { status:'review_only', competition_id:competitionId, settlement_id:settlementId,
          cycle_state:cycle.state, results_frozen:cycle.frozen, ...result };
      } catch (error) {
        try { await client.query('rollback'); } catch (rollbackError) { broken = rollbackError; }
        throw error;
      } finally { client.release(broken); }
    },
  });
}
