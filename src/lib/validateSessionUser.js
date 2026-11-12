// Verify the candidate token itself. A second implicit storage read can fall
// back to the anonymous key if storage/session state changes during bootstrap.
export async function validateSessionUser(auth, session) {
  if (!session?.access_token || !session?.user?.id) throw Error('auth_session_missing');
  const { data, error } = await auth.getUser(session.access_token);
  if (error) throw error;
  if (!data?.user || data.user.id !== session.user.id) throw Error('auth_session_changed');
  return data.user;
}
