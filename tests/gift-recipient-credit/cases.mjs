import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
export async function creditCases({sql,run,uid,bids}) {
 let count=0,seq=90000;const passed=name=>{count++;console.log('PASS '+count+' '+name);};
 const migration=fs.readFileSync('supabase/migrations/20260929212841_gift_chat_bag_recipient_gems.sql','utf8');
 await sql(fs.readFileSync('supabase/migrations/20260928160000_broadcast_friends_beta.sql','utf8'));
 await sql("create or replace function famo_private.quality_complete(u uuid) returns boolean language sql stable security definer set search_path='' as $quality$select exists(select 1 from public.profiles p where p.id=u and nullif(btrim(p.name),'') is not null and nullif(btrim(p.avatar_url),'') is not null);$quality$");
 await sql(fs.readFileSync('supabase/migrations/20260929075814_broadcast_classic_public_release.sql','utf8'));
 // Synthetic schema additions for existing Chat/Bag/Profile/Post paths, never production rows.
 await sql(`alter table wallets alter coins set not null,alter gems set not null;
 alter table gift_catalog add name_ar text,add code text,add chat_unlock_hours integer default 0,add reward_level integer;
 alter table sent_gifts add cost integer,add exp_added integer,alter created_at set default now();
 alter table live_room_gift_events add quantity integer default 1;
 create table user_bag_items(user_id uuid,gift_id bigint,quantity integer not null check(quantity>=0),primary key(user_id,gift_id));
 create table posts(id bigint primary key,user_id uuid,is_active boolean);
 create table post_gifts(id bigint generated always as identity,post_id bigint,sender_id uuid,gift_id bigint,gems_awarded integer,coins_spent integer);
 create table gifts(id bigint generated always as identity,sender_id uuid,receiver_id uuid,gift_type text,coins_spent integer);
 create table threads(id uuid primary key,user_a uuid,user_b uuid,created_at timestamptz,open_until timestamptz);
 create table messages(id bigint generated always as identity,thread_id uuid,sender_id uuid,body text,created_at timestamptz,seen_at timestamptz);
 alter table notifications drop constraint notifications_type_check;
 -- Only the Voice Room access dependency is modeled here, with explicit synthetic membership/ban checks.
 create table test_room_access(room_id uuid,user_id uuid,allowed boolean,primary key(room_id,user_id));
 create or replace function public.room_voice_access(r uuid) returns boolean language sql security definer as $$select coalesce((select allowed from public.test_room_access where room_id=r and user_id=auth.uid()),false)$$;
 insert into test_room_access values('${uid(500)}','${uid(1)}',true),('${uid(500)}','${uid(2)}',true);
 insert into user_bag_items values('${uid(1)}',1,20);
 insert into posts values(1,'${uid(2)}',true);
 update gift_catalog set code='synthetic',chat_unlock_hours=2;
 update wallets set xp=4995,coins=100000,gems=100;
 `);
 const definitions=JSON.parse(fs.readFileSync('tests/gift-recipient-credit/predecessors.json','utf8'));
 for(const f of definitions){assert.equal(crypto.createHash('sha256').update(f.definition).digest('hex'),f.sha256);await sql(f.definition+';');}
 await sql(`create trigger trg_create_gift_message_from_sent_gift after insert on sent_gifts for each row execute function public.create_gift_message_from_sent_gift();
 do $$declare r record;begin for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('send_gift_secure','use_bag_gift','send_profile_gift','send_post_gift','send_gift','frontend_send_live_room_gift','send_live_room_gift','ensure_wallet') loop execute format('revoke all on function %s from public,anon,authenticated',r.signature);execute format('grant execute on function %s to service_role',r.signature);end loop;end$$;
 revoke all on schema famo_private from public,anon,authenticated;
 revoke all on wallets,user_bag_items,sent_gifts,live_room_gift_events,post_gifts from public,anon,authenticated;
 alter table wallets enable row level security;alter table user_bag_items enable row level security;alter table sent_gifts enable row level security;alter table famo_private.gift_requests enable row level security;
 grant usage on schema public,auth to authenticated,anon;
 revoke all on function public.send_gift_request(uuid,text,jsonb) from public,anon;grant execute on function public.send_gift_request(uuid,text,jsonb) to authenticated;
 `);
 const req=()=>uid(seq++),payload=(op,extra={})=>({p_gift_id:1,...(op==='chat'?{p_recipient_id:uid(2)}:op==='post'?{p_post_id:1}:{p_receiver_id:uid(2)}),...(['bag','room'].includes(op)?{p_room_id:uid(500)}:{}),...extra});
 const query=(op,p=payload(op),id=req(),actor=1)=>`set request.jwt.claim.sub='${uid(actor)}';set role authenticated;select public.send_gift_request('${id}','${op}','${JSON.stringify(p).replaceAll("'","''")}');`;
 const send=(...a)=>sql(query(...a)).then(JSON.parse);
 const snapshot=()=>sql(`select jsonb_build_object('wallets',(select jsonb_agg(to_jsonb(w) order by user_id) from wallets w),'bag',(select jsonb_agg(to_jsonb(b) order by user_id,gift_id) from user_bag_items b),'sent',(select count(*) from sent_gifts),'messages',(select count(*) from messages),'threads',(select jsonb_agg(to_jsonb(t) order by id) from threads t),'room',(select count(*) from live_room_gift_events),'receipts',(select count(*) from famo_private.gift_requests),'commissions',(select jsonb_agg(to_jsonb(c) order by sent_gift_id) from famo_private.agency_gift_commissions c),'cycles',(select jsonb_agg(to_jsonb(c) order by id) from agency_withdrawal_cycles c),'post',(select count(*) from post_gifts),'broadcast',(select count(*) from famo_private.broadcast_gift_events))`);
 const values=async()=>JSON.parse(await sql(`select jsonb_build_object('coins',(select coins from wallets where user_id='${uid(1)}'),'gems',(select gems from wallets where user_id='${uid(2)}'),'xp',(select xp from wallets where user_id='${uid(1)}'),'level',(select level from wallets where user_id='${uid(1)}'),'bag',(select quantity from user_bag_items where user_id='${uid(1)}' and gift_id=1),'sent',(select count(*) from sent_gifts),'message',(select count(*) from messages),'room',(select count(*) from live_room_gift_events),'commission',(select count(*) from famo_private.agency_gift_commissions))`));
 // Reproduce both accepted gaps first, then retain an old receipt to prove no retroactive credit.
 const oldChat=req(),oldBag=req();let a=await values();await send('chat',payload('chat'),oldChat);let b=await values();assert.equal(b.gems,a.gems);assert.equal(b.coins,a.coins-10);
 await send('bag',payload('bag'),oldBag);assert.equal((await values()).gems,a.gems);passed('both uncorrected predecessor gaps reproduced with synthetic actors');
 const functionState=()=>sql(`select jsonb_agg(jsonb_build_object('signature',p.oid::regprocedure::text,'definition',replace(pg_get_functiondef(p.oid),E'\\r\\n',E'\\n'),'acl',p.proacl,'owner',p.proowner) order by p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','famo_private') and p.prokind='f' and p.proname not in ('send_gift_secure','use_bag_gift')`);
 const securityState=()=>sql(`select jsonb_build_object('tables',(select jsonb_agg(jsonb_build_array(c.oid,c.relacl,c.relrowsecurity,c.relforcerowsecurity) order by c.oid) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in('public','famo_private') and c.relkind='r'),'policies',(select jsonb_agg(to_jsonb(p) order by p.oid) from pg_policy p),'functions',(select jsonb_agg(jsonb_build_array(p.oid,p.proacl,p.proowner,p.prosecdef,p.proconfig) order by p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','famo_private')),'triggers',(select jsonb_agg(pg_get_triggerdef(t.oid) order by t.oid) from pg_trigger t where not t.tgisinternal))`);
 const beforeFunctions=await functionState(),beforeSecurity=await securityState();
 await assert.rejects(()=>sql(migration.replace(/'[a-f0-9]{64}'/,"'"+'0'.repeat(64)+"'")),/predecessor_mismatch/);assert.equal(await functionState(),beforeFunctions);passed('wrong predecessor fails closed');
 await sql(migration);assert.equal(await functionState(),beforeFunctions);assert.equal(await securityState(),beforeSecurity);passed('only two definitions changed; every other function/ACL/owner/RLS/policy/trigger unchanged');
 await assert.rejects(()=>sql(migration),/predecessor_mismatch/);passed('migration cannot blindly reapply');
 let snap=await snapshot();assert.equal((await send('chat',payload('chat'),oldChat)).replayed,true);assert.equal((await send('bag',payload('bag'),oldBag)).replayed,true);assert.equal(await snapshot(),snap);passed('pre-correction receipts replay without retroactive compensation');
 const chatId=req();a=await values();await send('chat',payload('chat'),chatId);b=await values();assert.equal(b.coins,a.coins-10);assert.equal(b.gems,a.gems+5);assert.equal(b.xp,a.xp+10);assert.equal(b.level,2);assert.equal(b.sent,a.sent+1);assert.equal(b.message,a.message+1);assert.equal(b.commission,a.commission+1);assert.equal(await sql('select gems from famo_private.agency_gift_commissions order by sent_gift_id desc limit 1'),'1');passed('Chat cost/XP/level/message/history/20% commission and recipient +5 exactly once');
 snap=await snapshot();assert.equal((await send('chat',payload('chat'),chatId)).replayed,true);assert.equal(await snapshot(),snap);passed('Chat durable replay has no second economic/message/commission effect');
 const bagId=req();a=await values();await send('bag',payload('bag'),bagId);b=await values();assert.equal(b.coins,a.coins);assert.equal(b.gems,a.gems+5);assert.equal(b.bag,a.bag-1);assert.equal(b.room,a.room+1);assert.equal(b.sent,a.sent);assert.equal(b.commission,a.commission);passed('Bag consumes one, no Coins, normal Gems, one Room event; no new sent/commission policy');
 snap=await snapshot();assert.equal((await send('bag',payload('bag'),bagId)).replayed,true);assert.equal(await snapshot(),snap);passed('Bag durable replay does not consume or credit twice');
 await sql("create function public.test_failure() returns trigger language plpgsql as $$begin raise exception 'forced_downstream_failure';end$$;");
 for(const [op,table] of [['chat','messages'],['bag','live_room_gift_events']]){await sql(`create trigger test_failure after insert on ${table} for each row execute function public.test_failure()`);snap=await snapshot();await assert.rejects(()=>send(op),/forced_downstream_failure/);assert.equal(await snapshot(),snap);await sql(`drop trigger test_failure on ${table}`);passed(op+' downstream failure rolls back wallet/stock/history/messages/commission/receipt');}
 // Receipt failure occurs after every side effect, including agency commission.
 await sql('create trigger test_failure after insert on famo_private.gift_requests for each row execute function public.test_failure()');
 for(const op of ['chat','bag']){snap=await snapshot();await assert.rejects(()=>send(op),/forced_downstream_failure/);assert.equal(await snapshot(),snap);passed(op+' final receipt failure rolls back all effects');}
 await sql('drop trigger test_failure on famo_private.gift_requests;drop function public.test_failure()');
 await sql('update user_bag_items set quantity=0');snap=await snapshot();await assert.rejects(()=>send('bag'),/out of stock/);assert.equal(await snapshot(),snap);passed('zero Bag stock fails without economic mutation');await sql('update user_bag_items set quantity=20');
 for(const op of ['chat','bag']){const id=req();a=await values();const results=await Promise.all([send(op,payload(op),id),send(op,payload(op),id)]);b=await values();assert.equal(results.filter(x=>x.replayed).length,1);assert.equal(b.gems,a.gems+5);assert.equal(b.coins,a.coins-(op==='chat'?10:0));assert.equal(b.bag,a.bag-(op==='bag'?1:0));passed(op+' concurrent same receipt settles once');}
 await sql('update user_bag_items set quantity=1');a=await values();const race=await Promise.allSettled([send('bag'),send('bag')]);assert.equal(race.filter(x=>x.status==='fulfilled').length,1);b=await values();assert.equal(b.gems,a.gems+5);assert.equal(b.bag,0);passed('distinct concurrent Bag requests cannot overspend final unit');await sql('update user_bag_items set quantity=20');
 // Paid working paths use their actual unchanged installed settlement functions.
 for(const op of ['room','profile','post','legacy_id']){const id=req(),p=payload(op);a=await values();await send(op,p,id);b=await values();assert.equal(b.coins,a.coins-10);assert.equal(b.gems,a.gems+5);snap=await snapshot();assert.equal((await send(op,p,id)).replayed,true);assert.equal(await snapshot(),snap);passed(op+' paid control +5 (not +10), replay unchanged');}
 await sql(`update famo_private.broadcast_config set classic_public_enabled=true,qa_creation_only=false,creation_enabled=true;update famo_private.broadcasts set observed_at=clock_timestamp();`);
 const call=(n,action,body)=>sql(`select public.broadcast_gateway('${uid(n)}','${action}','${JSON.stringify(body)}')`).then(JSON.parse);
 const context=(await call(7,'context_read',{})).context;await call(7,'enter',{broadcastId:bids[1],contextGeneration:context?.generation});await call(7,'join_audience',{broadcastId:bids[1]});
 const classicP={p_broadcast_id:bids[1],p_receiver_id:uid(2),p_gift_id:1,p_quantity:1},classicId=req();
 const classicBefore=Number(await sql(`select coins from wallets where user_id='${uid(7)}'`));a=await values();await send('broadcast',classicP,classicId,7);b=await values();assert.equal(b.gems,a.gems+5);assert.equal(Number(await sql(`select coins from wallets where user_id='${uid(7)}'`)),classicBefore-10);snap=await snapshot();assert.equal((await send('broadcast',classicP,classicId,7)).replayed,true);assert.equal(await snapshot(),snap);passed('Classic public full request control credits once and replay does not double');
 for(const op of ['chat','bag']){a=await values();await send(op,payload(op,{gems_awarded:999999,p_gems_awarded:999999,p_quantity:99,quantity:99}));b=await values();assert.equal(b.gems,a.gems+5);assert.equal(b.bag,a.bag-(op==='bag'?1:0));passed(op+' client Gems/quantity payload cannot override authoritative unit value');}
 const rejected=async(name,op,p,regex,actor=1)=>{snap=await snapshot();await assert.rejects(()=>send(op,p,req(),actor),regex);assert.equal(await snapshot(),snap);passed(name);};
 await rejected('forged Chat sender','chat',payload('chat',{p_sender_id:uid(3)}),/not_authorized/);
 await rejected('forged Bag owner','bag',payload('bag',{p_user_id:uid(3)}),/not_authorized/);
 await rejected('self recipient','chat',payload('chat',{p_recipient_id:uid(1)}),/invalid_gift_recipient/);
 await rejected('nonexistent recipient','bag',payload('bag',{p_receiver_id:uid(999)}),/gift_recipient_unavailable/);
 await rejected('missing catalog','chat',payload('chat',{p_gift_id:999}),/gift_not_available/);
 await rejected('stock cannot be borrowed from another actor','bag',payload('bag',{p_receiver_id:uid(2)}),/room_access_denied|out of stock/,3);
 for(const direction of [true,false]){await sql(`insert into blocks values('${uid(direction?1:2)}','${uid(direction?2:1)}')`);for(const op of ['chat','bag'])await rejected(op+' bidirectional block '+direction,op,payload(op),/gift_access_denied/);await sql('delete from blocks');}
 await sql('update test_room_access set allowed=false');await rejected('Bag room access denied','bag',payload('bag'),/room_access_denied/);await sql('update test_room_access set allowed=true');
 await sql('update gift_catalog set bag_only=true');await rejected('bag_only prevents paid Chat acquisition','chat',payload('chat'),/gift_requires_bag_item/);a=await values();await send('bag');b=await values();assert.equal(b.gems,a.gems+5);assert.equal(b.coins,a.coins);passed('bag_only earned unit retains normal catalog Gems');await sql('update gift_catalog set bag_only=false');
 await sql('update gift_catalog set is_active=false');await rejected('inactive paid catalog denied','chat',payload('chat'),/gift_not_available/);await sql('update gift_catalog set is_active=true,is_vip_only=true');await rejected('VIP ingress retained','chat',payload('chat'),/gift_requires_vip/);await sql('update gift_catalog set is_vip_only=false,is_exclusive=true');await rejected('exclusive ingress retained','chat',payload('chat'),/gift_not_available/);await sql('update gift_catalog set is_exclusive=false');
 await sql(`update wallets set coins=0 where user_id='${uid(1)}'`);await rejected('insufficient Coins leaves recipient unchanged','chat',payload('chat'),/Insufficient coins/);await sql(`update wallets set coins=100000 where user_id='${uid(1)}'`);
 for(const op of ['chat','bag']){const id=req();await send(op,payload(op),id);snap=await snapshot();await assert.rejects(()=>send(op,payload(op,{p_message:'changed'}),id),/gift_request_conflict/);assert.equal(await snapshot(),snap);passed(op+' changed-payload receipt conflict');}
 await sql(`update gift_catalog set gems_awarded=0`);for(const op of ['chat','bag']){a=await values();await send(op);b=await values();assert.equal(b.gems,a.gems);passed(op+' zero catalog Gems remains zero');}await sql('update gift_catalog set gems_awarded=5');
 for(const role of ['anon','authenticated']){for(const q of [`update public.wallets set gems=999999`,`insert into public.user_bag_items values('${uid(1)}',999,999)`,`select public.send_gift_secure(1,'${uid(2)}','${uid(1)}')`,`select public.use_bag_gift('${uid(1)}',1,'${uid(2)}','${uid(500)}')`])await assert.rejects(()=>sql(`set role ${role};${q}`),/permission denied/);passed(role+' cannot write wallets/stock or call restricted leaf functions');}
 await assert.rejects(()=>sql(`set role anon;select public.send_gift_request('${req()}','chat','{}')`),/permission denied/);passed('anonymous receipt ingress denied');
 assert.equal(await functionState(),beforeFunctions);assert.equal(await securityState(),beforeSecurity);passed('post-suite all unrelated functions/security/trigger state preserved');
 console.log('TOTAL '+count+' focused regression cases PASS');
}
