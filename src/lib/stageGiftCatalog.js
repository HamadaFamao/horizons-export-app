// Voice Rooms and Broadcast use the same catalog eligibility, ordering and assets.
const CATALOG_CACHE_TTL_MS = 60_000;
const clientCache = new WeakMap();

function getClientEntry(client) {
  let entry = clientCache.get(client);
  if (!entry) {
    entry = { data: null, fetchedAt: 0, inFlight: null };
    clientCache.set(client, entry);
  }
  return entry;
}

export function getCachedStageGiftCatalog(client) {
  if (!client || typeof client !== 'object') return null;
  const entry = clientCache.get(client);
  if (!entry || !Array.isArray(entry.data)) return null;
  if (Date.now() - entry.fetchedAt > CATALOG_CACHE_TTL_MS) return null;
  return entry.data;
}

export function invalidateStageGiftCatalogCache(client) {
  if (!client || typeof client !== 'object') return;
  clientCache.delete(client);
}

export async function loadStageGiftCatalog(client, { force = false } = {}) {
  if (!client || typeof client.from !== 'function') {
    return { data: [], error: null };
  }
  const entry = getClientEntry(client);
  const fresh = !force && Array.isArray(entry.data) && Date.now() - entry.fetchedAt <= CATALOG_CACHE_TTL_MS;
  if (fresh) {
    return { data: entry.data, error: null };
  }
  if (!force && entry.inFlight) {
    return entry.inFlight;
  }

  const req = Promise.resolve(
    client
      .from('gift_catalog')
      .select('*')
      .eq('is_room_gift_enabled', true)
      .or('is_active.eq.true,is_exclusive.eq.true')
      .order('sort_order', { ascending: true })
  )
    .then((res) => {
      if (!res?.error && Array.isArray(res?.data)) {
        entry.data = res.data;
        entry.fetchedAt = Date.now();
      }
      return res;
    })
    .finally(() => {
      if (entry.inFlight === req) {
        entry.inFlight = null;
      }
    });

  entry.inFlight = req;
  return req;
}
