// Use the same identity resolution as Stage, including stale delegation fallback.
export function livePreviewIdentity(state) {
 const id=state.broadcast?.main_stage_user_id;
 return (id && id!==state.broadcast?.host_id && state.guests?.find(p=>p.user_id===id)?.identity) || state.hostIdentity;
}
