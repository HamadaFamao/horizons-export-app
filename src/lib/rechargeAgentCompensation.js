/**
 * Official Recharge Agent wholesale Coin compensation formula.
 * Matches public.compute_recharge_agent_wholesale_compensation(numeric) identically:
 * - Agreed wholesale base rate: 1,000 Coins = $1 USD (configurable via phase6_platform_config.coins_per_usd)
 * - Bulk bonus tiers:
 *   < $1,000        : +5%
 *   $1,000 - $4,999 : +10%
 *   $5,000 - $9,999 : +15%
 *   $10,000 - $19,999: +20%
 *   $20,000+        : +25%
 */

export const DEFAULT_WHOLESALE_COINS_PER_USD = 1000;

export const DEFAULT_WHOLESALE_BULK_TIERS = [
  { min_usd: 1000, max_usd: 4999, bonus_pct: 10 },
  { min_usd: 5000, max_usd: 9999, bonus_pct: 15 },
  { min_usd: 10000, max_usd: 19999, bonus_pct: 20 },
  { min_usd: 20000, max_usd: null, bonus_pct: 25 },
];

export function computeRechargeAgentWholesaleCompensation(totalUsd, options = {}) {
  const usd = Math.max(0, Number(totalUsd) || 0);
  const coinsPerUsd =
    Number(options?.coinsPerUsd) > 0
      ? Number(options.coinsPerUsd)
      : DEFAULT_WHOLESALE_COINS_PER_USD;

  if (usd <= 0) {
    return {
      totalUsd: 0,
      coinsPerUsd,
      baseCoins: 0,
      bonusPct: 5,
      bonusCoins: 0,
      totalCoins: 0,
    };
  }

  const tiers =
    Array.isArray(options?.bulkTiers) && options.bulkTiers.length > 0
      ? options.bulkTiers
      : DEFAULT_WHOLESALE_BULK_TIERS;

  let bonusPct = 5;
  if (usd >= 1000) {
    const matched = tiers
      .filter((t) => {
        const min = Number(t?.min_usd ?? t?.min_purchase_usd ?? 0);
        const maxRaw = t?.max_usd ?? t?.max_purchase_usd;
        const max = maxRaw === null || maxRaw === undefined ? null : Number(maxRaw);
        return usd >= min && (max === null || usd <= max);
      })
      .sort(
        (a, b) =>
          Number(b?.min_usd ?? b?.min_purchase_usd ?? 0) -
          Number(a?.min_usd ?? a?.min_purchase_usd ?? 0)
      )[0];

    bonusPct = Number(matched?.bonus_pct ?? matched?.bonus_percentage ?? 5);
  }

  const baseCoins = Math.ceil(usd * coinsPerUsd);
  const totalCoins = Math.ceil(usd * coinsPerUsd * (1 + bonusPct / 100));
  const bonusCoins = Math.max(0, totalCoins - baseCoins);

  return {
    totalUsd: Math.round(usd * 100) / 100,
    coinsPerUsd,
    baseCoins,
    bonusPct,
    bonusCoins,
    totalCoins,
  };
}

export function getPayoutMethodLabel(method, isAr = false) {
  switch (String(method || '').toLowerCase()) {
    case 'recharge_agent':
      return isAr ? 'وكيل الشحن' : 'Recharge Agent';
    case 'bank_transfer':
      return isAr ? 'تحويل بنكي' : 'Bank Transfer';
    case 'paypal':
      return isAr ? 'PayPal' : 'PayPal';
    case 'local_wallet':
      return isAr ? 'محفظة محلية' : 'Local Wallet';
    case 'crypto':
      return isAr ? 'عملات رقمية' : 'Crypto';
    default:
      return method ? String(method).replace(/_/g, ' ') : isAr ? 'غير محدد' : '—';
  }
}

export function getWithdrawalStatusLabel(status, isAr = false) {
  switch (String(status || '').toLowerCase()) {
    case 'all':
      return isAr ? 'الكل' : 'All';
    case 'pending':
      return isAr ? 'معلّق' : 'Pending';
    case 'approved':
      return isAr ? 'معتمد' : 'Approved';
    case 'proof_submitted':
      return isAr ? 'تم رفع الإثبات' : 'Proof Submitted';
    case 'rejected':
      return isAr ? 'مرفوض' : 'Rejected';
    case 'paid':
      return isAr ? 'مدفوع' : 'Paid';
    case 'paid_by_recharge_agent':
      return isAr ? 'مدفوع عبر وكيل الشحن' : 'Paid by Agent';
    case 'submitted':
      return isAr ? 'تم رفع الإثبات' : 'Submitted';
    case 'confirmed':
      return isAr ? 'تم التأكيد' : 'Confirmed';
    case 'unpaid':
      return isAr ? 'غير مدفوع' : 'Unpaid';
    default:
      return status ? String(status).replace(/_/g, ' ') : isAr ? 'غير محدد' : '—';
  }
}

/**
 * Pure valuation helper for Regional Division Coin transfers/sales.
 * Mirrors SQL `famo_private.compute_division_transfer_valuation(bigint, text)`.
 * - `user` (retail): 1,000 Coins = $1.00 USD (0% bonus)
 * - `recharge_agent` (wholesale): applies active wholesale bulk bonus tiers
 *   (+5% <$1k, +10% $1k-$4,999, +15% $5k-$9,999, +20% $10k-$19,999, +25% $20k+)
 */
export function computeDivisionTransferValuation(amountCoins, targetType = 'user', options = {}) {
  const coins = Math.max(0, Math.trunc(Number(amountCoins) || 0));
  const coinsPerUsd =
    Number(options?.coinsPerUsd) > 0
      ? Number(options.coinsPerUsd)
      : DEFAULT_WHOLESALE_COINS_PER_USD;
  const isWholesale = String(targetType || '').toLowerCase() === 'recharge_agent';

  if (coins <= 0) {
    return {
      pricingMode: isWholesale ? 'wholesale' : 'retail',
      coinsPerUsd,
      appliedBonusPct: isWholesale ? 5 : 0,
      effectiveCoinsPerUsd: isWholesale ? coinsPerUsd * 1.05 : coinsPerUsd,
      estimatedUsd: 0,
      retailUsd: 0,
    };
  }

  const retailUsd = Math.round((coins / coinsPerUsd) * 100) / 100;

  if (!isWholesale) {
    return {
      pricingMode: 'retail',
      coinsPerUsd,
      appliedBonusPct: 0,
      effectiveCoinsPerUsd: coinsPerUsd,
      estimatedUsd: retailUsd,
      retailUsd,
    };
  }

  const tiers =
    Array.isArray(options?.bulkTiers) && options.bulkTiers.length > 0
      ? options.bulkTiers
      : DEFAULT_WHOLESALE_BULK_TIERS;

  const sortedTiers = [...tiers].sort(
    (a, b) =>
      Number(b?.min_usd ?? b?.min_purchase_usd ?? 0) -
      Number(a?.min_usd ?? a?.min_purchase_usd ?? 0)
  );

  let appliedBonusPct = 5;
  for (const tier of sortedTiers) {
    const minUsd = Number(tier?.min_usd ?? tier?.min_purchase_usd ?? 0);
    const bonusPct = Number(tier?.bonus_pct ?? tier?.bonus_percentage ?? 5);
    if (coins / (coinsPerUsd * (1 + bonusPct / 100)) >= minUsd) {
      appliedBonusPct = bonusPct;
      break;
    }
  }

  const effectiveCoinsPerUsd = coinsPerUsd * (1 + appliedBonusPct / 100);
  const estimatedUsd = Math.round((coins / effectiveCoinsPerUsd) * 100) / 100;

  return {
    pricingMode: 'wholesale',
    coinsPerUsd,
    appliedBonusPct,
    effectiveCoinsPerUsd: Math.round(effectiveCoinsPerUsd * 100) / 100,
    estimatedUsd,
    retailUsd,
  };
}
