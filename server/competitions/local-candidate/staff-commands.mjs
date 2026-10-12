// LOCAL ONLY: trusted database command composition, not an HTTP/Auth adapter.
// The caller supplies a privileged loopback pool whose transaction principal was
// established by trusted infrastructure. This module never sets JWT claims or roles.
import { createCompetitionRepository } from '../repository.mjs';

function fail(code, sqlstate = code) {
  throw Object.assign(new Error(code), { code: sqlstate });
}
const capabilityFor = Object.freeze({
  readDraftWorkspace: 'can_view_competitions',
  createWeeklyDraft: 'can_manage_competitions',
  saveDraft: 'can_manage_competitions',
});
export function createLocalStaffCompetitionCommands({ pool, seriesId, validateRewardReferences } = {}) {
  if (pool?.options?.host !== '127.0.0.1' || pool.options.user !== 'competition_test')
    fail('competition_local_candidate_only');
  async function principal(client) {
    const { rows: [row] } = await client.query(
      'select inet_server_addr()::text as host,session_user::text,current_user::text,auth.uid()::text as actor_id');
    if (row.host !== '127.0.0.1/32' && row.host !== '127.0.0.1')
      fail('competition_local_candidate_only');
    if (row.session_user !== 'competition_test' || row.current_user !== 'competition_test')
      fail('competition_local_candidate_only');
    if (!row.actor_id) fail('competition_not_authorized', '42501');
    return row.actor_id;
  }
  const repository = createCompetitionRepository({
    pool, seriesId, validateRewardReferences,
    async authorizeTransaction(client, operation) {
      const capability = capabilityFor[operation];
      if (!capability) fail('competition_not_authorized', '42501');
      const actor = await principal(client);
      const requireCapability = () => client.query(
        'select famo_private.require_competition_permission($1)', [capability]);
      await requireCapability();
      // Same checked-out client, before COMMIT. Writes explicitly use READ COMMITTED,
      // so revocation committed while this command waited is visible here.
      // This is not a lock that serializes revocation through the commit boundary.
      return async () => {
        if (await principal(client) !== actor) fail('competition_principal_changed', '42501');
        await requireCapability();
      };
    },
  });
  return Object.freeze({
    readDraftWorkspace: () => repository.readDraftWorkspace(),
    createWeeklyDraft: input => repository.createWeeklyDraft(input),
    saveDraft: (input, options) => repository.saveDraft(input, options),
  });
}
