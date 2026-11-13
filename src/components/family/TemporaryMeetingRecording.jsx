import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Disc, Square } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';

const TEMP_RECORDING_ERROR_KEYS = new Set([
  'recording_unsupported',
  'recording_background_paused',
  'recording_premium_required',
]);

export function TemporaryRecordingNotice({ recording }) {
  const { t } = useTranslation();
  const errorKey = recording?.error && TEMP_RECORDING_ERROR_KEYS.has(recording.error)
    ? `s4.familyMeet.tempRecording.err_${recording.error}`
    : 's4.familyMeet.tempRecording.err_default';
  return <>
    {recording?.server?.active && <p className="family-meeting__notice meeting-recording-notice--active" role="status"><Disc size={16}/>{t('s4.familyMeet.tempRecording.activeNotice')}</p>}
    {recording?.error && <p className="family-meeting__notice" role="alert">{t(errorKey)}</p>}
    {recording?.local?.reason === 'limit' && <p role="status">{t('s4.familyMeet.tempRecording.limitReached')}</p>}
  </>;
}

export function TemporaryRecordingControl({ recording, host }) {
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();
  const [confirm, setConfirm] = useState(false);
  const [preview, setPreview] = useState(false);
  if (!recording) return null;
  const active = recording.local.status === 'recording';
  const busy = recording.pending || recording.local.status === 'stopping';
  return <>
    {host && <button className="meeting-button" disabled={!recording.connected || busy || !recording.server?.can_record || !recording.supported} title={!recording.supported ? t('s4.familyMeet.tempRecording.unsupportedTitle') : t('s4.familyMeet.tempRecording.premiumTitle')} onClick={() => active ? recording.stop() : setConfirm(true)}>{active ? <Square size={16}/> : <Disc size={16}/>}<span>{active ? t('s4.familyMeet.tempRecording.stopRecording') : t('s4.familyMeet.tempRecording.recordPremium')}</span></button>}
    {recording.local.url && recording.connected && <button className="meeting-button" onClick={() => setPreview(true)}>{t('s4.familyMeet.tempRecording.previewRecording')}</button>}
    <Dialog open={confirm && recording.connected} onOpenChange={setConfirm}><DialogContent dir={dir}><DialogHeader><DialogTitle>{t('s4.familyMeet.tempRecording.confirmTitle')}</DialogTitle><DialogDescription>{t('s4.familyMeet.tempRecording.confirmDesc')}</DialogDescription></DialogHeader><DialogFooter><button className="meeting-button" onClick={() => setConfirm(false)}>{t('s4.familyMeet.tempRecording.cancel')}</button><button className="meeting-button meeting-button--primary" disabled={busy} onClick={() => { setConfirm(false); void recording.start(); }}>{t('s4.familyMeet.tempRecording.startRecording')}</button></DialogFooter></DialogContent></Dialog>
    <Dialog open={preview && !!recording.local.url && recording.connected} onOpenChange={setPreview}><DialogContent className="meeting-content-dialog" dir={dir}><DialogHeader><DialogTitle>{t('s4.familyMeet.tempRecording.previewTitle')}</DialogTitle><DialogDescription>{t('s4.familyMeet.tempRecording.previewDesc')}</DialogDescription></DialogHeader><video className="temporary-recording-preview" src={recording.local.url || undefined} controls controlsList="nodownload" playsInline/><button className="meeting-button" onClick={() => { recording.discard(); setPreview(false); }}>{t('s4.familyMeet.tempRecording.discardPreview')}</button></DialogContent></Dialog>
  </>;
}
