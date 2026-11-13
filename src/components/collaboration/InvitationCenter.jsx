import React, {useState} from 'react';
import {Link, useLocation} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {useAuth} from '@/contexts/AuthContext';
import useCollaborationInvitations from '@/hooks/useCollaborationInvitations';
import CollaborationInvitations from './CollaborationInvitations';
import './collaboration.css';

export function InvitationPopup() {
  const {user} = useAuth();
  return user ? <UserPopup key={user.id} userId={user.id}/> : null;
}
function UserPopup({userId}) {
  const delivery = useCollaborationInvitations(), {pathname} = useLocation();
  const {t, i18n} = useTranslation();
  const key = `famo:podcast-later:${userId}`;
  const [later, setLater] = useState(() => {try { const saved = JSON.parse(sessionStorage.getItem(key) || '[]'); return Array.isArray(saved) ? saved : []; } catch { return []; }});
  const dismiss = id => setLater(previous => {const next = [...previous, id].slice(-100); try {sessionStorage.setItem(key, JSON.stringify(next));} catch { /* In-memory dismissal remains available. */ } return next;});
  const item = delivery.items.find(invitation => !later.includes(invitation.id) && pathname !== (invitation.kind === 'live' ? `/live/${invitation.session_id}` : `/creator/session/${invitation.session_id}`));
  if (!item || pathname === '/invitations') return null;
  return <aside className="collab-invitation-popup" dir={i18n.dir()} aria-label={t('s3.collab.invitationCenter.newInvitationAria')}>
    <div role="status" className="sr-only">{t('s3.collab.invitationCenter.invitationFromSr', {name: item.name || ''})}</div>
    <CollaborationInvitations items={[item]} refresh={delivery.refresh} popup onLater={dismiss} onNavigate={() => dismiss(item.id)}/>
    <Link to="/invitations">{t('s3.collab.invitationCenter.allInvitations')}</Link>
  </aside>;
}
export default function InvitationCenter() {
  const delivery = useCollaborationInvitations(), {t, i18n} = useTranslation();
  return <main className="collab-shell" dir={i18n.dir()}>
    <Link to="/">{t('s3.collab.invitationCenter.backToFamo')}</Link><h1>{t('s3.collab.invitationCenter.title')}</h1>
    <p>{t('s3.collab.invitationCenter.subtitle')}</p>
    {delivery.loading && <p role="status">{t('s3.collab.invitationCenter.loading')}</p>}
    {delivery.error && <p role="alert">{t('s3.collab.invitationCenter.refreshError')} <button onClick={delivery.refresh}>{t('s3.collab.invitationCenter.retry')}</button></p>}
    {!delivery.loading && !delivery.error && !delivery.history.length && <p>{t('s3.collab.invitationCenter.empty')}</p>}
    <CollaborationInvitations items={delivery.history} refresh={delivery.refresh}/>
  </main>;
}
