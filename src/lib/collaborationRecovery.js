export function studioJoinPath(sessionId, invitationId, attempt = crypto.randomUUID()) {
  const params = new URLSearchParams({join: '1', attempt});
  if (invitationId) params.set('invitation', invitationId);
  return `/creator/session/${encodeURIComponent(sessionId)}?${params}`;
}

export function activePodcast(sessions) {
  return sessions.find(session => ['preparing', 'started'].includes(session.status));
}

export function admissionAction(invitationId, self) {
  return invitationId && self?.status !== 'joined' ? 'accept' : 'join';
}
