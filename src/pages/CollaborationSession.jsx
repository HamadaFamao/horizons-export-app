import React,{useEffect,useRef,useState} from 'react';
import {Link,useParams,useSearchParams} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {useAuth} from '@/contexts/AuthContext';
import {collaboration,collaborationMessage} from '@/lib/collaboration';
import useCollaborationMedia from '@/hooks/useCollaborationMedia';
import {admissionAction} from '@/lib/collaborationRecovery';
import StudioShare from '@/components/collaboration/StudioShare';
import HostInvitations from '@/components/collaboration/HostInvitations';
import CollaborationUserSearch from '@/components/collaboration/CollaborationUserSearch';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import '@/components/collaboration/collaboration.css';
function Camera({track}){const ref=useRef(null);useEffect(()=>{const el=ref.current;if(track&&el)track.attach(el);return()=>{if(track&&el)track.detach(el);};},[track]);return <video ref={ref} autoPlay playsInline muted/>;}
export default function CollaborationSession(){
 const {sessionId}=useParams(),{user}=useAuth();
 return <SessionWorkspace key={`${user?.id}:${sessionId}`} sessionId={sessionId} user={user}/>;
}
function SessionWorkspace({sessionId,user}){
 const [params]=useSearchParams(),{t,i18n}=useTranslation();
 const media=useCollaborationMedia(),mediaRef=useRef(media);mediaRef.current=media;
 const [data,setData]=useState(null),[error,setError]=useState(''),[pending,setPending]=useState(''),[invite,setInvite]=useState(false),[noticeKey,setNoticeKey]=useState(''),[confirm,setConfirm]=useState(null);
 const inFlight=useRef(false),generation=useRef(0),didJoin=useRef(''),connectedIdentity=useRef(null);
 const session=data?.session,host=session?.host_id===user?.id,ended=session?.status==='ended',joined=['connected','connecting','reconnecting'].includes(media.status);
 async function run(action,extra={}){
  if(inFlight.current)return false;inFlight.current=true;setPending(action);setError('');const epoch=generation.current;
  try{
   if(action==='join')return await mediaRef.current.connect(async()=>{const result=await collaboration(admissionAction(params.get('invitation'),data?.self),{sessionId,invitationId:params.get('invitation')||undefined});if(epoch===generation.current){setData(result);connectedIdentity.current=result.identity;}return result;});
   const result=await collaboration(action,{sessionId,...extra});
   if(epoch!==generation.current)return false;
   setData(result);if(['end','leave'].includes(action))await mediaRef.current.leave();
   if(action==='invite')setNoticeKey('invitationSent');
   return true;
  }catch(e){if(epoch===generation.current)setError(collaborationMessage(e));return false;}finally{inFlight.current=false;if(epoch===generation.current)setPending('');}
 }
 useEffect(()=>{
  if(!user?.id)return;const epochRef=generation;const epoch=++epochRef.current;let active=true,busy=false,dirty=false,retry;setData(null);setError('');
  const refresh=async()=>{if(!active||(document.visibilityState==='hidden'&&!['connected','reconnecting'].includes(mediaRef.current.status)))return;if(busy||inFlight.current){dirty=true;clearTimeout(retry);retry=setTimeout(refresh,250);return;}busy=true;try{const result=await collaboration('read',{sessionId});if(active){setData(result);setError('');if(result.session.status==='ended')void mediaRef.current.leave();}}catch(e){if(active){setError(collaborationMessage(e));if(['collaboration_unavailable','collaboration_ended'].includes(e.message))void mediaRef.current.leave();}}finally{busy=false;if(active&&dirty){dirty=false;clearTimeout(retry);retry=setTimeout(refresh,150);}}};
  void refresh();const timer=setInterval(refresh,10000);document.addEventListener('visibilitychange',refresh);window.addEventListener('famo:collaboration-state',refresh);
  return()=>{active=false;if(epochRef.current===epoch)epochRef.current++;clearInterval(timer);clearTimeout(retry);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('famo:collaboration-state',refresh);void mediaRef.current.leave();};
 },[sessionId,user?.id,i18n.resolvedLanguage]);
 useEffect(()=>{const attempt=`${sessionId}:${params.get('attempt')||'entry'}:${params.get('invitation')||''}`;if(data?.session?.id===sessionId&&params.get('join')==='1'&&didJoin.current!==attempt&&!ended&&!inFlight.current){didJoin.current=attempt;if(!joined)void run('join');}},[data,sessionId,ended,params,pending,joined]); // eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(data?.self?.status==='joined'&&connectedIdentity.current&&connectedIdentity.current!==data.self.identity&&!ended&&!pending){void run('join');}},[data,ended,pending]); // eslint-disable-line react-hooks/exhaustive-deps
 const bySeat=new Map((data?.members||[]).map(p=>[p.seat,p])),byIdentity=new Map(media.people.map(p=>[p.identity,p]));
 const self=data?.self;
 const visibilityLabel=session?.visibility==='private'?t('s3.collab.session.visibilityPrivate'):session?.visibility==='public'?t('s3.collab.session.visibilityPublic'):session?.visibility==='unlisted'?t('s3.collab.session.visibilityUnlisted'):t('s3.collab.session.visibilityDefault');
 const mediaStatusLabel=media.status==='connected'?t('s3.collab.session.mediaConnected'):media.status==='reconnecting'?t('s3.collab.session.mediaReconnecting'):t('s3.collab.session.mediaConnecting');
 return <main className="collab-shell" dir={i18n.dir()}><header className="collab-top"><Link to="/creator?studio=podcast">{t('s3.collab.session.backToStudio')}</Link><span>{t('s3.collab.session.headerBadge')}</span></header>
 <span className="collab-eyebrow">{visibilityLabel}</span><h1>{session?.title||t('s3.collab.session.defaultTitle')}</h1><p>{ended?t('s3.collab.session.statusEnded'):session?.status==='started'?t('s3.collab.session.statusStarted'):t('s3.collab.session.statusPreparing')}</p>
 {error&&<div role="alert" className="collab-error">{error}<button disabled={!!pending} onClick={()=>run('read')}>{t('s3.collab.session.retry')}</button></div>}
 {noticeKey&&<p role="status">{t(`s3.collab.session.${noticeKey}`)}</p>}
 {!data&&!error&&<p role="status">{t('s3.collab.session.openingStudio')}</p>}
 {data&&!ended&&<><div className="collab-seats">{[0,1,2,3,4].map(seat=>{const person=bySeat.get(seat),live=byIdentity.get(person?.identity);return <article className={`collab-seat ${seat===0?'collab-host':''} ${live?.speaking?'collab-speaking':''}`} key={seat}>
 {live?.camera?<Camera track={live.camera}/>:person?.avatar_url?<img src={person.avatar_url} alt=""/>:<div className="collab-empty-seat">{seat===0?'🎙':'＋'}</div>}
 <div className="collab-seat-copy"><small>{seat===0?t('s3.collab.session.hostRole'):t('s3.collab.session.guestRole',{number:seat})}</small><strong>{person?.name||t('s3.collab.session.emptySeat')}</strong>{person&&<small>{live?t('s3.collab.session.connected'):t('s3.collab.session.seatReserved')}{person.muted?t('s3.collab.session.mutedByHostSuffix'):''}</small>}
 {host&&seat>0&&person&&<div className="collab-actions"><button disabled={!!pending||person.muted} onClick={()=>run('mute',{target:person.user_id})}>{t('s3.collab.session.mute')}</button><button disabled={!!pending} onClick={()=>setConfirm({action:'remove',target:person.user_id,name:person.name})}>{t('s3.collab.session.remove')}</button></div>}</div></article>;})}</div>
 <div className="collab-toolbar">{!joined?<button className="collab-primary" disabled={!!pending} onClick={()=>run('join')}>{t('s3.collab.session.joinStudio')}</button>:<><span role="status">{mediaStatusLabel}</span><button disabled={media.status!=='connected'||!!self?.muted} onClick={()=>media.device('mic',!media.mic)}>{media.mic?t('s3.collab.session.muteMic'):t('s3.collab.session.enableMic')}</button><button disabled={media.status!=='connected'} onClick={()=>media.device('camera',!media.camera)}>{media.camera?t('s3.collab.session.cameraOff'):t('s3.collab.session.cameraOn')}</button>{!media.audio&&<button onClick={()=>media.startAudio()}>{t('s3.collab.session.enableSound')}</button>}{!host&&<button disabled={!!pending} onClick={()=>run('leave')}>{t('s3.collab.session.leaveStudio')}</button>}</>}
 {host&&<><button onClick={()=>setInvite(x=>!x)}>{t('s3.collab.session.inviteGuests')}</button>{session.status==='preparing'&&<button disabled={!!pending} className="collab-primary" onClick={()=>run('start')}>{t('s3.collab.session.startPodcast')}</button>}<button disabled={!!pending} onClick={()=>setConfirm({action:'end'})}>{t('s3.collab.session.endSession')}</button></>}
 </div><p className="collab-footnote">{t('s3.collab.session.footnote')}</p>
 {media.error&&<p role="alert">{media.error.startsWith('collaboration_')?collaborationMessage(new Error(media.error)):t('s3.collab.session.deviceError')}</p>}
 <StudioShare session={session} host={host} onInvite={()=>setInvite(true)}/>
 {host&&invite&&<CollaborationUserSearch disabled={!!pending} onSelect={person=>run('invite',{target:person.id})}/>}</>}
 {host&&<HostInvitations items={data?.invitations} ended={ended} onReinvite={target=>run('invite',{target})} pending={pending} onCancel={invitationId=>run('cancel',{invitationId})}/>}
 {ended&&host&&<section className="collab-entry"><h2>{t('s3.collab.session.keepHeading')}</h2><p>{t('s3.collab.session.keepDescription')}</p><div className="collab-actions"><button disabled title={t('s3.collab.session.publishUnavailableTitle')}>{t('s3.collab.session.publishComingLater')}</button><button disabled={!!pending} onClick={()=>run('outcome',{outcome:'draft'})}>{t('s3.collab.session.saveDraft')}</button><button disabled={!!pending} onClick={()=>setConfirm({action:'outcome',outcome:'discarded'})}>{t('s3.collab.session.discard')}</button></div>{session.outcome&&<p role="status">{session.outcome==='draft'?t('s3.collab.session.savedAsDraft'):t('s3.collab.session.sessionDiscarded')}</p>}</section>}
 <Dialog open={!!confirm} onOpenChange={open=>{if(!open)setConfirm(null);}}><DialogContent dir={i18n.dir()}><DialogHeader><DialogTitle>{t('s3.collab.session.confirmTitle')}</DialogTitle><DialogDescription>{confirm?.action==='end'?t('s3.collab.session.confirmEnd'):confirm?.action==='remove'?t('s3.collab.session.confirmRemove',{name:confirm?.name||''}):t('s3.collab.session.confirmDiscard')}</DialogDescription></DialogHeader><div className="collab-actions"><button onClick={()=>setConfirm(null)}>{t('s3.collab.session.cancel')}</button><button disabled={!!pending} onClick={async()=>{if(await run(confirm.action,confirm))setConfirm(null);}}>{t('s3.collab.session.confirm')}</button></div></DialogContent></Dialog>
 </main>;
}
