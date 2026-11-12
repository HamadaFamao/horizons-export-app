// Realtime hints are not a durable snapshot. Coalesce bursts, retain one trailing
// read, and keep a small visible-page reconciliation loop even while subscribed.
export function createRoomReadQueue() {
  let scope = null;
  let pending = null;
  let queued = null;
  const taskFor = (read) => {
    const task = { read, scope };
    task.promise = new Promise((resolve, reject) => { task.resolve = resolve; task.reject = reject; });
    return task;
  };
  const start = (task) => {
    pending = task;
    const finish = () => {
      if (pending !== task) return;
      pending = null;
      if (queued) {
        const next = queued;
        queued = null;
        start(next);
      }
    };
    void (async () => {
      try { const result = await task.read(); finish(); task.resolve(result); }
      catch (error) { finish(); task.reject(error); }
    })();
  };
  return {
    setScope(next) {
      if (scope !== next) {
        scope = next;
        pending = null;
        // A queued read for an obsolete room/account must never start later.
        queued?.resolve(null);
        queued = null;
      }
    },
    run(read) {
      if (pending) {
        // Every invalidation waits for a read started after it, not the older
        // in-flight snapshot. A burst shares one queued read. Each task settles
        // independently so continuous events cannot starve earlier callers.
        if (!queued) queued = taskFor(read);
        return queued.promise;
      }
      const task = taskFor(read);
      start(task);
      return task.promise;
    },
  };
}

export function startRoomMicReconciliation({ read, isVisible, intervalMs = 2500,
  setIntervalFn = setInterval, clearIntervalFn = clearInterval,
  documentTarget = document, windowTarget = window }) {
  let stopped = false;
  let pending = false;
  const refresh = async () => {
    if (stopped || pending || !isVisible()) return;
    pending = true;
    try { await read(); } catch { /* retain the last canonical UI snapshot */ }
    finally { pending = false; }
  };
  const timer = setIntervalFn(refresh, intervalMs);
  documentTarget.addEventListener('visibilitychange', refresh);
  windowTarget.addEventListener('online', refresh);
  void refresh();
  return () => {
    stopped = true;
    clearIntervalFn(timer);
    documentTarget.removeEventListener('visibilitychange', refresh);
    windowTarget.removeEventListener('online', refresh);
  };
}
