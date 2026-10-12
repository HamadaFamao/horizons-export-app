// Local restoration only; accepts the owned loopback harness, never a remote URL.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadBroadcastBaseline} from './gift-broadcast-baseline.mjs';
export async function loadGiftSecurityBaseline(db) {
  assert.equal(db.pool.options.host,'127.0.0.1');
  assert.equal(db.pool.options.user,'competition_test');
  await db.pool.query('create role postgres superuser nologin');
  const c=await db.pool.connect();
  try {
    await c.query('set role postgres');
    for(const path of [
      'tests/security-phase3a-complete/fixture.json',
      'supabase/migrations/20260929235355_security_phase3a_complete_voice_room_admission.sql',
      'tests/security-phase3b/fixture-supplement.json',
      'supabase/migrations/20260930014212_security_phase3b_voice_data_authority.sql',
      'tests/security-phase4/fixture-supplement.json',
      'supabase/migrations/20260930061631_security_phase4_content_authority.sql'
    ]) {
      const raw=fs.readFileSync(path,'utf8');
      // JSON snapshots preserve historical body bytes. Migration scripts have LF bodies in their accepted snapshots.
      const sql=path.endsWith('.json')?JSON.parse(raw).sql:raw.replace(/\r\n/g,'\n');
      try {await c.query(sql);} catch(error) {
        await c.query('rollback');
        error.message=path+': '+error.message;
        if(path.includes('phase3b')) {
          const guard=JSON.parse(fs.readFileSync('tests/security-phase3b/base-predecessors.json','utf8'));
          const actual=(await c.query(guard.snapshotSQL)).rows[0].snapshot;
          const diffs=[];
          const compare=(a,b,p='')=>{
            if(JSON.stringify(a)===JSON.stringify(b))return;
            if(a&&b&&typeof a==='object'&&typeof b==='object')for(const k of new Set([...Object.keys(a),...Object.keys(b)]))compare(a[k],b[k],p+'.'+k);
            else {const x=String(a),y=String(b);let i=0;while(x[i]===y[i]&&i<x.length)i++;
              diffs.push({path:p,index:i,expected:x.slice(Math.max(0,i-50),i+100),actual:y.slice(Math.max(0,i-50),i+100)});}
          };compare(guard.snapshot,actual);
          console.log(JSON.stringify({baseline_diffs:diffs}));
        }
        throw error;
      }
    }
    await loadBroadcastBaseline(c);
    return (await c.query("select n.nspname as schema,p.proname as name,pg_get_function_identity_arguments(p.oid) as arguments,"+
      "pg_get_functiondef(p.oid) as definition,md5(pg_get_functiondef(p.oid)) as definition_md5,p.proacl::text as acl,"+
      "pg_get_userbyid(p.proowner) as owner from pg_proc p join pg_namespace n on n.oid=p.pronamespace "+
      "where n.nspname in ('public','famo_private') and p.prokind='f'")).rows;
  }finally{try{await c.query('rollback');await c.query('reset role');}finally{c.release();}}
}
