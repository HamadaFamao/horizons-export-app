import React,{useEffect,useRef,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {collaboration,collaborationMessage} from '@/lib/collaboration';
import {useAuth} from '@/contexts/AuthContext';
import {activePodcast,studioJoinPath} from '@/lib/collaborationRecovery';
import './collaboration.css';
const SESSION_STATUS_KEYS={preparing:'sessionStatusPreparing',started:'sessionStatusStarted',ended:'sessionStatusEnded'};
export default function PodcastEntry({creatorReady=false}){
 const {t,i18n}=useTranslation();
 const {user}=useAuth(),refreshRef=useRef(()=>{}),[loading,setLoading]=useState(true);
 const navigate=useNavigate(),request=useRef(null),[title,setTitle]=useState(''),[visibility,setVisibility]=useState('private'),[sessions,setSessions]=useState([]),[pending,setPending]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  let active=true,busy=false,dirty=false,timer;
  setSessions([]);setLoading(true);request.current=null;
  const refresh=async()=>{if(!active||document.hidden)return;if(busy){dirty=true;return;}busy=true;try{const data=await collaboration('mine');if(active){setSessions(data.sessions||[]);setError('');}}catch(e){if(active)setError(collaborationMessage(e));}finally{busy=false;if(active)setLoading(false);if(active&&dirty){dirty=false;timer=setTimeout(refresh,150);}}};
  refreshRef.current=refresh;void refresh();const fallback=setInterval(refresh,30000);
  document.addEventListener('visibilitychange',refresh);window.addEventListener('focus',refresh);window.addEventListener('famo:collaboration-state',refresh);
  return()=>{active=false;clearTimeout(timer);clearInterval(fallback);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('focus',refresh);window.removeEventListener('famo:collaboration-state',refresh);};
 },[i18n.resolvedLanguage,user?.id]);
 const current=activePodcast(sessions);
 const create=async event=>{event.preventDefault();if(pending||loading||current)return;setPending(true);setError('');request.current??=crypto.randomUUID();try{const result=await collaboration('create',{title,visibility,requestId:request.current});navigate(studioJoinPath(result.session.id));}catch(e){setError(collaborationMessage(e));if(e.message==='collaboration_already_active')void refreshRef.current();}finally{setPending(false);}};
 return <section className="collab-entry"><span className="collab-eyebrow">{t('s3.collab.podcastEntry.eyebrow')}</span><h2>{t('s3.collab.podcastEntry.heading')}</h2><p>{t('s3.collab.podcastEntry.subtitle')}</p>{loading&&<p role="status">{t('s3.collab.podcastEntry.checkingSessions')}</p>}{current&&<div className="collab-entry"><h3>{current.title}</h3><Link className="collab-primary collab-session-link" to={studioJoinPath(current.id)}>{t('s3.collab.podcastEntry.returnActivePodcast')}</Link><p>{t('s3.collab.podcastEntry.leavePageHint')}</p></div>}<form onSubmit={create}><label>{t('s3.collab.podcastEntry.sessionTitleLabel')}<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>{t('s3.collab.podcastEntry.whoCanJoinLabel')}<select value={visibility} onChange={e=>setVisibility(e.target.value)}><option value="private">{t('s3.collab.podcastEntry.visibilityPrivate')}</option><option value="public">{t('s3.collab.podcastEntry.visibilityPublic')}</option><option value="unlisted">{t('s3.collab.podcastEntry.visibilityUnlisted')}</option></select></label><button className="collab-primary" disabled={pending||loading||!!current||!creatorReady||!title.trim()}>{pending?t('s3.collab.podcastEntry.preparing'):t('s3.collab.podcastEntry.createPodcast')}</button></form>{error&&<p role="alert">{error} <button onClick={()=>refreshRef.current()}>{t('s3.collab.podcastEntry.retry')}</button></p>}<Link to="/invitations">{t('s3.collab.podcastEntry.invitationCenterLink')}</Link> <Link to="/discover/podcasts">{t('s3.collab.podcastEntry.discoverPodcastsLink')}</Link>{sessions.length>0&&<div><h3>{t('s3.collab.podcastEntry.yourSessions')}</h3>{sessions.map(s=>{const statusLabel=SESSION_STATUS_KEYS[s.status]?t(`s3.collab.podcastEntry.${SESSION_STATUS_KEYS[s.status]}`):s.status;return <Link className="collab-session-link" key={s.id} to={s.status==='ended'?`/creator/session/${s.id}`:studioJoinPath(s.id)}>{s.title}<small>{statusLabel}{s.outcome==='draft'?t('s3.collab.podcastEntry.draftSuffix'):''}</small></Link>;})}</div>}</section>;
}
