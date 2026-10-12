// Dev-only fault injection for rendered component tests. This is not an Auth/Staff simulator.
import { createMockCompetitionAdapter } from '../mock-adapter.mjs';
export function createPreviewLab() {
  let replace, holdSave = false, holdBoard = false, failBoard = false, wrongMode = false, provisional = false;
  const pendingSaves = [], pendingBoards = [];
  const stats = { saves: 0, boards: 0, releasedSaves: 0, releasedBoards: 0 };
  const make = replacement => {
    const base = createMockCompetitionAdapter();
    return {
      ...base,
      async getDraftWorkspace(options) {
        const data = await base.getDraftWorkspace(options);
        if (replacement) data.competitions = data.competitions.map(c => c.state === 'draft' ? { ...c, title: 'Replacement sample draft' } : c);
        return data;
      },
      async getLeaderboard(...args) {
        stats.boards++;
        const shouldHold = holdBoard, shouldFail = failBoard, shouldMismatch = wrongMode;
        holdBoard = false; failBoard = false; wrongMode = false;
        const data = await base.getLeaderboard(...args);
        if (shouldHold) await new Promise(resolve => pendingBoards.push(resolve));
        if (shouldFail) throw new Error('Synthetic refresh failure');
        if (shouldMismatch) data.mode = data.mode === 'sender' ? 'receiver' : 'sender';
        if (provisional) data.final = false;
        return data;
      },
      async saveDraft(...args) {
        stats.saves++;
        const shouldHold = holdSave; holdSave = false;
        const data = await base.saveDraft(...args);
        if (shouldHold) await new Promise(resolve => pendingSaves.push(resolve));
        return data;
      },
    };
  };
  const initial = make(false);
  const control = {
    pauseNextSave: () => { holdSave = true; },
    pauseNextBoard: () => { holdBoard = true; },
    failNextBoard: () => { failBoard = true; },
    mismatchNextMode: () => { wrongMode = true; },
    setProvisional: value => { provisional = value; },
    replaceWorkspace: () => replace(make(true)),
    releaseSaves: () => { pendingSaves.splice(0).forEach(resolve => resolve()); stats.releasedSaves++; },
    releaseBoards: () => { pendingBoards.splice(0).forEach(resolve => resolve()); stats.releasedBoards++; },
    snapshot: () => ({ ...stats, pendingSaves: pendingSaves.length, pendingBoards: pendingBoards.length }),
  };
  return {
    initial,
    connect(setAdapter) {
      replace = setAdapter; window.__competitionPreviewLab = control;
      return () => { delete window.__competitionPreviewLab; replace = null; };
    },
  };
}
