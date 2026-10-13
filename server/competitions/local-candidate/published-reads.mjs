// LOCAL candidate reads only. A verified, request-bound pool is mandatory at the HTTP boundary.
// One data statement gives cycle/tier/board a shared snapshot; READ COMMITTED lets the
// existing session bridge see a logout committed while this read was in flight.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const eligible = `select exists(select 1 from public.profiles p join auth.users a on a.id=p.id
 where p.id=auth.uid() and not coalesce(p.is_blocked,false)
 and (a.banned_until is null or a.banned_until<=clock_timestamp())
 and not exists(select 1 from public.user_bans b where b.user_id=p.id and b.is_active
 and (b.banned_until is null or b.banned_until>clock_timestamp()))) as ok`;
const cycles = `select c.*,s.competition_type,w.contract_version,w.closed_at,
 coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'mode',t.mode,'rank_from',t.rank_from,
 'rank_to',t.rank_to,'rewards',t.rewards) order by t.mode,t.rank_from)
 from famo_competitions.reward_tiers t where t.competition_id=c.id),'[]'::jsonb) tiers
 from famo_competitions.cycles c join famo_competitions.series s on s.id=c.series_id
 join famo_competitions.acceptance_windows w on w.competition_id=c.id
 where c.series_id=$1 and c.state in('scheduled','active','settlement_pending','settled','archived','cancelled')
 and w.contract_version='gift_acceptance_v1'`;
const cycleDTO = `jsonb_build_object('id',c.id,'series_id',c.series_id,'competition_type',c.competition_type,
 'cycle_date',c.cycle_date,'state',c.state,'revision',c.revision,'title',c.title,'timezone',c.timezone,
 'starts_at',c.starts_at,'ends_at',c.ends_at,'featured_gift_id',c.featured_gift_id::text,
 'gift_snapshot',jsonb_build_object('id',c.featured_gift_id::text,'name_en',c.gift_snapshot->>'name_en',
 'name_ar',c.gift_snapshot->>'name_ar','icon_url',c.gift_snapshot->>'icon_url'),
 'banner',jsonb_build_object('image_url',c.banner->>'image_url','alt',c.banner->>'alt'),
 'eligibility_text',c.eligibility_text,'leaderboard_display_limit',c.leaderboard_display_limit,
 'reward_tiers',c.tiers,'cancellation_reason',c.cancellation_reason,
 'contract_version',c.contract_version,'closed_at',c.closed_at,'rewards_granted',false)`;
const rowDTO = alias => `jsonb_build_object('user_id',${alias}->>'user_id','rank',${alias}->>'rank',
 'score',${alias}->>'score','rule_id',${alias}->>'rule_id','last_accepted_at',${alias}->>'last_accepted_at')`;
export function createLocalPublishedReads({ pool, seriesId, enableRewardStatus = false }) {
 const rewardComplete = enableRewardStatus ? "exists(select 1 from famo_competition_ops.events e where e.competition_id=c.id and e.operation='finish')" : 'false';
 const completedAt = enableRewardStatus ? "(select e.occurred_at from famo_competition_ops.events e where e.competition_id=c.id and e.operation='finish')" : 'null';
 const projection = cycleDTO.replace("'rewards_granted',false", "'rewards_granted'," + rewardComplete + ",'rewards_completed_at'," + completedAt);
 if (pool?.options?.host !== '127.0.0.1' || pool.options.user !== 'competition_test' || !uuid.test(seriesId))
  throw Error('competition_local_candidate_only');
 async function read(sql, params) {
  const c=await pool.connect();let broken;
  try {
   await c.query('begin isolation level read committed read only');
   await c.query("set local timezone='UTC';set local statement_timeout='10s';set local lock_timeout='5s'");
   if (!(await c.query(eligible)).rows[0].ok) fail(403,'competition_account_ineligible');
   const value=(await c.query(sql,params)).rows[0].value;
   if (!(await c.query(eligible)).rows[0].ok) fail(403,'competition_account_ineligible');
   await c.query('commit');return value;
  } catch(e){try{await c.query('rollback');}catch(r){broken=r;}throw e;}
  finally{c.release(broken);}
 }
 const envelope = `'available',true,'user_id',auth.uid(),'server_time',statement_timestamp()`;
 return Object.freeze({
  list: () => read(`with visible as (${cycles}), selected as
   (select * from visible order by starts_at desc,id limit 200)
   select jsonb_build_object(${envelope},'competitions',
   coalesce((select jsonb_agg(${projection} order by c.starts_at desc,c.id) from selected c),'[]'),
   'history_truncated',(select count(*)>200 from visible)) as value`,[seriesId]),
  detail: id => {
   if(!uuid.test(id))fail(404,'competition_not_found');
   return read(`with visible as (${cycles} and c.id=$2)
    select jsonb_build_object(${envelope},'competition',(select ${projection} from visible c),
    'reward_catalog','[]'::jsonb) as value`,[seriesId,id]);
  },
  leaderboard: (id,mode) => {
   if(!uuid.test(id)||!['sender','receiver'].includes(mode))fail(404,'competition_not_found');
   // auth.uid() is set only by the verified session bridge. Never accept a viewer parameter.
   return read(`with visible as (${cycles} and c.id=$2 and c.state<>'cancelled'
    and c.cancellation_reason is null), source as materialized
    (select c.*,famo_competitions.accepted_leaderboard(c.id,$3,auth.uid()) board from visible c)
    select (select jsonb_build_object(${envelope},'competition',${projection},
     'contract_version',c.contract_version,'state',c.state,'mode',$3::text,
     'final',c.board->'final','closed_at',c.board->'closed_at','rewards_granted',${rewardComplete},'rewards_completed_at',${completedAt},
     'leaderboard_display_limit',c.leaderboard_display_limit,'winner_tiers',c.tiers,
     'rows',coalesce((select jsonb_agg(${rowDTO('r')} order by (r->>'rank')::bigint)
       from jsonb_array_elements(c.board->'rows') r),'[]'),
     'my_entry',case when c.board->'my_entry'='null'::jsonb then null else ${rowDTO("(c.board->'my_entry')")} end)
     from source c) as value`,[seriesId,id,mode]).then(value=>{
      if(!value)fail(404,'competition_not_found');return value;
     });
  },
 });
}
