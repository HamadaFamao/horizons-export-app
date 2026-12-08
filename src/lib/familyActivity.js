export const FAMILY_CHAT_PATH = '/profile?space=family-chat';
export const FAMILY_EVENTS_PATH = '/profile?space=family-events';
export const FAMILY_INVITATIONS_PATH = '/profile?space=family-hq#hq-family';
export const emptyActivity = { plans: [], items: [], loading: false, error: null };
export const unreadActivity = (state, kinds = ['message','meeting','invitation']) =>
  (state.items || []).filter(item => item.unread && kinds.includes(item.kind));

// Serial reads/acknowledgements prevent a delayed poll from restoring a badge.
// Only received item versions are acknowledged; new stages remain unread.
export function watchFamilyActivity({ client, familyId, onState, page = document, view = window }) {
  let active = true, running = false, queued = new Map(), again = false, abort, lastFetchedAt = 0;
  async function refresh() {
    if (!active || page.hidden) return;
    if (running) { again = true; return; }
    running = true;
    const seen = [...queued.values()]; queued.clear();
    abort = new AbortController();
    const timeout = view.setTimeout(() => abort.abort(), 12000);
    try {
      const { data, error } = await client.rpc('family_activity', { p_family_id: familyId || null, p_seen: seen }).abortSignal(abort.signal);
      if (error) throw error;
      lastFetchedAt = Date.now();
      if (active) onState({ ...data, loading: false, error: null });
    } catch (error) {
      for (const item of seen) if (!queued.has(item.key)) queued.set(item.key, item);
      if (active) onState({ ...emptyActivity, error });
    } finally {
      view.clearTimeout(timeout); running = false;
      if (active && again) { again = false; void refresh(); }
    }
  }
  const passiveRefresh = () => {
    if (Date.now() - lastFetchedAt < 45000) return;
    void refresh();
  };
  const timer = view.setInterval(refresh, familyId ? 60000 : 180000);
  view.addEventListener('focus', passiveRefresh);
  view.addEventListener('family-activity-changed', refresh);
  page.addEventListener('visibilitychange', passiveRefresh);
  void refresh();
  return {
    refresh,
    seen(items) { for (const item of items) queued.set(item.key, { key: item.key, version: item.version }); void refresh(); },
    stop() { active = false; abort?.abort(); view.clearInterval(timer); view.removeEventListener('focus',passiveRefresh); view.removeEventListener('family-activity-changed',refresh); page.removeEventListener('visibilitychange',passiveRefresh); },
  };
}
