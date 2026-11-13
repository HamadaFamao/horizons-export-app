import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';

const REASON_OPTIONS = [
  { value: 'spam', labelKey: 's2.chatPage.reasonSpam' },
  { value: 'harassment', labelKey: 's2.chatPage.reasonHarassment' },
  { value: 'inappropriate_content', labelKey: 's2.chatPage.reasonInappropriate' },
  { value: 'fake_profile', labelKey: 's2.chatPage.reasonFakeProfile' },
  { value: 'scam', labelKey: 's2.chatPage.reasonScam' },
  { value: 'violence', labelKey: 's2.chatPage.reasonViolence' },
  { value: 'other', labelKey: 's2.chatPage.reasonOther' },
];

export default function ReportModal({
  isOpen,
  onClose,
  reportType,
  targetId,
  targetName,
}) {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const { t, i18n } = useTranslation();

  const [selectedReason, setSelectedReason] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isSubmitDisabled = useMemo(() => {
    return (
      submitting ||
      !currentUser?.id ||
      !reportType ||
      !targetId ||
      !selectedReason
    );
  }, [submitting, currentUser?.id, reportType, targetId, selectedReason]);

  const handleClose = () => {
    if (submitting) return;
    setSelectedReason('');
    setDescription('');
    onClose?.();
  };

  const handleSubmit = async () => {
    if (!currentUser?.id) {
      toast({
        title: t('s2.chatPage.errorTitle'),
        description: t('s2.chatPage.reportMustLogin'),
        variant: 'destructive',
      });
      return;
    }

    if (!selectedReason) {
      toast({
        title: t('s2.chatPage.errorTitle'),
        description: t('s2.chatPage.reportSelectReason'),
        variant: 'destructive',
      });
      return;
    }

    setSubmitting(true);
    try {
      const insertData = {
        reporter_id: currentUser.id,
        report_type: reportType,
        reason: selectedReason,
        description: description.trim() || null,
        status: 'pending',
      };

      if (reportType === 'user') {
        insertData.reported_user_id = targetId;
      } else if (reportType === 'room') {
        insertData.reported_room_id = targetId;
      } else if (reportType === 'message') {
        insertData.reported_user_id = targetId;
        insertData.reported_message_id = targetId;
      }

      const { error } = await supabase.from('reports').insert(insertData);
      if (error) throw error;

      toast({ title: t('s2.chatPage.reportSubmittedSuccess') });
      handleClose();
    } catch (error) {
      toast({
        title: t('s2.chatPage.errorTitle'),
        description: error?.message || t('s2.chatPage.reportSubmitFailed'),
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const dialogTitle =
    reportType === 'user'
      ? t('s2.chatPage.reportTitleUser')
      : reportType === 'room'
      ? t('s2.chatPage.reportTitleRoom')
      : reportType === 'message'
      ? t('s2.chatPage.reportTitleMessage')
      : t('s2.chatPage.reportTitleItem');

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent dir={i18n.dir()} className="max-w-md">
        <DialogHeader>
          <DialogTitle>{dialogTitle}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {targetName ? (
            <div className="rounded-md bg-slate-50 p-3 text-sm text-slate-700">
              <span className="font-semibold">
                {t('s2.chatPage.reportTargetLabel')}
              </span>{' '}
              {targetName}
            </div>
          ) : null}

          <div className="space-y-2">
            <Label>{t('s2.chatPage.reportReasonLabel')}</Label>
            <div className="space-y-2 mt-2">
              {REASON_OPTIONS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => !submitting && setSelectedReason(r.value)}
                  disabled={submitting}
                  className={`w-full text-start px-4 py-2.5 rounded-xl border text-sm font-medium transition ${
                    selectedReason === r.value
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t(r.labelKey)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t('s2.chatPage.reportDescriptionLabel')}</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, 500))}
              maxLength={500}
              disabled={submitting}
              placeholder={t('s2.chatPage.reportDescriptionPlaceholder')}
              className="min-h-[110px]"
            />
            <p className="text-xs text-slate-500 text-end">
              {description.length}/500
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={handleClose} disabled={submitting}>
            {t('s2.chatPage.cancelBtn')}
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitDisabled}>
            {submitting
              ? t('s2.chatPage.reportSubmitting')
              : t('s2.chatPage.reportSubmitBtn')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
