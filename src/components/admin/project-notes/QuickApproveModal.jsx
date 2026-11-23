import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Loader2, ShieldCheck, UserCheck } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { approveProjectNote } from '@/lib/projectNotesService';
import { PROJECT_NOTE_SECTION_MAP } from '@/lib/projectNotesRegistry';

/**
 * Manager-only lightweight dialog to approve a note as Completed while
 * explicitly recording who completed the work (`completed_by`) separately
 * from the approving Manager (`approved_by = auth.uid()`).
 */
export default function QuickApproveModal({
  open,
  onOpenChange,
  note,
  staffDirectory = [],
  isTopManager = false,
  onApproved,
}) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { user } = useAuth() || {};

  const [completedBy, setCompletedBy] = useState('');
  const [managerNote, setManagerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open || !note) return;
    setCompletedBy(note.completed_by || note.assigned_to || '');
    setManagerNote(note.manager_note || '');
    setErrorMsg('');
    setSubmitting(false);
  }, [open, note]);

  const sectionMeta = useMemo(
    () => (note?.section ? PROJECT_NOTE_SECTION_MAP[note.section] : null),
    [note?.section]
  );

  if (!isTopManager || !note) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!completedBy) {
      setErrorMsg(
        t('adminProjectNotes.quickApprove.completedByRequired', {
          defaultValue: 'Please select the employee who completed this work.',
        })
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const updated = await approveProjectNote(note.id, completedBy, managerNote.trim() || null);
      toast({
        title: t('adminProjectNotes.quickApprove.success', {
          defaultValue: '{{code}} approved as Completed',
          code: note.code || '',
        }),
      });
      onApproved?.(updated);
      onOpenChange?.(false);
    } catch (err) {
      const code = err?.message || 'generic';
      const friendly = t(`adminProjectNotes.errors.${code}`, {
        defaultValue: err?.message || 'Failed to approve note.',
      });
      setErrorMsg(friendly);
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
        className="sm:max-w-md z-[120] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-800"
      >
        <DialogHeader className="text-start sm:text-start">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            {note.code && (
              <Badge
                variant="outline"
                className="font-mono text-xs bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700"
              >
                {note.code}
              </Badge>
            )}
            {sectionMeta && (
              <Badge variant="outline" className={sectionMeta.badgeClass}>
                <span>{sectionMeta.emoji}</span>
                <span className="ms-1">
                  {t(sectionMeta.labelKey, { defaultValue: sectionMeta.defaultLabel })}
                </span>
              </Badge>
            )}
          </div>
          <DialogTitle className="flex items-center gap-2 text-lg text-slate-900 dark:text-slate-100">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              {t('adminProjectNotes.quickApprove.title', {
                defaultValue: 'Quick Approve as Completed',
              })}
            </span>
          </DialogTitle>
          <DialogDescription className="text-slate-600 dark:text-slate-400">
            {t('adminProjectNotes.quickApprove.subtitle', {
              defaultValue: 'Confirm who completed this task before marking it ✅ Completed.',
            })}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
              {note.title}
            </p>
            {note.assigned_to_profile?.name && (
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {t('adminProjectNotes.actors.assignedTo', { defaultValue: 'Assigned To' })}:{' '}
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {note.assigned_to_profile.name}
                </span>
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="quick-approve-completed-by"
              className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200"
            >
              <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>
                {t('adminProjectNotes.quickApprove.completedByLabel', {
                  defaultValue: 'Completed By (Employee)',
                })}
              </span>
              <span className="text-rose-600 dark:text-rose-400">*</span>
            </Label>
            <select
              id="quick-approve-completed-by"
              value={completedBy}
              onChange={(e) => {
                setCompletedBy(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              required
              disabled={submitting}
              className="flex h-10 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">
                {t('adminProjectNotes.quickApprove.selectEmployee', {
                  defaultValue: '-- Select employee --',
                })}
              </option>
              {staffDirectory.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name || member.profile_id || member.id}
                  {member.staff_role ? ` (${member.staff_role})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/40 p-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              {t('adminProjectNotes.quickApprove.managerAutoNote', {
                defaultValue:
                  'Approved By will automatically record you ({{name}}) as the approving Manager.',
                name: user?.name || t('adminProjectNotes.actors.approvedBy', { defaultValue: 'Manager' }),
              })}
            </span>
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="quick-approve-manager-note"
              className="text-slate-800 dark:text-slate-200"
            >
              {t('adminProjectNotes.quickApprove.verificationNoteLabel', {
                defaultValue: 'Verification / Manager Note (Optional)',
              })}
            </Label>
            <Textarea
              id="quick-approve-manager-note"
              value={managerNote}
              onChange={(e) => setManagerNote(e.target.value)}
              disabled={submitting}
              rows={3}
              maxLength={4000}
              placeholder={t('adminProjectNotes.quickApprove.verificationNotePlaceholder', {
                defaultValue: 'Optional verification note...',
              })}
              className="bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
          </div>

          {errorMsg && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errorMsg}</p>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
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
              disabled={submitting || !completedBy}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 me-2 animate-spin" />
                  {t('adminProjectNotes.quickApprove.approving', { defaultValue: 'Approving...' })}
                </>
              ) : (
                t('adminProjectNotes.quickApprove.confirmBtn', {
                  defaultValue: '✅ Approve as Completed',
                })
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
