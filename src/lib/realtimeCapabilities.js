// Transport capability only. PostgreSQL/session policies still own authorization.
const approvedOnly=new WeakSet();
export const requiresApprovedRealtime=client=>approvedOnly.has(client);
export function registerApprovedRealtimeOnly(client){
 approvedOnly.add(client);return()=>approvedOnly.delete(client);
}
