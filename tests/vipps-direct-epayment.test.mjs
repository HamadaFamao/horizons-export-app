import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('SQL migration 20261218193000 adds Vipps Direct columns/RPCs, disables Stripe/PayPal/Vipps, and updates fulfillment + audit', () => {
  const sql = readText('supabase/migrations/20261218193000_vipps_direct_epayment_gateway.sql');

  assert.match(sql, /ADD COLUMN IF NOT EXISTS vipps_enabled boolean NOT NULL DEFAULT false/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS vipps_client_secret text/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS vipps_subscription_key text/);
  assert.match(sql, /stripe_enabled = false/);
  assert.match(sql, /stripe_vipps_nok_enabled = false/);
  assert.match(sql, /paypal_enabled = false/);
  assert.match(sql, /vipps_enabled = false/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.service_get_vipps_credentials\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_get_economy_gateway_settings\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_save_vipps_gateway_settings\(/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.service_fulfill_payment_order\(/);
  assert.match(sql, /THEN 'Vipps'/);
  assert.match(sql, /grant_or_stash_vip_purchase/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_get_user_financial_audit\(/);
  assert.match(sql, /vipps_usd/);
});

test('vipps-checkout edge function implements ePayment API v1, strict DB enablement gate, capture, and HMAC webhooks', () => {
  const fn = readText('supabase/functions/vipps-checkout/index.ts');

  assert.match(fn, /service_get_vipps_credentials/);
  assert.match(fn, /https:\/\/api\.vipps\.no/);
  assert.match(fn, /https:\/\/apitest\.vipps\.no/);
  assert.match(fn, /\/accesstoken\/get/);
  assert.match(fn, /\/epayment\/v1\/payments/);
  assert.match(fn, /\/capture/);
  assert.match(fn, /Ocp-Apim-Subscription-Key/);
  assert.match(fn, /Merchant-Serial-Number/);
  assert.match(fn, /Vipps-System-Name/);
  assert.match(fn, /Idempotency-Key/);
  assert.match(fn, /verifyVippsWebhookSignature/);
  assert.match(fn, /dbCfg\?\.enabled === true/);
  assert.match(fn, /service_fulfill_payment_order/);
  assert.match(fn, /action === 'create-payment'/);
  assert.match(fn, /action === 'verify-payment'/);
  assert.match(fn, /action === 'test-connection'/);
});

test('Client services, checkout modal, return page, routes, admin UI, and audit modal are wired for Vipps Direct', () => {
  const econ = readText('src/lib/economyService.js');
  const modal = readText('src/components/economy/PayPalCheckoutModal.jsx');
  const vippsReturn = readText('src/pages/VippsReturnPage.jsx');
  const app = readText('src/App.jsx');
  const adminPlans = readText('src/pages/admin/AdminPlans.jsx');
  const auditModal = readText('src/components/admin/AdminUserFinancialAuditModal.jsx');

  assert.match(econ, /export async function getVippsPublicConfig\(/);
  assert.match(econ, /export async function createVippsCheckoutPayment\(/);
  assert.match(econ, /export async function verifyVippsCheckoutPayment\(/);
  assert.match(econ, /export async function adminSaveVippsGatewaySettings\(/);

  assert.match(modal, /data-testid="vipps-direct-checkout-btn"/);
  assert.match(modal, /getVippsPublicConfig/);
  assert.match(modal, /createVippsCheckoutPayment/);

  assert.match(vippsReturn, /verifyVippsCheckoutPayment/);
  assert.match(vippsReturn, /stashed_in_bag/);
  assert.match(vippsReturn, /equipStoreAwardNow/);

  assert.match(app, /path="\/payment\/vipps\/return"/);
  assert.match(app, /path="\/vipps-return"/);

  assert.match(adminPlans, /data-testid="admin-vipps-gateway-card"/);
  assert.match(adminPlans, /adminSaveVippsGatewaySettings/);
  assert.match(adminPlans, /testVippsConnection/);
  assert.match(adminPlans, /value="vipps"/);

  assert.match(auditModal, /summary\.vipps_usd/);
});
