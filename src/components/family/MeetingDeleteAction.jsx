import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { callMeetingAssets, meetingAssetMessage } from '@/lib/familyMeetingAssets';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';

export default function MeetingDeleteAction({ familyId, meetingId, kind, itemId, label, onDeleted, operationId }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [typed, setTyped] = useState('');
  const operation = useRef(operationId || null);
  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await callMeetingAssets(supabase, { familyId, meetingId, kind, itemId, action: 'archive_delete', operationId: operation.current, confirmed: true });
      setOpen(false);
      operation.current = null;
      setTyped('');
      window.dispatchEvent(new Event('family-activity-changed'));
      onDeleted?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const descriptionKey = kind === 'history'
    ? 's4.familyMeet.delete.historyDesc'
    : kind === 'meeting'
      ? 's4.familyMeet.delete.meetingDesc'
      : kind === 'notes'
        ? 's4.familyMeet.delete.notesDesc'
        : 's4.familyMeet.delete.itemDesc';
  return <>
    <button className="meeting-button meeting-button--delete" onClick={() => { operation.current ||= crypto.randomUUID(); setOpen(true); }}><Trash2 size={15}/>{label}</button>
    <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
      <DialogContent dir={i18n.dir()}>
        <DialogHeader>
          <DialogTitle>{t('s4.familyMeet.delete.confirmTitle', { label })}</DialogTitle>
          <DialogDescription>{t(descriptionKey)}</DialogDescription>
        </DialogHeader>
        {kind === 'history' && <label>{t('s4.familyMeet.delete.typeDeleteConfirm')}<input className="meeting-delete-confirm" value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" dir="ltr"/></label>}
        {error && <p role="alert">{meetingAssetMessage(error)}</p>}
        <DialogFooter>
          <button className="meeting-button" disabled={busy} onClick={() => setOpen(false)}>{t('s4.familyMeet.delete.cancel')}</button>
          <button className="meeting-button meeting-button--end" disabled={busy || (kind === 'history' && typed !== 'DELETE')} onClick={remove}>{busy ? t('s4.familyMeet.delete.deleting') : error ? t('s4.familyMeet.delete.retryDeletion') : t('s4.familyMeet.delete.deletePermanently')}</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
