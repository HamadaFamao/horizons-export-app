import React,{useEffect,useRef,useState} from 'react';
import VoiceEffectsPanel from '@/components/room/VoiceEffectsPanel';
import LiveMusicLibrary from './LiveMusicLibrary';

export default function LiveAudioTools({userId,media,canPlayMusic}){
 const [tab,setTab]=useState('voice'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const locked=useRef(false);
 useEffect(()=>{if(!canPlayMusic)setTab('voice');},[canPlayMusic]);
 const run=async action=>{if(locked.current)return;locked.current=true;setBusy(true);setError('');try{if(await action()===false)setError('Audio could not start. Check your microphone and try again.');}catch{setError('Audio is unavailable. Try again.');}finally{locked.current=false;setBusy(false);}};
 return <section className="live-audio-tools"><nav className="live-audio-tabs" aria-label="Audio sections"><button disabled={busy} aria-pressed={tab==='voice'} onClick={()=>setTab('voice')}>🎙 Voice Effects</button>{canPlayMusic&&<button aria-pressed={tab==='music'} onClick={()=>setTab('music')}>♫ My Music</button>}</nav>
 {tab==='voice'||!canPlayMusic?<VoiceEffectsPanel embedded activeFilter={media.audioEffect||'none'} changeVoiceFilter={id=>run(()=>media.effect(id))}/>:<LiveMusicLibrary userId={userId} media={media} onClose={()=>setTab('voice')}/>}
 {error&&<p role="alert">{error}</p>}</section>;
}
