import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowUpRight,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Plus,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/use-toast';
import {
  PROJECT_NOTE_ALLOWED_MIME_TYPES,
  PROJECT_NOTE_MAX_ATTACHMENT_BYTES,
  PROJECT_NOTE_PRIORITIES,
  PROJECT_NOTE_SECTIONS,
  PROJECT_NOTE_SECTION_MAP,
  PROJECT_NOTE_STATUS_MAP,
  PROJECT_NOTE_TYPES,
  isSafeAffectedUrl,
} from '@/lib/projectNotesRegistry';
import {
  createProjectNote,
  findDuplicateProjectNotes,
  getProjectNote,
  uploadProjectNoteAttachment,
} from '@/lib/projectNotesService';
import {
  useVisualViewportKeyboard,
  useKeepFocusedInputVisible,
} from '@/hooks/useVisualViewportKeyboard';

function normalizeMime(file) {
  const raw = String(file?.type || '').toLowerCase().trim();
  return raw === 'image/jpg' ? 'image/jpeg' : raw;
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export default function NoteCreateModal({
  open,
  onOpenChange,
  initialSection = '',
  staffDirectory = [],
  onCreated,
  onOpenExistingNote,
}) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();

  const [section, setSection] = useState(initialSection || 'general_other');
  const [noteType, setNoteType] = useState('bug');
  const [priority, setPriority] = useState('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [affectedUrl, setAffectedUrl] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [assignedTo, setAssignedTo] = useState('');

  // Each item: { id, file, previewUrl }
  const [attachments, setAttachments] = useState([]);
  const [fileError, setFileError] = useState('');

  const [duplicates, setDuplicates] = useState([]);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const dupSeqRef = useRef(0);
  const fileInputRef = useRef(null);
  const previewUrlsRef = useRef([]);
  const formScrollRef = useRef(null);
  const {
    isMobileViewport,
    viewportHeight,
    offsetTop,
    isKeyboardOpen,
    isTextInputFocused,
  } = useVisualViewportKeyboard();
  useKeepFocusedInputVisible(formScrollRef, { enabled: open, extraOffset: 16 });

  const revokeAllPreviews = (items) => {
    (items || []).forEach((item) => {
      if (item?.previewUrl) {
        URL.revokeObjectURL(item.previewUrl);
      }
    });
  };

  useEffect(() => {
    if (open) {
      setSection(initialSection || 'general_other');
      setNoteType('bug');
      setPriority('medium');
      setTitle('');
      setDescription('');
      setAffectedUrl('');
      setReferenceCode('');
      setAssignedTo('');
      setFileError('');
      setFormError('');
      setDuplicates([]);
      setCheckingDuplicates(false);
      setSubmitting(false);
      setAttachments((prev) => {
        revokeAllPreviews(prev);
        return [];
      });
    }
  }, [open, initialSection]);

  useEffect(() => {
    previewUrlsRef.current = attachments;
  }, [attachments]);

  useEffect(() => {
    return () => {
      revokeAllPreviews(previewUrlsRef.current);
    };
  }, []);

  // Debounced (350ms) live duplicate detection when title >= 3 chars
  useEffect(() => {
    if (!open) return;
    const trimmedTitle = title.trim();
    const seq = ++dupSeqRef.current;

    if (trimmedTitle.length < 3) {
      setDuplicates([]);
      setCheckingDuplicates(false);
      return;
    }

    setCheckingDuplicates(true);
    const timer = setTimeout(async () => {
      try {
        const matches = await findDuplicateProjectNotes(section || null, trimmedTitle);
        if (dupSeqRef.current === seq) {
          setDuplicates(Array.isArray(matches) ? matches : []);
        }
      } catch {
        if (dupSeqRef.current === seq) {
          setDuplicates([]);
        }
      } finally {
        if (dupSeqRef.current === seq) {
          setCheckingDuplicates(false);
        }
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [open, section, title]);

  const handleFilesSelected = (fileList) => {
    if (!fileList || fileList.length === 0) return;
    const rejected = [];
    const accepted = [];

    Array.from(fileList).forEach((file) => {
      const mime = normalizeMime(file);
      if (!PROJECT_NOTE_ALLOWED_MIME_TYPES.includes(mime)) {
        rejected.push(
          `${file.name}: ${t('adminProjectNotes.errors.unsupported_file_type', {
            defaultValue: 'Unsupported file type (allowed: JPG, PNG, WebP, GIF, PDF)',
          })}`
        );
        return;
      }
      if (file.size < 1 || file.size > PROJECT_NOTE_MAX_ATTACHMENT_BYTES) {
        rejected.push(
          `${file.name}: ${t('adminProjectNotes.errors.file_too_large', {
            defaultValue: 'File exceeds 10 MB limit or is empty',
          })}`
        );
        return;
      }
      const previewUrl = mime.startsWith('image/') ? URL.createObjectURL(file) : null;
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl,
      });
    });

    if (rejected.length > 0) {
      setFileError(rejected.join(' | '));
    } else {
      setFileError('');
    }

    if (accepted.length > 0) {
      setAttachments((prev) => [...prev, ...accepted]);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveFile = (id) => {
    setAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    const trimmedUrl = affectedUrl.trim();
    const trimmedRef = referenceCode.trim();

    if (!section) {
      setFormError(
        t('adminProjectNotes.errors.invalid_section', {
          defaultValue: 'Please choose a section.',
        })
      );
      return;
    }
    if (trimmedTitle.length < 2 || trimmedTitle.length > 200) {
      setFormError(
        t('adminProjectNotes.errors.invalid_title', {
          defaultValue: 'Title must be between 2 and 200 characters.',
        })
      );
      return;
    }
    if (trimmedDesc.length < 2 || trimmedDesc.length > 8000) {
      setFormError(
        t('adminProjectNotes.errors.invalid_description', {
          defaultValue: 'Description must be between 2 and 8000 characters.',
        })
      );
      return;
    }
    if (trimmedUrl && !isSafeAffectedUrl(trimmedUrl)) {
      setFormError(
        t('adminProjectNotes.errors.invalid_affected_url', {
          defaultValue: 'Affected URL must start with https://, http://, or a relative / path.',
        })
      );
      return;
    }

    setSubmitting(true);
    setFormError('');

    try {
      const created = await createProjectNote({
        section,
        title: trimmedTitle,
        description: trimmedDesc,
        noteType,
        priority,
        affectedUrl: trimmedUrl || null,
        referenceCode: trimmedRef || null,
        assignedTo: assignedTo || null,
      });

      let failedCount = 0;
      if (attachments.length > 0 && created?.id) {
        const uploadResults = await Promise.allSettled(
          attachments.map((item) => uploadProjectNoteAttachment(created.id, item.file))
        );
        failedCount = uploadResults.filter((r) => r.status === 'rejected').length;
      }

      let finalNote = created;
      if (attachments.length > 0 && created?.id) {
        try {
          finalNote = await getProjectNote(created.id);
        } catch {
          finalNote = created;
        }
      }

      if (failedCount > 0) {
        toast({
          title: t('adminProjectNotes.createModal.partialAttachmentWarn', {
            defaultValue: 'Note {{code}} created, but {{failed}} attachment(s) failed to upload.',
            code: finalNote?.code || '',
            failed: failedCount,
          }),
          variant: 'destructive',
        });
      } else {
        toast({
          title: t('adminProjectNotes.createModal.createdSuccess', {
            defaultValue: 'Created {{code}}',
            code: finalNote?.code || '',
          }),
        });
      }

      onCreated?.(finalNote);
      onOpenChange?.(false);
    } catch (err) {
      const code = err?.message || 'generic';
      const friendly = t(`adminProjectNotes.errors.${code}`, {
        defaultValue: err?.message || 'Failed to create note.',
      });
      setFormError(friendly);
      toast({
        title: t('common.error', { defaultValue: 'Error' }),
        description: friendly,
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange?.(next)}>
      <DialogContent
        dir={i18n.dir()}
        style={
          isMobileViewport
            ? {
                top: `${Math.max(0, offsetTop)}px`,
                left: '0px',
                right: '0px',
                transform: 'none',
                width: '100%',
                maxWidth: '100%',
                height: `${Math.max(260, viewportHeight)}px`,
                maxHeight: `${Math.max(260, viewportHeight)}px`,
                borderRadius: '0px',
              }
            : undefined
        }
        className="sm:max-w-2xl z-[115] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-800 max-h-[92dvh] flex flex-col gap-0 p-0 overflow-hidden"
      >
        <DialogHeader className="px-4 pt-3 pb-2.5 sm:px-6 sm:pt-6 sm:pb-3 border-b border-slate-200 dark:border-slate-800 text-start sm:text-start shrink-0">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg text-slate-900 dark:text-slate-100 pe-7">
            <Plus className="w-4 h-4 sm:w-5 sm:h-5 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>
              {t('adminProjectNotes.createModal.title', { defaultValue: 'Create Project Note' })}
            </span>
          </DialogTitle>
          {!(isMobileViewport && (isKeyboardOpen || isTextInputFocused)) && (
            <DialogDescription className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {t('adminProjectNotes.createModal.subtitle', {
                defaultValue: 'Log a bug, task, feature, or improvement with automatic FAMO tracking code.',
              })}
            </DialogDescription>
          )}
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div
            ref={formScrollRef}
            className="flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-6 sm:py-4 space-y-3 sm:space-y-4"
          >
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <div className="space-y-1">
                <Label htmlFor="note-create-section" className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 truncate block">
                  {t('adminProjectNotes.fields.section', { defaultValue: 'Section' })}{' '}
                  <span className="text-rose-600 dark:text-rose-400">*</span>
                </Label>
                <select
                  id="note-create-section"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  disabled={submitting}
                  required
                  className="flex h-9 sm:h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  {PROJECT_NOTE_SECTIONS.map((sec) => (
                    <option key={sec.id} value={sec.value}>
                      {sec.emoji} {t(sec.labelKey, { defaultValue: sec.defaultLabel })}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="note-create-type" className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 truncate block">
                  {t('adminProjectNotes.fields.type', { defaultValue: 'Type' })}
                </Label>
                <select
                  id="note-create-type"
                  value={noteType}
                  onChange={(e) => setNoteType(e.target.value)}
                  disabled={submitting}
                  className="flex h-9 sm:h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  {PROJECT_NOTE_TYPES.map((tp) => (
                    <option key={tp.id} value={tp.value}>
                      {tp.emoji} {t(tp.labelKey, { defaultValue: tp.defaultLabel })}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="note-create-priority" className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 truncate block">
                  {t('adminProjectNotes.fields.priority', { defaultValue: 'Priority' })}
                </Label>
                <select
                  id="note-create-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  disabled={submitting}
                  className="flex h-9 sm:h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  {PROJECT_NOTE_PRIORITIES.map((pr) => (
                    <option key={pr.id} value={pr.value}>
                      {t(pr.labelKey, { defaultValue: pr.defaultLabel })}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="note-create-title" className="text-slate-800 dark:text-slate-200">
                {t('adminProjectNotes.fields.title', { defaultValue: 'Title' })}{' '}
                <span className="text-rose-600 dark:text-rose-400">*</span>
              </Label>
              <Input
                id="note-create-title"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (formError) setFormError('');
                }}
                disabled={submitting}
                required
                minLength={2}
                maxLength={200}
                placeholder={t('adminProjectNotes.fields.titlePlaceholder', {
                  defaultValue: 'Concise summary of the bug, task, or feature...',
                })}
                className="text-base sm:text-sm bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="note-create-description"
                className="text-slate-800 dark:text-slate-200"
              >
                {t('adminProjectNotes.fields.description', { defaultValue: 'Description' })}{' '}
                <span className="text-rose-600 dark:text-rose-400">*</span>
              </Label>
              <Textarea
                id="note-create-description"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (formError) setFormError('');
                }}
                disabled={submitting}
                required
                minLength={2}
                maxLength={8000}
                rows={4}
                placeholder={t('adminProjectNotes.fields.descriptionPlaceholder', {
                  defaultValue: 'Steps to reproduce, expected behavior, or task requirements...',
                })}
                className="text-base sm:text-sm resize-y bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

            {/* Live debounced duplicate detection warning panel (below Description to prevent typing shift) */}
            {(checkingDuplicates || duplicates.length > 0) && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/90 dark:bg-amber-950/40 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>
                      {checkingDuplicates
                        ? t('adminProjectNotes.createModal.checkingDuplicates', {
                            defaultValue: 'Checking for similar notes...',
                          })
                        : t('adminProjectNotes.createModal.duplicateWarningTitle', {
                            defaultValue: 'Possible matching notes found ({{count}})',
                            count: duplicates.length,
                          })}
                    </span>
                  </div>
                  {checkingDuplicates && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600 dark:text-amber-400" />
                  )}
                </div>

                {duplicates.length > 0 && (
                  <>
                    <p className="text-xs text-amber-800 dark:text-amber-300">
                      {t('adminProjectNotes.createModal.duplicateWarningDesc', {
                        defaultValue: 'Review these existing notes before creating a duplicate:',
                      })}
                    </p>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {duplicates.map((match) => {
                        const secMeta = PROJECT_NOTE_SECTION_MAP[match.section];
                        const statusMeta = PROJECT_NOTE_STATUS_MAP[match.status];
                        return (
                          <div
                            key={match.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-amber-200 dark:border-amber-800/80 bg-white dark:bg-slate-900 p-2"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge
                                  variant="outline"
                                  className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700"
                                >
                                  {match.code}
                                </Badge>
                                {statusMeta && (
                                  <Badge
                                    variant="outline"
                                    className={`text-[11px] ${statusMeta.badgeClass}`}
                                  >
                                    {statusMeta.emoji}{' '}
                                    {t(statusMeta.labelKey, {
                                      defaultValue: statusMeta.defaultLabel,
                                    })}
                                  </Badge>
                                )}
                                {secMeta && (
                                  <Badge
                                    variant="outline"
                                    className={`text-[11px] ${secMeta.badgeClass}`}
                                  >
                                    {secMeta.emoji}{' '}
                                    {t(secMeta.labelKey, { defaultValue: secMeta.defaultLabel })}
                                  </Badge>
                                )}
                              </div>
                              <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                {match.title}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                onOpenExistingNote?.(match.id);
                                onOpenChange?.(false);
                              }}
                              className="shrink-0 h-8 text-xs border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                            >
                              <span>
                                {t('adminProjectNotes.createModal.openExisting', {
                                  defaultValue: 'Open Existing',
                                })}
                              </span>
                              <ArrowUpRight className="w-3.5 h-3.5 ms-1" />
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="note-create-assignee" className="text-slate-800 dark:text-slate-200">
                  {t('adminProjectNotes.fields.assignedTo', { defaultValue: 'Assigned To' })}
                </Label>
                <select
                  id="note-create-assignee"
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  disabled={submitting}
                  className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  <option value="">
                    {t('adminProjectNotes.actors.unassigned', { defaultValue: 'Unassigned' })}
                  </option>
                  {staffDirectory.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name || member.profile_id || member.id}
                      {member.staff_role ? ` (${member.staff_role})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="note-create-ref" className="text-slate-800 dark:text-slate-200">
                  {t('adminProjectNotes.fields.referenceCode', { defaultValue: 'Reference' })}
                </Label>
                <Input
                  id="note-create-ref"
                  value={referenceCode}
                  onChange={(e) => setReferenceCode(e.target.value)}
                  disabled={submitting}
                  maxLength={200}
                  placeholder={t('adminProjectNotes.fields.referenceCodePlaceholder', {
                    defaultValue: 'e.g. Phase 10.29 / PR #123 / Room ID',
                  })}
                  className="text-base sm:text-sm bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="note-create-url" className="text-slate-800 dark:text-slate-200">
                {t('adminProjectNotes.fields.affectedUrl', { defaultValue: 'Affected URL' })}
              </Label>
              <Input
                id="note-create-url"
                value={affectedUrl}
                onChange={(e) => {
                  setAffectedUrl(e.target.value);
                  if (formError) setFormError('');
                }}
                disabled={submitting}
                maxLength={1000}
                dir="ltr"
                placeholder={t('adminProjectNotes.fields.affectedUrlPlaceholder', {
                  defaultValue: 'https://... or /admin/rooms',
                })}
                className="text-base sm:text-sm bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

            {/* Private multi-file attachment picker */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Paperclip className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <span>
                    {t('adminProjectNotes.fields.attachments', { defaultValue: 'Attachments' })}
                  </span>
                </Label>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {t('adminProjectNotes.createModal.attachmentsHint', {
                    defaultValue: 'Images (JPG, PNG, WebP, GIF) or PDF, max 10 MB each',
                  })}
                </span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={PROJECT_NOTE_ALLOWED_MIME_TYPES.join(',')}
                onChange={(e) => handleFilesSelected(e.target.files)}
                disabled={submitting}
                className="hidden"
                id="note-create-files"
              />

              <label
                htmlFor="note-create-files"
                className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 hover:bg-slate-100 dark:hover:bg-slate-800/60 px-4 py-3 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
              >
                <Paperclip className="w-4 h-4 text-rose-500" />
                <span>
                  {t('adminProjectNotes.createModal.dropOrSelect', {
                    defaultValue: 'Select files to attach',
                  })}
                </span>
              </label>

              {fileError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{fileError}</p>
              )}

              {attachments.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {attachments.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-2"
                    >
                      {item.previewUrl ? (
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="w-10 h-10 rounded object-cover shrink-0 border border-slate-200 dark:border-slate-800"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                          {item.file.type === 'application/pdf' ? (
                            <FileText className="w-5 h-5" />
                          ) : (
                            <ImageIcon className="w-5 h-5" />
                          )}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.file.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatBytes(item.file.size)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveFile(item.id)}
                        disabled={submitting}
                        aria-label={t('adminProjectNotes.createModal.removeFile', {
                          defaultValue: 'Remove file',
                        })}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {formError && (
              <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
                {formError}
              </div>
            )}
          </div>

          <DialogFooter className="px-4 py-2.5 sm:px-6 sm:py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex-row justify-end gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange?.(false)}
              disabled={submitting}
              className="border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              {t('adminProjectNotes.actions.cancel', { defaultValue: 'Cancel' })}
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 me-2 animate-spin" />
                  {t('adminProjectNotes.createModal.creating', { defaultValue: 'Creating...' })}
                </>
              ) : (
                t('adminProjectNotes.createModal.submit', { defaultValue: 'Create Note' })
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
