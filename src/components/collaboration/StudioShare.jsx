import React, {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import CollaborationUserSearch from './CollaborationUserSearch';
import {Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription} from '@/components/ui/dialog';
export default function StudioShare({session, host, ar, onInvite}) {
  const [open, setOpen] = useState(false), [notice, setNotice] = useState(''), [inside, setInside] = useState(false);
  const navigate = useNavigate();
  const t = (en, aa) => ar ? aa : en;
  const url = `${window.location.origin}/creator/session/${session.id}`;
  async function copy() {
    try { await navigator.clipboard.writeText(url); setNotice(t('Link copied.', 'الرابط اتنسخ.')); }
    catch { setNotice(t('Could not copy. Check clipboard permission and retry.', 'مش قادرين ننسخ. راجع إذن النسخ وحاول تاني.')); }
  }
  async function external() {
    if (!navigator.share) { await copy(); return; }
    try { await navigator.share({title: session.title, text: t('Join me in Famo Podcast Studio', 'انضم ليا في Famo Podcast Studio'), url}); }
    catch (error) { if (error.name !== 'AbortError') setNotice(t('Sharing did not finish. Try Copy Link.', 'المشاركة مكملتش. جرّب نسخ الرابط.')); }
  }
  return <><button onClick={() => {setNotice(''); setInside(false); setOpen(true);}}>{t('Share', 'مشاركة')}</button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>{t('Share Studio', 'شارك الاستوديو')}</DialogTitle><DialogDescription>{session.visibility === 'private' ? t('Private sessions still require a host invitation.', 'الجلسة الخاصة لسه محتاجة دعوة من المضيف.') : t('Invite someone into the conversation.', 'اعزم حد يشاركك الحكاية.')}</DialogDescription></DialogHeader>
      <div className="collab-share-options"><button onClick={copy}>{t('Copy Link', 'نسخ الرابط')}</button><button onClick={() => {if(host){setOpen(false); onInvite();}else setInside(true);}}>{t('Share inside Famo', 'شارك داخل Famo')}</button><button onClick={external}>{t('Share externally', 'مشاركة خارج Famo')}</button></div>
      {inside && <><p>{t('Choose a person, then review and send the link in your chat. This leaves the Studio. Private access still needs a host invitation.', 'اختار شخص، وبعدها راجع وابعت الرابط من الشات. ده هيخرجك من الاستوديو. الجلسة الخاصة لسه محتاجة دعوة من المضيف.')}</p><CollaborationUserSearch ar={ar} selectOnly onSelect={person => navigate(`/messages/${person.id}`, {state: {studioShare: {id: session.id, title: session.title}}})}/></>}
      {notice && <p role="status">{notice}</p>}
    </DialogContent></Dialog></>;
}
