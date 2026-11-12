import React from 'react';
import {Camera,Mic,RefreshCw,Eye,Users,LayoutGrid,Shield,Image,MessageCircle,Download,Moon,Power,Radio,Sparkles,LogOut,Maximize2} from 'lucide-react';
import LiveAppearance from './LiveAppearance';
import LiveWelcomeEditor from './LiveWelcomeEditor';
import {readBroadcastDiagnostics} from '@/lib/broadcastDiagnostics';
export default function ClassicStudioTools({state,userId,media,isHost,publisher,connected,busy,deviceBusy,preLive,setPanel,setAudienceView,onCamera,onMic,onSwitch,onAway,onEnd,onAppearance,sessionCover,setSessionCover,pkDiagnostics,pkEntryRef,onLeave,leaveDisabled,onToggleChrome,chromeHidden}){
 const b=state.broadcast;
 const paused=isHost&&(b.host_away||b.state==='reconnecting');
 const diagnostic=import.meta.env.DEV||new URLSearchParams(location.search).get('liveDiagnostics')==='1';
 const exportTrace=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,samples:readBroadcastDiagnostics(),pk:pkDiagnostics?.()||[]},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='famo-live-lifecycle.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <section className="classic-studio-tools">
 <div className="classic-studio-status"><Radio size={15}/><span>{media.status==='connected'?'Connected':'Connecting'} · {media.status==='connected'?media.quality||'Live':media.status}</span></div>
 {publisher&&<h3>Camera & Audio</h3>}
 {publisher&&<div className="classic-control-grid" aria-label="Camera and microphone">
  <button disabled={!connected||!!deviceBusy||!!paused} aria-pressed={media.camera} onClick={onCamera}><Camera/><span>Camera <small>{media.camera?'On':'Off'}</small></span></button>
  <button disabled={!connected||!!deviceBusy||!!paused||!!state.self?.mic_blocked} aria-pressed={media.mic} onClick={onMic}><Mic/><span>Microphone <small>{media.mic?'On':'Off'}</small></span></button>
  <button disabled={!connected||!!deviceBusy||!media.camera} onClick={onSwitch}><RefreshCw/><span>Flip camera</span></button>
  <button disabled={!connected||!!b.host_away} onClick={()=>setPanel('audio')}><Radio/><span>Audio & Music</span></button>
 </div>}
 {publisher&&<h3>Presentation</h3>}
 {isHost&&<details><summary><MessageCircle/>Welcome message</summary><LiveWelcomeEditor id={b.id}/></details>}

 <div className="classic-control-grid">
  {isHost&&<button onClick={()=>{setPanel(null);setAudienceView(true);}}><Eye/><span>Audience view</span></button>}
 {publisher&&<button disabled={!connected||!!b.host_away} onClick={()=>setPanel('filters')}><Sparkles/><span>Filters</span></button>}
  {isHost&&<button onClick={()=>setPanel('layout')}><LayoutGrid/><span>Stage Composer</span></button>}
 </div>
 {isHost&&<div className="live-more-pk" ref={pkEntryRef}/>}
 <h3>People & Live</h3><div className="classic-control-grid">
  <button onClick={()=>setPanel('audience')}><Users/><span>{isHost?'Audience & moderation':'People in this Live'}</span></button>
  {isHost&&<button onClick={()=>setPanel('moderators')}><Shield/><span>Channel Moderators</span></button>}
  {isHost&&diagnostic&&<button onClick={exportTrace}><Download/><span>QA lifecycle trace</span></button>}
 </div>
 <div className="classic-control-grid">{onToggleChrome&&<button aria-pressed={chromeHidden} onClick={onToggleChrome}><Maximize2/><span>{chromeHidden?'Show Live controls':'Focus on video'}</span></button>}{!isHost&&onLeave&&<button disabled={leaveDisabled} onClick={onLeave}><LogOut/><span>Leave Live</span></button>}</div>
 {isHost&&<h3>Channel</h3>}
 {isHost&&<details><summary><Image/>Channel / Live cover</summary><LiveAppearance userId={userId} cover={(sessionCover?b.cover_url:state.channelCover)||state.host.avatar_url} busy={busy||!!deviceBusy} sessionScope={sessionCover} onScope={setSessionCover} onChange={onAppearance}/></details>}
 {isHost&&<div className="classic-session-actions">
  {!preLive&&!b.host_away&&<button className="classic-away-action" disabled={busy} onClick={onAway}><Moon/><span>Step away<small>Camera & microphone off</small></span></button>}
  <button className="classic-end-action" onClick={onEnd}><Power/><span>End Live</span></button>
 </div>}
 </section>;
}
