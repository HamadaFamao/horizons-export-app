import React from 'react';
import {Camera,CameraOff,Mic,MicOff,Loader2} from 'lucide-react';
import {useTranslation} from 'react-i18next';

// These controls use the same device action as Settings. They never grant media access.
export default function LiveMediaControls({camera,mic,busy,connected,micBlocked,onDevice}) {
 const {t}=useTranslation();
 return <div className="live-quick-media" role="group" aria-label={t('s3.mediaControls.aria_label')}>
  {[{kind:'mic',on:mic,Icon:mic?Mic:MicOff,label:mic?t('s3.mediaControls.mute_mic'):t('s3.mediaControls.turn_mic_on')},
    {kind:'camera',on:camera,Icon:camera?Camera:CameraOff,label:camera?t('s3.mediaControls.turn_camera_off'):t('s3.mediaControls.turn_camera_on')}].map(({kind,on,Icon,label})=>
   <button key={kind} type="button" title={label} aria-label={label} aria-pressed={!!on} aria-busy={busy===kind}
    disabled={!!busy||!connected||(kind==='mic'&&micBlocked&&!on)}
    onClick={()=>onDevice(kind,!on)}>{busy===kind?<Loader2 className="live-device-spinner" size={21}/>:<Icon size={21}/>}</button>)}
 </div>;
}
