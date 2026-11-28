/**
 * Formats a concise human-readable explanation for why an account was suggested.
 */
export function formatSuggestionReason(reasonType, meta = {}, t) {
  const mutualCount = Number(meta?.mutual_count || 0);
  const sharedTopic = typeof meta?.shared_topic === 'string' ? meta.shared_topic.trim() : '';

  if (reasonType === 'mutual_friends') {
    if (mutualCount > 0) {
      return t
        ? t('phase21.suggestions.reason_mutual_count', {
            count: mutualCount,
            defaultValue: `${mutualCount} mutual connections`,
          })
        : `${mutualCount} mutual connections`;
    }
    return t
      ? t('phase21.suggestions.reason_mutual', { defaultValue: 'Mutual circle' })
      : 'Mutual circle';
  }

  if (reasonType === 'shared_interests') {
    if (sharedTopic) {
      return t
        ? t('phase21.suggestions.reason_interest_topic', {
            topic: sharedTopic,
            defaultValue: `Shares #${sharedTopic}`,
          })
        : `Shares #${sharedTopic}`;
    }
    return t
      ? t('phase21.suggestions.reason_interest', { defaultValue: 'Shared interests' })
      : 'Shared interests';
  }

  return t
    ? t('phase21.suggestions.reason_trending', { defaultValue: 'Active creator' })
    : 'Active creator';
}
