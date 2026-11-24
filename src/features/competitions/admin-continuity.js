// Called only after the same-session, same-capability continuity lease is verified.
// Draft edits keep their original revision; published selection restores fresh server state.
export function restoreAdminWorkspace(saved, workspace) {
  if (!saved) return null;
  if (saved.seriesCode && workspace?.series?.code && saved.seriesCode !== workspace.series.code) return null;
  if (!saved.draft) return saved;
  const current = workspace.competitions.find(c => c.id === saved.draft.id);
  if (!current) return null;
  if (current.state === 'draft' && saved.draft.state === 'draft') return saved;
  const draft = { ...structuredClone(current), gift_pool: structuredClone(workspace.gift_pool || []) };
  return {
    ...saved,
    seriesCode: workspace?.series?.code || saved.seriesCode,
    draft,
    original: JSON.stringify(draft),
    expectedPool: structuredClone(draft.gift_pool),
    creating: false,
    preview: false,
    rewardKinds: {},
  };
}
