// Dedicated media namespace. Never accepts a room name supplied by the browser.
export const collaborationRoom = id => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id || '')) throw new Error('collaboration_invalid_session');
  return `famo-creator-collaboration-${id}`;
};
export const collaborationSources = muted => muted ? [1] : [1, 2];

// Jobs come only from the authorized database gateway, never from request JSON.
// Acknowledge individually after delivery so retries preserve successful work.
export async function deliverCollaborationJobs({jobs, live, acknowledge, now = Date.now}) {
  for (const job of jobs) {
    const room = collaborationRoom(job.session_id);
    if (job.action === 'mute') {
      for (const identity of job.identities) {
        const person = await live('GetParticipant', {room, identity}, true);
        if (person) await live('UpdateParticipant', {room, identity, permission: {
          canPublish: true, canSubscribe: true, canPublishData: false,
          canPublishSources: collaborationSources(true), canUpdateMetadata: false,
        }});
        for (const track of person?.tracks || []) {
          if (track.source === 2 || track.source === 'MICROPHONE') {
            await live('MutePublishedTrack', {room, identity, trackSid: track.sid, muted: true}, true);
          }
        }
        // Rotate membership identity in SQL before delivery. Revoking the old
        // generation prevents a cached unmuted token from undoing host mute.
        await live('RemoveParticipant', {room, identity, revokeTokenTs: Math.floor(now() / 1000) + 30}, true);
      }
    } else if (job.action === 'remove' || job.action === 'end') {
      for (const identity of job.identities) {
        // Revocation cutoff stays within LiveKit Cloud's 60-second limit. Re-admission uses a fresh
        // membership generation identity, so an old token cannot claim its seat.
        await live('RemoveParticipant', {room, identity, revokeTokenTs: Math.floor(now() / 1000) + 30}, true);
      }
      if (job.action === 'end') await live('DeleteRoom', {room}, true);
    } else {
      throw new Error('collaboration_invalid_job');
    }
    await acknowledge(job.id);
  }
}
