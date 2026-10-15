import fs from 'node:fs';import assert from 'node:assert/strict';import {localPostgres} from './local-postgres.mjs';
const db=await localPostgres(process.cwd());try{
 await db.pool.query("create schema famo_private;create schema famo_competition_admin;create role anon;create role authenticated;create role service_role;create role famo_competition_admin_login;create table public.gift_catalog(id bigint primary key)");
 const foundation=fs.readFileSync('supabase/migrations/20260929181707_virtual_goods_catalog_foundation.sql','utf8');
 await db.pool.query(foundation.slice(0,foundation.indexOf('create function public.virtual_catalog_read()'))+'commit;');
 await db.pool.query("alter table famo_private.virtual_items drop constraint virtual_items_family_check;alter table famo_private.virtual_items add constraint virtual_items_family_check check(family in('gift','vehicle','accessory','entrance','profile-frame','badge','title','chat-bubble','name-effect','room-effect','live-effect','collectible','trophy'))");
 const sql=fs.readFileSync('supabase/migrations/20261015003309_competition_store_catalog.sql','utf8');
 for(let i=0;i<2;i++)await db.pool.query('begin;'+sql+'commit;');
 const catalog=(await db.pool.query('select famo_competition_admin.reward_catalog() c')).rows[0].c;
 assert.equal(catalog.length,16);assert.equal(catalog.filter(x=>x.kind==='vehicle').length,3);assert.equal(catalog.filter(x=>x.kind==='title_badge').length,3);
 for(const item of catalog){assert.equal(item.grant_available,false);assert.match(item.image_url,/^\/accessories\/.+\.png$/);await db.pool.query('select famo_competition_admin.validate_catalog($1::jsonb)',[JSON.stringify([{kind:item.kind,item_id:item.id,revision:item.revision}])]);}
 const sample=catalog[0];for(const change of [{kind:'vehicle'===sample.kind?'accessory':'vehicle'},{revision:99},{item_id:'00000000-0000-4000-8000-000000000000'}])await assert.rejects(()=>db.pool.query('select famo_competition_admin.validate_catalog($1::jsonb)',[JSON.stringify([{kind:sample.kind,item_id:sample.id,revision:sample.revision,...change}])]),/competition_reward_catalog_reference_invalid/);
 for(const role of ['anon','authenticated','service_role','famo_competition_admin_login']){const r=(await db.pool.query("select has_function_privilege($1,'famo_competition_admin.reward_catalog()','execute') c,has_table_privilege($1,'famo_private.virtual_items','insert') w",[role])).rows[0];assert.deepEqual(r,{c:false,w:false});}
 await assert.rejects(()=>db.pool.query("update famo_private.virtual_item_revisions set display_name='changed' where item_id=$1",[sample.id]),/virtual_catalog_append_only/);
 await db.pool.query("update famo_private.virtual_items set status='retired' where id=$1",[sample.id]);await assert.rejects(()=>db.pool.query('begin;'+sql+'commit;'),/store_catalog_conflicting_identity/);await db.pool.query('rollback');
 console.log('PASS: 16 catalog items, image manifests, typed reward validation, replay, conflict, immutable revision, and four denied client roles.');
}finally{await db.stop();}
