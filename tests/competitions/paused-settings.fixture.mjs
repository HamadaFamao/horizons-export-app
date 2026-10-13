import fs from 'node:fs';import assert from 'node:assert/strict';
import {overlayTarget} from './target-structure.fixture.mjs';
export async function installPausedSettings(db,{giftDetails=false}={}){
 const overlay=await overlayTarget(db),c=await db.pool.connect();
 const snapshot="select n.nspname,p.oid::regprocedure::text signature,md5(pg_get_functiondef(p.oid)) body,pg_get_userbyid(p.proowner) owner,p.proacl::text[] acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','famo_private','staff_fairness_lab') order by 1,2";
 try{await c.query('begin;set local role postgres;set local search_path=public');const before=(await c.query(snapshot)).rows;
 await c.query(fs.readFileSync('supabase/migrations/20261013195134_competition_admin_rewards_paused.sql','utf8'));
 if(giftDetails)await c.query(fs.readFileSync('supabase/migrations/20261013220542_competition_admin_gift_prices.sql','utf8'));
 const after=(await c.query(snapshot)).rows.filter(x=>x.signature!=='competition_admin_settings(text,jsonb)');assert.deepEqual(after,before);
 await c.query('commit');return {overlay,preservedFunctions:before.length};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
