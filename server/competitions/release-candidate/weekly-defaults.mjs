import fs from 'node:fs';import assert from 'node:assert/strict';import {sha256} from './package.mjs';import {fingerprint} from './catalog.mjs';
export async function installWeeklyDefaults(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const m=JSON.parse(fs.readFileSync(new URL('./weekly-defaults-manifest.json',import.meta.url))),sql=fs.readFileSync(new URL('./'+m.file,import.meta.url),'utf8');assert.equal(sha256(sql),m.sha256);const c=await db.pool.connect();
 try{await c.query('begin;set local role postgres;set local search_path=public');const before=await fingerprint(c);if(before===m.after){await c.query('rollback');return {alreadyInstalled:true};}assert.equal(before,m.before,'weekly_defaults_predecessor_drift');await c.query(sql);assert.equal(await fingerprint(c),m.after);await c.query('commit');return m;}catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
