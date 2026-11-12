import React from 'react';
import {voiceConnectionMessage} from '@/lib/voiceMicrophone.mjs';
export default function VoiceConnectionStatus({ status, error, onRetry, audioBlocked, onEnableAudio }) {
  if (status === 'idle' || (status === 'connected' && !audioBlocked)) return null;
  return <div role="status" className="voice-connection-status" style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,padding:'10px 12px',background:'#fff7e6',color:'#68480c',fontSize:13,flexShrink:0}}>
    <span>{voiceConnectionMessage({status, error, audioBlocked})}</span>
    {status === 'connected' && audioBlocked && <button type="button" onClick={onEnableAudio} style={{padding:'8px 12px',border:'1px solid #99751b',borderRadius:8,fontWeight:700,flexShrink:0}}>Enable audio</button>}
    {status === 'error' && <button type="button" onClick={onRetry} style={{padding:'8px 12px',border:'1px solid #99751b',borderRadius:8,fontWeight:700,flexShrink:0}}>Retry audio</button>}
  </div>;
}
