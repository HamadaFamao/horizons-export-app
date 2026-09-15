import React, {useRef, useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {collaboration, collaborationMessage} from '@/lib/collaboration';
import {invitationLabel, invitationTime} from '@/lib/collaborationInvitations';
import {studioJoinPath} from '@/lib/collaborationRecovery';
export default function CollaborationInvitations({items, refresh, onNavigate = () => {}, ar = false, popup = false, onLater}) {
  const navigate = useNavigate(), lock = useRef(false);
  const [pending, setPending] = useState(''), [error, setError] = useState('');
  async function respond(item, action) {
    if (lock.current) return;
    if (action === 'accept') {
      onNavigate(); navigate(studioJoinPath(item.session_id, item.id)); return;
    }
    lock.current = true; setPending(item.id); setError('');
    try {
      await collaboration(action, {sessionId: item.session_id, invitationId: item.id});
    } catch (e) { setError(collaborationMessage(e, ar)); }
    finally { refresh(); lock.current = false; setPending(''); }
  }
  return <div className="collab-invitations" dir={ar ? 'rtl' : 'ltr'}>
    {error && <p role="alert" className="collab-error">{error}</p>}
    {items.map(item => <article key={item.id} className="collab-invitation">
      <div className="collab-invitation-host"><img src={item.avatar_url || '/default-avatar.svg'} alt="" loading="lazy"/><div><strong>🎙 {ar ? 'دعوة Podcast' : 'Podcast Invitation'}</strong><p>{item.name} {ar ? 'بيدعوك للجلسة' : 'invited you'}</p></div></div>
      <h3>{item.title}</h3><time dateTime={item.created_at}>{invitationTime(item.created_at, ar)}</time>
      <span className="collab-invitation-status">{invitationLabel(item.status, ar)}</span>
      {item.status === 'pending' && <div className="collab-actions"><button className="collab-primary" disabled={!!pending} onClick={() => respond(item, 'accept')}>{pending === item.id ? (ar ? 'لحظة…' : 'One moment…') : (ar ? 'انضم دلوقتي' : 'Join Now')}</button>
        {popup ? <button disabled={!!pending} onClick={() => onLater(item.id)}>{ar ? 'لاحقًا' : 'Later'}</button> : <button disabled={!!pending} onClick={() => respond(item, 'decline')}>{ar ? 'رفض' : 'Decline'}</button>}
      </div>}
      {item.status === 'accepted' && !popup && <button onClick={() => {onNavigate(); navigate(studioJoinPath(item.session_id));}}>{ar ? 'افتح الاستوديو' : 'Open Studio'}</button>}
    </article>)}
  </div>;
}
