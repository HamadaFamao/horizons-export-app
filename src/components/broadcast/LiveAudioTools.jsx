import React,{useEffect,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import VoiceEffectsPanel from '@/components/room/VoiceEffectsPanel';
import LiveMusicLibrary from './LiveMusicLibrary';

export default function LiveAudioTools({userId,media,canPlayMusic,initialTab='voice'}){
 const {t}=useTranslation();
 const [tab,setTab]=useState(canPlayMusic&&initialTab==='music'?'music':'voice'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const locked=useRef(false);
 useEffect(()=>{if(!canPlayMusic)setTab('voice');else if(initialTab==='music')setTab('music');},[canPlayMusic,initialTab]);
 const run=async action=>{if(locked.current)return;locked.current=true;setBusy(true);setError('');try{if(await action()===false)setError(t('s3.audioTools.errorStart'));}catch{setError(t('s3.audioTools.errorUnavailable'));}finally{locked.current=false;setBusy(false);}};
 return <section className="live-audio-tools"><nav className="live-audio-tabs" aria-label={t('s3.audioTools.sectionsAria')}><button disabled={busy} aria-pressed={tab==='voice'} onClick={()=>setTab('voice')}>🎙 {t('s3.audioTools.voiceEffects')}</button>{canPlayMusic&&<button aria-pressed={tab==='music'} onClick={()=>setTab('music')}>♫ {t('s3.audioTools.musicLibrary')}</button>}</nav>
 {tab==='voice'||!canPlayMusic?<VoiceEffectsPanel embedded activeFilter={media.audioEffect||'none'} changeVoiceFilter={id=>run(()=>media.effect(id))}/>:<LiveMusicLibrary userId={userId} media={media} onClose={()=>setTab('voice')}/>}
 {error&&<p role="alert">{error}</p>}</section>;
}
