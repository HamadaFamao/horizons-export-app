import { cosmeticReadRPC } from './realtime.js';

// Context-scoped cosmetic presentation; messages, profiles, and Realtime payloads never authorize cosmetics.
export const APPEARANCE_MAX_AGE = 5000;

export function createAppearanceReader({
  read,
  onChange,
  clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  schedule = setTimeout,
  cancel = clearTimeout,
}) {
  let generation = 0;
  let expirySeq = 0;
  let disposed = false;
  let expiry;
  let refresh;
  let abort;

  const clear = () => {
    cancel(expiry);
    cancel(refresh);
    expiry = undefined;
    refresh = undefined;
    ++expirySeq;
    onChange({});
  };

  async function update() {
    if (disposed) return;
    const version = ++generation;
    cancel(refresh);
    refresh = undefined;
    abort?.abort();
    abort = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    const started = clock();
    try {
      const result = await read(abort?.signal);
      if (disposed || version !== generation) return;
      const ttl = Math.min(APPEARANCE_MAX_AGE, Number(result?.valid_for_ms));
      const remaining = ttl - (clock() - started);
      if (!result || !Array.isArray(result.items) || !Number.isFinite(remaining) || remaining <= 0) {
        clear();
        return;
      }
      const map = {};
      for (const x of result.items) {
        if (!['frame', 'badge', 'chat_bubble', 'vehicle'].includes(x.slot)) continue;
        (map[x.user_id] ??= {})[x.slot] = x;
      }
      cancel(expiry);
      const activeExpiry = ++expirySeq;
      onChange(map);
      expiry = schedule(() => {
        if (!disposed && activeExpiry === expirySeq) {
          expiry = undefined;
          onChange({});
        }
      }, remaining);
    } catch {
      /* Missing adapter, denied access or unavailable network means plain appearance. */
      if (!disposed && version === generation) {
        clear();
      }
    } finally {
      if (!disposed && version === generation) {
        refresh = schedule(update, 4000);
      }
    }
  }

  return {
    update,
    dispose() {
      disposed = true;
      ++generation;
      abort?.abort();
      clear();
    },
  };
}

export function createAppearanceRequest(client, { viewerId, surface, contextId, targets }) {
  return async (signal) => {
    const { data, error } = await client
      .rpc(cosmeticReadRPC(client), {
        p_surface: surface,
        p_context: contextId,
        p_targets: targets,
      })
      .abortSignal(signal);
    if (error) throw error;
    if (
      !data ||
      data.viewer_id !== viewerId ||
      data.surface !== surface ||
      data.context_id !== contextId ||
      !Array.isArray(data.items) ||
      data.items.some((x) => !targets.includes(x.user_id))
    ) {
      throw Error('cosmetic_appearance_context_mismatch');
    }
    return data;
  };
}
