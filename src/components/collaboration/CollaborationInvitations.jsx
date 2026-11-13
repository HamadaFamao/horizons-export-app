import React, {useRef, useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {collaboration, collaborationMessage} from '@/lib/collaboration';
import {invitationLabel, invitationTime} from '@/lib/collaborationInvitations';
import {broadcast, broadcastMessage} from '@/lib/broadcast';
import {studioJoinPath} from '@/lib/collaborationRecovery';
export default function CollaborationInvitations({items, refresh, onNavigate = () => {}, popup = false, onLater}) {
  const {t, i18n} = useTranslation();
  const navigate = useNavigate(), lock = useRef(false);
  const [pending, setPending] = useState(''), [error, setError] = useState('');
  async function respond(item, action) {
    if (lock.current) return;
    if (action === 'accept' && item.kind !== 'live') {
      onNavigate(); navigate(studioJoinPath(item.session_id, item.id)); return;
    }
    lock.current = true; setPending(item.id); setError('');
    try {
      if (item.kind === 'live') {
        await broadcast(action === 'accept' ? 'guest_accept' : 'guest_decline', {broadcastId: item.session_id, invitationId: item.id});
        if (action === 'accept') { onNavigate(); navigate('/live/' + item.session_id); }
      } else {
        await collaboration(action, {sessionId: item.session_id, invitationId: item.id});
      }
    } catch (e) { setError(item.kind === 'live' ? broadcastMessage(e) : collaborationMessage(e)); }
    finally { refresh(); lock.current = false; setPending(''); }
  }
  return <div className="collab-invitations" dir={i18n.dir()}>
    {error && <p role="alert" className="collab-error">{error}</p>}
    {items.map(item => {
      const liveState = item.live_state === 'live' ? t('s3.collab.invitations.liveStateLive') : item.live_state === 'reconnecting' ? t('s3.collab.invitations.liveStateReconnecting') : item.live_state === 'ended' ? t('s3.collab.invitations.liveStateOffline') : t('s3.collab.invitations.liveStatePreparing');
      return <article key={item.id} className="collab-invitation">
        <div className="collab-invitation-host"><img src={item.avatar_url || '/default-avatar.svg'} alt="" loading="lazy"/><div><strong>🎙 {item.kind === 'live' ? t('s3.collab.invitations.liveGuestInvitation') : t('s3.collab.invitations.podcastInvitation')}</strong><p>{t('s3.collab.invitations.invitedYou', {name: item.name || ''})}</p></div></div>
        {item.kind === 'live' && <p>{t('s3.collab.invitations.liveHostMeta', {name: item.name || '', state: liveState})}</p>}<h3>{item.title}</h3><time dateTime={item.created_at}>{invitationTime(item.created_at)}</time>
        <span className="collab-invitation-status">{invitationLabel(item.status)}</span>
        {item.status === 'pending' && <div className="collab-actions"><button className="collab-primary" disabled={!!pending} onClick={() => respond(item, 'accept')}>{pending === item.id ? t('s3.collab.invitations.oneMoment') : t('s3.collab.invitations.joinNow')}</button>
          {popup ? <button disabled={!!pending} onClick={() => onLater(item.id)}>{t('s3.collab.invitations.later')}</button> : <button disabled={!!pending} onClick={() => respond(item, 'decline')}>{t('s3.collab.invitations.decline')}</button>}
        </div>}
        {item.status === 'accepted' && !popup && <button onClick={() => {onNavigate(); navigate(item.kind === 'live' ? '/live/' + item.session_id : studioJoinPath(item.session_id));}}>{item.kind === 'live' ? t('s3.collab.invitations.openLive') : t('s3.collab.invitations.openStudio')}</button>}
      </article>;
    })}
  </div>;
}
