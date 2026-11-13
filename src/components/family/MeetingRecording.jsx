import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Disc, Download, Square } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import i18n from '@/i18n';
import MeetingDeleteAction from './MeetingDeleteAction';
import useMeetingRecording from '@/hooks/useMeetingRecording';

const RECORDING_MESSAGE_KEYS = new Set([
  'starting',
  'active',
  'stopping',
  'ready',
  'failed',
  'recording_not_configured',
  'recording_start_pending',
  'recording_not_ready',
  'family_leader_required',
]);

export function recordingMessage(code) {
  const key = code && RECORDING_MESSAGE_KEYS.has(code) ? `msg_${code}` : 'msg_default';
  return i18n.t(`s4.familyMeet.recording.${key}`);
}

export function MeetingRecordingNotice({ recording }) {
  useTranslation();
  const current = recording?.data?.recordings?.[0];
  const message = recording?.error || current?.status;
  return message ? <p className={`family-meeting__notice meeting-recording-notice${current?.status === 'active' ? ' meeting-recording-notice--active' : ''}`} role="status"><Disc size={16}/>{recordingMessage(message)}</p> : null;
}

export function MeetingRecordingControl({ recording, host, connected }) {
  const { t, i18n: i18nInstance } = useTranslation();
  const [confirm, setConfirm] = useState(false);
  const active = recording?.data?.recordings?.find(r => ['starting', 'active', 'stopping'].includes(r.status));
  const busy = recording?.pending || active?.status === 'stopping';
  return <>
    <button className="meeting-button" disabled={!host || !connected || busy || !recording?.data?.available} title={recording?.data && !recording.data.available ? t('s4.familyMeet.recording.notEnabledTitle') : undefined} onClick={() => active ? recording.run('recording_stop', active.id) : setConfirm(true)}>{active ? <Square size={16}/> : <Disc size={16}/>}<span>{active ? t('s4.familyMeet.recording.stopRecording') : recording?.data?.available === false ? t('s4.familyMeet.recording.recordingUnavailable') : t('s4.familyMeet.recording.recordMeeting')}</span></button>
    <Dialog open={confirm && host && connected} onOpenChange={setConfirm}><DialogContent dir={i18nInstance.dir()}><DialogHeader><DialogTitle>{t('s4.familyMeet.recording.confirmTitle')}</DialogTitle><DialogDescription>{t('s4.familyMeet.recording.confirmDesc')}</DialogDescription></DialogHeader><DialogFooter><button className="meeting-button" onClick={() => setConfirm(false)}>{t('s4.familyMeet.recording.cancel')}</button><button className="meeting-button meeting-button--primary" disabled={busy} onClick={() => { setConfirm(false); void recording.run('recording_start', crypto.randomUUID()); }}>{t('s4.familyMeet.recording.startRecording')}</button></DialogFooter></DialogContent></Dialog>
  </>;
}

export function MeetingArchivedRecordings({ familyId, meetingId, canDelete = false }) {
  const { t, i18n: i18nInstance } = useTranslation();
  const locale = i18nInstance.resolvedLanguage || i18nInstance.language || 'en';
  const recording = useMeetingRecording(familyId, meetingId);
  const download = async record => {
    const result = await recording.run('recording_download', record.id);
    if (result?.url) {
      const link = document.createElement('a');
      link.href = result.url;
      link.download = 'Famo-meeting.mp4';
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  };
  if (!recording.data?.recordings?.length && !recording.error) return null;
  return <section className="meeting-archive__recordings" aria-label={t('s4.familyMeet.recording.recordings')}>
    <h3>{t('s4.familyMeet.recording.recordings')}</h3>
    {recording.error && <p role="alert">{recordingMessage(recording.error)}</p>}
    {recording.data?.recordings?.map(record => <div key={record.id}><Disc size={18}/><span>{new Date(record.created_at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })} · {record.status === 'ready' ? t('s4.familyMeet.recording.ready') : recordingMessage(record.status)}</span>{record.downloadable && <button className="meeting-button" disabled={recording.pending} onClick={() => download(record)}><Download size={16}/>{t('s4.familyMeet.recording.download')}</button>}{canDelete && <MeetingDeleteAction familyId={familyId} meetingId={meetingId} itemId={record.id} kind="recording" label={t('s4.familyMeet.recording.deleteEntry')} onDeleted={() => recording.run('recording_read')}/>}</div>)}
  </section>;
}
