import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');

test('AI Support Center migration: English-only, 6 departments, AI-first gate, dedup common issues, staff perms & metrics', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20270101120000_ai_support_center_and_desk.sql'),
    'utf8'
  );
  assert.ok(!/[\u0600-\u06FF]/.test(sql), 'Migration must be English-only');
  for (const token of [
    'can_manage_support',
    'support-attachments',
    'support_common_issues',
    'support_conversations',
    'support_messages',
    'support_ticket_events',
    'support_common_issue_reports',
    'support_canned_replies',
    'UNIQUE (issue_id, user_id)',
    'ai_discussion_required',
    'support_start_or_get_conversation',
    'support_escalate_to_ticket',
    'support_log_common_issue',
    'support_rate_ticket',
    'admin_support_get_open_count',
    'admin_support_list_tickets',
    'admin_support_claim_ticket',
    'admin_support_reply_ticket',
    'admin_support_transfer_ticket',
    'admin_support_update_ticket_meta',
    'admin_support_list_common_issues',
    'admin_support_update_common_issue',
    'admin_support_staff_metrics',
    'account_kyc',
    'wallet_payouts',
    'agencies_partners',
    'live_rooms_studio',
    'store_ads_creators',
    'safety_reports_tech',
  ]) {
    assert.ok(sql.includes(token), `Migration missing ${token}`);
  }
});

test('support-ai-assistant Edge Function enforces JWT auth, 20/hr rate limit, Gemini+OpenAI fallback & common issues', () => {
  const fn = fs.readFileSync(
    path.join(ROOT, 'supabase/functions/support-ai-assistant/index.ts'),
    'utf8'
  );
  assert.match(fn, /MAX_AI_MESSAGES_PER_HOUR\s*=\s*20/);
  assert.match(fn, /userClient\.auth\.getUser\(jwt\)/);
  assert.match(fn, /gemini-2\.5-flash/);
  assert.match(fn, /gpt-4o-mini/);
  assert.match(fn, /log_common_issue/);
  assert.match(fn, /auto_open_ticket/);
  assert.match(fn, /support_log_common_issue/);
  assert.match(fn, /support_escalate_to_ticket/);
  assert.ok(!/deepar/i.test(fn.replace(/never mention third-party vendor names like DeepAR/i, '')), 'Edge Function should avoid promoting vendor name DeepAR');
});

test('Support departments include Posts in dept #4 and entry points wire Settings, Messages, Contact & Routes', () => {
  const depts = fs.readFileSync(path.join(ROOT, 'src/lib/supportDepartments.js'), 'utf8');
  assert.match(depts, /Posts, Live Broadcasts, Voice Rooms & Gifts/);
  assert.match(depts, /المنشورات والبث المباشر والغرف الصوتية والهدايا/);
  assert.match(depts, /BUILTIN_CANNED_REPLIES/);

  const settings = fs.readFileSync(path.join(ROOT, 'src/pages/SettingsPage.jsx'), 'utf8');
  assert.match(settings, /settings-open-support-center/);
  assert.match(settings, /to="\/support"/);

  const msgs = fs.readFileSync(path.join(ROOT, 'src/pages/MessagesPage.jsx'), 'utf8');
  assert.match(msgs, /messages-settings-open-support/);
  assert.match(msgs, /messages-header-support-btn/);
  assert.match(msgs, /navigate\('\/support'\)/);

  const contact = fs.readFileSync(path.join(ROOT, 'src/pages/ContactUs.jsx'), 'utf8');
  assert.match(contact, /contact-open-support-center/);

  const app = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.match(app, /path="\/support"/);
  assert.match(app, /path="support"/);
  assert.match(app, /permission="can_manage_support"/);

  const layout = fs.readFileSync(path.join(ROOT, 'src/components/WebsiteLayout.jsx'), 'utf8');
  assert.match(layout, /location\.pathname\.startsWith\('\/support'\)/);
});

test('SupportCenterPage & AdminSupportDesk satisfy UX, AI-first gate, transfers, common issues & staff analytics', () => {
  const userPage = fs.readFileSync(path.join(ROOT, 'src/pages/SupportCenterPage.jsx'), 'utf8');
  assert.match(userPage, /support-ai-first-gate/);
  assert.match(userPage, /canOpenHumanTicket/);
  assert.match(userPage, /support-common-issue-card/);
  assert.match(userPage, /support-csat-card/);
  assert.match(userPage, /useMobileKeyboardViewport/);

  const adminPage = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminSupportDesk.jsx'), 'utf8');
  assert.match(adminPage, /data-testid=\{`admin-support-tab-\$\{id\}`\}/);
  assert.match(adminPage, /id: 'tickets'/);
  assert.match(adminPage, /id: 'common'/);
  assert.match(adminPage, /id: 'staff'/);
  assert.match(adminPage, /adminTransferSupportTicket/);
  assert.match(adminPage, /adminGetSupportStaffMetrics/);
  assert.match(adminPage, /adminListCommonIssues/);
  assert.match(adminPage, /Internal Note/);
  assert.match(adminPage, /Canned Replies/);

  const adminLayout = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminLayout.jsx'), 'utf8');
  assert.match(adminLayout, /can_manage_support/);
  assert.match(adminLayout, /admin_support_get_open_count/);
  assert.match(adminLayout, /famo-admin-support-badge-refresh/);

  const adminStaff = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminStaff.jsx'), 'utf8');
  assert.match(adminStaff, /can_manage_support/);
  assert.match(adminStaff, /p_can_manage_support/);

  const permsCtx = fs.readFileSync(path.join(ROOT, 'src/contexts/AdminPermissionsContext.jsx'), 'utf8');
  assert.match(permsCtx, /can_manage_support/);
});

test('support verified column fix and RTL Send icon mirroring hold', () => {
  const fixSql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20270101130000_fix_support_profiles_verified_column.sql'),
    'utf8'
  );
  assert.ok(!/[\u0600-\u06FF]/.test(fixSql), 'Fix migration must be English-only');
  assert.ok(fixSql.includes('COALESCE(p.verified, false)'));
  assert.ok(!fixSql.includes('p.is_verified'));

  const fn = fs.readFileSync(
    path.join(ROOT, 'supabase/functions/support-ai-assistant/index.ts'),
    'utf8'
  );
  assert.ok(fn.includes(".select('name, profile_id, verified, staff_role')"));
  assert.ok(fn.includes('Boolean(profile?.verified)'));
  assert.ok(!fn.includes('profile?.is_verified'));

  const userPage = fs.readFileSync(path.join(ROOT, 'src/pages/SupportCenterPage.jsx'), 'utf8');
  assert.match(userPage, /<Send className=\{`w-4 h-4 \$\{isAr \? '-scale-x-100' : ''\}`\} \/>/);
  assert.ok(!userPage.includes("<Send className={`w-4 h-4 ${isAr ? 'rotate-180' : ''}`} />"));
  assert.match(userPage, /setActiveConv\(res\.conversation\);/);

  const adminPage = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminSupportDesk.jsx'), 'utf8');
  assert.match(adminPage, /<Send className=\{`w-3\.5 h-3\.5 \$\{isAr \? '-scale-x-100' : ''\}`\} \/>/);
});
