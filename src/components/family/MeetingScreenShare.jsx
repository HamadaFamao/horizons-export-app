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
  const message=state.screenError || (['choosing','connecting'].includes(local.status)?local.status:null) || (local.message!=='sharing'?local.message:null) || (!view?.active?event:null);
  return <>{message&&<p className="family-meeting__notice" role="status"><Monitor size={15}/>{screenMessage(message,ar)}</p>}{leader&&view?.invitation&&<div className="meeting-screen__pending" role="status"><p>{t('Waiting for','في انتظار')} <strong dir="auto">{view.invitation.name}</strong> {t('to accept the screen-sharing invitation.','لقبول دعوة مشاركة الشاشة.')}</p><button className="meeting-button" disabled={state.screenPending} onClick={()=>state.screenAction('screen_decline',null,view.invitation.id)}>{t('Cancel invitation','إلغاء الدعوة')}</button></div>}</>;
}

export function MeetingScreenControls({state,userId,leader,participants,ar=false}) {
  const [choose,setChoose]=useState(false);
  const view=state.data?.screen,local=state.screenMedia||emptyScreen;
  const connected=state.media?.status==='connected';
  const t=(en,arabic)=>ar?arabic:en;
  const invitation=view?.invitation?.user_id===userId?view.invitation:null;
  const ownGrant=local.grantId || (view?.active?.user_id===userId?view.active.id:null);
  const busy=state.screenPending;
  const canInvite=leader&&(!local.grantId||local.status==='sharing');
  const invite=async id=>{if(await state.screenAction('screen_invite',id))setChoose(false);};
  return <>
    <button className="meeting-button meeting-button--screen" disabled={busy||!connected||(!leader&&!ownGrant)} title={!leader&&!ownGrant?t('The Family Leader can invite you to share.','قائد العيلة يقدر يدعوك للمشاركة.'):undefined} onClick={()=>canInvite?setChoose(true):ownGrant?state.screenAction('screen_stop',null,ownGrant):undefined}>{!canInvite&&ownGrant?<MonitorOff size={18}/>:<Monitor size={18}/>}<span>{canInvite?t('Invite to share','دعوة لمشاركة الشاشة'):ownGrant?t('Stop sharing','إيقاف المشاركة'):t('Screen Share','مشاركة الشاشة')}</span></button>
    <Dialog open={choose&&connected&&leader} onOpenChange={setChoose}><DialogContent className="meeting-screen-dialog" dir={ar?'rtl':'ltr'}><DialogHeader><DialogTitle>{t('Who would you like to present?','تحب مين يشارك شاشته؟')}</DialogTitle><DialogDescription>{t('Invite one participant to share a screen. They choose whether to accept. The current screen stays until someone else accepts.','ادعُ مشارك لمشاركة شاشته، وهو يختار القبول. الشاشة الحالية هتفضل لحد ما مشارك تاني يقبل.')}</DialogDescription></DialogHeader><ul className="meeting-screen__choices">{participants.filter(p=>p.connection==='connected').map(person=><li key={person.user_id}><img src={person.avatar_url||'/default-avatar.svg'} alt=""/><div><strong dir="auto">{person.name}{person.user_id===userId?t(' (you)',' (إنت)'):''}</strong>{person.role==='leader'&&<small><Crown size={12}/>{t('Family Leader','قائد العيلة')}</small>}</div><button className="meeting-button" disabled={busy||view?.active?.user_id===person.user_id} onClick={()=>invite(person.user_id)}>{view?.active?.user_id===person.user_id?t('Presenting','بيقدّم'):t('Invite','دعوة')}</button></li>)}</ul>{state.screenError&&<p role="alert">{screenMessage(state.screenError,ar)}</p>}</DialogContent></Dialog>
    <Dialog open={!!invitation&&connected&&!local.grantId} onOpenChange={open=>{if(!open&&!busy)void state.screenAction('screen_decline',null,invitation.id);}}><DialogContent className="meeting-screen-dialog" dir={ar?'rtl':'ltr'}><DialogHeader><span className="meeting-screen__invitation-icon"><Monitor size={28}/></span><DialogTitle>{t('Your ideas, on screen.','أفكارك، على الشاشة.')}</DialogTitle><DialogDescription><strong dir="auto">{invitation?.inviter_name}</strong> {t('invited you to share your screen. Choose a window, tab, or screen — you stay in control.','دعاك لمشاركة شاشتك. اختار نافذة أو تبويب أو شاشة — التحكم في إيدك.')}</DialogDescription></DialogHeader>{!screenSupported()&&<p role="status">{screenMessage('unsupported',ar)}</p>}<div className="meeting-screen__invitation-actions"><button className="meeting-button" disabled={busy} onClick={()=>state.screenAction('screen_decline',null,invitation.id)}>{t('Not Now','مش دلوقتي')}</button><button className="meeting-button meeting-button--primary" disabled={busy||!screenSupported()} onClick={state.acceptScreen}><Monitor size={17}/>{t('Share Screen','شارك الشاشة')}</button></div></DialogContent></Dialog>
  </>;
}
