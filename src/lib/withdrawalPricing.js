// One server quote per authenticated session; never persist financial quotes.
export function createPricingReader(client, publish) {
  let epoch = 0;
  return {
    clear() { epoch++; publish({ status: 'idle', quote: null }); },
    async read(actorId) {
      const request = ++epoch;
      publish({ status: actorId ? 'loading' : 'idle', quote: null });
      if (!actorId) return;
      try {
        const { data, error } = await client.rpc('withdrawal_pricing_preview');
        if (request !== epoch) return;
        if (error || data?.actor_id !== actorId) throw error || new Error('quote_actor_mismatch');
        if (data.status === 'review_required') { publish({ status: 'review_required', quote: null }); return; }
        for (const key of ['available_gems', 'withdrawable_gems', 'carried_gems', 'usd_cents']) {
          if (!Number.isSafeInteger(Number(data[key])) || Number(data[key]) < 0) throw new Error('invalid_quote');
        }
        if (data.status !== 'ready' || Number(data.available_gems) !== Number(data.withdrawable_gems) + Number(data.carried_gems)) throw new Error('invalid_quote');
        publish({ status: 'ready', quote: data });
      } catch { if (request === epoch) publish({ status: 'unavailable', quote: null }); }
    },
  };
}

export function splitQuoteCents(quote, amounts) {
  if (!quote || !Array.isArray(amounts)) return null;
  const gems = Number(quote.withdrawable_gems), cents = Number(quote.usd_cents);
  if (!Number.isSafeInteger(gems) || gems <= 0 || !Number.isSafeInteger(cents) || cents < 0 ||
      amounts.some(x => !Number.isSafeInteger(Number(x)) || Number(x) <= 0) ||
      amounts.reduce((sum, x) => sum + Number(x), 0) !== gems) return null;
  let total = 0n, allocated = 0n;
  return amounts.map(x => {
    total += BigInt(x);
    const next = BigInt(cents) * total / BigInt(gems), amount = next - allocated;
    allocated = next;
    return Number(amount);
  });
}

export const quoteUsd = cents => cents == null ? '—' : (Number(cents) / 100).toFixed(2);

export function estimateGemsUsdCents(quote, gemsAmount) {
  if (!quote) return null;
  const withdrawableGems = Number(quote.withdrawable_gems);
  const cents = Number(quote.usd_cents);
  if (!Number.isSafeInteger(withdrawableGems) || withdrawableGems <= 0 || !Number.isSafeInteger(cents) || cents < 0) {
    return null;
  }
  const gems = Math.trunc(Number(gemsAmount) || 0);
  if (gems <= 0) return 0;
  if (gems === withdrawableGems) return cents;
  return Number((BigInt(cents) * BigInt(gems)) / BigInt(withdrawableGems));
}

export function estimateSplitCentsList(quote, amounts) {
  if (!quote || !Array.isArray(amounts)) return null;
  const exact = splitQuoteCents(quote, amounts);
  if (exact) return exact;
  const withdrawableGems = Number(quote.withdrawable_gems);
  const cents = Number(quote.usd_cents);
  if (!Number.isSafeInteger(withdrawableGems) || withdrawableGems <= 0 || !Number.isSafeInteger(cents) || cents < 0) {
    return null;
  }
  let cumulative = 0n;
  let allocated = 0n;
  return amounts.map((raw) => {
    const x = Math.max(0, Math.trunc(Number(raw) || 0));
    if (x <= 0) return 0;
    cumulative += BigInt(x);
    const next = (BigInt(cents) * cumulative) / BigInt(withdrawableGems);
    const delta = next - allocated;
    allocated = next;
    return Number(delta);
  });
}

export function gemsForUsdAmount(quote, usdValue) {
  if (!quote) return 0;
  const withdrawableGems = Number(quote.withdrawable_gems);
  const quoteCents = Number(quote.usd_cents);
  if (!Number.isSafeInteger(withdrawableGems) || withdrawableGems <= 0 || !Number.isSafeInteger(quoteCents) || quoteCents <= 0) {
    return 0;
  }
  const usdNum = Number(String(usdValue ?? '').replace(/,/g, '.'));
  if (!Number.isFinite(usdNum) || usdNum <= 0) return 0;
  const targetCents = Math.round(usdNum * 100);
  if (targetCents <= 0) return 0;
  if (targetCents === quoteCents) return withdrawableGems;
  const numerator = BigInt(targetCents) * BigInt(withdrawableGems);
  const denom = BigInt(quoteCents);
  return Number((numerator + denom - 1n) / denom);
}

export function minGemsForMinimumPayout(quote, minUsd = 100) {
  return gemsForUsdAmount(quote, minUsd);
}
