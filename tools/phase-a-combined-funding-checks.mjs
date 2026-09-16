import assert from 'node:assert/strict';

// Runs against the complete captured schema, real triggers and all Phase A migrations.
export async function combinedFundingChecks(db, id) {
  const actor = async n => db.query("select set_config('request.jwt.claim.sub',$1,false)", [id(n)]);
  await db.exec('reset role');
  await db.query('update wallets set coins=2000 where user_id=$1', [id(1)]);
  await actor(1); await db.exec('set role authenticated');
  const lockArgs = [id(60), id(9300)];
  assert.equal((await db.query("select set_room_lock_secure($1,true,24,'1234',$2) r", lockArgs)).rows[0].r.coins_spent, 500);
  assert.equal((await db.query("select set_room_lock_secure($1,true,24,'1234',$2) r", lockArgs)).rows[0].r.replayed, true);
  await db.query('select set_room_lock_secure($1,false,0,null,$2)', [id(60), id(9301)]);
  assert.equal((await db.query("select set_room_lock_secure($1,true,0,'5678',$2) r", [id(60), id(9302)])).rows[0].r.coins_spent, 0);
  await db.exec('reset role');
  assert.equal((await db.query('select coins from wallets where user_id=$1', [id(1)])).rows[0].coins, 1500);
  console.log('PASS full-schema Room Lock: paid plan, duplicate request, unlock and free valid-plan reuse with actual room triggers');
  await db.query('insert into live_room_mic_seats(room_id,seat_no,user_id) values($1,1,$2) on conflict(room_id,seat_no) do update set user_id=excluded.user_id', [id(60), id(3)]);
  await db.query('insert into live_room_mic_sessions(room_id,seat_no,user_id) values($1,1,$2)', [id(60), id(3)]);
  await db.query('insert into user_bag_items(user_id,gift_id,quantity) values($1,1,1)', [id(1)]);
  const gemsBefore = (await db.query('select gems from wallets where user_id=$1', [id(3)])).rows[0].gems;
  const commissionBefore = Number((await db.query('select sum(locked_gems) n from agency_withdrawal_cycles where agency_user_id=$1', [id(4)])).rows[0].n);
  const payload = JSON.stringify({ p_room_id:id(60), p_receiver_id:id(3), p_gift_id:1 });
  await actor(1); await db.exec('set role authenticated');
  for (const [operation, requestId] of [['room',9305],['bag',9306]]) {
    const args=[id(requestId),operation,payload];
    assert.equal((await db.query('select send_gift_request($1,$2,$3::jsonb) r',args)).rows[0].r.result.success,true);
    assert.equal((await db.query('select send_gift_request($1,$2,$3::jsonb) r',args)).rows[0].r.replayed,true);
  }
  await db.exec('reset role');
  assert.equal((await db.query('select gems from wallets where user_id=$1',[id(3)])).rows[0].gems,gemsBefore+40);
  assert.equal((await db.query('select coins from wallets where user_id=$1',[id(1)])).rows[0].coins,1400);
  assert.equal(Number((await db.query('select sum(locked_gems) n from agency_withdrawal_cycles where agency_user_id=$1',[id(4)])).rows[0].n),commissionBefore+8);
  const mic=(await db.query('select coins_earned,gems_earned,gifts_count from live_room_mic_sessions where room_id=$1 and user_id=$2',[id(60),id(3)])).rows[0];
  assert.deepEqual(mic,{coins_earned:100,gems_earned:80,gifts_count:2});
  assert.equal((await db.query('select quantity from user_bag_items where user_id=$1',[id(1)])).rows[0].quantity,0);
  console.log('PASS full-schema Room/Bag gifts: actual mic event trigger, paid recipient and Agency reward, existing Bag semantics and exactly-once replay');

  // Exercise the actual Admin UI RPC chain without enabling legacy referrals.
  // Production's legacy referral INSERT trigger references obsolete columns;
  // that pre-existing path is separately reported, never bypassed in this test.
  for (const n of [9303, 9304]) {
    await db.query('insert into auth.users(id,email) values($1,$2)', [id(n), `funding${n}@example.test`]);
    await db.query("insert into profiles(id,name,avatar_url,is_agent) values($1,$2,'https://example.test/person.webp',$3)", [id(n), `Funding ${n}`, n === 9303]);
    await db.query('insert into wallets(user_id,gems,gems_on_hold) values($1,1000,0) on conflict(user_id) do update set gems=1000,gems_on_hold=0', [id(n)]);
  }
  await actor(1); await db.exec('set role authenticated');
  const opened = (await db.query("select admin_open_withdrawal_cycle($1,$2,current_date,'Full schema fixture') r", [id(9303), id(1)])).rows[0].r;
  assert.equal(opened.success, true);
  const cycleId = opened.cycle_id;
  await db.exec('reset role');
  assert.equal(Number((await db.query('select locked_gems from agency_withdrawal_cycles where id=$1', [cycleId])).rows[0].locked_gems), 1000);
  const held = async () => Number((await db.query('select sum(gems_on_hold) n from wallets where user_id=any($1::uuid[])', [[id(9303), id(9304)]])).rows[0].n);
  assert.equal(await held(), 1000);
  for (let part = 0; part < 2; part++) {
    await actor(9303); await db.exec('set role authenticated');
    const request = (await db.query('select create_gem_withdrawal_request($1::jsonb,null) r', [JSON.stringify([{ gems: 500, payout_method: 'bank_transfer' }])])).rows[0].r;
    assert.equal(request.success, true, JSON.stringify(request));
    const competing = (await db.query('select create_gem_withdrawal_request($1::jsonb,null) r', [JSON.stringify([{ gems: 1, payout_method: 'bank_transfer' }])])).rows[0].r;
    assert.equal(competing.success, false);
    await actor(1);
    await db.query("select admin_update_gem_withdrawal_status($1,'approved','Fixture approval',10,1000)", [request.request_id]);
    await db.query("select admin_update_gem_withdrawal_status($1,'paid','Fixture confirmed payment',null,null)", [request.request_id]);
    assert.equal((await db.query("select admin_update_gem_withdrawal_status($1,'paid','Retry',null,null) r", [request.request_id])).rows[0].r.replayed, true);
    await assert.rejects(() => db.query("select admin_reset_gem_withdrawal_request($1,'Invalid refund')", [request.request_id]), /withdrawal_financially_final/);
    await db.exec('reset role');
    assert.equal(await held(), part === 0 ? 1000 : 0);
    const state = (await db.query('select status from agency_withdrawal_cycles where id=$1', [cycleId])).rows[0].status;
    assert.equal(state, part === 0 ? 'open' : 'closed');
  }
  assert.equal(Number((await db.query('select sum(gems) n from wallets where user_id=any($1::uuid[])', [[id(9303), id(9304)]])).rows[0].n), 1000);
  console.log('PASS full-schema Agency: Admin Cycle opening, owner wallet hold, unrelated wallet unchanged, two partial withdrawals, confirmed payment, final hold release and rejected double refund');
  await db.query("update profiles set referral_code='CURRENTREF' where id=$1",[id(4)]);
  await actor(2);await db.exec('set role authenticated');
  await assert.rejects(()=>db.query("select register_agency_referral($1,'CURRENTREF')",[id(3)]),/not_authorized/);
  assert.equal((await db.query("select register_agency_referral($1,'CURRENTREF') r",[id(2)])).rows[0].r.success,true);
  assert.equal((await db.query("select register_agency_referral($1,'CURRENTREF') r",[id(2)])).rows[0].r.success,true);
  await db.exec('reset role');
  const refs=(await db.query('select commission_rate,expires_at from agency_referrals where agent_user_id=$1 and referred_user_id=$2',[id(4),id(2)])).rows;
  assert.equal(refs.length,1);assert.equal(Number(refs[0].commission_rate),5);
  await db.exec('set role anon');
  await assert.rejects(()=>db.query("select register_agency_referral($1,'CURRENTREF')",[id(2)]),/permission denied/);
  await db.exec('reset role');
  console.log('PASS current Agency referral: authenticated self registration/retry, original rate, forged target and anonymous denial');
  const giftState=async()=>(await db.query('select (select count(*) from famo_private.gift_requests) receipts,(select sum(coins) from wallets) coins,(select sum(gems) from wallets) gems')).rows[0];
  const beforePause=await giftState();
  await db.exec('revoke execute on function public.send_gift_request(uuid,text,jsonb) from authenticated');
  await actor(1);await db.exec('set role authenticated');
  await assert.rejects(()=>db.query('select send_gift_request($1,$2,$3::jsonb)',[id(9305),'room',payload]),/permission denied/);
  await db.exec('reset role');assert.deepEqual(await giftState(),beforePause);
  await db.exec('grant execute on function public.send_gift_request(uuid,text,jsonb) to authenticated');
  await db.exec('set role authenticated');
  assert.equal((await db.query('select send_gift_request($1,$2,$3::jsonb) r',[id(9305),'room',payload])).rows[0].r.replayed,true);
  await assert.rejects(()=>db.query('update wallets set coins=9999 where user_id=$1',[id(1)]),/permission denied/);
  await db.exec('reset role');assert.deepEqual(await giftState(),beforePause);
  console.log('PASS secure recovery rehearsal: pause Gift ingress, preserve money/history, resume same secured endpoint and replay without reopening wallet writes');
}
