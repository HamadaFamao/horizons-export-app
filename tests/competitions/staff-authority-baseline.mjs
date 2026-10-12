// Restores accepted Security definitions in the owned loopback database only.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { loadGiftSecurityBaseline } from './gift-security-baseline.mjs';
import {staffSnapshotSQL} from '../../server/competitions/local-candidate/install-staff-authority.mjs';
export async function loadStaffBaseline(db) {
  await loadGiftSecurityBaseline(db);
  const saved = JSON.parse(fs.readFileSync('docs/competitions/evidence/production-readonly-2026-10-06.json','utf8'));
  // The Gift fixture omits the Staff setters. Restore exact archived definitions and ACLs,
  // not a substitute evaluator. The omitted v_staff_users ACL is NOT invented.
  const c = await db.pool.connect();
  try {
    await c.query('begin;set local role postgres');
    // Restore keys explicitly present in the archived Staff fixture; the Gift fixture omitted them.
    const staffFixture=fs.readFileSync('tests/security-phase1/fixture.sql','utf8');
    assert.ok(staffFixture.includes('staff_user_permissions(user_id uuid primary key'));
    assert.ok(staffFixture.includes('admin_role_permissions(role text primary key'));
    await c.query('alter table public.staff_user_permissions add primary key(user_id)');
    await c.query('alter table public.admin_role_permissions add primary key(role)');
    for (const f of saved.functions.filter(f=>f.proname==='admin_update_staff_permissions')) {
      await c.query(f.definition);
      const count = (f.args.match(/boolean/g)||[]).length;
      const sig = 'public.admin_update_staff_permissions(uuid'+',boolean'.repeat(count)+')';
      const archived = saved.capture.find(x=>x.kind==='function_hashes').data.find(x=>x.signature===sig.slice(7));
      assert.equal(archived.owner,'postgres');
      assert.equal(archived.acl,'{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}');
      await c.query('grant execute on function '+sig+' to public,postgres,anon,authenticated,service_role');
    }
    await c.query('commit');
  } catch(e) { await c.query('rollback');throw e; } finally {c.release();}
  const before = (await db.pool.query(staffSnapshotSQL)).rows[0].value;
  for (const prior of saved.functions.filter(f=>f.proname==='admin_update_staff_permissions'))
    assert.ok(before.functions.some(f=>f.definition===prior.definition),'Staff setter differs from the archived October 6 definition');
  return before;
}
