// Realtime bursts must not create overlapping reads while the backend is slow.
export function coalescedRefresh(read) {
  let running = false, queued = false, stopped = false;
  return {
    async refresh() {
      if (stopped) return;
      if (running) { queued = true; return; }
      running = true;
      try {
        do { queued = false; await read(); } while (queued && !stopped);
      } finally { running = false; }
    },
    stop() { stopped = true; queued = false; },
  };
}
