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
  const {i18n} = useTranslation(), ar = i18n.language.startsWith('ar');
  const key = `famo:podcast-later:${userId}`;
  const [later, setLater] = useState(() => {try { const saved = JSON.parse(sessionStorage.getItem(key) || '[]'); return Array.isArray(saved) ? saved : []; } catch { return []; }});
  const dismiss = id => setLater(previous => {const next = [...previous, id].slice(-100); try {sessionStorage.setItem(key, JSON.stringify(next));} catch { /* In-memory dismissal remains available. */ } return next;});
  const item = delivery.items.find(invitation => !later.includes(invitation.id) && pathname !== (invitation.kind==='live'?`/live/${invitation.session_id}`:`/creator/session/${invitation.session_id}`));
  if (!item || pathname === '/invitations') return null;
  return <aside className="collab-invitation-popup" aria-label={ar ? 'دعوة جديدة' : 'New invitation'}>
    <div role="status" className="sr-only">{ar ? 'وصلتك دعوة من' : 'Invitation from'} {item.name}</div>
    <CollaborationInvitations items={[item]} refresh={delivery.refresh} ar={ar} popup onLater={dismiss} onNavigate={() => dismiss(item.id)}/>
    <Link to="/invitations">{ar ? 'كل الدعوات' : 'All invitations'}</Link>
  </aside>;
}
export default function InvitationCenter() {
  const delivery = useCollaborationInvitations(), {i18n} = useTranslation(), ar = i18n.language.startsWith('ar');
  return <main className="collab-shell" dir={ar ? 'rtl' : 'ltr'}>
    <Link to="/">← Famo</Link><h1>{ar ? 'مركز الدعوات' : 'Invitation Center'}</h1>
    <p>{ar ? 'دعواتك محفوظة هنا، حتى لو التطبيق كان مقفول.' : 'Your invitations stay here, even when Famo was closed.'}</p>
    {delivery.loading && <p role="status">{ar ? 'بنحمّل الدعوات…' : 'Loading invitations…'}</p>}
    {delivery.error && <p role="alert">{ar ? 'مش قادرين نحدّث الدعوات.' : 'Could not refresh invitations.'} <button onClick={delivery.refresh}>{ar ? 'حاول تاني' : 'Retry'}</button></p>}
    {!delivery.loading && !delivery.error && !delivery.history.length && <p>{ar ? 'أول دعوة ليك هتظهر هنا. حكاية حلوة ممكن تبدأ في أي وقت.' : 'Your next good conversation starts with an invitation. It will appear here.'}</p>}
    <CollaborationInvitations items={delivery.history} refresh={delivery.refresh} ar={ar}/>
  </main>;
}
