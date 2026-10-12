// Dev-only acceptance-v1 presentation fixtures. No database, Auth or grant capability.
import { createMockCompetitionAdapter } from './mock-adapter.mjs';
import { GIFT_ACCEPTANCE_V1, tierForRank } from '../../src/features/competitions/model.js';
export function createAcceptancePreviewAdapter(options = {}) {
  const base = createMockCompetitionAdapter(options);
  const project = c => c && ({ ...c, contract_version: GIFT_ACCEPTANCE_V1,
    state: c.id === 'local-finished-week' ? 'settlement_pending' : c.state });
  return {
    ...base,
    async listCompetitions(options) {
      const data = await base.listCompetitions(options);
      return { ...data, competitions: data.competitions.map(project) };
    },
    async getCompetition(id, options) {
      const data = await base.getCompetition(id, options);
      return { ...data, competition: project(data.competition) };
    },
    async getDraftWorkspace(options) {
      const data = await base.getDraftWorkspace(options);
      return { ...data, contract_version: GIFT_ACCEPTANCE_V1, competitions: data.competitions.map(project) };
    },
    async getLeaderboard(id, mode, options) {
      const data = await base.getLeaderboard(id, mode, options);
      const { competition } = await base.getCompetition(id, options);
      const cycle = project(competition);
      const final = data.final && !cycle.cancellation_reason && cycle.state !== 'cancelled';
      const entry = r => r && ({ ...r, rule_id: tierForRank(cycle.reward_tiers, mode, r.rank)?.id || null });
      return { ...data, contract_version: GIFT_ACCEPTANCE_V1, state: cycle.state, final,
        rewards_granted: false, closed_at: final ? cycle.ends_at : null,
        winner_tiers: cycle.reward_tiers.filter(t => t.mode === mode),
        rows: data.rows.map(entry), my_entry: entry(data.my_entry) };
    },
  };
}
