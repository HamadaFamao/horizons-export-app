import { purchaseOrGiftVipWithCoins } from '@/lib/economyService';

export const getDurationInterval = (planId, billingPeriod = 'monthly') => {
  if (planId === 'spark-week') return '7 days';
  return billingPeriod === 'yearly' ? '365 days' : '30 days';
};

export const VIP_PLANS = {
  'spark-week': {
    vip_number: 1,
    duration_interval: '7 days',
    name: 'Spark Week',
  },
  'vip-silver-monthly': {
    vip_number: 2,
    duration_interval: '30 days',
    name: 'VIP Silver Monthly',
  },
  'vip-silver-yearly': {
    vip_number: 2,
    duration_interval: '365 days',
    name: 'VIP Silver Yearly',
  },
  'vip-gold-monthly': {
    vip_number: 3,
    duration_interval: '30 days',
    name: 'VIP Gold Monthly',
  },
  'vip-gold-yearly': {
    vip_number: 3,
    duration_interval: '365 days',
    name: 'VIP Gold Yearly',
  },
  'vip-platinum-monthly': {
    vip_number: 4,
    duration_interval: '30 days',
    name: 'VIP Platinum Monthly',
  },
  'vip-platinum-yearly': {
    vip_number: 4,
    duration_interval: '365 days',
    name: 'VIP Platinum Yearly',
  },
  'vip-diamond-elite-monthly': {
    vip_number: 5,
    duration_interval: '30 days',
    name: 'VIP Diamond Elite Monthly',
  },
  'vip-diamond-elite-yearly': {
    vip_number: 5,
    duration_interval: '365 days',
    name: 'VIP Diamond Elite Yearly',
  },
};

export async function purchaseVipPlanWithWalletCoins(planKey, recipientProfileId = null, message = null) {
  return purchaseOrGiftVipWithCoins({ planKey, recipientProfileId, message });
}

export const purchaseVipPlan = purchaseVipPlanWithWalletCoins;
