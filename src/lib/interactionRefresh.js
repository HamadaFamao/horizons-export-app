// Canonical status reader: transport failures are not interaction decisions.
export async function readInteractionStatus(client, recipientId, signal) {
  const { data, error } = await client.rpc('profile_interaction_status', { p_id: recipientId })
    .abortSignal(signal).maybeSingle();
  if (error) throw error;
  // No visible recipient remains unavailable under the existing reader contract.
  if (data == null) return false;
  if (typeof data.interaction_available !== 'boolean') throw new Error('Invalid interaction status');
  return data.interaction_available;
}

// One request at a time for this mounted recipient/thread. No raw Profile reads.
export function startInteractionRefresh({ read, onValue, documentTarget = document,
  windowTarget = window, timers = globalThis }) {
  let stopped = false;
  let inFlight = false;
  let generation = 0;
  let interval;
  let refreshOnReturn = false;
  const controller = new AbortController();

  const refresh = async () => {
    if (stopped || documentTarget.hidden || inFlight) return;
    inFlight = true;
    const requestGeneration = generation;
    try {
      const available = await read(controller.signal);
      if (!stopped && !documentTarget.hidden && requestGeneration === generation) onValue(available);
    } catch {
      // Keep the last canonical state; initial state is unavailable.
    } finally {
      inFlight = false;
      if (!stopped && !documentTarget.hidden && refreshOnReturn) {
        refreshOnReturn = false;
        void refresh();
      }
    }
  };
  const pause = () => {
    if (interval !== undefined) timers.clearInterval(interval);
    interval = undefined;
  };
  const resume = () => {
    if (stopped || documentTarget.hidden) return;
    if (!inFlight) refreshOnReturn = false;
    if (interval === undefined) interval = timers.setInterval(refresh, 15000);
    void refresh();
  };
  const visibility = () => {
    if (documentTarget.hidden) {
      generation += 1;
      refreshOnReturn = inFlight;
      pause();
    } else {
      resume();
    }
  };
  documentTarget.addEventListener('visibilitychange', visibility);
  windowTarget.addEventListener('focus', resume);
  resume();
  return () => {
    stopped = true;
    generation += 1;
    pause();
    controller.abort();
    documentTarget.removeEventListener('visibilitychange', visibility);
    windowTarget.removeEventListener('focus', resume);
  };
}
