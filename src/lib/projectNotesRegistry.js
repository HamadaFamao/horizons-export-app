export const PROJECT_NOTE_ALLOWED_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

export const PROJECT_NOTE_MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const PROJECT_NOTE_SECTIONS = Object.freeze([
  {
    id: 'home_feed',
    value: 'home_feed',
    labelKey: 'adminProjectNotes.sections.home_feed',
    defaultLabel: 'Home & Feed',
    emoji: '🏠',
    badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200 border-sky-200 dark:border-sky-800',
  },
  {
    id: 'profiles_accounts',
    value: 'profiles_accounts',
    labelKey: 'adminProjectNotes.sections.profiles_accounts',
    defaultLabel: 'Profiles & Accounts',
    emoji: '👤',
    badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800',
  },
  {
    id: 'login_auth',
    value: 'login_auth',
    labelKey: 'adminProjectNotes.sections.login_auth',
    defaultLabel: 'Login & Auth',
    emoji: '🔐',
    badgeClass: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700',
  },
  {
    id: 'posts_media',
    value: 'posts_media',
    labelKey: 'adminProjectNotes.sections.posts_media',
    defaultLabel: 'Posts & Media',
    emoji: '📸',
    badgeClass: 'bg-pink-100 text-pink-800 dark:bg-pink-900/40 dark:text-pink-200 border-pink-200 dark:border-pink-800',
  },
  {
    id: 'live_streaming',
    value: 'live_streaming',
    labelKey: 'adminProjectNotes.sections.live_streaming',
    defaultLabel: 'Live Streaming',
    emoji: '📺',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200 border-rose-200 dark:border-rose-800',
  },
  {
    id: 'team_pk_competitions',
    value: 'team_pk_competitions',
    labelKey: 'adminProjectNotes.sections.team_pk_competitions',
    defaultLabel: 'Team & PK Competitions',
    emoji: '⚔️',
    badgeClass: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200 border-orange-200 dark:border-orange-800',
  },
  {
    id: 'voice_rooms',
    value: 'voice_rooms',
    labelKey: 'adminProjectNotes.sections.voice_rooms',
    defaultLabel: 'Voice Rooms',
    emoji: '🎙️',
    badgeClass: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200 border-violet-200 dark:border-violet-800',
  },
  {
    id: 'gifts_animations',
    value: 'gifts_animations',
    labelKey: 'adminProjectNotes.sections.gifts_animations',
    defaultLabel: 'Gifts & Animations',
    emoji: '🎁',
    badgeClass: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-900/40 dark:text-fuchsia-200 border-fuchsia-200 dark:border-fuchsia-800',
  },
  {
    id: 'wallet_coins_payments',
    value: 'wallet_coins_payments',
    labelKey: 'adminProjectNotes.sections.wallet_coins_payments',
    defaultLabel: 'Wallet, Coins & Payments',
    emoji: '🪙',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200 border-amber-200 dark:border-amber-800',
  },
  {
    id: 'vip_subscriptions',
    value: 'vip_subscriptions',
    labelKey: 'adminProjectNotes.sections.vip_subscriptions',
    defaultLabel: 'VIP & Subscriptions',
    emoji: '👑',
    badgeClass: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200 border-yellow-200 dark:border-yellow-800',
  },
  {
    id: 'agencies_families',
    value: 'agencies_families',
    labelKey: 'adminProjectNotes.sections.agencies_families',
    defaultLabel: 'Agencies & Families',
    emoji: '🏰',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800',
  },
  {
    id: 'dating_matching',
    value: 'dating_matching',
    labelKey: 'adminProjectNotes.sections.dating_matching',
    defaultLabel: 'Dating & Matching',
    emoji: '💘',
    badgeClass: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200 border-red-200 dark:border-red-800',
  },
  {
    id: 'mini_games',
    value: 'mini_games',
    labelKey: 'adminProjectNotes.sections.mini_games',
    defaultLabel: 'Mini-Games',
    emoji: '🎮',
    badgeClass: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200 border-purple-200 dark:border-purple-800',
  },
  {
    id: 'messaging_notifications',
    value: 'messaging_notifications',
    labelKey: 'adminProjectNotes.sections.messaging_notifications',
    defaultLabel: 'Messaging & Notifications',
    emoji: '💬',
    badgeClass: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-200 border-cyan-200 dark:border-cyan-800',
  },
  {
    id: 'admin_staff',
    value: 'admin_staff',
    labelKey: 'adminProjectNotes.sections.admin_staff',
    defaultLabel: 'Admin & Staff',
    emoji: '🛡️',
    badgeClass: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-200 border-teal-200 dark:border-teal-800',
  },
  {
    id: 'studio_sound_library',
    value: 'studio_sound_library',
    labelKey: 'adminProjectNotes.sections.studio_sound_library',
    defaultLabel: 'Studio & Sound Library',
    emoji: '🎧',
    badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200 border-blue-200 dark:border-blue-800',
  },
  {
    id: 'general_other',
    value: 'general_other',
    labelKey: 'adminProjectNotes.sections.general_other',
    defaultLabel: 'General & Other',
    emoji: '🧩',
    badgeClass: 'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700',
  },
]);

export const PROJECT_NOTE_TYPES = Object.freeze([
  {
    id: 'bug',
    value: 'bug',
    labelKey: 'adminProjectNotes.types.bug',
    defaultLabel: 'Bug',
    emoji: '🐛',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200 border-rose-200 dark:border-rose-800',
  },
  {
    id: 'task',
    value: 'task',
    labelKey: 'adminProjectNotes.types.task',
    defaultLabel: 'Task',
    emoji: '📌',
    badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200 border-blue-200 dark:border-blue-800',
  },
  {
    id: 'feature',
    value: 'feature',
    labelKey: 'adminProjectNotes.types.feature',
    defaultLabel: 'Feature',
    emoji: '✨',
    badgeClass: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200 border-purple-200 dark:border-purple-800',
  },
  {
    id: 'improvement',
    value: 'improvement',
    labelKey: 'adminProjectNotes.types.improvement',
    defaultLabel: 'Improvement',
    emoji: '🛠️',
    badgeClass: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-200 border-teal-200 dark:border-teal-800',
  },
  {
    id: 'ui_ux',
    value: 'ui_ux',
    labelKey: 'adminProjectNotes.types.ui_ux',
    defaultLabel: 'UI / UX',
    emoji: '🎨',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200 border-amber-200 dark:border-amber-800',
  },
  {
    id: 'security_performance',
    value: 'security_performance',
    labelKey: 'adminProjectNotes.types.security_performance',
    defaultLabel: 'Security & Performance',
    emoji: '🔒',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800',
  },
]);

export const PROJECT_NOTE_PRIORITIES = Object.freeze([
  {
    id: 'low',
    value: 'low',
    labelKey: 'adminProjectNotes.priorities.low',
    defaultLabel: 'Low',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
    dotClass: 'bg-slate-400',
  },
  {
    id: 'medium',
    value: 'medium',
    labelKey: 'adminProjectNotes.priorities.medium',
    defaultLabel: 'Medium',
    badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200 border-sky-200 dark:border-sky-800',
    dotClass: 'bg-sky-500',
  },
  {
    id: 'high',
    value: 'high',
    labelKey: 'adminProjectNotes.priorities.high',
    defaultLabel: 'High',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200 border-amber-200 dark:border-amber-800',
    dotClass: 'bg-amber-500',
  },
  {
    id: 'critical',
    value: 'critical',
    labelKey: 'adminProjectNotes.priorities.critical',
    defaultLabel: 'Critical',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200 border-rose-200 dark:border-rose-800',
    dotClass: 'bg-rose-600',
  },
]);

export const PROJECT_NOTE_STATUSES = Object.freeze([
  {
    id: 'new',
    value: 'new',
    labelKey: 'adminProjectNotes.statuses.new',
    defaultLabel: 'New',
    isOpen: true,
    isFinalized: false,
    emoji: '🆕',
    badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200 border-sky-200 dark:border-sky-800',
  },
  {
    id: 'in_progress',
    value: 'in_progress',
    labelKey: 'adminProjectNotes.statuses.in_progress',
    defaultLabel: 'In Progress',
    isOpen: true,
    isFinalized: false,
    emoji: '⚙️',
    badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800',
  },
  {
    id: 'ready_for_review',
    value: 'ready_for_review',
    labelKey: 'adminProjectNotes.statuses.ready_for_review',
    defaultLabel: 'Ready for Review',
    isOpen: true,
    isFinalized: false,
    emoji: '🔎',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200 border-amber-200 dark:border-amber-800',
  },
  {
    id: 'completed',
    value: 'completed',
    labelKey: 'adminProjectNotes.statuses.completed',
    defaultLabel: 'Completed',
    isOpen: false,
    isFinalized: true,
    emoji: '✅',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800',
  },
  {
    id: 'deferred',
    value: 'deferred',
    labelKey: 'adminProjectNotes.statuses.deferred',
    defaultLabel: 'Deferred',
    isOpen: true,
    isFinalized: false,
    emoji: '⏸️',
    badgeClass: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200 border-purple-200 dark:border-purple-800',
  },
  {
    id: 'rejected',
    value: 'rejected',
    labelKey: 'adminProjectNotes.statuses.rejected',
    defaultLabel: 'Rejected',
    isOpen: false,
    isFinalized: true,
    emoji: '❌',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200 border-rose-200 dark:border-rose-800',
  },
  {
    id: 'duplicate',
    value: 'duplicate',
    labelKey: 'adminProjectNotes.statuses.duplicate',
    defaultLabel: 'Duplicate',
    isOpen: false,
    isFinalized: true,
    emoji: '🔗',
    badgeClass: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200 border-orange-200 dark:border-orange-800',
  },
  {
    id: 'archived',
    value: 'archived',
    labelKey: 'adminProjectNotes.statuses.archived',
    defaultLabel: 'Archived',
    isOpen: false,
    isFinalized: true,
    emoji: '📦',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  },
]);

export const PROJECT_NOTE_SECTION_MAP = Object.freeze(
  Object.fromEntries(PROJECT_NOTE_SECTIONS.map((item) => [item.id, item]))
);

export const PROJECT_NOTE_TYPE_MAP = Object.freeze(
  Object.fromEntries(PROJECT_NOTE_TYPES.map((item) => [item.id, item]))
);

export const PROJECT_NOTE_PRIORITY_MAP = Object.freeze(
  Object.fromEntries(PROJECT_NOTE_PRIORITIES.map((item) => [item.id, item]))
);

export const PROJECT_NOTE_STATUS_MAP = Object.freeze(
  Object.fromEntries(PROJECT_NOTE_STATUSES.map((item) => [item.id, item]))
);

/**
 * Validates that an affected URL is safe for anchor rendering
 * (same-origin relative path or http/https URL; blocks javascript:, data:, vbscript:, //).
 */
export function isSafeAffectedUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function resolveLabel(t, entry, fallback) {
  if (!entry) return fallback || '';
  if (typeof t === 'function') {
    return t(entry.labelKey, { defaultValue: entry.defaultLabel });
  }
  return entry.defaultLabel || fallback || '';
}

function translate(t, key, defaultValue, options = {}) {
  if (typeof t === 'function') {
    return t(key, { defaultValue, ...options });
  }
  return defaultValue.replace(/\{\{(\w+)\}\}/g, (_, token) => (
    options[token] !== undefined ? String(options[token]) : ''
  ));
}

/**
 * Formats selected project notes into a clean copyable task batch brief.
 * Manual-only utility: never modifies note statuses.
 */
export function formatTaskBatchBrief(notes, { t, locale = 'en', sectionMap = PROJECT_NOTE_SECTION_MAP } = {}) {
  if (!Array.isArray(notes) || notes.length === 0) return '';

  const headerTitle = translate(
    t,
    'adminProjectNotes.copyBatch.briefHeader',
    'Famo Project Tasks & Notes ({{count}})',
    { count: notes.length }
  );

  let formattedDate = '';
  try {
    formattedDate = new Intl.DateTimeFormat(locale || 'en', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date());
  } catch {
    formattedDate = new Date().toISOString();
  }

  const lines = [
    headerTitle,
    `${translate(t, 'adminProjectNotes.copyBatch.exportedAt', 'Exported')}: ${formattedDate}`,
    '============================================================',
    '',
  ];

  notes.forEach((note, index) => {
    if (!note) return;
    const secEntry = sectionMap?.[note.section] || PROJECT_NOTE_SECTION_MAP[note.section];
    const typeEntry = PROJECT_NOTE_TYPE_MAP[note.note_type];
    const priorityEntry = PROJECT_NOTE_PRIORITY_MAP[note.priority];
    const statusEntry = PROJECT_NOTE_STATUS_MAP[note.status];

    const secLabel = resolveLabel(t, secEntry, note.section);
    const typeLabel = resolveLabel(t, typeEntry, note.note_type);
    const priorityLabel = resolveLabel(t, priorityEntry, note.priority);
    const statusLabel = resolveLabel(t, statusEntry, note.status);

    const codePrefix = note.code ? `[${note.code}] ` : '';
    lines.push(`${index + 1}. ${codePrefix}${note.title || ''}`);
    lines.push(
      `   ${translate(t, 'adminProjectNotes.fields.section', 'Section')}: ${secLabel} | `
      + `${translate(t, 'adminProjectNotes.fields.type', 'Type')}: ${typeLabel} | `
      + `${translate(t, 'adminProjectNotes.fields.priority', 'Priority')}: ${priorityLabel} | `
      + `${translate(t, 'adminProjectNotes.fields.status', 'Status')}: ${statusLabel}`
    );

    if (note.description) {
      lines.push(`   ${translate(t, 'adminProjectNotes.fields.description', 'Description')}:`);
      String(note.description)
        .split(/\r?\n/)
        .forEach((line) => lines.push(`     ${line}`));
    }

    if (note.affected_url && isSafeAffectedUrl(note.affected_url)) {
      lines.push(`   ${translate(t, 'adminProjectNotes.fields.affectedUrl', 'Affected URL')}: ${note.affected_url}`);
    }
    if (note.reference_code) {
      lines.push(`   ${translate(t, 'adminProjectNotes.fields.referenceCode', 'Reference')}: ${note.reference_code}`);
    }

    const assigneeName = note.assigned_to_profile?.name;
    const creatorName = note.created_by_profile?.name;
    if (creatorName || assigneeName) {
      const parts = [];
      if (creatorName) parts.push(`${translate(t, 'adminProjectNotes.actors.createdBy', 'Created By')}: ${creatorName}`);
      if (assigneeName) parts.push(`${translate(t, 'adminProjectNotes.actors.assignedTo', 'Assigned To')}: ${assigneeName}`);
      lines.push(`   ${parts.join(' | ')}`);
    }

    if (note.completion_summary) {
      lines.push(`   ${translate(t, 'adminProjectNotes.fields.completionSummary', 'Completion Summary')}: ${note.completion_summary}`);
    }
    if (note.manager_note) {
      lines.push(`   ${translate(t, 'adminProjectNotes.fields.managerNote', 'Manager Note')}: ${note.manager_note}`);
    }

    lines.push('');
  });

  const scopeReminder = translate(
    t,
    'adminProjectNotes.copyBatch.scopeReminder',
    'Work only on the listed FAMO issues. Do not modify unrelated modules. Reading reference components does not authorize editing them. No Production mutation without separate Product approval.'
  );
  lines.push('------------------------------------------------------------');
  lines.push(scopeReminder);

  return lines.join('\n').trim();
}
