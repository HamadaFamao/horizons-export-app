/**
 * Formats a concise human-readable explanation for why an account was suggested.
 */
export function formatSuggestionReason(reasonType, meta = {}, t) {
  const mutualCount = Number(meta?.mutual_count || 0);
  const sharedTopic = typeof meta?.shared_topic === 'string' ? meta.shared_topic.trim() : '';

  if (reasonType === 'mutual_friends') {
    if (mutualCount === 1) {
      return t
        ? t('phase21.suggestions.reason_mutual_one', { defaultValue: '1 mutual friend' })
        : '1 mutual friend';
    }
    if (mutualCount === 2) {
      return t
        ? t('phase21.suggestions.reason_mutual_two', { defaultValue: '2 mutual friends' })
        : '2 mutual friends';
    }
    if (mutualCount > 2) {
      return t
        ? t('phase21.suggestions.reason_mutual_count', {
            count: mutualCount,
            defaultValue: `${mutualCount} mutual friends`,
          })
        : `${mutualCount} mutual friends`;
    }
    return t
      ? t('phase21.suggestions.reason_trending', { defaultValue: 'Active creator' })
      : 'Active creator';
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
