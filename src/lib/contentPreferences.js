export const CONTENT_PREFERENCES_STORAGE_KEY = 'famo_hidden_long_videos_v1';
export const CONTENT_PREFERENCES_EVENT = 'famo-content-preferences-changed';

const HASHTAG_RE = /#[\p{L}\p{N}_]+/gu;

function getSafeStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    /* ignore storage access errors */
  }
  return null;
}

export function extractCaptionHashtags(text) {
  const clean = String(text || '');
  if (!clean) return [];
  const matches = clean.match(HASHTAG_RE) || [];
  const seen = new Set();
  const out = [];
  for (const tag of matches) {
    const normalized = tag.toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
}

function isHashtagOnlyLine(line) {
  const stripped = String(line || '').replace(HASHTAG_RE, '').trim();
  return stripped.length === 0;
}

export function splitCaptionSummary(rawCaption) {
  const fullText = String(rawCaption || '').trim();
  if (!fullText) {
    return {
      firstLine: '',
      restText: '',
      fullText: '',
      hashtags: [],
      hasExpandable: false,
    };
  }

  const hashtags = extractCaptionHashtags(fullText);
  const lines = fullText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const nonHashtagIdx = lines.findIndex((line) => !isHashtagOnlyLine(line));
  const headlineIdx = nonHashtagIdx >= 0 ? nonHashtagIdx : 0;
  const firstLine = lines[headlineIdx] || fullText;
  const remainingLines = lines.filter((_, idx) => idx !== headlineIdx);
  const restText = remainingLines.join('\n').trim();
  const hasExpandable =
    lines.length > 1 || fullText.length > 70 || hashtags.length > 0;

  return {
    firstLine,
    restText,
    fullText,
    hashtags,
    hasExpandable,
  };
}

function normalizePreferences(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const toUniqueStrings = (arr) =>
    Array.isArray(arr)
      ? Array.from(new Set(arr.map((v) => String(v || '').trim()).filter(Boolean)))
      : [];
  return {
    hiddenPostIds: toUniqueStrings(source.hiddenPostIds),
    mutedTopics: toUniqueStrings(source.mutedTopics).map((t) => t.toLowerCase()),
    mutedCreatorIds: toUniqueStrings(source.mutedCreatorIds),
  };
}

export function readContentPreferences() {
  const storage = getSafeStorage();
  if (!storage) {
    return { hiddenPostIds: [], mutedTopics: [], mutedCreatorIds: [] };
  }
  try {
    const raw = storage.getItem(CONTENT_PREFERENCES_STORAGE_KEY);
    if (!raw) return { hiddenPostIds: [], mutedTopics: [], mutedCreatorIds: [] };
    return normalizePreferences(JSON.parse(raw));
  } catch {
    return { hiddenPostIds: [], mutedTopics: [], mutedCreatorIds: [] };
  }
}

export function hideLongVideoPreference(post, mode = 'this_video') {
  const current = readContentPreferences();
  if (!post || post.id == null) return current;

  const hiddenPostIds = new Set(current.hiddenPostIds);
  const mutedTopics = new Set(current.mutedTopics);
  const mutedCreatorIds = new Set(current.mutedCreatorIds);

  hiddenPostIds.add(String(post.id));

  if (mode === 'similar_content') {
    const tags = extractCaptionHashtags(post.caption);
    for (const tag of tags) {
      mutedTopics.add(tag);
    }
    const creatorId = post.user_id || post.author?.id || post.userId || null;
    if (creatorId && (tags.length === 0 || post.series?.id)) {
      mutedCreatorIds.add(String(creatorId));
    }
  }

  const next = {
    hiddenPostIds: Array.from(hiddenPostIds),
    mutedTopics: Array.from(mutedTopics),
    mutedCreatorIds: Array.from(mutedCreatorIds),
  };

  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(CONTENT_PREFERENCES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota errors */
    }
  }

  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(
        new CustomEvent(CONTENT_PREFERENCES_EVENT, { detail: next })
      );
    }
  } catch {
    /* ignore event dispatch errors */
  }

  return next;
}

export function isPostHiddenByPreferences(post, prefs = readContentPreferences()) {
  if (!post || post.id == null) return false;
  const normalized = normalizePreferences(prefs);

  if (normalized.hiddenPostIds.includes(String(post.id))) {
    return true;
  }

  const creatorId = post.user_id || post.author?.id || post.userId || null;
  if (creatorId && normalized.mutedCreatorIds.includes(String(creatorId))) {
    return true;
  }

  if (normalized.mutedTopics.length > 0 && post.caption) {
    const tags = extractCaptionHashtags(post.caption);
    if (tags.some((tag) => normalized.mutedTopics.includes(tag))) {
      return true;
    }
  }

  return false;
}

export function filterHiddenLongVideos(posts = [], prefs = readContentPreferences()) {
  if (!Array.isArray(posts) || posts.length === 0) return [];
  const normalized = normalizePreferences(prefs);
  return posts.filter((post) => !isPostHiddenByPreferences(post, normalized));
}
