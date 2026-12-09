// Presentation admission only. The server checks account, broadcast, mutual
// access, bans, source freshness and challenge consent on every operation.
export function canReadLivePk({broadcast, self, context, broadcastId, podcast=false}) {
 return !!broadcast && !podcast && ['live','reconnecting'].includes(broadcast.state)
  && ['public','unlisted'].includes(broadcast.visibility) && self?.admitted===true
  && context?.phase==='active' && context.broadcastId===broadcastId;
}
