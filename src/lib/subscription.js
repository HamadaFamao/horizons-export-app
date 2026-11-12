// Helper to calculate duration interval string for Postgres
export const getDurationInterval = (planId, billingPeriod = 'monthly') => {
  if (planId === 'spark-week') return '7 days';
  return billingPeriod === 'yearly' ? '365 days' : '30 days';
};

export const VIP_PLANS = {
  // Spark Week
  'spark-week': {
    vip_number: 1,
    duration_interval: '7 days',
    name: 'Spark Week'
  },
  // Silver
  'vip-silver-monthly': {
    vip_number: 2,
    duration_interval: '30 days',
    name: 'VIP Silver Monthly'
  },
  'vip-silver-yearly': {
    vip_number: 2,
    duration_interval: '365 days',
    name: 'VIP Silver Yearly'
  },
  // Gold
  'vip-gold-monthly': {
    vip_number: 3,
    duration_interval: '30 days',
    name: 'VIP Gold Monthly'
  },
  'vip-gold-yearly': {
    vip_number: 3,
    duration_interval: '365 days',
    name: 'VIP Gold Yearly'
  },
  // Platinum
  'vip-platinum-monthly': {
    vip_number: 4,
    duration_interval: '30 days',
    name: 'VIP Platinum Monthly'
  },
  'vip-platinum-yearly': {
    vip_number: 4,
    duration_interval: '365 days',
    name: 'VIP Platinum Yearly'
  },
  // Diamond
  'vip-diamond-elite-monthly': {
    vip_number: 4,
    duration_interval: '30 days',
    name: 'VIP Diamond Elite Monthly'
  },
  'vip-diamond-elite-yearly': {
    vip_number: 4,
    duration_interval: '365 days',
    name: 'VIP Diamond Elite Yearly'
  }
};

/** Direct online activation remains unavailable until trusted payment confirmation exists. */
export async function purchaseVipPlan() {
  return { success: false, error: 'online_activation_unavailable' };
}
