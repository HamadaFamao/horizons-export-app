// LOCAL private integration candidate; no application import, HTTP route or Auth capability.
import assert from 'node:assert/strict';
export function createLocalAcceptedCompetitionAdapter(db,{seriesId,lockTimeoutMs=100}={}){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 assert.match(seriesId,/^[0-9a-f-]{36}$/i);
 assert.ok(Number.isSafeInteger(lockTimeoutMs)&&lockTimeoutMs>=1&&lockTimeoutMs<=5000);
 async function scope(c,id){
  const r=await c.query('select 1 from famo_competitions.cycles where id=$1 and series_id=$2',[id,seriesId]);
  if(r.rowCount!==1)throw Error('competition_not_found');
 }
 return Object.freeze({
  async readLeaderboard({competitionId,mode,viewerId=null}){
   const c=await db.pool.connect();
   try{
    await c.query('begin isolation level repeatable read read only');await scope(c,competitionId);
    const r=await c.query('select famo_competitions.accepted_leaderboard($1,$2,$3)::text as raw_json',[competitionId,mode,viewerId]);
    await c.query('commit');return r.rows[0].raw_json; // No JS bigint or timestamp rounding.
   }catch(e){await c.query('rollback');throw e;}finally{c.release();}
  },
  async freeze(competitionId){
   const c=await db.pool.connect();
   try{
    await c.query('begin isolation level read committed');
    await c.query("select set_config('lock_timeout',$1,true)",[lockTimeoutMs+'ms']);
    await scope(c,competitionId);
    const r=await c.query('select famo_competitions.freeze_accepted($1) as value',[competitionId]);
    await c.query('commit');return {...r.rows[0].value,rewards_granted:false,retry_required:false};
   }catch(e){
    await c.query('rollback');
    if(e.code==='55P03')return {final:false,rewards_granted:false,retry_required:true,reason:'acceptance_in_progress'};
    throw e;
   }finally{c.release();}
  }
 });
}
