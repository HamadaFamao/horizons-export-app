// Display identity comes from the authorized snapshot, not receiver health.
// The observer remains responsible for lease expiry and track revocation.
export function teamPkStageSlot(snapshot,broadcastId){
 if(!snapshot||snapshot.result&&!snapshot.gathering)return undefined;
 return snapshot.hosts?.find(host=>host.broadcastId===broadcastId)?.slot;
}
