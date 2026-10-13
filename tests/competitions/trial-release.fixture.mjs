import fs from 'node:fs';import assert from 'node:assert/strict';
import {installPausedSettings} from './paused-settings.fixture.mjs';
export async function installTrial(db){
 await installPausedSettings(db,{giftDetails:true});
 const c=await db.pool.connect();try{
 await c.query('begin;set local role postgres');
 const snapshot="select n.nspname schema,p.proname name,p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) definition,proacl::text acl,pg_get_userbyid(proowner) owner from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','famo_private','staff_fairness_lab') order by 1,3";
 const before=(await c.query(snapshot)).rows;
 await c.query(fs.readFileSync('server/competitions/trial-release/candidate.sql','utf8'));
 const after=(await c.query(snapshot)).rows;
 const allowed=JSON.parse(fs.readFileSync('server/competitions/trial-release/gift-predecessors.json'));
 for(const f of before){const a=after.find(a=>a.signature===f.signature);assert.ok(a);assert.equal(a.acl,f.acl);assert.equal(a.owner,f.owner);
 if(f.name!=='competition_admin_settings'&&!allowed.some(x=>x.schema===f.schema&&x.name===f.name))assert.equal(a.definition,f.definition,f.signature);}
 await c.query('select famo_competitions.require_staff_policy()');
 await c.query('commit');return {existingFunctionsChecked:before.length,existingACLsPreserved:true,staffWalletVIPPreserved:true};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
