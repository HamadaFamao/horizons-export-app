import { supabase } from '@/lib/supabaseClient';
import {
  PROJECT_NOTE_ALLOWED_MIME_TYPES,
  PROJECT_NOTE_MAX_ATTACHMENT_BYTES,
  PROJECT_NOTE_SECTIONS,
} from '@/lib/projectNotesRegistry';

export const PROJECT_NOTES_BUCKET = 'project-notes-attachments';

function buildEmptySectionStats() {
  return {
    total_count: 0,
    open_count: 0,
    new_count: 0,
    in_progress_count: 0,
    ready_for_review_count: 0,
    completed_count: 0,
    deferred_count: 0,
    rejected_count: 0,
    duplicate_count: 0,
    archived_count: 0,
  };
}

function normalizeStats(rawStats = {}) {
  const rawBySection = rawStats?.by_section || {};
  const by_section = {};
  for (const sec of PROJECT_NOTE_SECTIONS) {
    by_section[sec.id] = {
      ...buildEmptySectionStats(),
      ...(rawBySection[sec.id] || {}),
    };
  }
  return {
    open_count: Number(rawStats?.open_count || 0),
    new_count: Number(rawStats?.new_count || 0),
    in_progress_count: Number(rawStats?.in_progress_count || 0),
    ready_for_review_count: Number(rawStats?.ready_for_review_count || 0),
    completed_count: Number(rawStats?.completed_count || 0),
    deferred_count: Number(rawStats?.deferred_count || 0),
    rejected_count: Number(rawStats?.rejected_count || 0),
    duplicate_count: Number(rawStats?.duplicate_count || 0),
    archived_count: Number(rawStats?.archived_count || 0),
    deleted_count: Number(rawStats?.deleted_count || 0),
    by_section,
  };
}

function unwrapRpc(data, error, fallbackCode) {
  if (error) {
    const err = new Error(error.message || fallbackCode);
    err.code = error.code;
    err.details = error.details;
    err.hint = error.hint;
    throw err;
  }
  return data;
}

function inferExtension(file) {
  const mime = String(file?.type || '').toLowerCase();
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/gif') return 'gif';
  if (mime === 'application/pdf') return 'pdf';
  if (mime === 'image/jpeg') return 'jpg';

  const name = String(file?.name || '');
  const parts = name.split('.');
  if (parts.length > 1) {
    const ext = parts.pop().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ext) return ext;
  }
  return 'bin';
}

function normalizeMimeType(file) {
  const mime = String(file?.type || '').toLowerCase().trim();
  if (mime === 'image/jpg') return 'image/jpeg';
  return mime;
}

export async function fetchProjectNotesStaffDirectory() {
  const { data, error } = await supabase.rpc('project_notes_staff_directory');
  const rows = unwrapRpc(data, error, 'project_notes_staff_directory_failed');
  return Array.isArray(rows) ? rows : [];
}

export async function listProjectNotes(filters = {}) {
  const params = {
    p_section: filters.section || null,
    p_status: filters.status || null,
    p_priority: filters.priority || null,
    p_note_type: filters.noteType ?? filters.note_type ?? null,
    p_assigned_to: filters.assignedTo ?? filters.assigned_to ?? null,
    p_created_by: filters.createdBy ?? filters.created_by ?? null,
    p_search: filters.search ? String(filters.search).trim() : null,
    p_date_from: filters.dateFrom ?? filters.date_from ?? null,
    p_date_to: filters.dateTo ?? filters.date_to ?? null,
    p_view: filters.view || 'open',
    p_include_deleted: Boolean(filters.includeDeleted ?? filters.include_deleted ?? false),
    p_limit: filters.limit ?? 200,
    p_offset: filters.offset ?? 0,
  };

  const { data, error } = await supabase.rpc('project_notes_list', params);
  const res = unwrapRpc(data, error, 'project_notes_list_failed');

  return {
    items: Array.isArray(res?.items) ? res.items : [],
    stats: normalizeStats(res?.stats),
    is_manager: Boolean(res?.is_manager),
  };
}

export async function getProjectNote(noteId) {
  if (!noteId) throw new Error('note_id_required');
  const { data, error } = await supabase.rpc('project_notes_get', {
    p_note_id: noteId,
  });
  return unwrapRpc(data, error, 'project_notes_get_failed');
}

export async function findDuplicateProjectNotes(sectionOrOptions, query, excludeId = null) {
  const isObj = sectionOrOptions && typeof sectionOrOptions === 'object';
  const section = isObj ? sectionOrOptions.section : sectionOrOptions;
  const searchQuery = isObj ? sectionOrOptions.query : query;
  const exclude = isObj ? (sectionOrOptions.excludeId ?? sectionOrOptions.exclude_id ?? null) : excludeId;

  const trimmed = String(searchQuery || '').trim();
  if (trimmed.length < 2) return [];

  const { data, error } = await supabase.rpc('project_notes_find_duplicates', {
    p_section: section || null,
    p_query: trimmed,
    p_exclude_id: exclude || null,
  });
  const rows = unwrapRpc(data, error, 'project_notes_find_duplicates_failed');
  return Array.isArray(rows) ? rows : [];
}

export async function createProjectNote(payload = {}) {
  const { data, error } = await supabase.rpc('project_notes_create', {
    p_section: payload.section,
    p_title: payload.title,
    p_description: payload.description,
    p_note_type: payload.noteType ?? payload.note_type ?? 'bug',
    p_priority: payload.priority || 'medium',
    p_affected_url: (payload.affectedUrl ?? payload.affected_url) || null,
    p_reference_code: (payload.referenceCode ?? payload.reference_code) || null,
    p_assigned_to: (payload.assignedTo ?? payload.assigned_to) || null,
  });
  return unwrapRpc(data, error, 'project_notes_create_failed');
}

export async function updateProjectNote(noteIdOrPayload, maybePatch = {}) {
  const isSingleObj = noteIdOrPayload && typeof noteIdOrPayload === 'object';
  const noteId = isSingleObj ? (noteIdOrPayload.noteId ?? noteIdOrPayload.id) : noteIdOrPayload;
  const patch = isSingleObj ? noteIdOrPayload : (maybePatch || {});

  if (!noteId) throw new Error('note_id_required');

  const hasAffectedUrl = Object.prototype.hasOwnProperty.call(patch, 'affectedUrl')
    || Object.prototype.hasOwnProperty.call(patch, 'affected_url');
  const hasRefCode = Object.prototype.hasOwnProperty.call(patch, 'referenceCode')
    || Object.prototype.hasOwnProperty.call(patch, 'reference_code');
  const hasSummary = Object.prototype.hasOwnProperty.call(patch, 'completionSummary')
    || Object.prototype.hasOwnProperty.call(patch, 'completion_summary');

  const rawAffectedUrl = patch.affectedUrl ?? patch.affected_url;
  const rawRefCode = patch.referenceCode ?? patch.reference_code;
  const rawSummary = patch.completionSummary ?? patch.completion_summary;
  const assignedToVal = patch.assignedTo !== undefined ? patch.assignedTo : patch.assigned_to;

  const clearAssignedTo = Boolean(
    patch.clearAssignedTo
    ?? patch.clear_assigned_to
    ?? (assignedToVal === null)
  );

  const { data, error } = await supabase.rpc('project_notes_update', {
    p_note_id: noteId,
    p_section: patch.section ?? null,
    p_title: patch.title ?? null,
    p_description: patch.description ?? null,
    p_note_type: patch.noteType ?? patch.note_type ?? null,
    p_priority: patch.priority ?? null,
    p_status: patch.status ?? null,
    p_affected_url: hasAffectedUrl ? (rawAffectedUrl ?? '') : null,
    p_reference_code: hasRefCode ? (rawRefCode ?? '') : null,
    p_assigned_to: clearAssignedTo ? null : (assignedToVal || null),
    p_clear_assigned_to: clearAssignedTo,
    p_completed_by: (patch.completedBy ?? patch.completed_by) || null,
    p_completion_summary: hasSummary ? (rawSummary ?? '') : null,
  });

  return unwrapRpc(data, error, 'project_notes_update_failed');
}

export async function approveProjectNote(noteIdOrOptions, completedByOrOpts, maybeManagerNote = null) {
  let noteId = noteIdOrOptions;
  let completedBy = null;
  let managerNote = null;

  if (noteIdOrOptions && typeof noteIdOrOptions === 'object') {
    noteId = noteIdOrOptions.noteId ?? noteIdOrOptions.id;
    completedBy = noteIdOrOptions.completedBy ?? noteIdOrOptions.completed_by;
    managerNote = noteIdOrOptions.managerNote ?? noteIdOrOptions.manager_note ?? null;
  } else if (completedByOrOpts && typeof completedByOrOpts === 'object') {
    completedBy = completedByOrOpts.completedBy ?? completedByOrOpts.completed_by;
    managerNote = completedByOrOpts.managerNote ?? completedByOrOpts.manager_note ?? null;
  } else {
    completedBy = completedByOrOpts;
    managerNote = maybeManagerNote;
  }

  if (!noteId) throw new Error('note_id_required');
  if (!completedBy) throw new Error('valid_completed_by_required');

  const { data, error } = await supabase.rpc('project_notes_approve', {
    p_note_id: noteId,
    p_completed_by: completedBy,
    p_manager_note: managerNote || null,
  });

  return unwrapRpc(data, error, 'project_notes_approve_failed');
}

export async function finalizeProjectNoteStatus(
  noteIdOrOptions,
  statusOrOpts,
  maybeReason = null,
  maybeDuplicateOfId = null
) {
  let noteId = noteIdOrOptions;
  let status = null;
  let reason = null;
  let duplicateOfId = null;

  if (noteIdOrOptions && typeof noteIdOrOptions === 'object') {
    noteId = noteIdOrOptions.noteId ?? noteIdOrOptions.id;
    status = noteIdOrOptions.status;
    reason = noteIdOrOptions.reason ?? noteIdOrOptions.managerNote ?? null;
    duplicateOfId = noteIdOrOptions.duplicateOfId ?? noteIdOrOptions.duplicate_of_id ?? null;
  } else if (statusOrOpts && typeof statusOrOpts === 'object') {
    status = statusOrOpts.status;
    reason = statusOrOpts.reason ?? statusOrOpts.managerNote ?? null;
    duplicateOfId = statusOrOpts.duplicateOfId ?? statusOrOpts.duplicate_of_id ?? null;
  } else {
    status = statusOrOpts;
    reason = maybeReason;
    duplicateOfId = maybeDuplicateOfId;
  }

  if (!noteId) throw new Error('note_id_required');
  if (!status) throw new Error('invalid_finalize_status');

  const { data, error } = await supabase.rpc('project_notes_finalize_status', {
    p_note_id: noteId,
    p_status: status,
    p_reason: reason || null,
    p_duplicate_of_id: duplicateOfId || null,
  });

  return unwrapRpc(data, error, 'project_notes_finalize_status_failed');
}

export async function deleteProjectNote(noteId, permanentOrOptions = false) {
  if (!noteId) throw new Error('note_id_required');
  const permanent = typeof permanentOrOptions === 'object'
    ? Boolean(permanentOrOptions?.permanent)
    : Boolean(permanentOrOptions);

  const { data, error } = await supabase.rpc('project_notes_delete', {
    p_note_id: noteId,
    p_permanent: permanent,
  });

  const res = unwrapRpc(data, error, 'project_notes_delete_failed');

  if (permanent && Array.isArray(res?.storage_paths) && res.storage_paths.length > 0) {
    await removeAttachmentPaths(res.storage_paths).catch(() => {});
  }

  return res;
}

export async function restoreProjectNote(noteId) {
  if (!noteId) throw new Error('note_id_required');
  const { data, error } = await supabase.rpc('project_notes_restore', {
    p_note_id: noteId,
  });
  return unwrapRpc(data, error, 'project_notes_restore_failed');
}

export async function addProjectNoteComment(noteIdOrOptions, maybeBody) {
  const isObj = noteIdOrOptions && typeof noteIdOrOptions === 'object';
  const noteId = isObj ? (noteIdOrOptions.noteId ?? noteIdOrOptions.id) : noteIdOrOptions;
  const body = isObj ? noteIdOrOptions.body : maybeBody;

  if (!noteId) throw new Error('note_id_required');
  const { data, error } = await supabase.rpc('project_notes_add_comment', {
    p_note_id: noteId,
    p_body: body,
  });
  return unwrapRpc(data, error, 'project_notes_add_comment_failed');
}

export async function uploadProjectNoteAttachment(noteIdOrOptions, maybeFile, maybeCommentId = null) {
  const isObj = noteIdOrOptions && typeof noteIdOrOptions === 'object';
  const noteId = isObj ? (noteIdOrOptions.noteId ?? noteIdOrOptions.id) : noteIdOrOptions;
  const file = isObj ? noteIdOrOptions.file : maybeFile;
  const commentId = isObj ? (noteIdOrOptions.commentId ?? noteIdOrOptions.comment_id ?? null) : maybeCommentId;
  const explicitUserId = isObj ? noteIdOrOptions.userId : null;

  if (!noteId) throw new Error('note_id_required');
  if (!file) throw new Error('file_required');

  const mimeType = normalizeMimeType(file);
  if (!PROJECT_NOTE_ALLOWED_MIME_TYPES.includes(mimeType)) {
    throw new Error('invalid_mime_type');
  }

  const byteSize = Number(file.size || 0);
  if (!Number.isFinite(byteSize) || byteSize < 1 || byteSize > PROJECT_NOTE_MAX_ATTACHMENT_BYTES) {
    throw new Error('invalid_byte_size');
  }

  let uid = explicitUserId;
  if (!uid) {
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr) throw userErr;
    uid = userData?.user?.id || null;
  }
  if (!uid) throw new Error('not_authenticated');

  const ext = inferExtension(file);
  const rand = Math.random().toString(36).slice(2, 8);
  const storagePath = `${uid}/${noteId}/${Date.now()}-${rand}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(PROJECT_NOTES_BUCKET)
    .upload(storagePath, file, {
      contentType: mimeType,
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  try {
    const { data, error: regError } = await supabase.rpc('project_notes_register_attachment', {
      p_note_id: noteId,
      p_storage_path: storagePath,
      p_file_name: String(file.name || `attachment.${ext}`).slice(0, 255),
      p_mime_type: mimeType,
      p_byte_size: byteSize,
      p_comment_id: commentId || null,
    });
    return unwrapRpc(data, regError, 'project_notes_register_attachment_failed');
  } catch (err) {
    // Best-effort cleanup if manager; non-managers have DELETE blocked by storage RLS.
    await supabase.storage.from(PROJECT_NOTES_BUCKET).remove([storagePath]).catch(() => {});
    throw err;
  }
}

export async function createSignedAttachmentUrl(storagePath, expiresInSeconds = 3600) {
  if (!storagePath || typeof storagePath !== 'string') return null;
  if (/^https?:\/\//i.test(storagePath)) return storagePath;
  const { data, error } = await supabase.storage
    .from(PROJECT_NOTES_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error) {
    return null;
  }
  return data?.signedUrl || null;
}

export async function removeAttachmentPaths(paths = []) {
  const cleanPaths = (Array.isArray(paths) ? paths : [paths])
    .filter((p) => typeof p === 'string' && p.trim().length > 0)
    .map((p) => p.trim());

  if (cleanPaths.length === 0) return { removed: true, count: 0 };

  const { error } = await supabase.storage
    .from(PROJECT_NOTES_BUCKET)
    .remove(cleanPaths);

  if (error) {
    return { removed: false, count: 0, error };
  }
  return { removed: true, count: cleanPaths.length };
}
