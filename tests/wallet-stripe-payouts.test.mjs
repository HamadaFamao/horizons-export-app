import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('SQL migration 20261215080000 adds Stripe config/RPCs, per-method payout limits, Norway/Europe local wallets, and withdrawal history RPC', () => {
  const sql = readText('supabase/migrations/20261215080000_wallet_stripe_and_per_method_payout_limits.sql');

  assert.match(sql, /ADD COLUMN IF NOT EXISTS stripe_enabled boolean/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS stripe_secret_key text/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.service_get_stripe_credentials\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.service_fulfill_payment_order\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_save_stripe_gateway_settings\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_my_withdrawal_requests\(/);

  // Per-method payout minimums & Norway/Europe wallets
  assert.match(sql, /SET min_usd = 20.*method_code = 'recharge_agent'/);
  assert.match(sql, /SET min_usd = 25.*method_code = 'paypal'/);
  assert.match(sql, /SET min_usd = 50.*method_code = 'crypto'/);
  assert.match(sql, /"NO","EU"/);
  assert.match(sql, /vipps_no/);
  assert.match(sql, /no_bank/);
  assert.match(sql, /sepa_instant/);
  assert.match(sql, /split_below_method_minimum/);
  assert.match(sql, /split_above_method_maximum/);
});

test('stripe-checkout edge function supports signed HMAC webhooks, Vipps NOK, create-session, verify-session, and test-connection', () => {
  const fn = readText('supabase/functions/stripe-checkout/index.ts');

  assert.match(fn, /verifyStripeWebhookSignature/);
  assert.match(fn, /HMAC/);
  assert.match(fn, /stripe-signature/);
  assert.match(fn, /service_fulfill_payment_order/);
  assert.match(fn, /checkoutChannel === 'vipps_nok'/);
  assert.match(fn, /payment_method_types\[0\]', 'vipps'/);
  assert.match(fn, /action === 'create-session'/);
  assert.match(fn, /action === 'verify-session'/);
  assert.match(fn, /action === 'test-connection'/);

  const pp = readText('supabase/functions/paypal-checkout/index.ts');
  assert.match(pp, /reconcile-order/);
});

test('Checkout modal, Stripe return route, WalletPage, WithdrawalModal, and AdminPlans are wired cleanly', () => {
  const modal = readText('src/components/economy/PayPalCheckoutModal.jsx');
  const app = readText('src/App.jsx');
  const stripeReturn = readText('src/pages/StripeReturnPage.jsx');
  const wallet = readText('src/pages/WalletPage.jsx');
  const wdModal = readText('src/components/agency/WithdrawalModal.jsx');
  const adminPlans = readText('src/pages/admin/AdminPlans.jsx');

  assert.match(modal, /data-testid="stripe-standard-checkout-btn"/);
  assert.match(modal, /data-testid="stripe-vipps-checkout-btn"/);
  assert.match(modal, /createStripeCheckoutSession/);

  assert.match(app, /path="\/payment\/stripe\/return"/);
  assert.match(stripeReturn, /verifyStripeCheckoutSession/);

  assert.match(wallet, /method\.subtitle_ar/);
  assert.match(wallet, /data-testid="my-withdrawal-requests"/);
  assert.match(wallet, /fetchMyWithdrawalRequests/);

  assert.match(wdModal, /NO:\s*'النرويج \(Norway\)'/);
  assert.match(wdModal, /EU:\s*'أوروبا \(Europe \/ SEPA\)'/);
  assert.match(wdModal, /splitLimitIssue/);
  assert.match(wdModal, /split_below_method_minimum/);

  assert.match(adminPlans, /data-testid="admin-stripe-gateway-card"/);
  assert.match(adminPlans, /adminSaveStripeGatewaySettings/);
  assert.match(adminPlans, /testStripeConnection/);
});
