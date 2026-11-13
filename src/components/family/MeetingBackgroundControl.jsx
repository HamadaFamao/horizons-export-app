import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { mediaMessage } from '@/lib/familyMeetingMedia';

const OPTIONS = [
  ['none', 'none'],
  ['blur', 'blur'],
  ['office', 'office'],
  ['studio', 'studio'],
  ['family-room', 'familyRoom'],
];

export default function MeetingBackgroundControl({ state }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  return <>
    <button className="meeting-button" disabled={state.media?.status !== 'connected'} onClick={() => setOpen(true)}><Image size={17}/>{t('s4.familyMeet.background.button')}</button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent dir={i18n.dir()}><DialogHeader><DialogTitle>{t('s4.familyMeet.background.dialogTitle')}</DialogTitle><DialogDescription>{t('s4.familyMeet.background.dialogDesc')}</DialogDescription></DialogHeader><div className="meeting-backgrounds">{OPTIONS.map(([id, labelKey]) => <button key={id} className="meeting-button" aria-pressed={(state.media?.background || 'none') === id} disabled={!!state.media?.devicePending} onClick={() => state.background(id)}>{!['none', 'blur'].includes(id) && <img src={`/meeting-backgrounds/${id}.svg`} alt=""/>}<span>{t(`s4.familyMeet.background.${labelKey}`)}</span></button>)}</div>{state.media?.error && <p role="alert">{mediaMessage(state.media.error)}</p>}<p className="meeting-backgrounds__note">{t('s4.familyMeet.background.lightingNote')}</p></DialogContent></Dialog>
  </>;
}
