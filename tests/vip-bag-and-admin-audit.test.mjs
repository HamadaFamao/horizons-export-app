import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('VIP Bag & financial audit migration protects active VIP tiers and audits wallets accurately', () => {
  const sql = read('supabase/migrations/20261216010000_vip_bag_vouchers_and_admin_financial_audit.sql');

  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.user_vip_vouchers/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION famo_private\.grant_or_stash_vip_purchase/);
  assert.match(sql, /'stashed_in_bag', true/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_my_vip_vouchers/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.activate_my_vip_voucher/);
  assert.match(sql, /'error', 'higher_vip_active'/);
  assert.match(sql, /'displaced_remaining'/);

  // All 3 VIP purchase paths route through grant_or_stash_vip_purchase
  const matches = sql.match(/v_vip_res\s*:=\s*famo_private\.grant_or_stash_vip_purchase\(/g) || [];
  assert.equal(matches.length, 3, 'All 3 purchase paths (Stripe, PayPal, Coins) must call grant_or_stash_vip_purchase');

  // Admin payment search + audit RPCs
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_list_payment_orders/);
  assert.match(sql, /LEFT JOIN auth\.users bu ON bu\.id = o\.buyer_user_id/);
  assert.doesNotMatch(sql, /bp\.email|rp\.email/, 'profiles does not have an email column; must use auth.users');
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_get_user_financial_audit/);
  assert.match(sql, /famo_private\.can_manage_economy/);
  assert.match(sql, /'spending_by_category'/);
  assert.match(sql, /'wallet_events'/);
  assert.match(sql, /'vip_vouchers'/);
});

test('PayPalCheckoutModal & PlansPage & StripeReturnPage enforce duplicate-VIP Bag safety UX', () => {
  const modal = read('src/components/economy/PayPalCheckoutModal.jsx');
  const plans = read('src/pages/PlansPage.jsx');
  const ret = read('src/pages/StripeReturnPage.jsx');

  assert.match(modal, /activeVipInfo\s*=\s*null/);
  assert.match(modal, /data-testid="vip-duplicate-safety-notice"/);
  assert.match(modal, /data-testid="confirm-vip-bag-stash-checkbox"/);
  assert.match(modal, /vipProtectionBlocked/);
  assert.match(modal, /completedInfo\?\.stashed_in_bag/);

  assert.match(plans, /data-testid="active-vip-protection-banner"/);
  assert.match(plans, /activeVipInfo=\{!isGiftMode && vipInfo\.isVip \? vipInfo : null\}/);
  assert.match(plans, /fetchMyVipVouchers/);

  assert.match(ret, /state\.fulfillment\?\.stashed_in_bag/);
  assert.match(ret, /navigate\('\/inventory'\)/);
});

test('VipVouchersBagPanel is integrated into ProfileInventory', () => {
  const bag = read('src/features/inventory/VipVouchersBagPanel.jsx');
  const profInv = read('src/features/inventory/ProfileInventory.jsx');

  assert.match(bag, /data-testid="vip-vouchers-bag-section"/);
  assert.match(bag, /data-testid="activate-vip-voucher-btn"/);
  assert.match(bag, /higher_vip_active/);
  assert.match(bag, /activateMyVipVoucher/);

  assert.match(profInv, /import VipVouchersBagPanel from '\.\/VipVouchersBagPanel'/);
  assert.match(profInv, /<VipVouchersBagPanel \/>/);
});

test('AdminPlans orders tab includes search, provider filter, and AdminUserFinancialAuditModal', () => {
  const adminPlans = read('src/pages/admin/AdminPlans.jsx');
  const auditModal = read('src/components/admin/AdminUserFinancialAuditModal.jsx');

  assert.match(adminPlans, /data-testid="admin-orders-search-toolbar"/);
  assert.match(adminPlans, /data-testid="audit-user-wallet-btn"/);
  assert.match(adminPlans, /AdminUserFinancialAuditModal/);
  assert.match(adminPlans, /Test Stripe Connection/);
  assert.match(adminPlans, /Stripe & PayPal/);

  assert.match(auditModal, /data-testid="admin-user-financial-audit"/);
  assert.match(auditModal, /adminGetUserFinancialAudit/);
  assert.match(auditModal, /spending_by_category|categories/);
});
