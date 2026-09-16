// Recreate failed channels; keep the last good data while the socket recovers.
export function watchCollaborationSignals(client, userId, invalidate, connectivity = () => {}, scope = {}) {
  let active = true, channel, retry, failures = 0;
  const connect = () => {
    if (!active) return;
    const current = client.channel(`${scope.table || 'creator-invitations'}:${userId}`);
    channel = current;
    current.on('postgres_changes', {event: '*', schema: 'public', table: scope.table || 'creator_invitation_signals', filter: `${scope.key || 'user_id'}=eq.${userId}`}, () => {
      if (active && channel === current) invalidate();
    }).subscribe(status => {
      if (!active || channel !== current) return;
      if (status === 'SUBSCRIBED') {
        clearTimeout(retry); retry = undefined; failures = 0;
        connectivity(true); invalidate();
      } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) {
        connectivity(false);
        if (retry !== undefined) return;
        retry = setTimeout(async () => {
          channel = null;
          try { await client.removeChannel(current); }
          catch { /* Reconnection must still proceed if teardown failed. */ }
          finally { retry = undefined; connect(); }
        }, Math.min(1000 * 2 ** failures++, 15000));
      }
    });
  };
  connect();
  return () => {active = false; clearTimeout(retry); if (channel) void client.removeChannel(channel);};
}
