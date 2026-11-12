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
