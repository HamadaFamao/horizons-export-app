import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  BLOCKED_AUTH_EMAIL_DOMAINS,
  validateAuthEmail,
  checkAuthEmailCooldown,
  recordAuthEmailSend,
} from "../../src/lib/authEmailGuard.js";

const root = path.resolve(import.meta.dirname, "../..");
const adminUsersSource = fs.readFileSync(
  path.join(root, "src/pages/admin/AdminUsers.jsx"),
  "utf8"
);
const authPageSource = fs.readFileSync(
  path.join(root, "src/pages/AuthPage.jsx"),
  "utf8"
);
const migrationSql = fs.readFileSync(
  path.join(
    root,
    "supabase/migrations/20261129050000_fix_auth_users_exposed_and_disk_io.sql"
  ),
  "utf8"
);

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log("PASS", name);
}

test("validateAuthEmail accepts valid emails and rejects malformed or test/reserved domains", () => {
  assert.deepEqual(validateAuthEmail("  User.Name@Gmail.com "), {
    valid: true,
    email: "user.name@gmail.com",
    reason: null,
  });

  for (const bad of ["", "notanemail", "a@b.c", "foo..bar@gmail.com", ".foo@gmail.com", "foo@.gmail.com"]) {
    const res = validateAuthEmail(bad);
    assert.equal(res.valid, false, `expected invalid format for ${bad}`);
  }

  for (const blocked of [
    "user@example.com",
    "qa@service.getfamo.com",
    "temp@competitions.invalid",
    "foo@demo.test",
    "foo@host.localhost",
    "throwaway@mailinator.com",
  ]) {
    const res = validateAuthEmail(blocked);
    assert.equal(res.valid, false, `expected blocked domain for ${blocked}`);
    assert.equal(res.reason, "blocked_domain");
  }

  assert.equal(validateAuthEmail("qa@example.com", { allowTestDomains: true }).valid, true);
  assert.ok(BLOCKED_AUTH_EMAIL_DOMAINS.has("example.com"));
});

test("checkAuthEmailCooldown + recordAuthEmailSend prevents rapid duplicate recovery/signup emails", () => {
  const t0 = 1_700_000_000_000;
  const email = "cooldown-check@gmail.com";
  assert.equal(checkAuthEmailCooldown("recovery", email, 60000, t0).allowed, true);

  recordAuthEmailSend("recovery", email, t0);
  const blocked = checkAuthEmailCooldown("recovery", email, 60000, t0 + 5000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSec, 55);

  assert.equal(checkAuthEmailCooldown("recovery", "other@gmail.com", 60000, t0 + 5000).allowed, true);
  assert.equal(checkAuthEmailCooldown("recovery", email, 60000, t0 + 61000).allowed, true);
});

test("AdminUsers.jsx uses admin_list_users_secure and admin_users_email_counts_secure with zero v_users_admin references", () => {
  assert.equal(adminUsersSource.includes("v_users_admin"), false);
  assert.match(adminUsersSource, /supabase\.rpc\(\s*['"]admin_users_email_counts_secure['"]/);
  assert.match(adminUsersSource, /supabase\.rpc\(\s*['"]admin_list_users_secure['"]/);
});

test("AuthPage.jsx wires validateAuthEmail and cooldown checks before signUp and resetPasswordForEmail", () => {
  assert.match(authPageSource, /validateAuthEmail/);
  assert.match(authPageSource, /checkAuthEmailCooldown\(['"]signup['"]/);
  assert.match(authPageSource, /checkAuthEmailCooldown\(['"]recovery['"]/);
  assert.match(authPageSource, /recordAuthEmailSend\(['"]signup['"]/);
  assert.match(authPageSource, /recordAuthEmailSend\(['"]recovery['"]/);
});

test("migration eliminates public.v_users_admin and short-circuits idle voice_worker_enqueue ticks before net._http_response", () => {
  assert.match(migrationSql, /CREATE OR REPLACE VIEW famo_private\.v_users_admin/i);
  assert.match(migrationSql, /DROP VIEW IF EXISTS public\.v_users_admin/i);
  assert.match(migrationSql, /PERFORM famo_private\.require_user_management_access\(\);/);
  assert.match(migrationSql, /REVOKE ALL ON FUNCTION public\.admin_list_users_secure\([^)]+\) FROM PUBLIC, anon;/i);
  assert.match(migrationSql, /IF NOT p_interactive[\s\S]*?last_healthy_at > clock_timestamp\(\) - interval '25 seconds'[\s\S]*?RETURN 'idle';/i);
});

console.log(`AUTH_AND_ADMIN_SECURITY_TESTS PASS (${passed})`);
