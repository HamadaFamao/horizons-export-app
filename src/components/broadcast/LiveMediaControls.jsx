import React from 'react';
import {Camera,CameraOff,Mic,MicOff,Loader2} from 'lucide-react';

// These controls use the same device action as Settings. They never grant media access.
export default function LiveMediaControls({camera,mic,busy,connected,micBlocked,onDevice}) {
 return <div className="live-quick-media" role="group" aria-label="Your camera and microphone">
  {[{kind:'mic',on:mic,Icon:mic?Mic:MicOff,label:mic?'Mute microphone':'Turn microphone on'},
    {kind:'camera',on:camera,Icon:camera?Camera:CameraOff,label:camera?'Turn camera off':'Turn camera on'}].map(({kind,on,Icon,label})=>
   <button key={kind} type="button" title={label} aria-label={label} aria-pressed={!!on} aria-busy={busy===kind}
    disabled={!!busy||!connected||(kind==='mic'&&micBlocked&&!on)}
    onClick={()=>onDevice(kind,!on)}>{busy===kind?<Loader2 className="live-device-spinner" size={21}/>:<Icon size={21}/>}</button>)}
 </div>;
}
