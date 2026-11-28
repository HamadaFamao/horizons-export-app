import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  History,
  Link2,
  Loader2,
  MessageSquare,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import {
  PROJECT_NOTE_ALLOWED_MIME_TYPES,
  PROJECT_NOTE_MAX_ATTACHMENT_BYTES,
  PROJECT_NOTE_PRIORITIES,
  PROJECT_NOTE_PRIORITY_MAP,
  PROJECT_NOTE_SECTIONS,
  PROJECT_NOTE_SECTION_MAP,
  PROJECT_NOTE_STATUS_MAP,
  PROJECT_NOTE_TYPES,
  PROJECT_NOTE_TYPE_MAP,
  isSafeAffectedUrl,
} from '@/lib/projectNotesRegistry';
import {
  addProjectNoteComment,
  createSignedAttachmentUrl,
  deleteProjectNote,
  finalizeProjectNoteStatus,
  findDuplicateProjectNotes,
  getProjectNote,
  restoreProjectNote,
  updateProjectNote,
  uploadProjectNoteAttachment,
} from '@/lib/projectNotesService';
import { copyTextToClipboard } from '@/components/admin/project-notes/CopyBatchModal';
import {
  useVisualViewportKeyboard,
  useKeepFocusedInputVisible,
} from '@/hooks/useVisualViewportKeyboard';

function formatDateTime(iso, locale) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat(locale || 'en', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return String(iso);
  }
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function normalizeMime(file) {
  const raw = String(file?.type || '').toLowerCase().trim();
  return raw === 'image/jpg' ? 'image/jpeg' : raw;
}

function ActorCard({ label, icon: Icon, profile, timestamp, emptyText, locale, accentClass }) {
  const initials = (profile?.name || '?').trim().slice(0, 2).toUpperCase();
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 flex flex-col gap-2">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        <Icon className={`w-3.5 h-3.5 shrink-0 ${accentClass || ''}`} />
        <span>{label}</span>
      </div>
      {profile ? (
        <div className="flex items-center gap-2.5 min-w-0">
          <Avatar className="w-8 h-8 shrink-0 border border-slate-200 dark:border-slate-700">
            {profile.avatar_url ? <AvatarImage src={profile.avatar_url} alt={profile.name || ''} /> : null}
            <AvatarFallback className="text-xs font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {profile.name || profile.profile_id || profile.id}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {profile.staff_role && (
                <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                  {profile.staff_role}
                </span>
              )}
              {profile.profile_id && <span className="font-mono">@{profile.profile_id}</span>}
            </div>
            {timestamp && (
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                {formatDateTime(timestamp, locale)}
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="text-xs italic text-slate-500 dark:text-slate-400">{emptyText}</p>
      )}
    </div>
  );
}

export default function NoteDetailDrawer({
  noteId,
  open,
  onClose,
  staffDirectory = [],
  isTopManager = false,
  refreshToken = 0,
  onNoteUpdated,
  onNoteDeleted,
  onSelectNote,
  onRequestQuickApprove,
}) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { user } = useAuth() || {};

  const [note, setNote] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // Edit mode state
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    section: 'general_other',
    noteType: 'bug',
    priority: 'medium',
    title: '',
    description: '',
    affectedUrl: '',
    referenceCode: '',
    assignedTo: '',
  });
  const [editError, setEditError] = useState('');

  // Staff Ready-for-review state
  const [readyPerformer, setReadyPerformer] = useState('');
  const [completionSummary, setCompletionSummary] = useState('');

  // Manager Reject / Mark Duplicate inline panels
  const [decisionPanel, setDecisionPanel] = useState(null); // null | 'reject' | 'duplicate' | 'soft_delete'
  const [rejectReason, setRejectReason] = useState('');
  const [dupSearch, setDupSearch] = useState('');
  const [dupCandidates, setDupCandidates] = useState([]);
  const [dupSearching, setDupSearching] = useState(false);
  const [selectedDup, setSelectedDup] = useState(null);
  const [dupNote, setDupNote] = useState('');

  // Double-confirmed Permanent Delete dialog
  const [permDeleteOpen, setPermDeleteOpen] = useState(false);
  const [permDeleteStep, setPermDeleteStep] = useState(1);
  const [permConfirmCode, setPermConfirmCode] = useState('');

  // Attachments signed URLs & upload
  const [signedUrls, setSignedUrls] = useState({});
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const uploadInputRef = useRef(null);

  // Comments
  const [commentBody, setCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const dupSearchSeqRef = useRef(0);
  const copyCodeTimerRef = useRef(null);
  const drawerScrollRef = useRef(null);
  const commentFieldRef = useRef(null);
  const {
    isMobileViewport,
    viewportHeight,
    offsetTop,
    isKeyboardOpen,
    isTextInputFocused,
  } = useVisualViewportKeyboard();
  useKeepFocusedInputVisible(drawerScrollRef, { enabled: open, extraOffset: 28 });

  useEffect(() => {
    return () => {
      if (copyCodeTimerRef.current) {
        clearTimeout(copyCodeTimerRef.current);
        copyCodeTimerRef.current = null;
      }
    };
  }, []);

  const isEffectiveManager = Boolean(isTopManager || note?.is_manager);
  const statusMeta = note ? PROJECT_NOTE_STATUS_MAP[note.status] : null;
  const typeMeta = note ? PROJECT_NOTE_TYPE_MAP[note.note_type] : null;
  const priorityMeta = note ? PROJECT_NOTE_PRIORITY_MAP[note.priority] : null;
  const sectionMeta = note ? PROJECT_NOTE_SECTION_MAP[note.section] : null;
  const isFinalized = Boolean(statusMeta?.isFinalized);
  const isAuthor = Boolean(user?.id && note?.created_by && user.id === note.created_by);
  const canEditOpen = Boolean(note && !note.deleted_at && !isFinalized && (isEffectiveManager || isAuthor));

  const syncFormFromNote = useCallback(
    (data) => {
      if (!data) return;
      setEditForm({
        section: data.section || 'general_other',
        noteType: data.note_type || 'bug',
        priority: data.priority || 'medium',
        title: data.title || '',
        description: data.description || '',
        affectedUrl: data.affected_url || '',
        referenceCode: data.reference_code || '',
        assignedTo: data.assigned_to || '',
      });
      setReadyPerformer(data.completed_by || data.assigned_to || user?.id || '');
      setCompletionSummary(data.completion_summary || '');
    },
    [user?.id]
  );

  const loadNote = useCallback(
    async (idToLoad) => {
      if (!idToLoad) return;
      setLoading(true);
      setLoadError('');
      try {
        const data = await getProjectNote(idToLoad);
        setNote(data);
        syncFormFromNote(data);
      } catch (err) {
        const code = err?.message || 'generic';
        setLoadError(
          t(`adminProjectNotes.errors.${code}`, {
            defaultValue: err?.message || 'Failed to load project note.',
          })
        );
        setNote(null);
      } finally {
        setLoading(false);
      }
    },
    [syncFormFromNote, t]
  );

  useEffect(() => {
    if (!open || !noteId) {
      setNote(null);
      setIsEditing(false);
      setDecisionPanel(null);
      setPermDeleteOpen(false);
      setPermDeleteStep(1);
      setPermConfirmCode('');
      setSignedUrls({});
      setCommentBody('');
      return;
    }
    setIsEditing(false);
    setDecisionPanel(null);
    setRejectReason('');
    setSelectedDup(null);
    setDupNote('');
    setDupSearch('');
    setPermDeleteOpen(false);
    setPermDeleteStep(1);
    setPermConfirmCode('');
    setCopiedCode(false);
    loadNote(noteId);
  }, [open, noteId, refreshToken, loadNote]);

  // Escape closes drawer (when permanent delete modal isn't open)
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !permDeleteOpen) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, permDeleteOpen, onClose]);

  // Generate signed URLs for private attachments
  useEffect(() => {
    const list = note?.attachments;
    if (!open || !Array.isArray(list) || list.length === 0) {
      return undefined;
    }
    let cancelled = false;
    (async () => {
      const results = await Promise.all(
        list.map(async (att) => {
          const url = await createSignedAttachmentUrl(att.storage_path, 3600);
          return [att.id, url];
        })
      );
      if (cancelled) return;
      setSignedUrls((prev) => {
        const next = { ...prev };
        results.forEach(([id, url]) => {
          next[id] = url;
        });
        return next;
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [open, note?.id, note?.attachments]);

  // Live duplicate target search for Mark Duplicate panel
  useEffect(() => {
    if (decisionPanel !== 'duplicate' || !note?.id) return undefined;
    const seq = ++dupSearchSeqRef.current;
    const trimmed = dupSearch.trim();
    const timer = setTimeout(async () => {
      setDupSearching(true);
      try {
        const query = trimmed.length >= 2 ? trimmed : note.title;
        const rows = await findDuplicateProjectNotes(
          trimmed.length >= 2 ? null : note.section,
          query,
          note.id
        );
        if (dupSearchSeqRef.current === seq) {
          setDupCandidates(Array.isArray(rows) ? rows : []);
        }
      } catch {
        if (dupSearchSeqRef.current === seq) {
          setDupCandidates([]);
        }
      } finally {
        if (dupSearchSeqRef.current === seq) {
          setDupSearching(false);
        }
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [decisionPanel, dupSearch, note?.id, note?.section, note?.title]);

  const showErrorToast = (err, fallback) => {
    const code = err?.message || 'generic';
    const msg = t(`adminProjectNotes.errors.${code}`, {
      defaultValue: err?.message || fallback || 'Operation failed',
    });
    toast({
      title: t('common.error', { defaultValue: 'Error' }),
      description: msg,
      variant: 'destructive',
    });
    return msg;
  };

  const handleCopyCode = async () => {
    if (!note?.code) return;
    const ok = await copyTextToClipboard(note.code);
    if (ok) {
      setCopiedCode(true);
      toast({
        title: t('adminProjectNotes.actions.copied', { defaultValue: 'Copied' }),
        description: note.code,
      });
      if (copyCodeTimerRef.current) clearTimeout(copyCodeTimerRef.current);
      copyCodeTimerRef.current = setTimeout(() => {
        copyCodeTimerRef.current = null;
        setCopiedCode(false);
      }, 2000);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!note) return;
    const trimmedTitle = editForm.title.trim();
    const trimmedDesc = editForm.description.trim();
    const trimmedUrl = editForm.affectedUrl.trim();
    const trimmedRef = editForm.referenceCode.trim();

    if (trimmedTitle.length < 2 || trimmedTitle.length > 200) {
      setEditError(
        t('adminProjectNotes.errors.invalid_title', {
          defaultValue: 'Title must be between 2 and 200 characters.',
        })
      );
      return;
    }
    if (trimmedDesc.length < 2 || trimmedDesc.length > 8000) {
      setEditError(
        t('adminProjectNotes.errors.invalid_description', {
          defaultValue: 'Description must be between 2 and 8000 characters.',
        })
      );
      return;
    }
    if (trimmedUrl && !isSafeAffectedUrl(trimmedUrl)) {
      setEditError(
        t('adminProjectNotes.errors.invalid_affected_url', {
          defaultValue: 'Affected URL must start with https://, http://, or a relative / path.',
        })
      );
      return;
    }

    setBusyAction('edit');
    setEditError('');
    try {
      const updated = await updateProjectNote(note.id, {
        section: editForm.section,
        noteType: editForm.noteType,
        priority: editForm.priority,
        title: trimmedTitle,
        description: trimmedDesc,
        affectedUrl: trimmedUrl,
        referenceCode: trimmedRef,
        assignedTo: editForm.assignedTo || null,
        clearAssignedTo: !editForm.assignedTo,
      });
      setNote(updated);
      syncFormFromNote(updated);
      setIsEditing(false);
      onNoteUpdated?.(updated);
      toast({
        title: t('adminProjectNotes.detail.updatedSuccess', { defaultValue: 'Note updated' }),
      });
    } catch (err) {
      setEditError(showErrorToast(err, 'Failed to update note'));
    } finally {
      setBusyAction('');
    }
  };

  const handleQuickAssigneeChange = async (newAssigneeId) => {
    if (!note || note.deleted_at || isFinalized) return;
    setBusyAction('assign');
    try {
      const updated = await updateProjectNote(note.id, {
        assignedTo: newAssigneeId || null,
        clearAssignedTo: !newAssigneeId,
      });
      setNote(updated);
      syncFormFromNote(updated);
      onNoteUpdated?.(updated);
      toast({
        title: t('adminProjectNotes.detail.updatedSuccess', { defaultValue: 'Note updated' }),
      });
    } catch (err) {
      showErrorToast(err, 'Failed to update assignee');
    } finally {
      setBusyAction('');
    }
  };

  const handleStaffStatusChange = async (nextStatus) => {
    if (!note || note.deleted_at || isFinalized) return;
    setBusyAction(`status:${nextStatus}`);
    try {
      const payload = { status: nextStatus };
      if (nextStatus === 'ready_for_review') {
        if (readyPerformer) payload.completedBy = readyPerformer;
        payload.completionSummary = completionSummary.trim();
      }
      const updated = await updateProjectNote(note.id, payload);
      setNote(updated);
      syncFormFromNote(updated);
      onNoteUpdated?.(updated);
      toast({
        title: t('adminProjectNotes.detail.statusUpdatedSuccess', {
          defaultValue: 'Status updated',
        }),
      });
    } catch (err) {
      showErrorToast(err, 'Failed to update status');
    } finally {
      setBusyAction('');
    }
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!note || !isEffectiveManager) return;
    const reason = rejectReason.trim();
    if (reason.length < 2) {
      toast({
        title: t('common.error', { defaultValue: 'Error' }),
        description: t('adminProjectNotes.errors.rejection_reason_required', {
          defaultValue: 'A rejection reason (at least 2 characters) is required.',
        }),
        variant: 'destructive',
      });
      return;
    }
    setBusyAction('reject');
    try {
      const updated = await finalizeProjectNoteStatus(note.id, 'rejected', reason);
      setNote(updated);
      syncFormFromNote(updated);
      setDecisionPanel(null);
      setRejectReason('');
      onNoteUpdated?.(updated);
      toast({
        title: t('adminProjectNotes.detail.rejectedSuccess', { defaultValue: 'Note rejected' }),
      });
    } catch (err) {
      showErrorToast(err, 'Failed to reject note');
    } finally {
      setBusyAction('');
    }
  };

  const handleDuplicateSubmit = async (e) => {
    e.preventDefault();
    if (!note || !isEffectiveManager || !selectedDup?.id) return;
    setBusyAction('duplicate');
    try {
      const updated = await finalizeProjectNoteStatus(
        note.id,
        'duplicate',
        dupNote.trim() || null,
        selectedDup.id
      );
      setNote(updated);
      syncFormFromNote(updated);
      setDecisionPanel(null);
      setSelectedDup(null);
      setDupNote('');
      onNoteUpdated?.(updated);
      toast({
        title: t('adminProjectNotes.detail.duplicateSuccess', {
          defaultValue: 'Marked as duplicate of {{target}}',
          target: selectedDup.code || '',
        }),
      });
    } catch (err) {
      showErrorToast(err, 'Failed to mark duplicate');
    } finally {
      setBusyAction('');
    }
  };

  const handleFinalizeSimple = async (nextStatus) => {
    if (!note || !isEffectiveManager) return;
    setBusyAction(`finalize:${nextStatus}`);
    try {
      const updated = await finalizeProjectNoteStatus(note.id, nextStatus);
      setNote(updated);
      syncFormFromNote(updated);
      setDecisionPanel(null);
      onNoteUpdated?.(updated);
      toast({
        title:
          nextStatus === 'archived'
            ? t('adminProjectNotes.detail.archivedSuccess', { defaultValue: 'Note archived' })
            : t('adminProjectNotes.detail.reopenedSuccess', { defaultValue: 'Note reopened' }),
      });
    } catch (err) {
      showErrorToast(err, 'Failed to update note status');
    } finally {
      setBusyAction('');
    }
  };

  const handleSoftDelete = async () => {
    if (!note || !isEffectiveManager) return;
    setBusyAction('soft_delete');
    try {
      await deleteProjectNote(note.id, false);
      toast({
        title: t('adminProjectNotes.detail.softDeletedSuccess', {
          defaultValue: 'Moved {{code}} to Trash',
          code: note.code || '',
        }),
      });
      setDecisionPanel(null);
      onNoteDeleted?.(note.id, false);
      onClose?.();
    } catch (err) {
      showErrorToast(err, 'Failed to move note to trash');
    } finally {
      setBusyAction('');
    }
  };

  const handleRestore = async () => {
    if (!note || !isEffectiveManager) return;
    setBusyAction('restore');
    try {
      const updated = await restoreProjectNote(note.id);
      setNote(updated);
      syncFormFromNote(updated);
      onNoteUpdated?.(updated);
      toast({
        title: t('adminProjectNotes.detail.restoredSuccess', {
          defaultValue: 'Restored {{code}} from Trash',
          code: note.code || '',
        }),
      });
    } catch (err) {
      showErrorToast(err, 'Failed to restore note');
    } finally {
      setBusyAction('');
    }
  };

  const handlePermanentDelete = async (e) => {
    e.preventDefault();
    if (!note || !isEffectiveManager) return;
    if (permConfirmCode.trim().toUpperCase() !== String(note.code || '').toUpperCase()) {
      return;
    }
    setBusyAction('permanent_delete');
    try {
      await deleteProjectNote(note.id, true);
      toast({
        title: t('adminProjectNotes.detail.permanentDeletedSuccess', {
          defaultValue: '{{code}} permanently deleted',
          code: note.code || '',
        }),
      });
      setPermDeleteOpen(false);
      onNoteDeleted?.(note.id, true);
      onClose?.();
    } catch (err) {
      showErrorToast(err, 'Failed to permanently delete note');
    } finally {
      setBusyAction('');
    }
  };

  const handleAttachmentUpload = async (fileList) => {
    if (!note?.id || !fileList || fileList.length === 0 || note.deleted_at) return;
    const files = Array.from(fileList);
    const valid = [];
    const errors = [];

    files.forEach((f) => {
      const mime = normalizeMime(f);
      if (!PROJECT_NOTE_ALLOWED_MIME_TYPES.includes(mime)) {
        errors.push(
          `${f.name}: ${t('adminProjectNotes.errors.unsupported_file_type', {
            defaultValue: 'Unsupported file type (allowed: JPG, PNG, WebP, GIF, PDF)',
          })}`
        );
        return;
      }
      if (f.size < 1 || f.size > PROJECT_NOTE_MAX_ATTACHMENT_BYTES) {
        errors.push(
          `${f.name}: ${t('adminProjectNotes.errors.file_too_large', {
            defaultValue: 'File exceeds 10 MB limit or is empty',
          })}`
        );
        return;
      }
      valid.push(f);
    });

    if (errors.length > 0) {
      toast({
        title: t('common.error', { defaultValue: 'Error' }),
        description: errors.join(' | '),
        variant: 'destructive',
      });
    }
    if (valid.length === 0) {
      if (uploadInputRef.current) uploadInputRef.current.value = '';
      return;
    }

    setUploadingAttachment(true);
    try {
      const res = await Promise.allSettled(
        valid.map((f) => uploadProjectNoteAttachment(note.id, f))
      );
      const failed = res.filter((r) => r.status === 'rejected').length;
      const updated = await getProjectNote(note.id);
      setNote(updated);
      onNoteUpdated?.(updated);
      if (failed > 0) {
        toast({
          title: t('common.error', { defaultValue: 'Error' }),
          description: t('adminProjectNotes.detail.attachmentUploadPartialError', {
            defaultValue: '{{count}} attachment(s) failed to upload.',
            count: failed,
          }),
          variant: 'destructive',
        });
      } else {
        toast({
          title: t('adminProjectNotes.detail.attachmentAdded', {
            defaultValue: 'Attachment uploaded',
          }),
        });
      }
    } catch (err) {
      showErrorToast(err, 'Failed to upload attachment');
    } finally {
      setUploadingAttachment(false);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };

  const handlePostComment = async (e) => {
    e.preventDefault();
    if (!note?.id || note.deleted_at) return;
    const trimmed = commentBody.trim();
    if (!trimmed) return;
    setPostingComment(true);
    try {
      await addProjectNoteComment(note.id, trimmed);
      setCommentBody('');
      const updated = await getProjectNote(note.id);
      setNote(updated);
      onNoteUpdated?.(updated);
      toast({
        title: t('adminProjectNotes.detail.commentAdded', { defaultValue: 'Comment posted' }),
      });
    } catch (err) {
      showErrorToast(err, 'Failed to post comment');
    } finally {
      setPostingComment(false);
    }
  };

  const safeUrl = useMemo(
    () => (note?.affected_url && isSafeAffectedUrl(note.affected_url) ? note.affected_url : null),
    [note?.affected_url]
  );

  if (!open) return null;

  const isRtl = i18n.dir() === 'rtl';

  return (
    <>
      <div
        className="fixed inset-0 z-[90] flex bg-black/50 backdrop-blur-[1px]"
        dir={i18n.dir()}
        onClick={() => !busyAction && onClose?.()}
      >
        <aside
          role="dialog"
          aria-modal="true"
          aria-label={note?.code || t('adminProjectNotes.title', { defaultValue: 'Project Note' })}
          onClick={(e) => e.stopPropagation()}
          style={
            isMobileViewport
              ? {
                  top: `${offsetTop}px`,
                  height: `${viewportHeight}px`,
                  maxHeight: 'calc(100dvh - env(keyboard-inset-height, 0px))',
                }
              : undefined
          }
          className={`fixed ${isMobileViewport ? 'inset-x-0' : 'inset-y-0'} ${
            isRtl ? 'left-0 border-r' : 'right-0 border-l'
          } w-full sm:max-w-2xl lg:max-w-3xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col`}
        >
          {/* Sticky Header */}
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              {note ? (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      title={t('adminProjectNotes.actions.copyCode', { defaultValue: 'Copy code' })}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-mono font-bold text-slate-900 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                    >
                      <span>{note.code}</span>
                      {copiedCode ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                      )}
                    </button>

                    {statusMeta && (
                      <Badge
                        variant="outline"
                        className={`text-xs ${
                          note.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/50 dark:text-emerald-200 dark:border-emerald-700'
                            : statusMeta.badgeClass
                        }`}
                      >
                        <span>{statusMeta.emoji}</span>
                        <span className="ms-1">
                          {t(statusMeta.labelKey, { defaultValue: statusMeta.defaultLabel })}
                        </span>
                      </Badge>
                    )}

                    {priorityMeta && (
                      <Badge variant="outline" className={`text-xs ${priorityMeta.badgeClass}`}>
                        <span className={`w-2 h-2 rounded-full me-1.5 ${priorityMeta.dotClass}`} />
                        {t(priorityMeta.labelKey, { defaultValue: priorityMeta.defaultLabel })}
                      </Badge>
                    )}

                    {typeMeta && (
                      <Badge variant="outline" className={`text-xs ${typeMeta.badgeClass}`}>
                        <span>{typeMeta.emoji}</span>
                        <span className="ms-1">
                          {t(typeMeta.labelKey, { defaultValue: typeMeta.defaultLabel })}
                        </span>
                      </Badge>
                    )}

                    {sectionMeta && (
                      <Badge variant="outline" className={`text-xs ${sectionMeta.badgeClass}`}>
                        <span>{sectionMeta.emoji}</span>
                        <span className="ms-1">
                          {t(sectionMeta.labelKey, { defaultValue: sectionMeta.defaultLabel })}
                        </span>
                      </Badge>
                    )}

                    {note.deleted_at && (
                      <Badge
                        variant="outline"
                        className="text-xs bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800"
                      >
                        🗑️ {t('adminProjectNotes.views.trash', { defaultValue: 'Trash (Deleted)' })}
                      </Badge>
                    )}
                  </div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">
                    {note.title}
                  </h2>
                </>
              ) : (
                <div className="h-6 w-40 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {canEditOpen && !isEditing && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    syncFormFromNote(note);
                    setEditError('');
                    setIsEditing(true);
                  }}
                  className="h-8 px-2.5 text-xs border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <Edit3 className="w-3.5 h-3.5 me-1" />
                  <span>{t('adminProjectNotes.actions.edit', { defaultValue: 'Edit' })}</span>
                </Button>
              )}
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={onClose}
                aria-label={t('adminProjectNotes.actions.close', { defaultValue: 'Close' })}
                className="h-8 w-8 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div
            ref={drawerScrollRef}
            className={`flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-5 ${
              isMobileViewport && (isKeyboardOpen || isTextInputFocused) ? 'pb-36' : 'pb-6'
            }`}
          >
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-7 h-7 animate-spin text-rose-500" />
              </div>
            ) : loadError ? (
              <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-6 text-center space-y-3">
                <p className="text-sm font-medium text-rose-700 dark:text-rose-300">{loadError}</p>
                <Button type="button" size="sm" variant="outline" onClick={() => loadNote(noteId)}>
                  <RefreshCw className="w-4 h-4 me-1.5" />
                  {t('adminProjectNotes.actions.refresh', { defaultValue: 'Refresh' })}
                </Button>
              </div>
            ) : note ? (
              <>
                {note.deleted_at && (
                  <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-rose-800 dark:text-rose-200">
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>
                        {t('adminProjectNotes.detail.deletedBanner', {
                          defaultValue:
                            'This note is in Trash. Restore it to make updates or comments.',
                        })}
                      </span>
                    </div>
                    {isEffectiveManager && (
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={Boolean(busyAction)}
                          onClick={handleRestore}
                          className="h-8 text-xs border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300"
                        >
                          <RotateCcw className="w-3.5 h-3.5 me-1" />
                          {t('adminProjectNotes.detail.restoreBtn', {
                            defaultValue: 'Restore from Trash',
                          })}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={Boolean(busyAction)}
                          onClick={() => {
                            setPermDeleteStep(1);
                            setPermConfirmCode('');
                            setPermDeleteOpen(true);
                          }}
                          className="h-8 text-xs"
                        >
                          <Trash2 className="w-3.5 h-3.5 me-1" />
                          {t('adminProjectNotes.detail.permanentDeleteBtn', {
                            defaultValue: 'Permanent Delete',
                          })}
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {/* Edit Form or Read View */}
                {isEditing ? (
                  <form
                    onSubmit={handleSaveEdit}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs">
                          {t('adminProjectNotes.fields.section', { defaultValue: 'Section' })}
                        </Label>
                        <select
                          value={editForm.section}
                          onChange={(e) => setEditForm((p) => ({ ...p, section: e.target.value }))}
                          className="flex h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                        >
                          {PROJECT_NOTE_SECTIONS.map((s) => (
                            <option key={s.id} value={s.value}>
                              {s.emoji} {t(s.labelKey, { defaultValue: s.defaultLabel })}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">
                          {t('adminProjectNotes.fields.type', { defaultValue: 'Type' })}
                        </Label>
                        <select
                          value={editForm.noteType}
                          onChange={(e) => setEditForm((p) => ({ ...p, noteType: e.target.value }))}
                          className="flex h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                        >
                          {PROJECT_NOTE_TYPES.map((tp) => (
                            <option key={tp.id} value={tp.value}>
                              {tp.emoji} {t(tp.labelKey, { defaultValue: tp.defaultLabel })}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">
                          {t('adminProjectNotes.fields.priority', { defaultValue: 'Priority' })}
                        </Label>
                        <select
                          value={editForm.priority}
                          onChange={(e) => setEditForm((p) => ({ ...p, priority: e.target.value }))}
                          className="flex h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                        >
                          {PROJECT_NOTE_PRIORITIES.map((pr) => (
                            <option key={pr.id} value={pr.value}>
                              {t(pr.labelKey, { defaultValue: pr.defaultLabel })}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs">
                        {t('adminProjectNotes.fields.title', { defaultValue: 'Title' })}
                      </Label>
                      <Input
                        value={editForm.title}
                        onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                        required
                        minLength={2}
                        maxLength={200}
                        className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs">
                        {t('adminProjectNotes.fields.description', { defaultValue: 'Description' })}
                      </Label>
                      <Textarea
                        value={editForm.description}
                        onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                        required
                        minLength={2}
                        maxLength={8000}
                        rows={4}
                        className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs">
                          {t('adminProjectNotes.fields.assignedTo', { defaultValue: 'Assigned To' })}
                        </Label>
                        <select
                          value={editForm.assignedTo}
                          onChange={(e) => setEditForm((p) => ({ ...p, assignedTo: e.target.value }))}
                          className="flex h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                        >
                          <option value="">
                            {t('adminProjectNotes.actors.unassigned', { defaultValue: 'Unassigned' })}
                          </option>
                          {staffDirectory.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.name || member.profile_id || member.id}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">
                          {t('adminProjectNotes.fields.referenceCode', { defaultValue: 'Reference' })}
                        </Label>
                        <Input
                          value={editForm.referenceCode}
                          onChange={(e) =>
                            setEditForm((p) => ({ ...p, referenceCode: e.target.value }))
                          }
                          maxLength={200}
                          className="h-9 text-xs bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">
                          {t('adminProjectNotes.fields.affectedUrl', {
                            defaultValue: 'Affected URL',
                          })}
                        </Label>
                        <Input
                          value={editForm.affectedUrl}
                          onChange={(e) =>
                            setEditForm((p) => ({ ...p, affectedUrl: e.target.value }))
                          }
                          dir="ltr"
                          maxLength={1000}
                          className="h-9 text-xs bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                        />
                      </div>
                    </div>

                    {editError && (
                      <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                        {editError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyAction === 'edit'}
                        onClick={() => setIsEditing(false)}
                      >
                        {t('adminProjectNotes.detail.cancelEdit', { defaultValue: 'Cancel Edit' })}
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={busyAction === 'edit'}
                        className="bg-rose-600 hover:bg-rose-700 text-white"
                      >
                        {busyAction === 'edit' ? (
                          <Loader2 className="w-3.5 h-3.5 me-1.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5 me-1.5" />
                        )}
                        {t('adminProjectNotes.detail.saveChanges', {
                          defaultValue: 'Save Changes',
                        })}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4 space-y-3">
                      <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                        {note.description}
                      </p>

                      {(note.affected_url || note.reference_code) && (
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-300 hover:underline max-w-full"
                            >
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate" dir="ltr">
                                {safeUrl}
                              </span>
                            </a>
                          ) : note.affected_url ? (
                            <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-xs text-amber-800 dark:text-amber-300">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              {t('adminProjectNotes.detail.unsafeUrlBlocked', {
                                defaultValue: 'URL hidden (unsafe protocol)',
                              })}
                            </span>
                          ) : null}

                          {note.reference_code && (
                            <Badge
                              variant="outline"
                              className="font-mono text-xs bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                            >
                              {t('adminProjectNotes.fields.referenceCode', {
                                defaultValue: 'Reference',
                              })}
                              : {note.reference_code}
                            </Badge>
                          )}
                        </div>
                      )}
                    </div>

                    {note.completion_summary && (
                      <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 p-3 space-y-1">
                        <p className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                          {t('adminProjectNotes.fields.completionSummary', {
                            defaultValue: 'Completion Summary',
                          })}
                        </p>
                        <p className="text-xs text-indigo-950 dark:text-indigo-100 whitespace-pre-wrap break-words">
                          {note.completion_summary}
                        </p>
                      </div>
                    )}

                    {note.manager_note && (
                      <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 p-3 space-y-1">
                        <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                          {t('adminProjectNotes.fields.managerNote', {
                            defaultValue: 'Manager Note',
                          })}
                        </p>
                        <p className="text-xs text-emerald-950 dark:text-emerald-100 whitespace-pre-wrap break-words">
                          {note.manager_note}
                        </p>
                      </div>
                    )}

                    {(note.duplicate_of || note.duplicate_of_id) && (
                      <div className="rounded-xl border border-orange-200 dark:border-orange-900 bg-orange-50/70 dark:bg-orange-950/30 p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-orange-900 dark:text-orange-200 flex items-center gap-1.5">
                            <Link2 className="w-3.5 h-3.5" />
                            <span>
                              {t('adminProjectNotes.detail.duplicateOfLabel', {
                                defaultValue: 'Duplicate of',
                              })}
                              : {note.duplicate_of?.code || note.duplicate_of_code || ''}
                            </span>
                          </p>
                          {note.duplicate_of?.title && (
                            <p className="text-xs text-orange-800 dark:text-orange-300 truncate mt-0.5">
                              {note.duplicate_of.title}
                            </p>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => onSelectNote?.(note.duplicate_of_id)}
                          className="shrink-0 h-8 text-xs border-orange-300 dark:border-orange-800 text-orange-900 dark:text-orange-200"
                        >
                          <span>
                            {t('adminProjectNotes.actions.openNote', { defaultValue: 'Open' })}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 ms-1" />
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {/* 4-Actor Attribution Panel */}
                <section className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t('adminProjectNotes.actors.panelTitle', {
                      defaultValue: '4-Actor Attribution',
                    })}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <ActorCard
                      label={t('adminProjectNotes.actors.createdBy', {
                        defaultValue: 'Created By',
                      })}
                      icon={User}
                      profile={note.created_by_profile}
                      timestamp={note.created_at}
                      emptyText="—"
                      locale={i18n.language}
                      accentClass="text-sky-600 dark:text-sky-400"
                    />
                    <ActorCard
                      label={t('adminProjectNotes.actors.assignedTo', {
                        defaultValue: 'Assigned To',
                      })}
                      icon={Calendar}
                      profile={note.assigned_to_profile}
                      emptyText={t('adminProjectNotes.actors.unassigned', {
                        defaultValue: 'Unassigned',
                      })}
                      locale={i18n.language}
                      accentClass="text-indigo-600 dark:text-indigo-400"
                    />
                    <ActorCard
                      label={t('adminProjectNotes.actors.completedBy', {
                        defaultValue: 'Completed By',
                      })}
                      icon={UserCheck}
                      profile={note.completed_by_profile}
                      timestamp={note.completed_at}
                      emptyText={t('adminProjectNotes.actors.pending', {
                        defaultValue: 'Pending',
                      })}
                      locale={i18n.language}
                      accentClass="text-amber-600 dark:text-amber-400"
                    />
                    <ActorCard
                      label={t('adminProjectNotes.actors.approvedBy', {
                        defaultValue: 'Approved By',
                      })}
                      icon={ShieldCheck}
                      profile={note.approved_by_profile}
                      timestamp={note.approved_at}
                      emptyText={t('adminProjectNotes.actors.notApproved', {
                        defaultValue: 'Not yet approved',
                      })}
                      locale={i18n.language}
                      accentClass="text-emerald-600 dark:text-emerald-400"
                    />
                  </div>
                </section>

                {/* Staff Progress & Ready-for-Review Controls */}
                {!note.deleted_at && !isFinalized && (
                  <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                        <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        <span>
                          {t('adminProjectNotes.detail.progressTitle', {
                            defaultValue: 'Staff Progress & Review',
                          })}
                        </span>
                      </h3>
                      <div className="flex items-center gap-2">
                        <Label
                          htmlFor="detail-quick-assignee"
                          className="text-xs text-slate-600 dark:text-slate-400"
                        >
                          {t('adminProjectNotes.actors.assignedTo', {
                            defaultValue: 'Assigned To',
                          })}
                        </Label>
                        <select
                          id="detail-quick-assignee"
                          value={note.assigned_to || ''}
                          onChange={(e) => handleQuickAssigneeChange(e.target.value)}
                          disabled={Boolean(busyAction)}
                          className="h-8 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs text-slate-900 dark:text-slate-100"
                        >
                          <option value="">
                            {t('adminProjectNotes.actors.unassigned', {
                              defaultValue: 'Unassigned',
                            })}
                          </option>
                          {staffDirectory.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name || m.profile_id || m.id}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {[
                        {
                          id: 'new',
                          label: t('adminProjectNotes.statuses.new', { defaultValue: 'New' }),
                          emoji: '🆕',
                        },
                        {
                          id: 'in_progress',
                          label: t('adminProjectNotes.statuses.in_progress', {
                            defaultValue: 'In Progress',
                          }),
                          emoji: '⚙️',
                        },
                        {
                          id: 'deferred',
                          label: t('adminProjectNotes.statuses.deferred', {
                            defaultValue: 'Deferred',
                          }),
                          emoji: '⏸️',
                        },
                      ].map((opt) => {
                        const active = note.status === opt.id;
                        return (
                          <Button
                            key={opt.id}
                            type="button"
                            size="sm"
                            variant={active ? 'default' : 'outline'}
                            disabled={Boolean(busyAction) || active}
                            onClick={() => handleStaffStatusChange(opt.id)}
                            className={
                              active
                                ? 'h-8 text-xs bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                : 'h-8 text-xs border-slate-300 dark:border-slate-700'
                            }
                          >
                            {busyAction === `status:${opt.id}` ? (
                              <Loader2 className="w-3.5 h-3.5 me-1 animate-spin" />
                            ) : (
                              <span className="me-1">{opt.emoji}</span>
                            )}
                            {opt.label}
                          </Button>
                        );
                      })}
                    </div>

                    <div className="rounded-lg border border-amber-200 dark:border-amber-900/80 bg-amber-50/60 dark:bg-amber-950/30 p-3 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <Label
                            htmlFor="detail-ready-performer"
                            className="text-xs text-slate-800 dark:text-slate-200"
                          >
                            {t('adminProjectNotes.detail.performerLabel', {
                              defaultValue: 'Performer (Completed By)',
                            })}
                          </Label>
                          <select
                            id="detail-ready-performer"
                            value={readyPerformer}
                            onChange={(e) => setReadyPerformer(e.target.value)}
                            disabled={Boolean(busyAction)}
                            className="flex h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                          >
                            <option value="">
                              {t('adminProjectNotes.detail.selectPerformer', {
                                defaultValue: 'Select performer',
                              })}
                            </option>
                            {staffDirectory.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name || m.profile_id || m.id}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-end">
                          <Button
                            type="button"
                            size="sm"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleStaffStatusChange('ready_for_review')}
                            className="w-full h-9 text-xs bg-amber-600 hover:bg-amber-700 text-white"
                          >
                            {busyAction === 'status:ready_for_review' && (
                              <Loader2 className="w-3.5 h-3.5 me-1.5 animate-spin" />
                            )}
                            🔎{' '}
                            {t('adminProjectNotes.detail.submitReadyForReview', {
                              defaultValue: 'Submit Ready for Review',
                            })}
                          </Button>
                        </div>
                      </div>
                      <Textarea
                        value={completionSummary}
                        onChange={(e) => setCompletionSummary(e.target.value)}
                        rows={2}
                        maxLength={4000}
                        placeholder={t('adminProjectNotes.fields.completionSummaryPlaceholder', {
                          defaultValue: 'Summarize what was implemented or verified...',
                        })}
                        className="text-xs bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
                      />
                    </div>
                  </section>
                )}

                {/* Manager-Only Final Decisions Panel */}
                {isEffectiveManager && (
                  <section className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>
                        {t('adminProjectNotes.detail.managerDecisionsTitle', {
                          defaultValue: 'Manager Decisions',
                        })}
                      </span>
                    </h3>

                    {!note.deleted_at ? (
                      <>
                        <div className="flex flex-wrap gap-2">
                          {note.status !== 'completed' && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={Boolean(busyAction)}
                              onClick={() => onRequestQuickApprove?.(note)}
                              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 me-1" />
                              {t('adminProjectNotes.detail.approveBtn', {
                                defaultValue: '✅ Approve',
                              })}
                            </Button>
                          )}

                          <Button
                            type="button"
                            size="sm"
                            variant={decisionPanel === 'reject' ? 'destructive' : 'outline'}
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              setDecisionPanel((prev) => (prev === 'reject' ? null : 'reject'))
                            }
                            className="h-8 text-xs border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300"
                          >
                            <Ban className="w-3.5 h-3.5 me-1" />
                            {t('adminProjectNotes.detail.rejectBtn', { defaultValue: 'Reject' })}
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant={decisionPanel === 'duplicate' ? 'secondary' : 'outline'}
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              setDecisionPanel((prev) => (prev === 'duplicate' ? null : 'duplicate'))
                            }
                            className="h-8 text-xs border-orange-300 dark:border-orange-800 text-orange-700 dark:text-orange-300"
                          >
                            <Link2 className="w-3.5 h-3.5 me-1" />
                            {t('adminProjectNotes.detail.markDuplicateBtn', {
                              defaultValue: 'Mark Duplicate',
                            })}
                          </Button>

                          {note.status !== 'archived' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={Boolean(busyAction)}
                              onClick={() => handleFinalizeSimple('archived')}
                              className="h-8 text-xs border-slate-300 dark:border-slate-700"
                            >
                              {busyAction === 'finalize:archived' ? (
                                <Loader2 className="w-3.5 h-3.5 me-1 animate-spin" />
                              ) : (
                                <Archive className="w-3.5 h-3.5 me-1" />
                              )}
                              {t('adminProjectNotes.detail.archiveBtn', {
                                defaultValue: 'Archive',
                              })}
                            </Button>
                          )}

                          {isFinalized && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={Boolean(busyAction)}
                                onClick={() => handleFinalizeSimple('new')}
                                className="h-8 text-xs border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300"
                              >
                                <RotateCcw className="w-3.5 h-3.5 me-1" />
                                {t('adminProjectNotes.detail.reopenNewBtn', {
                                  defaultValue: 'Reopen as New',
                                })}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={Boolean(busyAction)}
                                onClick={() => handleFinalizeSimple('in_progress')}
                                className="h-8 text-xs border-indigo-300 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300"
                              >
                                <RotateCcw className="w-3.5 h-3.5 me-1" />
                                {t('adminProjectNotes.detail.reopenProgressBtn', {
                                  defaultValue: 'Reopen In Progress',
                                })}
                              </Button>
                            </>
                          )}

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              setDecisionPanel((prev) =>
                                prev === 'soft_delete' ? null : 'soft_delete'
                              )
                            }
                            className="h-8 text-xs border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 ms-auto"
                          >
                            <Trash2 className="w-3.5 h-3.5 me-1" />
                            {t('adminProjectNotes.detail.softDeleteBtn', {
                              defaultValue: 'Move to Trash',
                            })}
                          </Button>
                        </div>

                        {decisionPanel === 'reject' && (
                          <form
                            onSubmit={handleRejectSubmit}
                            className="rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 p-3 space-y-2"
                          >
                            <Label className="text-xs text-rose-800 dark:text-rose-200">
                              {t('adminProjectNotes.fields.rejectionReason', {
                                defaultValue: 'Rejection Reason',
                              })}{' '}
                              *
                            </Label>
                            <Textarea
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              required
                              minLength={2}
                              rows={2}
                              placeholder={t('adminProjectNotes.fields.rejectionReasonPlaceholder', {
                                defaultValue: 'Explain why this note is rejected...',
                              })}
                              className="text-xs bg-white dark:bg-slate-950"
                            />
                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setDecisionPanel(null)}
                              >
                                {t('adminProjectNotes.actions.cancel', { defaultValue: 'Cancel' })}
                              </Button>
                              <Button
                                type="submit"
                                size="sm"
                                variant="destructive"
                                disabled={busyAction === 'reject' || rejectReason.trim().length < 2}
                              >
                                {busyAction === 'reject' && (
                                  <Loader2 className="w-3.5 h-3.5 me-1 animate-spin" />
                                )}
                                {t('adminProjectNotes.detail.confirmReject', {
                                  defaultValue: 'Confirm Rejection',
                                })}
                              </Button>
                            </div>
                          </form>
                        )}

                        {decisionPanel === 'duplicate' && (
                          <form
                            onSubmit={handleDuplicateSubmit}
                            className="rounded-lg border border-orange-200 dark:border-orange-800 bg-white dark:bg-slate-900 p-3 space-y-2.5"
                          >
                            <Label className="text-xs text-orange-900 dark:text-orange-200">
                              {t('adminProjectNotes.detail.selectDuplicateTarget', {
                                defaultValue: 'Select target note to link as duplicate',
                              })}
                            </Label>
                            <div className="relative">
                              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-2.5 start-2.5" />
                              <Input
                                value={dupSearch}
                                onChange={(e) => setDupSearch(e.target.value)}
                                placeholder={t('adminProjectNotes.detail.searchDuplicatePlaceholder', {
                                  defaultValue: 'Search target FAMO-XXXXXX or title...',
                                })}
                                className="ps-8 h-8 text-xs bg-white dark:bg-slate-950"
                              />
                            </div>
                            <div className="max-h-40 overflow-y-auto space-y-1 border border-slate-200 dark:border-slate-800 rounded-md p-1.5">
                                {dupSearching ? (
                                <div className="flex items-center justify-center py-4 text-xs text-slate-500">
                                  <Loader2 className="w-4 h-4 animate-spin me-1.5" />
                                  <span>
                                    {t('adminProjectNotes.detail.searchingDuplicates', {
                                      defaultValue: 'Searching...',
                                    })}
                                  </span>
                                </div>
                              ) : dupCandidates.length === 0 ? (
                                <p className="text-xs text-slate-500 text-center py-3">
                                  {t('adminProjectNotes.empty.title', {
                                    defaultValue: 'No notes match your filters',
                                  })}
                                </p>
                              ) : (
                                dupCandidates.map((cand) => {
                                  const isPicked = selectedDup?.id === cand.id;
                                  return (
                                    <button
                                      key={cand.id}
                                      type="button"
                                      onClick={() => setSelectedDup(cand)}
                                      className={`w-full text-start rounded px-2 py-1.5 text-xs flex items-center justify-between gap-2 transition-colors ${
                                        isPicked
                                          ? 'bg-orange-100 dark:bg-orange-950/60 text-orange-950 dark:text-orange-100 font-semibold'
                                          : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                                      }`}
                                    >
                                      <span className="truncate">
                                        <span className="font-mono font-bold me-1.5">
                                          {cand.code}
                                        </span>
                                        {cand.title}
                                      </span>
                                      {isPicked && <Check className="w-3.5 h-3.5 shrink-0" />}
                                    </button>
                                  );
                                })
                              )}
                            </div>

                            <Input
                              value={dupNote}
                              onChange={(e) => setDupNote(e.target.value)}
                              placeholder={t('adminProjectNotes.fields.managerNotePlaceholder', {
                                defaultValue: 'Optional manager note...',
                              })}
                              className="h-8 text-xs bg-white dark:bg-slate-950"
                            />

                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setDecisionPanel(null)}
                              >
                                {t('adminProjectNotes.actions.cancel', { defaultValue: 'Cancel' })}
                              </Button>
                              <Button
                                type="submit"
                                size="sm"
                                disabled={busyAction === 'duplicate' || !selectedDup?.id}
                                className="bg-orange-600 hover:bg-orange-700 text-white"
                              >
                                {busyAction === 'duplicate' && (
                                  <Loader2 className="w-3.5 h-3.5 me-1 animate-spin" />
                                )}
                                {t('adminProjectNotes.detail.confirmDuplicate', {
                                  defaultValue: 'Confirm Duplicate',
                                })}
                              </Button>
                            </div>
                          </form>
                        )}

                        {decisionPanel === 'soft_delete' && (
                          <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 p-3 space-y-2">
                            <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                              {t('adminProjectNotes.detail.confirmSoftDeleteTitle', {
                                defaultValue: 'Move {{code}} to Trash?',
                                code: note.code || '',
                              })}
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                              {t('adminProjectNotes.detail.confirmSoftDeleteDesc', {
                                defaultValue:
                                  'Staff will no longer see this note unless a Manager restores it from Trash.',
                              })}
                            </p>
                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setDecisionPanel(null)}
                              >
                                {t('adminProjectNotes.actions.cancel', { defaultValue: 'Cancel' })}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                disabled={busyAction === 'soft_delete'}
                                onClick={handleSoftDelete}
                              >
                                {busyAction === 'soft_delete' && (
                                  <Loader2 className="w-3.5 h-3.5 me-1 animate-spin" />
                                )}
                                {t('adminProjectNotes.detail.softDeleteBtn', {
                                  defaultValue: 'Move to Trash',
                                })}
                              </Button>
                            </div>
                          </div>
                        )}
                      </>
                    ) : null}

                    {/* Danger Zone: Permanent Delete trigger for Managers */}
                    <div className="pt-2 border-t border-emerald-200/70 dark:border-emerald-900/50 flex justify-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={Boolean(busyAction)}
                        onClick={() => {
                          setPermDeleteStep(1);
                          setPermConfirmCode('');
                          setPermDeleteOpen(true);
                        }}
                        className="h-7 px-2 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5 me-1" />
                        {t('adminProjectNotes.detail.permanentDeleteBtn', {
                          defaultValue: 'Permanent Delete',
                        })}
                      </Button>
                    </div>
                  </section>
                )}

                {/* Private Signed-URL Attachments Gallery */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Paperclip className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      <span>
                        {t('adminProjectNotes.detail.attachmentsTitle', {
                          defaultValue: 'Private Attachments ({{count}})',
                          count: (note.attachments || []).length,
                        })}
                      </span>
                    </h3>

                    {!note.deleted_at && (
                      <>
                        <input
                          ref={uploadInputRef}
                          type="file"
                          multiple
                          accept={PROJECT_NOTE_ALLOWED_MIME_TYPES.join(',')}
                          onChange={(e) => handleAttachmentUpload(e.target.files)}
                          disabled={uploadingAttachment}
                          id="detail-attachment-upload"
                          className="hidden"
                        />
                        <label
                          htmlFor="detail-attachment-upload"
                          className={`inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer ${
                            uploadingAttachment ? 'opacity-60 pointer-events-none' : ''
                          }`}
                        >
                          {uploadingAttachment ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {uploadingAttachment
                              ? t('adminProjectNotes.actions.uploading', {
                                  defaultValue: 'Uploading...',
                                })
                              : t('adminProjectNotes.detail.addAttachment', {
                                  defaultValue: '+ Upload Attachment',
                                })}
                          </span>
                        </label>
                      </>
                    )}
                  </div>

                  {!note.attachments || note.attachments.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-3">
                      {t('adminProjectNotes.empty.attachmentsEmpty', {
                        defaultValue: 'No attachments uploaded yet.',
                      })}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {note.attachments.map((att) => {
                        const signedUrl = signedUrls[att.id];
                        const isImg = String(att.mime_type || '').startsWith('image/');
                        return (
                          <div
                            key={att.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 overflow-hidden flex flex-col"
                          >
                            {isImg ? (
                              signedUrl ? (
                                <a
                                  href={signedUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block h-36 bg-slate-200/50 dark:bg-slate-800/50 overflow-hidden"
                                >
                                  <img
                                    src={signedUrl}
                                    alt={att.file_name}
                                    className="w-full h-full object-cover hover:scale-[1.02] transition-transform"
                                  />
                                </a>
                              ) : (
                                <div className="h-36 flex items-center justify-center bg-slate-100 dark:bg-slate-800">
                                  <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                                </div>
                              )
                            ) : (
                              <div className="h-24 flex items-center justify-center bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400">
                                <FileText className="w-8 h-8" />
                              </div>
                            )}

                            <div className="p-2.5 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                  {att.file_name}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {formatBytes(att.byte_size)}
                                  {att.uploaded_by_profile?.name
                                    ? ` · ${att.uploaded_by_profile.name}`
                                    : ''}
                                </p>
                              </div>
                              {signedUrl && (
                                <a
                                  href={signedUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="shrink-0 inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>
                                    {isImg
                                      ? t('adminProjectNotes.actions.openImage', {
                                          defaultValue: 'Open',
                                        })
                                      : t('adminProjectNotes.actions.openPdf', {
                                          defaultValue: 'Open PDF',
                                        })}
                                  </span>
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Comments Thread */}
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    <span>
                      {t('adminProjectNotes.detail.commentsTitle', {
                        defaultValue: 'Comments ({{count}})',
                        count: (note.comments || []).length,
                      })}
                    </span>
                  </h3>

                  {!note.comments || note.comments.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-3">
                      {t('adminProjectNotes.empty.commentsEmpty', {
                        defaultValue: 'No comments yet. Start the discussion below.',
                      })}
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {note.comments.map((c) => {
                        const initials = (c.author_profile?.name || '?').slice(0, 2).toUpperCase();
                        return (
                          <div
                            key={c.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <Avatar className="w-6 h-6 shrink-0">
                                  {c.author_profile?.avatar_url ? (
                                    <AvatarImage
                                      src={c.author_profile.avatar_url}
                                      alt={c.author_profile.name || ''}
                                    />
                                  ) : null}
                                  <AvatarFallback className="text-[10px] bg-slate-200 dark:bg-slate-800">
                                    {initials}
                                  </AvatarFallback>
                                </Avatar>
                                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {c.author_profile?.name || c.author_id}
                                </span>
                                {c.author_profile?.staff_role && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                    {c.author_profile.staff_role}
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                                {formatDateTime(c.created_at, i18n.language)}
                              </span>
                            </div>
                            <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
                              {c.body}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {!note.deleted_at && (
                    <form ref={commentFieldRef} onSubmit={handlePostComment} className="space-y-2 scroll-mb-24">
                      <Textarea
                        value={commentBody}
                        onChange={(e) => setCommentBody(e.target.value)}
                        onFocus={() => {
                          setTimeout(() => {
                            commentFieldRef.current?.scrollIntoView({
                              block: 'end',
                              behavior: 'smooth',
                            });
                          }, 220);
                        }}
                        disabled={postingComment}
                        rows={2}
                        maxLength={4000}
                        placeholder={t('adminProjectNotes.detail.commentPlaceholder', {
                          defaultValue: 'Write a comment or update...',
                        })}
                        className="text-base sm:text-xs bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
                      />
                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          size="sm"
                          disabled={postingComment || !commentBody.trim()}
                          className="h-8 text-xs bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-slate-200 text-white dark:text-slate-900"
                        >
                          {postingComment ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 me-1.5 animate-spin" />
                              {t('adminProjectNotes.detail.postingComment', {
                                defaultValue: 'Posting...',
                              })}
                            </>
                          ) : (
                            t('adminProjectNotes.detail.postComment', {
                              defaultValue: 'Post Comment',
                            })
                          )}
                        </Button>
                      </div>
                    </form>
                  )}
                </section>

                {/* Audit History Timeline */}
                <section className="space-y-2.5 pb-4">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <History className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    <span>
                      {t('adminProjectNotes.detail.auditTitle', {
                        defaultValue: 'Audit History',
                      })}
                    </span>
                  </h3>

                  {!note.audit_logs || note.audit_logs.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t('adminProjectNotes.empty.auditEmpty', {
                        defaultValue: 'No audit history recorded yet.',
                      })}
                    </p>
                  ) : (
                    <ol className="space-y-2 border-s-2 border-slate-200 dark:border-slate-800 ps-4 ms-1.5">
                      {note.audit_logs.map((log) => {
                        const actionLabel = t(`adminProjectNotes.auditActions.${log.action}`, {
                          defaultValue: String(log.action || '').replace(/_/g, ' '),
                        });
                        const details = log.details || {};
                        return (
                          <li key={log.id} className="relative text-xs space-y-0.5">
                            <span className="w-2 h-2 rounded-full bg-slate-400 dark:bg-slate-500 absolute -start-[21px] top-1.5" />
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {actionLabel}
                                {log.actor_profile?.name ? ` · ${log.actor_profile.name}` : ''}
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formatDateTime(log.created_at, i18n.language)}
                              </span>
                            </div>
                            {details.status?.from && details.status?.to && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                {details.status.from} → {details.status.to}
                              </p>
                            )}
                            {details.previous_status && details.new_status && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                {details.previous_status} → {details.new_status}
                              </p>
                            )}
                            {details.duplicate_of_code && (
                              <p className="text-[11px] text-orange-700 dark:text-orange-300 font-mono">
                                → {details.duplicate_of_code}
                              </p>
                            )}
                            {details.file_name && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                📎 {details.file_name}
                              </p>
                            )}
                            {(details.reason || details.manager_note) && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-400 italic">
                                “{details.reason || details.manager_note}”
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </section>
              </>
            ) : null}
          </div>
        </aside>
      </div>

      {/* Double-Confirmed Permanent Delete Modal (Manager Only) */}
      {isEffectiveManager && note && (
        <Dialog
          open={permDeleteOpen}
          onOpenChange={(next) => busyAction !== 'permanent_delete' && setPermDeleteOpen(next)}
        >
          <DialogContent
            dir={i18n.dir()}
            className="sm:max-w-md z-[125] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-rose-300 dark:border-rose-800"
          >
            <DialogHeader className="text-start sm:text-start">
              <DialogTitle className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span>
                  {t('adminProjectNotes.detail.permanentDeleteStep1Title', {
                    defaultValue: 'Permanently delete {{code}}?',
                    code: note.code || '',
                  })}
                </span>
              </DialogTitle>
              <DialogDescription className="text-slate-600 dark:text-slate-300">
                {t('adminProjectNotes.detail.permanentDeleteStep1Desc', {
                  defaultValue:
                    'This permanently deletes the note, its comments, and all private attachment files. The code {{code}} will never be reused.',
                  code: note.code || '',
                })}
              </DialogDescription>
            </DialogHeader>

            {permDeleteStep === 1 ? (
              <DialogFooter className="gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPermDeleteOpen(false)}
                >
                  {t('adminProjectNotes.actions.cancel', { defaultValue: 'Cancel' })}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => setPermDeleteStep(2)}
                >
                  {t('adminProjectNotes.detail.permanentDeleteBtn', {
                    defaultValue: 'Permanent Delete',
                  })}
                </Button>
              </DialogFooter>
            ) : (
              <form onSubmit={handlePermanentDelete} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="perm-delete-confirm-code" className="text-xs font-semibold">
                    {t('adminProjectNotes.detail.permanentDeleteTypeCode', {
                      defaultValue: 'Type {{code}} to confirm permanent deletion',
                      code: note.code || '',
                    })}
                  </Label>
                  <Input
                    id="perm-delete-confirm-code"
                    value={permConfirmCode}
                    onChange={(e) => setPermConfirmCode(e.target.value)}
                    placeholder={note.code || 'FAMO-000001'}
                    autoFocus
                    dir="ltr"
                    className="font-mono bg-white dark:bg-slate-950 border-rose-300 dark:border-rose-800"
                  />
                </div>
                <DialogFooter className="gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busyAction === 'permanent_delete'}
                    onClick={() => setPermDeleteOpen(false)}
                  >
                    {t('adminProjectNotes.actions.cancel', { defaultValue: 'Cancel' })}
                  </Button>
                  <Button
                    type="submit"
                    variant="destructive"
                    disabled={
                      busyAction === 'permanent_delete' ||
                      permConfirmCode.trim().toUpperCase() !== String(note.code || '').toUpperCase()
                    }
                  >
                    {busyAction === 'permanent_delete' && (
                      <Loader2 className="w-4 h-4 me-1.5 animate-spin" />
                    )}
                    {t('adminProjectNotes.detail.permanentDeleteConfirmBtn', {
                      defaultValue: 'Delete Forever',
                    })}
                  </Button>
                </DialogFooter>
              </form>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
