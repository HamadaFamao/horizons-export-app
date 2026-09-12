import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import { ArrowLeft, Users, MicOff, VideoOff, LogIn, LogOut, Circle, Coffee, Crown } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import useFamilyMeeting from '@/hooks/useFamilyMeeting';
import { FAMILY_STUDIO_PATH } from '@/lib/familyStudio';
import { canManageMeeting, meetingError } from '@/lib/familyMeeting';
import FamilyHeadquarters from './FamilyHeadquarters';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import './family-meeting.css';

export default function FamilyMeetingRoom({ family }) {
  const { user } = useAuth();
  const state = useFamilyMeeting(family?.id, user?.id);
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  if (!family) return <FamilyHeadquarters family={null} />;
  return <FamilyMeetingView family={family} userId={user?.id} state={state} ar={i18n.language?.startsWith('ar')} onBack={() => navigate(FAMILY_STUDIO_PATH)} />;
}

export function FamilyMeetingView({ family, userId, state, ar = false, onBack }) {
  const { data, loading, pending, error, run, refresh } = state;
  const [showParticipants, setShowParticipants] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const heading = useRef(null);
  useEffect(() => { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); }, []);
  const t = (en, arabic) => ar ? arabic : en;
  const meeting = data?.meeting;
  useEffect(() => { setConfirmation(null); }, [meeting?.id]);
  const joined = data?.self?.joined === true;
  const leader = canManageMeeting(data);
  const participants = data?.participants || [];
  const disabled = loading || !!pending || !!error;
  const leaveAndBack = async () => { if (!joined || await run('leave')) onBack(); };
  const confirm = async () => {
    if (await run(confirmation.action, confirmation.userId)) setConfirmation(null);
  };
  return <main className="family-meeting" dir={ar ? 'rtl' : 'ltr'}>
    <Helmet><title>{t('Meeting Room', 'غرفة اللقاء')} · Famo</title><meta name="robots" content="noindex" /></Helmet>
    <div className="family-meeting__shell">
      <header className="family-meeting__navigation">
        {joined ? <button onClick={leaveAndBack} disabled={disabled}><ArrowLeft size={16} />{t('Leave & return to Studio', 'غادر وارجع للاستوديو')}</button> : <Link to={FAMILY_STUDIO_PATH}><ArrowLeft size={16} />{t('Back to Studio', 'الرجوع للاستوديو')}</Link>}
        <span><img src="/branding/logo-primary.png" alt="Famo" /> FAMILY STUDIO</span>
      </header>
      <section className="family-meeting__room" aria-labelledby="meeting-title">
        <header className="family-meeting__heading">
          <div><p className="family-meeting__eyebrow" dir="auto">{data?.family_name || family.name || t('Your Family', 'عيلتك')}</p><h1 id="meeting-title" ref={heading} tabIndex={-1}>{t(meeting?.title || 'Family Meeting', 'لقاء العيلة')}</h1><p>{t('A little time to build together.', 'وقت يجمعكم وتبنوا فيه سوا.')}</p></div>
          <div className="family-meeting__status"><span><Circle size={8} fill="currentColor" />{meeting ? t('Meeting active', 'اللقاء شغّال') : t('Waiting', 'في الانتظار')}</span><span aria-live="polite"><Users size={16} />{participants.length} {t(participants.length === 1 ? 'participant' : 'participants', 'مشاركين')}</span>{meeting && leader && <button className="meeting-button meeting-button--end" disabled={disabled} onClick={() => setConfirmation({ action: 'end' })}>{t('End meeting', 'إنهاء اللقاء')}</button>}</div>
        </header>
        <p className="family-meeting__notice"><MicOff size={15} />{t('Your meeting space is open. Voice and camera are not connected yet.', 'المكان جاهز يجمعكم. الصوت والكاميرا لسه مش متصلين.')}</p>
        {error && <div className="family-meeting__error" role="alert"><p>{meetingError(error, ar)}</p><button className="meeting-button" onClick={refresh} disabled={!!pending}>{t('Retry', 'حاول تاني')}</button></div>}
        <div className={`family-meeting__body${showParticipants ? ' family-meeting__body--with-list' : ''}`}>
          <div className="family-meeting__stage" aria-busy={loading || !!pending}>
            {loading ? <p role="status">{t('Opening your meeting room…', 'بنفتح غرفة اللقاء…')}</p> : !data ? <div className="family-meeting__empty"><Coffee size={38} /><h2>{t('Let’s reconnect.', 'خلّينا نتصل من جديد.')}</h2><p>{t('Your meeting will appear when the connection is restored.', 'اللقاء هيظهر لما الاتصال يرجع.')}</p></div> : !meeting ? <div className="family-meeting__empty">
              <span className="family-meeting__table"><Coffee size={38} strokeWidth={1.3} /></span><p className="family-meeting__eyebrow">{t('ROOM FOR YOUR NEXT IDEA', 'مساحة لفكرتكم الجاية')}</p><h2>{t('No meeting is currently active.', 'مفيش لقاء شغّال دلوقتي.')}</h2><p>{leader ? t('Bring your Family together when you’re ready.', 'اجمع عيلتك هنا لما تكون جاهز.') : t('Waiting for the Family Leader.', 'في انتظار قائد العيلة.')}</p>
              {leader && <button className="meeting-button meeting-button--primary" disabled={disabled} onClick={() => run('start')}><LogIn size={17} />{pending === 'start' ? t('Starting…', 'بنبدأ…') : t('Start Meeting', 'ابدأ اللقاء')}</button>}
            </div> : <>
              <div className="family-meeting__presence" role="status">{data.self?.removed ? t('The Family Leader removed you from this meeting.', 'قائد العيلة أخرجك من اللقاء ده.') : joined ? t('You’re in the meeting. Make yourself at home.', 'إنت موجود في اللقاء. خُد راحتك.') : t('Your Family is here. Join when you’re ready.', 'عيلتك هنا. انضم لما تكون جاهز.')}</div>
              {participants.length ? <div className="family-meeting__cards" aria-label={t('Meeting participants', 'المشاركون في اللقاء')}>{participants.map(person => <article className="meeting-person" key={person.user_id}>
                <div className="meeting-person__avatar"><img src={person.avatar_url || '/default-avatar.svg'} alt="" onError={e => { e.currentTarget.onerror = null; e.currentTarget.src = '/default-avatar.svg'; }} /><span className="meeting-person__speaking" aria-label={t('Speaking indicator · not connected', 'مؤشر الكلام · غير متصل')} title={t('Voice is not connected yet', 'الصوت لسه مش متصل')}><i /><i /><i /></span></div>
                <h2 dir="auto">{person.name || t('Family member', 'عضو في العيلة')}{person.user_id === userId && <small>{t(' (you)', ' (إنت)')}</small>}</h2>
                {person.role === 'leader' ? <span className="meeting-person__role"><Crown size={13} />{t('Family Leader', 'قائد العيلة')}</span> : person.role === 'moderator' ? <span className="meeting-person__role">{t('Family Moderator', 'مشرف العيلة')}</span> : <span className="meeting-person__role">{t('Family Member', 'عضو العيلة')}</span>}
                <p className="meeting-person__microphone"><MicOff size={14} />{person.muted_by_leader ? t('Muted by leader', 'القائد كتم الميكروفون') : t('Audio not connected', 'الصوت غير متصل')}</p>
                {leader && person.user_id !== userId && <div className="meeting-person__actions"><button disabled={disabled || person.muted_by_leader} onClick={() => run('mute', person.user_id)} aria-label={`${t('Mute', 'كتم')} ${person.name}`}>{t('Mute', 'كتم')}</button><button disabled={disabled} onClick={() => setConfirmation({ action: 'remove', userId: person.user_id, name: person.name })} aria-label={`${t('Remove', 'إخراج')} ${person.name}`}>{t('Remove', 'إخراج')}</button></div>}
              </article>)}</div> : <div className="family-meeting__empty"><Users size={36} /><h2>{t('A place is waiting for you.', 'مكانك مستنيك.')}</h2><p>{t('Be the first to join this meeting.', 'كن أول واحد ينضم للقاء.')}</p></div>}
            </>}
          </div>
          {showParticipants && <aside className="family-meeting__participants" id="meeting-participant-list" aria-label={t('Participants list', 'قائمة المشاركين')}><h2>{t('Participants', 'المشاركون')} <span>{participants.length}</span></h2>{participants.length ? <ul>{participants.map(person => <li key={person.user_id}><img src={person.avatar_url || '/default-avatar.svg'} alt="" /><span dir="auto">{person.name || t('Family member', 'عضو العيلة')}</span><MicOff size={14} /></li>)}</ul> : <p>{t('Everyone has a place here.', 'هنا فيه مكان لكل واحد.')}</p>}</aside>}
        </div>
      </section>
      <footer className="family-meeting__toolbar" aria-label={t('Meeting controls', 'أدوات اللقاء')}>
        <button className={`meeting-button ${joined ? 'meeting-button--end' : 'meeting-button--primary'}`} disabled={disabled || !meeting || (!joined && data?.self?.removed)} onClick={() => run(joined ? 'leave' : 'join')}>{joined ? <LogOut size={18} /> : <LogIn size={18} />}{joined ? t('Leave meeting', 'مغادرة اللقاء') : t('Join meeting', 'انضم للقاء')}</button>
        <div className="family-meeting__media-controls"><button disabled title={t('Microphone is available in the next phase', 'الميكروفون هيتاح في المرحلة الجاية')}><MicOff size={20} /><span>{t('Microphone', 'الميكروفون')}</span><small>{t('Not connected', 'غير متصل')}</small></button><button disabled title={t('Camera is available in the next phase', 'الكاميرا هتتاح في المرحلة الجاية')}><VideoOff size={20} /><span>{t('Camera', 'الكاميرا')}</span><small>{t('Not connected', 'غير متصلة')}</small></button></div>
        <button className="meeting-button meeting-button--participants" aria-expanded={showParticipants} aria-controls="meeting-participant-list" onClick={() => setShowParticipants(value => !value)}><Users size={19} /><span>{t('Participants', 'المشاركون')}</span><b>{participants.length}</b></button>
      </footer>
    </div>
    <Dialog open={!!confirmation} onOpenChange={open => { if (!open && !pending) setConfirmation(null); }}><DialogContent><DialogHeader><DialogTitle>{confirmation?.action === 'end' ? t('End meeting for everyone?', 'إنهاء اللقاء للجميع؟') : t('Remove this participant?', 'إخراج المشارك ده؟')}</DialogTitle><DialogDescription>{confirmation?.action === 'end' ? t('Everyone will return to the waiting room.', 'الكل هيرجع لحالة الانتظار.') : t(`${confirmation?.name || 'This member'} will be unable to rejoin this meeting.`, 'العضو مش هيقدر يرجع لنفس اللقاء.')}</DialogDescription></DialogHeader><DialogFooter><button className="meeting-button" disabled={!!pending} onClick={() => setConfirmation(null)}>{t('Cancel', 'إلغاء')}</button><button className="meeting-button meeting-button--end" disabled={disabled} onClick={confirm}>{confirmation?.action === 'end' ? t('End meeting', 'إنهاء اللقاء') : t('Remove participant', 'إخراج المشارك')}</button></DialogFooter></DialogContent></Dialog>
  </main>;
}
