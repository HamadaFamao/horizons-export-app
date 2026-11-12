import React,{useEffect,useRef,useState} from 'react';
import { Monitor, MonitorOff, Crown } from 'lucide-react';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import { emptyScreen,screenMessage,screenSupported } from '@/lib/familyMeetingScreen';

export function MeetingSharedScreen({state,userId,leader,ar=false}) {
  const active=state.data?.screen?.active;
  const local=state.screenMedia || emptyScreen;
  const track=local.grantId===active?.id ? local.track : state.media?.screens?.find(s=>s.identity===active?.identity)?.track;
  const video=useRef(null);
  useEffect(()=>{const element=video.current;if(!element||!track)return;track.attach(element);return()=>track.detach(element);},[track]);
  if(!active)return null;
  const t=(en,arabic)=>ar?arabic:en;
  return <section className="meeting-screen" aria-label={t('Shared screen','الشاشة المشتركة')}>
    <header><span><Monitor size={18}/><strong dir="auto">{active.name}</strong><span>{t('is presenting','بيشارك الشاشة')}</span></span>{(leader||active.user_id===userId)&&<button className="meeting-button" disabled={state.screenPending} onClick={()=>state.screenAction('screen_stop',null,active.id)}><MonitorOff size={15}/>{t('Stop sharing','إيقاف المشاركة')}</button>}</header>
    <div className="meeting-screen__display">{track?<video ref={video} autoPlay playsInline muted aria-label={`${active.name} — ${t('shared screen','الشاشة المشتركة')}`}/>:<p role="status">{state.media?.status==='connected'?t('Connecting the shared screen…','جاري توصيل الشاشة المشتركة…'):t('Join the meeting to watch the shared screen.','انضم للقاء علشان تشوف الشاشة المشتركة.')}</p>}</div>
  </section>;
}

export function MeetingScreenStatus({state,leader,ar=false}) {
  const local=state.screenMedia||emptyScreen,view=state.data?.screen;
  const t=(en,arabic)=>ar?arabic:en;
  const event=view?.event && Date.now()-Date.parse(view.event.at)<30000 ? view.event.reason:null;
  const message=state.screenError || (['choosing','connecting'].includes(local.status)?local.status:null) || (local.message!=='sharing'?local.message:null) || (!view?.active?event:null) || (state.media?.status==='connected'&&!screenSupported()?'unsupported':null);
  return <>{message&&<p className="family-meeting__notice" role="status"><Monitor size={15}/>{screenMessage(message,ar)}</p>}{leader&&view?.invitation&&<div className="meeting-screen__pending" role="status"><p>{t('Waiting for','في انتظار')} <strong dir="auto">{view.invitation.name}</strong> {t('to accept the screen-sharing invitation.','لقبول دعوة مشاركة الشاشة.')}</p><button className="meeting-button" disabled={state.screenPending} onClick={()=>state.screenAction('screen_decline',null,view.invitation.id)}>{t('Cancel invitation','إلغاء الدعوة')}</button></div>}{leader&&!!view?.requests?.length&&<div className="meeting-screen__requests" aria-label={t('Screen sharing requests','طلبات مشاركة الشاشة')}>{view.requests.map(item=><div key={item.id}><p><strong dir="auto">{item.name}</strong> {t('would like to share their screen.','عايز يشارك شاشته.')}</p><button className="meeting-button" disabled={state.screenPending} onClick={()=>state.screenAction('screen_approve',null,item.id)}>{t('Approve','موافقة')}</button><button className="meeting-button" disabled={state.screenPending} onClick={()=>state.screenAction('screen_decline',null,item.id)}>{t('Decline','رفض')}</button></div>)}</div>}</>;
}

export function MeetingScreenControls({state,userId,leader,participants,ar=false}) {
  const [choose,setChoose]=useState(false);
  const view=state.data?.screen,local=state.screenMedia||emptyScreen;
  const connected=state.media?.status==='connected';
  const t=(en,arabic)=>ar?arabic:en;
  const invitation=view?.invitation?.user_id===userId?view.invitation:null;
  const request=view?.requests?.find(item=>item.user_id===userId);
  const ownGrant=local.grantId || (view?.active?.user_id===userId?view.active.id:null);
  const busy=state.screenPending;
  const invite=async id=>{if(await state.screenAction('screen_invite',id))setChoose(false);};
  return <>
    <button className="meeting-button meeting-button--screen" disabled={busy||!connected||(!ownGrant&&!request&&!screenSupported())||(!leader&&!ownGrant&&!!invitation)} onClick={()=>ownGrant?state.screenAction('screen_stop',null,ownGrant):leader?state.shareMyScreen():state.screenAction(request?'screen_withdraw':'screen_request',null,request?.id)}>{ownGrant?<MonitorOff size={18}/>:<Monitor size={18}/>}<span>{ownGrant?t('Stop sharing','إيقاف المشاركة'):leader?t('Share My Screen','مشاركة شاشتي'):request?t('Cancel sharing request','إلغاء طلب المشاركة'):t('Request Screen Sharing','طلب مشاركة الشاشة')}</span></button>
    {leader&&<button className="meeting-button" disabled={busy||!connected} onClick={()=>setChoose(true)}><Monitor size={17}/>{t('Invite Member to Share','دعوة عضو للمشاركة')}</button>}
    {request&&!leader&&<span role="status" className="meeting-screen__request-note">{t('Waiting for approval','في انتظار الموافقة')}</span>}
    <Dialog open={choose&&connected&&leader} onOpenChange={setChoose}><DialogContent className="meeting-screen-dialog" dir={ar?'rtl':'ltr'}><DialogHeader><DialogTitle>{t('Who would you like to present?','تحب مين يشارك شاشته؟')}</DialogTitle><DialogDescription>{t('Invite one participant to share a screen. They choose whether to accept. The current screen stays until someone else accepts.','ادعُ مشارك لمشاركة شاشته، وهو يختار القبول. الشاشة الحالية هتفضل لحد ما مشارك تاني يقبل.')}</DialogDescription></DialogHeader><ul className="meeting-screen__choices">{participants.filter(p=>p.connection==='connected' && p.user_id!==userId).map(person=><li key={person.user_id}><img src={person.avatar_url||'/default-avatar.svg'} alt=""/><div><strong dir="auto">{person.name}{person.user_id===userId?t(' (you)',' (إنت)'):''}</strong>{person.role==='leader'&&<small><Crown size={12}/>{t('Family Leader','قائد العيلة')}</small>}</div><button className="meeting-button" disabled={busy||view?.active?.user_id===person.user_id} onClick={()=>invite(person.user_id)}>{view?.active?.user_id===person.user_id?t('Presenting','بيقدّم'):t('Invite','دعوة')}</button></li>)}</ul>{state.screenError&&<p role="alert">{screenMessage(state.screenError,ar)}</p>}</DialogContent></Dialog>
    <Dialog open={!!invitation&&connected&&!local.grantId} onOpenChange={open=>{if(!open&&!busy)void state.screenAction('screen_decline',null,invitation.id);}}><DialogContent className="meeting-screen-dialog" dir={ar?'rtl':'ltr'}><DialogHeader><span className="meeting-screen__invitation-icon"><Monitor size={28}/></span><DialogTitle>{t('Your ideas, on screen.','أفكارك، على الشاشة.')}</DialogTitle><DialogDescription><strong dir="auto">{invitation?.inviter_name}</strong> {t('invited you to share your screen. Choose a window, tab, or screen — you stay in control.','دعاك لمشاركة شاشتك. اختار نافذة أو تبويب أو شاشة — التحكم في إيدك.')}</DialogDescription></DialogHeader>{!screenSupported()&&<p role="status">{screenMessage('unsupported',ar)}</p>}<div className="meeting-screen__invitation-actions"><button className="meeting-button" disabled={busy} onClick={()=>state.screenAction('screen_decline',null,invitation.id)}>{t('Not Now','مش دلوقتي')}</button><button className="meeting-button meeting-button--primary" disabled={busy||!screenSupported()} onClick={state.acceptScreen}><Monitor size={17}/>{t('Share Screen','شارك الشاشة')}</button></div></DialogContent></Dialog>
  </>;
}
