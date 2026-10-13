import fs from 'node:fs';import assert from 'node:assert/strict';
import {sha256} from '../../competitions/release-candidate/package.mjs';
import {fingerprint} from '../../competitions/release-candidate/catalog.mjs';
export async function installMemberConnections(db){
 assert.equal(db.pool.options.host,'127.0.0.1');assert.equal(db.pool.options.user,'competition_test');
 const m=JSON.parse(fs.readFileSync(new URL('./member-connections-manifest.json',import.meta.url)));assert.equal(m.localOnly,true);assert.match(m.file,/^\d{14}_[a-z_]+\.sql$/);
 const bytes=fs.readFileSync(new URL(m.file,import.meta.url));assert.equal(sha256(bytes),m.sha256,'member_connection_source_drift');
 const c=await db.pool.connect();try{await c.query("begin;set local role postgres;set local search_path=public;set local lock_timeout='3s'");const before=await fingerprint(c);
 if(before===m.after){await c.query('rollback');return {alreadyInstalled:true};}assert.equal(before,m.before,'member_connection_predecessor_drift');await c.query(bytes.toString());assert.equal(await fingerprint(c),m.after,'member_connection_postcondition_drift');await c.query('commit');return {localOnly:true,alreadyInstalled:false,after:m.after};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
