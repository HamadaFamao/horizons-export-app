import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Pin, CalendarDays } from 'lucide-react';
import { useFamilyActivity } from '@/context/FamilyActivityContext.js';
import { FAMILY_HQ_PATH } from '@/lib/familyHeadquarters';
import { FAMILY_STUDIO_PATH } from '@/lib/familyStudio';
import MeetingInvitation from './MeetingInvitation';
import './meeting-preparation.css';

export function FamilyMeetingAnnouncementsView({ state, family, events = false }) {
  const { t, i18n } = useTranslation();
  const plans = (state.plans || []).filter(plan => events || plan.pinned);
  if (!family?.id) return events ? <p>{t('s4.familyCore.announcements.joinFamilyEvents')}</p> : null;
  if (!events && !plans.length && !state.error && !state.loading) return null;
  return (
    <section
      className={`meeting-preparation ${events ? '' : 'family-meeting-pins'}`}
      aria-label={events ? t('s4.familyCore.announcements.familyEvents') : t('s4.familyCore.announcements.pinnedAria')}
      dir={i18n.dir()}
    >
      <div className="meeting-preparation__heading">
        <h2 className="flex items-center gap-2">
          {events ? <CalendarDays size={18} /> : <Pin size={16} />}{' '}
          {events ? t('s4.familyCore.announcements.familyEvents') : t('s4.familyCore.announcements.pinnedTitle')}
        </h2>
      </div>
      {state.loading && <p role="status">{t('s4.familyCore.announcements.loadingMeetings')}</p>}
      {state.error && (
        <p role="alert">
          {t('s4.familyCore.announcements.refreshFailed')}{' '}
          <button className="preparation-button" onClick={state.refresh}>
            {t('s4.familyCore.announcements.tryAgain')}
          </button>
        </p>
      )}
      {events && !state.loading && !state.error && !plans.length && (
        <p className="preparation-hint">{t('s4.familyCore.announcements.emptyEventsHint')}</p>
      )}
      <div className="meeting-preparation__cards">
        {plans.map(plan => (
          <div key={plan.id} id={`meeting-${plan.id}`}>
            <p className="family-meeting-announcement" dir="auto">
              {plan.mode === 'now'
                ? t('s4.familyCore.announcements.createdMeeting', { name: plan.creator_name })
                : t('s4.familyCore.announcements.scheduledMeeting', { name: plan.creator_name })}{' '}
              <span>{t('s4.familyCore.announcements.systemAnnouncement')}</span>
            </p>
            <MeetingInvitation
              plan={plan}
              familyName={family.name}
              now={Date.parse(state.server_now) || Date.now()}
              compact
              announcement
            />
          </div>
        ))}
      </div>
      <Link className="preparation-studio-link" to={`${FAMILY_STUDIO_PATH}#studio-meetings`}>
        {t('s4.familyCore.announcements.openFamilyStudio')} →
      </Link>
    </section>
  );
}

export default function FamilyMeetingAnnouncements({ family, events = false }) {
  const state = useFamilyActivity();
  const { hash } = useLocation();
  useEffect(() => {
    if (events && hash.startsWith('#meeting-')) {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
    }
  }, [events, hash, state.plans?.length]);
  return <FamilyMeetingAnnouncementsView state={state} family={family} events={events} />;
}

export function FamilyEvents({ family }) {
  const { t, i18n } = useTranslation();
  return (
    <main className="min-h-screen bg-stone-50 px-4 py-6 pb-24" dir={i18n.dir()}>
      <div className="max-w-4xl mx-auto">
        <Link className="preparation-studio-link" to={FAMILY_HQ_PATH}>
          ← {t('s4.familyCore.announcements.familyHeadquarters')}
        </Link>
        <FamilyMeetingAnnouncements family={family} events />
      </div>
    </main>
  );
}
