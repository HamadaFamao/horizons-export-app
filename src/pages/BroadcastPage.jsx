import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {useAuth} from '@/contexts/AuthContext';
import useBroadcast from '@/hooks/useBroadcast';
import useBroadcastMedia from '@/hooks/useBroadcastMedia';
import BroadcastStage from '@/components/broadcast/BroadcastStage';
import BroadcastChat from '@/components/broadcast/BroadcastChat';
import BroadcastAudience from '@/components/broadcast/BroadcastAudience';
import CollaborationUserSearch from '@/components/collaboration/CollaborationUserSearch';
import {AlertDialog,AlertDialogContent,AlertDialogHeader,AlertDialogTitle,AlertDialogDescription,AlertDialogFooter,AlertDialogCancel,AlertDialogAction} from '@/components/ui/alert-dialog';
import './broadcast.css';
export default function BroadcastPage(){
 const {broadcastId}=useParams(),{user}=useAuth(),{state,error,busy,act}=useBroadcast(broadcastId,user.id),media=useBroadcastMedia();
 const [confirm,setConfirm]=useState(false),[now,setNow]=useState(Date.now()),joining=useRef(false),autoPreview=useRef(false),credentialIdentity=useRef(null);
 const b=state?.broadcast,isHost=b?.host_id===user.id,ended=b?.state==='ended';
 const leaveMedia=media.leave;
 useEffect(()=>{autoPreview.current=false;credentialIdentity.current=null;return()=>{void leaveMedia();};},[broadcastId,user.id,leaveMedia]);
 useEffect(()=>{if(ended)void leaveMedia();},[ended,leaveMedia]);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
 const connectMedia=media.connect;
 const join=useCallback(async()=>{if(joining.current)return;joining.current=true;try{const s=await act('join');if(s?.token){credentialIdentity.current=s.self.identity;await connectMedia(s);}}finally{joining.current=false;}},[act,connectMedia]);
 const leave=async()=>{await media.leave();if(!isHost)await act('leave');};
 const end=async()=>{const s=await act('end');if(s?.broadcast?.state==='ended'){await media.leave();setConfirm(false);}};
 useEffect(()=>{if(state&&!isHost&&!ended&&!autoPreview.current){autoPreview.current=true;void join();}},[state,isHost,ended,join]);
 useEffect(()=>{if(credentialIdentity.current&&state?.self?.identity!==credentialIdentity.current){credentialIdentity.current=null;void leaveMedia();}},[state?.self?.identity,leaveMedia]);
 const joined=!!state?.self?.joined_at,isGuest=state?.self?.role==='guest',publisher=isHost||isGuest,canModerate=isHost||!!state?.self?.moderator;
 const duration=b?.started_at?Math.max(0,Math.floor(((b.ended_at?Date.parse(b.ended_at):now)-Date.parse(b.started_at))/1000)):0;
 const connected=media.status==='connected';
 return <main className="broadcast-page"><Link to="/live">← Famo Live</Link>{!b&&!error&&<p role="status">Loading broadcast…</p>}{error&&<p role="alert">{error}</p>}{b&&<>
 <header><h1>{b.title}</h1><Link to={'/user/'+state.host.profile_id}>{state.host.avatar_url&&<img className="broadcast-avatar" src={state.host.avatar_url} alt=""/>}{state.host.name}</Link><p aria-live="polite">{ended?'Live ended':b.state==='reconnecting'?'Host reconnecting':b.state==='live'?'LIVE':'Preparing'} · {Math.floor(duration/60)}:{String(duration%60).padStart(2,'0')} · {b.viewer_count} viewers</p></header>
 {ended?<section><h2>{isHost?'Live summary':'This broadcast has ended'}</h2>{isHost&&<dl><dt>Duration</dt><dd>{duration} seconds</dd><dt>Peak observed viewers</dt><dd>{b.peak_viewers}</dd><dt>Unique observed viewers</dt><dd>{b.unique_viewers}</dd><dt>Started</dt><dd>{b.started_at?new Date(b.started_at).toLocaleString():'Not started'}</dd><dt>Ended</dt><dd>{new Date(b.ended_at).toLocaleString()}</dd></dl>}{state.mediaCleanupPending&&<p role="status">Ending media connections… The server is retrying cleanup.</p>}</section>:<>
 <BroadcastAudience state={state} isHost={isHost} canModerate={canModerate} busy={busy} act={act}/><BroadcastStage state={state} media={media} isHost={isHost}/>
 <p role="status">{({idle:'Not connected',connecting:'Connecting',connected:'Connected',reconnecting:'Reconnecting',disconnected:'Connection lost'})[media.status]}</p>
 {b.state==='reconnecting'&&<p>Host can return to this same broadcast for {Math.max(0,Math.ceil((Date.parse(b.disconnect_deadline)-now)/1000))} seconds.</p>}
 {b.observed_at&&now-Date.parse(b.observed_at)>30000&&<p role="status">Viewer count is updating — last confirmed {new Date(b.observed_at).toLocaleTimeString()}.</p>}
 {media.error&&<p role="alert">{media.error}</p>}
 <div className="broadcast-controls">{!connected&&media.status!=='connecting'&&media.status!=='reconnecting'&&<button disabled={busy} onClick={join}>{isHost?'Connect / return to this Live':isGuest?'Connect as Guest':'Watch Live'}</button>}
 {connected&&!media.audio&&<button onClick={media.startAudio}>Enable sound</button>}
 {connected&&publisher&&<><button onClick={()=>media.device('camera',!media.camera)}>Camera {media.camera?'Off':'On'}</button><button disabled={state.self.mic_blocked&&!media.mic} onClick={()=>media.device('mic',!media.mic)}>Microphone {media.mic?'Off':'On'}</button><button disabled={!media.camera} onClick={media.switchCamera}>Switch camera</button>{isHost&&b.state==='preparing'&&<button disabled={busy||(!media.camera&&!media.mic)} onClick={()=>act('start')}>Go Live</button>}</>}
 {(connected||media.status==='reconnecting')&&<button onClick={leave}>{isHost?'Disconnect (90-second recovery)':'Leave'}</button>}
 {isHost&&<button disabled={busy} onClick={()=>setConfirm(true)}>End Live</button>}</div>
 {!isHost&&!joined&&<button disabled={busy||!connected} onClick={()=>act('join_audience')}>Join Live</button>}
 {!isHost&&joined&&<button disabled={busy} onClick={()=>act('leave_audience')}>Return to preview</button>}
 {joined&&!isHost&&!isGuest&&<button disabled={busy} onClick={()=>act('guest_request')}>Request Guest seat</button>}
 {isGuest&&<button disabled={busy} onClick={()=>act('guest_leave')}>Leave Guest seat</button>}
 <BroadcastChat key={b.id} id={b.id} canWrite={(isHost||joined)&&!state.self?.chat_muted} onJoin={()=>act('join_audience')} muted={!!state.self?.chat_muted} moderator={canModerate} onModerate={act}/>
 <section><h2>Guest seats</h2>{isHost&&<CollaborationUserSearch disabled={busy} onSelect={person=>act('guest_invite',{userId:person.id})}/>}
 {(state.requests||[]).map(r=><div key={r.id}><span>{r.name} · {r.kind} · {r.status}</span>{r.status==='pending'&&(canModerate&&r.kind==='request'||!isHost&&r.user_id===user.id&&r.kind==='invite')&&<><button disabled={busy} onClick={()=>act('guest_accept',{invitationId:r.id})}>Accept</button><button disabled={busy} onClick={()=>act('guest_decline',{invitationId:r.id})}>Decline</button></>}{r.status==='pending'&&(isHost||r.user_id===user.id)&&<button disabled={busy} onClick={()=>act('guest_cancel',{invitationId:r.id})}>Cancel</button>}</div>)}
 {canModerate&&(state.guests||[]).filter(g=>isHost||!g.moderator).map(g=><div className="broadcast-controls" key={g.user_id}><span>{g.name}</span><button disabled={busy} onClick={()=>act('guest_remove',{userId:g.user_id})}>Remove Guest</button><button disabled={busy} onClick={()=>act(g.mic_blocked?'guest_allow_mic':'guest_mute',{userId:g.user_id})}>{g.mic_blocked?'Allow microphone use':'Mute microphone'}</button>{isHost&&<button disabled={busy||!g.connected||!b.host_connected} onClick={()=>act('stage_delegate',{userId:g.user_id})}>Give Main Stage</button>}</div>)}
 {isHost&&b.main_stage_user_id&&<button disabled={busy} onClick={()=>act('stage_reclaim')}>Reclaim Main Stage</button>}</section>
 {isHost&&<p>Camera and microphone only activate when you turn them on. This phase does not record or publish a replay.</p>}
 {isHost&&b.start_requested_at&&b.state==='preparing'&&<p role="status">Waiting for the server to confirm your media connection…</p>}
 {isHost&&<p className="broadcast-link">Test link: <a href={'/live/'+b.id}>{window.location.origin}/live/{b.id}</a><br/>A Private link does not grant access.</p>}
 {isHost&&b.visibility==='private'&&<section><h2>Authorized viewers</h2><p>Select a person to grant viewer access. No invitation is sent.</p><CollaborationUserSearch selectOnly disabled={busy} onSelect={person=>act('allow',{userId:person.id})}/>{state.access.map(p=><div key={p.user_id}>{p.name} <button disabled={busy} onClick={()=>act('revoke',{userId:p.user_id})}>Revoke access</button></div>)}</section>}
 </>}
 </>}
 <AlertDialog open={confirm} onOpenChange={setConfirm}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>End this Live?</AlertDialogTitle><AlertDialogDescription>Viewers will leave. This broadcast cannot restart and no recording is saved.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep Live</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e=>{e.preventDefault();void end();}}>End Live</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
 </main>;
}
