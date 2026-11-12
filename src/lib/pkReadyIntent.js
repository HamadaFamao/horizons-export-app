// Consent belongs to the visible lineup, teams, duration and Host sessions.
export function pkReadyAgreement(session) {
  return JSON.stringify([session.id, session.duration_seconds,
    session.slots.filter(q => q.status === 'accepted').map(q => [
      q.slot, q.host_id, q.broadcast_id, q.team_side || q.slot[0],
      q.invitation_id, q.accepted_at,
    ]).sort((a, b) => a[0].localeCompare(b[0])),
    session.slots.filter(q => q.status === 'pending').map(q => q.invitation_id).sort(),
  ]);
}

export function sameReadyAgreement(before, after) {
  if (!after?.slots || pkReadyAgreement(before) !== pkReadyAgreement(after)) return false;
  // Once arranged, changing a configuration and changing it back still needs
  // new consent. The initial server assignment may fill default teams once.
  if (before.state !== 'assembling' && before.team_config_revision !== after.team_config_revision) return false;
  return before.slots.filter(q => q.status === 'accepted').every(q => {
    const next = after.slots.find(x => x.slot === q.slot);
    return ['host_identity', 'host_sid', 'context_generation'].every(key => q[key] == null || q[key] === next[key]);
  });
}

export function isPkReadyConfirmed(session, actorId) {
  if (!session || !['assembled','team_countdown','media_pending','battle'].includes(session.state)) return false;
  const slot = session.slots?.find(q => q.host_id === actorId && q.status === 'accepted');
  const c = slot?.ready_contract;
  if (!c || !slot.host_sid || !slot.host_identity || slot.context_generation == null) return false;
  // media_pending increments revision for the same consent. No lease extension.
  const revision = session.state === 'media_pending' ? session.revision - 1 : session.revision;
  return c.revision === revision && c.configRevision === session.team_config_revision &&
    c.hostSid === slot.host_sid && c.identity === slot.host_identity && c.contextGeneration === slot.context_generation;
}

const teamView = value => value?.teamSnapshot || value;
const findSession = (value, id) => teamView(value)?.assemblies?.find(s => s.id === id);
function soloConfirmed(value, original, actorId) {
  const s = value?.session;
  const accepted=original.slots.filter(q => q.status === 'accepted');
  return accepted.length === 2 && value.sides?.length === 2 &&
    s?.id === original.id && s.mode === '1v1' && ['setup','countdown','battle'].includes(s.state) &&
    s.duration_seconds === original.duration_seconds &&
    accepted.every(q=>value.sides.some(side=>side.host_id===q.host_id&&side.broadcast_id===q.broadcast_id)) &&
    value.sides?.some(q => q.host_id === actorId && q.ready === true);
}

export async function confirmPkReady({session,actorId,request,read,active=()=>true,requestId,uuid=()=>crypto.randomUUID(),wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}) {
  let current=session, id=requestId, payload;
  for(let attempt=0;attempt<4;attempt++) {
    if(!active())throw Error('pk_changed');
    payload ||= {pkId:current.id,revision:current.revision,requestId:id};
    let failure;
    try { await request(payload); }
    catch(error) {
      if(!['pk_changed','pk_media_pending','pk_media_busy','pk_source_unverified','pk_service_unverified'].includes(error.message))throw error;
      failure=error;
    }
    if(!active())throw Error('pk_changed');
    // A cached command response cannot paint Ready. Read current durable state.
    const latest=await read();
    if(!active())throw Error('pk_changed');
    if(soloConfirmed(latest,session,actorId))return latest;
    const next=findSession(latest,session.id);
    if(!sameReadyAgreement(current,next))throw Error('pk_changed');
    if(isPkReadyConfirmed(next,actorId))return teamView(latest);
    if(!['assembling','assembled','setup'].includes(next.state))throw Error('pk_changed');
    if(!failure)throw Error('pk_ready_unconfirmed');
    if(attempt===3)throw failure;
    // An unknown commit outcome replays the exact id and payload. A definitive
    // rollback can use a new id and refreshed revision for the same agreement.
    if(failure.message!=='pk_service_unverified'){current=next;id=uuid();payload=null;}
    await wait(500*(attempt+1));
  }
}
