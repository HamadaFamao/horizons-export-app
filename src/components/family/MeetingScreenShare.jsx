import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Monitor, MonitorOff, Crown } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { emptyScreen, screenMessage, screenSupported } from '@/lib/familyMeetingScreen';

const NAME_TOKEN = '\u0000NAME\u0000';

function renderWithBoldName(template, name, wrapText = false) {
  const [before, ...rest] = template.split(NAME_TOKEN);
  if (!rest.length) return wrapText ? <span>{template}</span> : template;
  const after = rest.join(NAME_TOKEN);
  return <>
    {before ? (wrapText ? <span>{before.trim()}</span> : before) : null}
    <strong dir="auto">{name}</strong>
    {after ? (wrapText ? <span>{after.trim()}</span> : after) : null}
  </>;
}

export function MeetingSharedScreen({ state, userId, leader }) {
  const { t } = useTranslation();
  const active = state.data?.screen?.active;
  const local = state.screenMedia || emptyScreen;
  const track = local.grantId === active?.id ? local.track : state.media?.screens?.find(s => s.identity === active?.identity)?.track;
  const video = useRef(null);
  useEffect(() => { const element = video.current; if (!element || !track) return; track.attach(element); return () => track.detach(element); }, [track]);
  if (!active) return null;
  return <section className="meeting-screen" aria-label={t('s4.familyMeet.screen.sharedScreenAria')}>
    <header>
      <span><Monitor size={18}/>{renderWithBoldName(t('s4.familyMeet.screen.presenterHeader', { name: NAME_TOKEN }), active.name, true)}</span>
      {(leader || active.user_id === userId) && <button className="meeting-button" disabled={state.screenPending} onClick={() => state.screenAction('screen_stop', null, active.id)}><MonitorOff size={15}/>{t('s4.familyMeet.screen.stopSharing')}</button>}
    </header>
    <div className="meeting-screen__display">{track ? <video ref={video} autoPlay playsInline muted aria-label={t('s4.familyMeet.screen.personSharedScreenAria', { name: active.name })}/> : <p role="status">{state.media?.status === 'connected' ? t('s4.familyMeet.screen.connectingSharedScreen') : t('s4.familyMeet.screen.joinToWatch')}</p>}</div>
  </section>;
}

export function MeetingScreenStatus({ state, leader }) {
  const { t } = useTranslation();
  const local = state.screenMedia || emptyScreen;
  const view = state.data?.screen;
  const event = view?.event && Date.now() - Date.parse(view.event.at) < 30000 ? view.event.reason : null;
  const message = state.screenError || (['choosing', 'connecting'].includes(local.status) ? local.status : null) || (local.message !== 'sharing' ? local.message : null) || (!view?.active ? event : null) || (state.media?.status === 'connected' && !screenSupported() ? 'unsupported' : null);
  return <>
    {message && <p className="family-meeting__notice" role="status"><Monitor size={15}/>{screenMessage(message)}</p>}
    {leader && view?.invitation && <div className="meeting-screen__pending" role="status"><p>{renderWithBoldName(t('s4.familyMeet.screen.waitingForAccept', { name: NAME_TOKEN }), view.invitation.name)}</p><button className="meeting-button" disabled={state.screenPending} onClick={() => state.screenAction('screen_decline', null, view.invitation.id)}>{t('s4.familyMeet.screen.cancelInvitation')}</button></div>}
    {leader && !!view?.requests?.length && <div className="meeting-screen__requests" aria-label={t('s4.familyMeet.screen.requestsAria')}>{view.requests.map(item => <div key={item.id}><p>{renderWithBoldName(t('s4.familyMeet.screen.wouldLikeToShare', { name: NAME_TOKEN }), item.name)}</p><button className="meeting-button" disabled={state.screenPending} onClick={() => state.screenAction('screen_approve', null, item.id)}>{t('s4.familyMeet.screen.approve')}</button><button className="meeting-button" disabled={state.screenPending} onClick={() => state.screenAction('screen_decline', null, item.id)}>{t('s4.familyMeet.screen.decline')}</button></div>)}</div>}
  </>;
}

export function MeetingScreenControls({ state, userId, leader, participants }) {
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();
  const [choose, setChoose] = useState(false);
  const view = state.data?.screen;
  const local = state.screenMedia || emptyScreen;
  const connected = state.media?.status === 'connected';
  const invitation = view?.invitation?.user_id === userId ? view.invitation : null;
  const request = view?.requests?.find(item => item.user_id === userId);
  const ownGrant = local.grantId || (view?.active?.user_id === userId ? view.active.id : null);
  const busy = state.screenPending;
  const invite = async id => { if (await state.screenAction('screen_invite', id)) setChoose(false); };
  return <>
    <button className="meeting-button meeting-button--screen" disabled={busy || !connected || (!ownGrant && !request && !screenSupported()) || (!leader && !ownGrant && !!invitation)} onClick={() => ownGrant ? state.screenAction('screen_stop', null, ownGrant) : leader ? state.shareMyScreen() : state.screenAction(request ? 'screen_withdraw' : 'screen_request', null, request?.id)}>{ownGrant ? <MonitorOff size={18}/> : <Monitor size={18}/>}<span>{ownGrant ? t('s4.familyMeet.screen.stopSharing') : leader ? t('s4.familyMeet.screen.shareMyScreen') : request ? t('s4.familyMeet.screen.cancelSharingRequest') : t('s4.familyMeet.screen.requestScreenSharing')}</span></button>
    {leader && <button className="meeting-button" disabled={busy || !connected} onClick={() => setChoose(true)}><Monitor size={17}/>{t('s4.familyMeet.screen.inviteMemberToShare')}</button>}
    {request && !leader && <span role="status" className="meeting-screen__request-note">{t('s4.familyMeet.screen.waitingForApproval')}</span>}
    <Dialog open={choose && connected && leader} onOpenChange={setChoose}><DialogContent className="meeting-screen-dialog" dir={dir}><DialogHeader><DialogTitle>{t('s4.familyMeet.screen.chooseTitle')}</DialogTitle><DialogDescription>{t('s4.familyMeet.screen.chooseDesc')}</DialogDescription></DialogHeader><ul className="meeting-screen__choices">{participants.filter(p => p.connection === 'connected' && p.user_id !== userId).map(person => <li key={person.user_id}><img src={person.avatar_url || '/default-avatar.svg'} alt=""/><div><strong dir="auto">{person.name}{person.user_id === userId ? ` (${t('s4.familyMeet.screen.you')})` : ''}</strong>{person.role === 'leader' && <small><Crown size={12}/>{t('s4.familyMeet.screen.familyLeader')}</small>}</div><button className="meeting-button" disabled={busy || view?.active?.user_id === person.user_id} onClick={() => invite(person.user_id)}>{view?.active?.user_id === person.user_id ? t('s4.familyMeet.screen.presenting') : t('s4.familyMeet.screen.invite')}</button></li>)}</ul>{state.screenError && <p role="alert">{screenMessage(state.screenError)}</p>}</DialogContent></Dialog>
    <Dialog open={!!invitation && connected && !local.grantId} onOpenChange={open => { if (!open && !busy) void state.screenAction('screen_decline', null, invitation.id); }}><DialogContent className="meeting-screen-dialog" dir={dir}><DialogHeader><span className="meeting-screen__invitation-icon"><Monitor size={28}/></span><DialogTitle>{t('s4.familyMeet.screen.inviteTitle')}</DialogTitle><DialogDescription>{renderWithBoldName(t('s4.familyMeet.screen.invitedYouDesc', { name: NAME_TOKEN }), invitation?.inviter_name)}</DialogDescription></DialogHeader>{!screenSupported() && <p role="status">{screenMessage('unsupported')}</p>}<div className="meeting-screen__invitation-actions"><button className="meeting-button" disabled={busy} onClick={() => state.screenAction('screen_decline', null, invitation.id)}>{t('s4.familyMeet.screen.notNow')}</button><button className="meeting-button meeting-button--primary" disabled={busy || !screenSupported()} onClick={state.acceptScreen}><Monitor size={17}/>{t('s4.familyMeet.screen.shareScreen')}</button></div></DialogContent></Dialog>
  </>;
}
