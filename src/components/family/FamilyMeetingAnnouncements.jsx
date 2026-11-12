import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Pin, CalendarDays } from 'lucide-react';
import { useEffect } from 'react';
import { useFamilyActivity } from '@/context/FamilyActivityContext.js';
import { FAMILY_HQ_PATH } from '@/lib/familyHeadquarters';
import { FAMILY_STUDIO_PATH } from '@/lib/familyStudio';
import MeetingInvitation from './MeetingInvitation';
import './meeting-preparation.css';

export function FamilyMeetingAnnouncementsView({ state, family, events = false, ar = false }) {
  const t = (en, arabic) => ar ? arabic : en;
  const plans = (state.plans || []).filter(plan => events || plan.pinned);
  if (!family?.id) return events ? <p>{t('Join a Family to see its Events.','انضم لعيلة عشان تشوف لقاءاتها.')}</p> : null;
  if (!events && !plans.length && !state.error && !state.loading) return null;
  return <section className={`meeting-preparation ${events ? '' : 'family-meeting-pins'}`} aria-label={events ? t('Family Events','مناسبات العيلة') : t('Pinned meeting announcements','إعلانات اللقاءات المثبتة')} dir={ar?'rtl':'ltr'}>
    <div className="meeting-preparation__heading"><h2 className="flex items-center gap-2">{events?<CalendarDays size={18}/>:<Pin size={16}/>} {events?t('Family Events','مناسبات العيلة'):t('Pinned meetings','لقاءات مثبتة')}</h2></div>
    {state.loading && <p role="status">{t('Loading meetings…','بنحمّل اللقاءات…')}</p>}
    {state.error && <p role="alert">{t('Meetings could not be refreshed.','مقدرناش نحدّث اللقاءات.')} <button className="preparation-button" onClick={state.refresh}>{t('Try again','حاول تاني')}</button></p>}
    {events && !state.loading && !state.error && !plans.length && <p className="preparation-hint">{t('Your Family’s scheduled meetings will appear here.','لقاءات عيلتكم الجاية هتظهر هنا.')}</p>}
    <div className="meeting-preparation__cards">{plans.map(plan => <div key={plan.id} id={`meeting-${plan.id}`}>
      <p className="family-meeting-announcement" dir="auto">{plan.creator_name} {plan.mode==='now'?t('created a meeting','جهّز لقاء'):t('scheduled a meeting','حدد موعد لقاء')} <span>{t('· System announcement','· إعلان تلقائي')}</span></p>
      <MeetingInvitation plan={plan} familyName={family.name} ar={ar} now={Date.parse(state.server_now) || Date.now()} compact announcement />
    </div>)}</div>
    <Link className="preparation-studio-link" to={`${FAMILY_STUDIO_PATH}#studio-meetings`}>{t('Open Family Studio','افتح استوديو العيلة')} →</Link>
  </section>;
}
export default function FamilyMeetingAnnouncements({ family, events = false }) {
  const state = useFamilyActivity();
  const ar = useTranslation().i18n.language?.startsWith('ar');
  const { hash } = useLocation();
  useEffect(() => { if(events && hash.startsWith('#meeting-')) document.getElementById(hash.slice(1))?.scrollIntoView({ block:'start' }); }, [events,hash,state.plans?.length]);
  return <FamilyMeetingAnnouncementsView state={state} family={family} events={events} ar={ar}/>;
}
export function FamilyEvents({ family }) {
  const ar = useTranslation().i18n.language?.startsWith('ar');
  return <main className="min-h-screen bg-stone-50 px-4 py-6 pb-24"><div className="max-w-4xl mx-auto"><Link className="preparation-studio-link" to={FAMILY_HQ_PATH}>← {ar?'مقر العيلة':'Family Headquarters'}</Link><FamilyMeetingAnnouncements family={family} events/></div></main>;
}
