import assert from 'node:assert/strict';
import fs from 'node:fs';
const literal=v=>"'"+JSON.stringify(v).replaceAll("'","''")+"'::jsonb";
export async function virtualGoodsCases({sql,uid}){
 await sql(`alter table public.gift_catalog add code text,add category text default 'general',add is_lucky boolean default false,add is_profile_gift_enabled boolean default true,add animation_asset_type text,add animation_duration_ms int;
 create table public.user_bag_items(id bigint generated always as identity primary key,user_id uuid,gift_id bigint,quantity int,acquired_at timestamptz default now(),acquired_from text,unique(user_id,gift_id));
 alter table public.live_room_gift_events add quantity int;
 create table public.slot_spins(id bigint generated always as identity,user_id uuid,room_id uuid,bet_amount int,reel1 text,reel2 text,reel3 text,result_type text,coins_won int,gift_id bigint,created_at timestamptz default now());
 create or replace function public.room_voice_access(uuid) returns boolean language sql as $$select auth.uid() is not null$$;
 insert into public.gift_catalog(id,name_en,code,cost,gems_awarded,is_active,is_room_gift_enabled,bag_only) values
 (80,'Red Beast','car',1500,1500,true,true,true),(19,'','',0,0,false,false,false),
 (10,'Charm','slot_lucky_charm',0,1000,true,true,true),(11,'Crown','slot_magic_crown',0,5000,true,true,true),
 (12,'Heart','slot_diamond_heart',0,25000,true,true,true),(13,'Trophy','slot_legendary_trophy',0,100000,true,true,true);
 insert into public.user_bag_items(user_id,gift_id,quantity,acquired_from) values('${uid(1)}',80,2,'legacy'),('${uid(2)}',10,9,'slot');
 alter table public.user_bag_items enable row level security;
 revoke all on public.user_bag_items from public,anon,authenticated,service_role;`);
 const ingress=fs.readFileSync('supabase/migrations/20260915191550_phase_a_gift_ingress.sql','utf8');
 await sql(ingress.slice(ingress.indexOf('CREATE OR REPLACE FUNCTION public.use_bag_gift'),ingress.indexOf('CREATE OR REPLACE FUNCTION public.send_gift(p_sender uuid')));
 await sql('revoke all on function public.use_bag_gift(uuid,bigint,uuid,uuid) from public,anon,authenticated,service_role');
 const slots=fs.readFileSync('supabase/migrations/20260915193930_phase_a_slots_crack_authority.sql','utf8');
 await sql(slots.slice(slots.indexOf('CREATE OR REPLACE FUNCTION public.play_slot_spin'),slots.indexOf('CREATE OR REPLACE FUNCTION',slots.indexOf('CREATE OR REPLACE FUNCTION')+1)));
 const fp="select md5(string_agg(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,''),'' order by p.oid)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','famo_private') and p.prokind='f' and p.proname not like 'virtual_%'";
 const acl="select md5(string_agg(c.oid::text||c.relrowsecurity::text||c.relforcerowsecurity::text||coalesce(c.relacl::text,''),'' order by c.oid)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in('public','famo_private') and c.relkind='r' and c.relname not like 'virtual_%'";
 const state=()=>sql("select jsonb_build_object('gifts',(select jsonb_agg(to_jsonb(g) order by id) from gift_catalog g),'bag',(select jsonb_agg(to_jsonb(b) order by id) from user_bag_items b),'wallet',(select jsonb_agg(to_jsonb(w) order by user_id) from wallets w),'profiles',(select jsonb_agg(to_jsonb(p) order by id) from profiles p))");
 const before=[await sql(fp),await sql(acl),await state()];
 await sql(fs.readFileSync('supabase/migrations/20260929181707_virtual_goods_catalog_foundation.sql','utf8'));
 assert.deepEqual([await sql(fp),await sql(acl),await state()],before);
 console.log('PASS existing function bodies/ACLs, RLS/grants, Gift economics, VIP profiles, Bag and Wallet untouched');
 const read=async(actor,name)=>JSON.parse(await sql(`set request.jwt.claim.sub='${uid(actor)}';set role authenticated;select public.${name}();`));
 const a=await read(1,'virtual_catalog_read'),id=a.find(x=>x.giftId===80).id;
 assert.equal(a.find(x=>x.giftId===80).availability.bagOnly,true);
 assert.equal(a.find(x=>x.giftId===80).purchaseAuthorized,false);
 assert.equal(a.find(x=>x.giftId===80).assetReadiness,'unreviewed');
 assert(!a.some(x=>x.giftId===19));
 assert.equal(await sql('select count(*) from famo_private.virtual_items'),await sql('select count(*) from gift_catalog'));
 await assert.rejects(sql("insert into famo_private.virtual_items(code,family,gift_id) values('duplicate','gift',80)"),/unique/);
 await assert.rejects(sql(`update famo_private.virtual_items set code='renamed' where id='${id}'`),/identity_immutable/);
 await assert.rejects(sql("insert into famo_private.virtual_items(code,family,gift_id) values('frame-wrong','profile-frame',80)"),/check constraint/);
 await sql("update gift_catalog set name_en='Changed label',bag_only=false where id=80");
 const renamed=(await read(1,'virtual_catalog_read')).find(x=>x.giftId===80);
 assert.equal(renamed.id,id);assert.equal(renamed.availability.bagOnly,false);
 await sql("update gift_catalog set name_en='Red Beast',bag_only=true where id=80");
 console.log('PASS one-to-one mapping, immutable identity, live Gift availability, inactive exclusion');
 const image={id:'fallback',role:'fallback',variant:'universal',uri:'https://cdn.example.com/items/v1/fallback.png',mime:'image/png',width:512,height:512,sha256:'a'.repeat(64),alpha:true,audio:false};
 const video={...image,id:'animation',role:'animation',uri:'https://cdn.example.com/items/v1/animation.webm',mime:'video/webm',durationMs:3000,fallback:'fallback',reducedMotion:'fallback',anchor:'recipient',safeBounds:{x:0.1,y:0.1,width:0.8,height:0.8}};
 const manifest={schemaVersion:1,assets:[image,video]};
 assert.equal(await sql(`select famo_private.virtual_asset_manifest_valid(${literal(manifest)})`),'t');
 const invalid=[null,{}, {schemaVersion:1,assets:'bad'}, ...[
 {uri:'javascript:alert(1)'},{uri:'//evil.com/a'},{uri:'/../a.png'},{uri:'https://cdn.example.com/a?token=secret'},
 {mime:'text/html'},{width:0},{width:1.5},{height:null},{sha256:'bad'}, {audio:'false'},{html:'<script/>'},
 {safeBounds:{x:.9,y:0,width:.5,height:1}},{fallback:'missing'}, {reducedMotion:'animation'}, {durationMs:31000}
 ].map(change=>({schemaVersion:1,assets:[image,{...video,...change}]})),{schemaVersion:1,assets:[video]}, {schemaVersion:1,assets:[image,image]}];
 for(const m of invalid)assert.equal(await sql(`select famo_private.virtual_asset_manifest_valid(${literal(m)})`),'f');
 await sql(`insert into famo_private.virtual_item_revisions(item_id,revision,display_name,availability,presentation,interaction,asset_manifest) values('${id}',1,'Red Beast',array['reward-only'],'animated','single',${literal(manifest)})`);
 await assert.rejects(sql(`update famo_private.virtual_item_revisions set display_name='overwrite' where item_id='${id}'`),/append_only/);
 await assert.rejects(sql(`delete from famo_private.virtual_item_revisions where item_id='${id}'`),/append_only/);
 await assert.rejects(sql(`insert into famo_private.virtual_item_revisions(item_id,revision,display_name,asset_manifest) values('${id}',2,'bad',${literal(invalid[0])})`),/check constraint|not-null/);
 await sql(`insert into famo_private.virtual_item_revisions(item_id,revision,display_name) values('${id}',2,'Next revision')`);
 await assert.rejects(sql(`insert into famo_private.virtual_item_revisions(item_id,revision,display_name) values('${id}',4,'Skip')`),/revision_sequence/);
 assert.equal((await read(1,'virtual_catalog_read')).find(x=>x.giftId===80).revision,2);
 await sql("insert into famo_private.virtual_items(code,family,status) values('reward-frame','profile-frame','active');insert into famo_private.virtual_item_revisions(item_id,revision,display_name,availability) select id,1,'Frame',array['competition-only','never-purchasable'] from famo_private.virtual_items where code='reward-frame'");
 const frame=(await read(1,'virtual_catalog_read')).find(x=>x.code==='reward-frame');assert.equal(frame.family,'profile-frame');assert.equal(frame.purchaseAuthorized,false);
 console.log(`PASS manifest ${invalid.length} rejection cases, immutable revisions, family/availability separation`);
 await sql(`update gift_catalog set is_exclusive=true,exclusive_user_id='${uid(2)}' where id=80`);
 assert(!(await read(1,'virtual_catalog_read')).some(x=>x.giftId===80));
 assert((await read(2,'virtual_catalog_read')).some(x=>x.giftId===80));
 await sql('update gift_catalog set is_exclusive=false,exclusive_user_id=null where id=80');
 await assert.rejects(sql(`begin;update gift_catalog set is_vip_only=true where id=1;set request.jwt.claim.sub='${uid(1)}';select famo_private.assert_gift_ingress('${uid(1)}','${uid(2)}',1,null,true);commit;`),/gift_requires_vip/);
 assert.equal(await sql(`select is_vip from profiles where id='${uid(1)}'`),'f');
 console.log('PASS exclusive catalog visibility and existing VIP ingress denial remain independent of virtual catalog');
 const bag=await read(1,'virtual_bag_read');assert.equal(bag.length,1);assert.equal(bag[0].quantity,2);assert.equal(bag[0].itemId,id);assert.equal(bag[0].acquiredFrom,'legacy');
 assert.equal((await read(2,'virtual_bag_read'))[0].quantity,9);
 await sql(`update famo_private.virtual_items set status='retired' where id='${id}'`);
 assert(!(await read(1,'virtual_catalog_read')).some(x=>x.id===id));assert.equal((await read(1,'virtual_bag_read'))[0].itemStatus,'retired');
 await assert.rejects(sql(`update famo_private.virtual_items set status='active' where id='${id}'`),/retired/);
 await sql(`insert into gift_catalog(id,name_en,cost,gems_awarded,is_active) values(999,'Unmapped',1,1,false);insert into user_bag_items(user_id,gift_id,quantity) values('${uid(1)}',999,1)`);
 assert.equal((await read(1,'virtual_bag_read')).find(x=>x.giftId===999).itemId,null);
 for(const role of ['anon','authenticated','service_role'])for(const table of ['virtual_items','virtual_item_revisions']){
  assert.equal(await sql(`select has_table_privilege('${role}','famo_private.${table}','INSERT,UPDATE,DELETE,TRUNCATE,SELECT')`),'f');
  await assert.rejects(sql(`set role ${role};insert into famo_private.${table} default values`),/permission denied/);
 }
 await assert.rejects(sql('set role anon;select public.virtual_bag_read()'),/permission denied/);
 await assert.rejects(sql("set request.jwt.claim.sub='';set role authenticated;select public.virtual_bag_read()"),/not_authorized/);
 assert.equal(await sql("select count(*) from pg_class where relname in('virtual_items','virtual_item_revisions') and relrowsecurity"),'2');
 console.log('PASS own-only Bag, retired/unmapped preservation, client denial and RLS');
 // Existing Slots implementation uses seeded randomness in a rolled-back local transaction.
 await sql(`begin;set request.jwt.claim.sub='${uid(1)}';update wallets set coins=10000000 where user_id='${uid(1)}';select setseed(0.1234);do $$begin for i in 1..100 loop perform public.play_slot_spin('${uid(1)}','${uid(77)}',5000);end loop;end$$;do $$begin if not exists(select 1 from user_bag_items where user_id='${uid(1)}' and acquired_from='slot') then raise exception 'expected_slot_award';end if;end$$;rollback;`);
 await sql(`begin;set request.jwt.claim.sub='${uid(1)}';select public.use_bag_gift('${uid(1)}',80,'${uid(2)}','${uid(77)}');do $$begin if (select quantity from user_bag_items where user_id='${uid(1)}' and gift_id=80)<>1 then raise exception 'bag_consumption_regression';end if;end$$;rollback;`);
 const roomReceipt=JSON.parse(await sql(`begin;set request.jwt.claim.sub='${uid(1)}';select famo_private.settle_stage_gift('${uid(77)}','${uid(2)}',1,null);rollback;`));
 assert.equal(roomReceipt.success,true);assert.equal(roomReceipt.coins_spent,10);assert.equal(roomReceipt.gems_awarded,5);
 assert.equal(await sql(fp),before[0]);assert.equal(await sql(acl),before[1]);
 console.log('PASS actual Slots grants, Bag consumption, Room settlement, unchanged financial/security definitions; existing financial suite follows');
}
