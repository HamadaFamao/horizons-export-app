import React,{useState} from 'react';
import { Image } from 'lucide-react';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import {mediaMessage} from '@/lib/familyMeetingMedia';
const options=[['none','None','بدون خلفية'],['blur','Blur','ضبابية'],['office','Office','مكتب'],['studio','Studio','استوديو'],['family-room','Family Room','غرفة العيلة']];
export default function MeetingBackgroundControl({state,ar=false}) {
  const [open,setOpen]=useState(false),t=(en,arabic)=>ar?arabic:en;
  return <><button className="meeting-button" disabled={state.media?.status!=='connected'} onClick={()=>setOpen(true)}><Image size={17}/>{t('Background','الخلفية')}</button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent dir={ar?'rtl':'ltr'}><DialogHeader><DialogTitle>{t('Make yourself comfortable','خُد راحتك')}</DialogTitle><DialogDescription>{t('Choose a camera background. Effects are processed on your device.','اختار خلفية للكاميرا. التأثيرات بتتعمل على جهازك.')}</DialogDescription></DialogHeader><div className="meeting-backgrounds">{options.map(([id,en,arabic])=><button key={id} className="meeting-button" aria-pressed={(state.media?.background||'none')===id} disabled={!!state.media?.devicePending} onClick={()=>state.background(id)}>{!['none','blur'].includes(id)&&<img src={`/meeting-backgrounds/${id}.svg`} alt=""/>}<span>{t(en,arabic)}</span></button>)}</div>{state.media?.error&&<p role="alert">{mediaMessage(state.media.error,ar)}</p>}<p className="meeting-backgrounds__note">{t('Backgrounds work best with good lighting. Device and browser support may vary.','الخلفيات أفضل مع إضاءة كويسة. الدعم بيختلف حسب الجهاز والمتصفح.')}</p></DialogContent></Dialog></>;
}
