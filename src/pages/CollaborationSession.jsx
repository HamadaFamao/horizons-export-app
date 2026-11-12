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
 const [params]=useSearchParams(),{i18n}=useTranslation(),ar=i18n.language.startsWith('ar');
 const media=useCollaborationMedia(),mediaRef=useRef(media);mediaRef.current=media;
 const [data,setData]=useState(null),[error,setError]=useState(''),[pending,setPending]=useState(''),[invite,setInvite]=useState(false),[notice,setNotice]=useState(''),[confirm,setConfirm]=useState(null);
 const inFlight=useRef(false),generation=useRef(0),didJoin=useRef(''),connectedIdentity=useRef(null);
 const t=(en,aa)=>ar?aa:en;
 const session=data?.session,host=session?.host_id===user?.id,ended=session?.status==='ended',joined=['connected','connecting','reconnecting'].includes(media.status);
 async function run(action,extra={}){
  if(inFlight.current)return false;inFlight.current=true;setPending(action);setError('');const epoch=generation.current;
  try{
   if(action==='join')return await mediaRef.current.connect(async()=>{const result=await collaboration(admissionAction(params.get('invitation'),data?.self),{sessionId,invitationId:params.get('invitation')||undefined});if(epoch===generation.current){setData(result);connectedIdentity.current=result.identity;}return result;});
   const result=await collaboration(action,{sessionId,...extra});
   if(epoch!==generation.current)return false;
   setData(result);if(['end','leave'].includes(action))await mediaRef.current.leave();
   if(action==='invite')setNotice(t('Invitation sent.','الدعوة اتبعتت.'));
   return true;
  }catch(e){if(epoch===generation.current)setError(collaborationMessage(e,ar));return false;}finally{inFlight.current=false;if(epoch===generation.current)setPending('');}
 }
 useEffect(()=>{
  if(!user?.id)return;const epochRef=generation;const epoch=++epochRef.current;let active=true,busy=false,dirty=false,retry;setData(null);setError('');
  const refresh=async()=>{if(!active||(document.visibilityState==='hidden'&&!['connected','reconnecting'].includes(mediaRef.current.status)))return;if(busy||inFlight.current){dirty=true;clearTimeout(retry);retry=setTimeout(refresh,250);return;}busy=true;try{const result=await collaboration('read',{sessionId});if(active){setData(result);setError('');if(result.session.status==='ended')void mediaRef.current.leave();}}catch(e){if(active){setError(collaborationMessage(e,ar));if(['collaboration_unavailable','collaboration_ended'].includes(e.message))void mediaRef.current.leave();}}finally{busy=false;if(active&&dirty){dirty=false;clearTimeout(retry);retry=setTimeout(refresh,150);}}};
  void refresh();const timer=setInterval(refresh,10000);document.addEventListener('visibilitychange',refresh);window.addEventListener('famo:collaboration-state',refresh);
  return()=>{active=false;if(epochRef.current===epoch)epochRef.current++;clearInterval(timer);clearTimeout(retry);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('famo:collaboration-state',refresh);void mediaRef.current.leave();};
 },[sessionId,user?.id,ar]);
 useEffect(()=>{const attempt=`${sessionId}:${params.get('attempt')||'entry'}:${params.get('invitation')||''}`;if(data?.session?.id===sessionId&&params.get('join')==='1'&&didJoin.current!==attempt&&!ended&&!inFlight.current){didJoin.current=attempt;if(!joined)void run('join');}},[data,sessionId,ended,params,pending,joined]); // eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(data?.self?.status==='joined'&&connectedIdentity.current&&connectedIdentity.current!==data.self.identity&&!ended&&!pending){void run('join');}},[data,ended,pending]); // eslint-disable-line react-hooks/exhaustive-deps
 const bySeat=new Map((data?.members||[]).map(p=>[p.seat,p])),byIdentity=new Map(media.people.map(p=>[p.identity,p]));
 const self=data?.self;
 return <main className="collab-shell" dir={ar?'rtl':'ltr'}><header className="collab-top"><Link to="/creator?studio=podcast">← {t('Podcast Studio','Podcast Studio')}</Link><span>FAMO / CREATOR COLLABORATION</span></header>
 <span className="collab-eyebrow">{session?.visibility||'PODCAST'}</span><h1>{session?.title||t('Your creative space','مساحتك الإبداعية')}</h1><p>{ended?t('The conversation has ended. Nothing was recorded or published.','الجلسة انتهت. مفيش حاجة اتسجلت أو اتنشرت.'):session?.status==='started'?t('Session started. Make room for a good conversation.','الجلسة بدأت. مساحة لحكاية حلوة.'):t('Settle in. Invite your guests, or start whenever you are ready.','خد راحتك. اعزم ضيوفك أو ابدأ وقت ما تحب.')}</p>
 {error&&<div role="alert" className="collab-error">{error}<button disabled={!!pending} onClick={()=>run('read')}>{t('Retry','حاول تاني')}</button></div>}
 {notice&&<p role="status">{notice}</p>}
 {!data&&!error&&<p role="status">{t('Opening Studio…','بنفتح الاستوديو…')}</p>}
 {data&&!ended&&<><div className="collab-seats">{[0,1,2,3,4].map(seat=>{const person=bySeat.get(seat),live=byIdentity.get(person?.identity);return <article className={`collab-seat ${seat===0?'collab-host':''} ${live?.speaking?'collab-speaking':''}`} key={seat}>
 {live?.camera?<Camera track={live.camera}/>:person?.avatar_url?<img src={person.avatar_url} alt=""/>:<div className="collab-empty-seat">{seat===0?'🎙':'＋'}</div>}
 <div className="collab-seat-copy"><small>{seat===0?t('HOST','المضيف'):`${t('GUEST','ضيف')} ${seat}`}</small><strong>{person?.name||t('A place for someone','مكان لضيفك')}</strong>{person&&<small>{live?t('Connected','متصل'):t('Seat reserved · not connected','المقعد محجوز · غير متصل')}{person.muted?t(' · Muted by host',' · المايك مقفول من المضيف'):''}</small>}
 {host&&seat>0&&person&&<div className="collab-actions"><button disabled={!!pending||person.muted} onClick={()=>run('mute',{target:person.user_id})}>{t('Mute','كتم')}</button><button disabled={!!pending} onClick={()=>setConfirm({action:'remove',target:person.user_id,name:person.name})}>{t('Remove','إخراج')}</button></div>}</div></article>;})}</div>
 <div className="collab-toolbar">{!joined?<button className="collab-primary" disabled={!!pending} onClick={()=>run('join')}>{t('Join Studio','انضم للاستوديو')}</button>:<><span role="status">{media.status}</span><button disabled={media.status!=='connected'||!!self?.muted} onClick={()=>media.device('mic',!media.mic)}>{media.mic?t('Mute microphone','اقفل المايك'):t('Enable microphone','شغّل المايك')}</button><button disabled={media.status!=='connected'} onClick={()=>media.device('camera',!media.camera)}>{media.camera?t('Camera off','اقفل الكاميرا'):t('Camera on','شغّل الكاميرا')}</button>{!media.audio&&<button onClick={()=>media.startAudio()}>{t('Enable sound','شغّل الصوت')}</button>}{!host&&<button disabled={!!pending} onClick={()=>run('leave')}>{t('Leave Studio','غادر الاستوديو')}</button>}</>}
 {host&&<><button onClick={()=>setInvite(x=>!x)}>{t('Invite guests','اعزم ضيوف')}</button>{session.status==='preparing'&&<button disabled={!!pending} className="collab-primary" onClick={()=>run('start')}>{t('Start Podcast','ابدأ Podcast')}</button>}<button disabled={!!pending} onClick={()=>setConfirm({action:'end'})}>{t('End session','إنهاء الجلسة')}</button></>}
 </div><p className="collab-footnote">{t('Your microphone and camera stay off until you enable them. Phase 1 is a conversation only: audio and video are not recorded or saved.','المايك والكاميرا مقفولين لحد ما تشغّلهم. Phase 1 للمحادثة فقط: الصوت والفيديو مش بيتسجلوا أو بيتحفظوا.')}</p>
 {media.error&&<p role="alert">{media.error.startsWith('collaboration_')?collaborationMessage(new Error(media.error),ar):t('Could not connect or access a device. Check browser permissions and try again.','مش قادرين نتصل أو نشغّل الجهاز. راجع أذونات المتصفح وجرب تاني.')}</p>}
 <StudioShare session={session} host={host} ar={ar} onInvite={()=>setInvite(true)}/>
 {host&&invite&&<CollaborationUserSearch ar={ar} disabled={!!pending} onSelect={person=>run('invite',{target:person.id})}/>}</>}
 {host&&<HostInvitations items={data?.invitations} ended={ended} onReinvite={target=>run('invite',{target})} ar={ar} pending={pending} onCancel={invitationId=>run('cancel',{invitationId})}/>}
 {ended&&host&&<section className="collab-entry"><h2>{t('What would you like to keep?','تحب تحتفظ بإيه؟')}</h2><p>{t('Save Draft keeps the session title and details only. Publishing and recording arrive in a later phase.','Save Draft بيحفظ اسم وبيانات الجلسة فقط. النشر والتسجيل في مرحلة لاحقة.')}</p><div className="collab-actions"><button disabled title={t('Publishing is not available yet','النشر لسه غير متاح')}>{t('Publish Podcast · Coming later','نشر Podcast · لاحقًا')}</button><button disabled={!!pending} onClick={()=>run('outcome',{outcome:'draft'})}>{t('Save Draft','حفظ Draft')}</button><button disabled={!!pending} onClick={()=>setConfirm({action:'outcome',outcome:'discarded'})}>{t('Discard','تجاهل')}</button></div>{session.outcome&&<p role="status">{session.outcome==='draft'?t('Session details saved as a draft.','بيانات الجلسة اتحفظت كـDraft.'):t('Session discarded.','تم تجاهل الجلسة.')}</p>}</section>}
 <Dialog open={!!confirm} onOpenChange={open=>{if(!open)setConfirm(null);}}><DialogContent><DialogHeader><DialogTitle>{t('Confirm Studio action','تأكيد الإجراء')}</DialogTitle><DialogDescription>{confirm?.action==='end'?t('End this session for everyone?','تنهي الجلسة لكل المشاركين؟'):confirm?.action==='remove'?`${t('Remove','إخراج')} ${confirm?.name}?`:t('Discard these session details?','تجاهل بيانات الجلسة؟')}</DialogDescription></DialogHeader><div className="collab-actions"><button onClick={()=>setConfirm(null)}>{t('Cancel','إلغاء')}</button><button disabled={!!pending} onClick={async()=>{if(await run(confirm.action,confirm))setConfirm(null);}}>{t('Confirm','تأكيد')}</button></div></DialogContent></Dialog>
 </main>;
}
