import assert from 'node:assert/strict';

export async function accountMigrationChecks(db, id) {
  const old=id(901), next=id(902), admin=id(1);
  await db.query(`insert into auth.users(id) values($1),($2)`,[old,next]);
  await db.query(`insert into profiles(id,name,avatar_url) values($1,'Old account','fixture'),($2,'New account','fixture')`,[old,next]);
  await db.query(`insert into wallets(user_id,coins,gems,level,xp) values($1,100,10,1,2),($2,200,20,1,2)
    on conflict(user_id) do update set coins=excluded.coins,gems=excluded.gems,level=1,xp=2`,[old,next]);
  const call=async()=> (await db.query(`select public.admin_migrate_account($1,$2,$3,null,null,null,null,null,null,null,null) result`,[old,next,admin])).rows[0].result;
  for(const role of ['anon','authenticated']) {
    await db.exec(`set role ${role}`);
    await assert.rejects(call,/permission denied/);
    await db.exec('reset role');
  }
  for(const user of [old,next]) {
    await db.query('update wallets set gems_on_hold=10 where user_id=$1',[user]);
    await db.exec('set role service_role');
    const blocked=await call();
    assert.equal(blocked.code,'account_migration_pending_finance');
    assert.ok(blocked.reasons.includes('held_funds'));
    await db.exec('reset role');
    assert.equal((await db.query('select coins from wallets where user_id=$1',[old])).rows[0].coins,100);
    await db.query('update wallets set gems_on_hold=0 where user_id=$1',[user]);
  }
  await db.query(`insert into gem_withdrawal_requests(id,user_id,gems_requested,status) values(99001,$1,10,'pending')`,[next]);
  assert.ok((await call()).reasons.includes('pending_withdrawal_or_agent_payment'));
  await db.exec("update gem_withdrawal_requests set status='rejected' where id=99001");
  await db.query(`insert into agency_withdrawal_cycles(id,agency_user_id,cycle_month,locked_gems,status,opened_by) values(99001,$1,current_date,10,'open',$2)`,[old,admin]);
  assert.ok((await call()).reasons.includes('unsettled_agency_cycle'));
  await db.exec("update agency_withdrawal_cycles set status='closed' where id=99001");
  await db.query(`insert into room_race_sessions(id,room_id,created_by,status,entry_cost,max_players) values($1,$2,$3,'waiting',100,2)`,[id(903),id(60),old]);
  assert.ok((await call()).reasons.includes('pending_race'));
  await db.query("update room_race_sessions set status='cancelled',cancelled_at=now() where id=$1",[id(903)]);
  // Existing approved Agent batches use finalized, not paid. They must not
  // permanently lock migration after their money has already been settled.
  const agent=(await db.query(`insert into recharge_agents(name,user_id,profile_id,is_active)
    select 'Migration fixture',id,profile_id,true from profiles where id=$1 returning id`,[next])).rows[0].id;
  await db.query(`insert into recharge_agent_payout_batches(recharge_agent_id,recharge_agent_user_id,status) values($1,$2,'finalized')`,[agent,next]);
  await db.exec('set role service_role');
  const merged=await call();
  assert.equal(merged.success,true,JSON.stringify(merged));
  assert.equal((await call()).success,false);
  await db.exec('reset role');
  assert.equal((await db.query('select coins from wallets where user_id=$1',[next])).rows[0].coins,300);
  assert.equal((await db.query('select count(*)::int n from wallets where user_id=$1',[old])).rows[0].n,0);
  assert.equal((await db.query("select count(*)::int n from admin_audit_log where old_user_id=$1 and result='success' and not dry_run",[old])).rows[0].n,1);
  console.log('PASS account migration: denied public callers; source/destination holds; pending withdrawal, Cycle and game; unchanged balances on block; release and once-only merge');
}
