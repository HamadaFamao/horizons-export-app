import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ClipboardList, Copy, Info } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/use-toast';
import {
  PROJECT_NOTE_SECTION_MAP,
  formatTaskBatchBrief,
} from '@/lib/projectNotesRegistry';

/**
 * Copies text to clipboard using Clipboard API with a clean textarea fallback.
 * @param {string} text
 * @param {HTMLTextAreaElement|null} [textareaEl]
 * @returns {Promise<boolean>}
 */
export async function copyTextToClipboard(text, textareaEl = null) {
  if (!text) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document === 'undefined') return false;

  if (textareaEl && typeof textareaEl.select === 'function') {
    try {
      textareaEl.focus();
      textareaEl.select();
      textareaEl.setSelectionRange(0, text.length);
      if (document.execCommand('copy')) return true;
    } catch {
      // Fall through to ephemeral textarea
    }
  }

  const temp = document.createElement('textarea');
  temp.value = text;
  temp.setAttribute('readonly', '');
  temp.style.position = 'fixed';
  temp.style.top = '-9999px';
  temp.style.opacity = '0';
  document.body.appendChild(temp);
  try {
    temp.focus();
    temp.select();
    temp.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(temp);
  }
}

/**
 * Modal for Managers & Admin staff to copy a formatted plain-text brief of
 * selected project notes. Strictly manual-only and never modifies note statuses.
 */
export default function CopyBatchModal({
  open,
  onOpenChange,
  notes = [],
  onClearSelection,
}) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const textareaRef = useRef(null);
  const copyTimerRef = useRef(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      setCopied(false);
    }
  }, [open]);

  const brief = useMemo(
    () =>
      formatTaskBatchBrief(notes, {
        t,
        locale: i18n.language || 'en',
        sectionMap: PROJECT_NOTE_SECTION_MAP,
      }),
    [notes, t, i18n.language]
  );

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(brief, textareaRef.current);
    if (ok) {
      setCopied(true);
      toast({
        title: t('adminProjectNotes.copyBatch.copySuccess', {
          defaultValue: 'Brief copied to clipboard',
        }),
      });
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 2500);
    } else {
      toast({
        title: t('common.error', { defaultValue: 'Error' }),
        description: t('adminProjectNotes.copyBatch.copyFailed', {
          defaultValue: 'Could not copy automatically. Please select the text and copy manually.',
        }),
        variant: 'destructive',
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={i18n.dir()}
        className="sm:max-w-2xl z-[115] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-800 max-h-[90vh] flex flex-col"
      >
        <DialogHeader className="text-start sm:text-start">
          <DialogTitle className="flex items-center gap-2 text-lg text-slate-900 dark:text-slate-100">
            <ClipboardList className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
            <span>
              {t('adminProjectNotes.copyBatch.title', {
                defaultValue: 'Copy Selected Notes Brief ({{count}})',
                count: notes.length,
              })}
            </span>
          </DialogTitle>
          <DialogDescription className="text-slate-600 dark:text-slate-400">
            {t('adminProjectNotes.copyBatch.subtitle', {
              defaultValue: 'Formatted plain-text brief ready to paste into chat, docs, or AI prompts.',
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 flex-1 min-h-0 overflow-y-auto py-1">
          <div className="flex items-start gap-2 rounded-lg border border-sky-200 dark:border-sky-900 bg-sky-50/80 dark:bg-sky-950/40 p-3 text-xs text-sky-900 dark:text-sky-200">
            <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <span>
              {t('adminProjectNotes.copyBatch.manualOnlyNotice', {
                defaultValue:
                  'Manual copy only — copying this brief does NOT change any note statuses.',
              })}
            </span>
          </div>

          {notes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400 me-1">
                {t('adminProjectNotes.copyBatch.selectedCodes', {
                  defaultValue: 'Selected notes',
                })}
                :
              </span>
              {notes.map((n) => (
                <Badge
                  key={n.id}
                  variant="outline"
                  className="font-mono text-xs bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700"
                >
                  {n.code}
                </Badge>
              ))}
            </div>
          )}

          <Textarea
            ref={textareaRef}
            readOnly
            value={brief}
            rows={14}
            onClick={(e) => e.currentTarget.select()}
            className="font-mono text-xs leading-relaxed bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 resize-y min-h-[240px]"
          />
        </div>

        <DialogFooter className="gap-2 sm:justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
          <div>
            {onClearSelection && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onClearSelection();
                  onOpenChange?.(false);
                }}
                className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              >
                {t('adminProjectNotes.copyBatch.clearAfterCopy', {
                  defaultValue: 'Clear Selection',
                })}
              </Button>
            )}
          </div>
          <div className="flex flex-col-reverse sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange?.(false)}
              className="border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              {t('adminProjectNotes.actions.close', { defaultValue: 'Close' })}
            </Button>
            <Button
              type="button"
              onClick={handleCopy}
              disabled={!brief}
              className="bg-sky-600 hover:bg-sky-700 text-white"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 me-2" />
                  {t('adminProjectNotes.copyBatch.copiedBtn', {
                    defaultValue: 'Copied to Clipboard',
                  })}
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 me-2" />
                  {t('adminProjectNotes.copyBatch.copyBtn', {
                    defaultValue: 'Copy Brief to Clipboard',
                  })}
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
