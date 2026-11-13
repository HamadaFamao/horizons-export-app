import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFamilyActivity } from '@/context/FamilyActivityContext.js';
import FamilyActivitySeen from '@/components/family/FamilyActivitySeen.jsx';
import { Link } from 'react-router-dom';
import { CalendarDays, Clock, Users, Video } from 'lucide-react';
import { FAMILY_ARCHIVE_PATH } from '@/lib/familyMeetingAssets';
import { FAMILY_MEETING_PATH } from '@/lib/familyMeeting';
import { FAMILY_STUDIO_PATH } from '@/lib/familyStudio';
import { invitationDate, invitationStatus, localTimeZone } from '@/lib/familyMeetingPreparation';
import './meeting-preparation.css';

export default function MeetingInvitation({ plan, familyName, now, leader = false, busy = false, compact = false, announcement = false, hasLive = false, onStart, onEdit, onCancel }) {
  const { t } = useTranslation();
  const [clock, setClock] = useState(now ?? Date.now());
  useEffect(() => {
    const base = now ?? Date.now();
    const start = Date.now();
    setClock(base);
    const timer = setInterval(() => setClock(base + Date.now() - start), 1000);
    return () => clearInterval(timer);
  }, [now]);
  const status = invitationStatus(plan, clock);
  const localZone = localTimeZone();
  const activity = useFamilyActivity();
  const observed = activity.plans?.find(p => p.id === plan.id && p.updated_at === plan.updated_at && p.status === plan.status);
  const receipt = observed && activity.items?.find(item => item.key === observed.activity_key);
  return <FamilyActivitySeen activityKey={receipt?.key} version={receipt?.version}><article className={`meeting-invitation meeting-invitation--${status.kind}`} aria-label={t('s4.familyMeet.invitation.cardAria', { title: plan.title })}>
    <div className="meeting-invitation__mark" aria-hidden="true">{status.kind === 'live' ? <Video size={22} strokeWidth={1.5} /> : <CalendarDays size={22} strokeWidth={1.5} />}</div>
    <div className="meeting-invitation__content">
      <div className="meeting-invitation__meta"><span className="meeting-invitation__status">{status.label}</span>{familyName && <span dir="auto">{familyName}</span>}</div>
      <h3 dir="auto">{plan.title}</h3>
      <p className="meeting-invitation__countdown">{status.detail}</p>
      <p className="meeting-invitation__date"><Clock size={13} aria-hidden="true" /><time dateTime={plan.starts_at}>{invitationDate(plan)}</time><span dir="ltr">{plan.time_zone}</span></p>
      {localZone !== plan.time_zone && <p className="meeting-invitation__local">{t('s4.familyMeet.invitation.yourTime')}: {invitationDate(plan, false, localZone)} <span dir="ltr">({localZone})</span></p>}
      {!compact && <p className="meeting-invitation__audience"><Users size={13} aria-hidden="true" />{plan.audience === 'selected' ? t('s4.familyMeet.invitation.audienceSelected') : plan.audience === 'moderators' ? t('s4.familyMeet.invitation.audienceModerators') : t('s4.familyMeet.invitation.audienceEveryone')}</p>}
      <div className="meeting-invitation__actions">{status.kind === 'finished' && plan.meeting_id && <Link className="preparation-button" to={FAMILY_ARCHIVE_PATH + '&meeting=' + encodeURIComponent(plan.meeting_id)}>{t('s4.familyMeet.invitation.openMeetingCard')}</Link>}
        {status.kind === 'live' ? <Link className="preparation-button preparation-button--primary" to={`${FAMILY_MEETING_PATH}&meeting=${encodeURIComponent(plan.meeting_id)}`}>{t('s4.familyMeet.invitation.joinMeeting')}</Link>
          : status.kind === 'upcoming' && (leader && !compact ? <>
            <button className="preparation-button preparation-button--primary" disabled={busy || hasLive} onClick={() => onStart(plan)}>{t('s4.familyMeet.invitation.startMeeting')}</button>
            <button className="preparation-button" disabled={busy} onClick={() => onEdit(plan)}>{t('s4.familyMeet.invitation.edit')}</button>
            <button className="preparation-button preparation-button--quiet" disabled={busy} onClick={() => onCancel(plan)}>{t('s4.familyMeet.invitation.cancelMeeting')}</button>
          </> : <>{announcement && <button className="preparation-button" disabled>{t('s4.familyMeet.invitation.joinWaitingLeader')}</button>}<Link className="preparation-button" to={`${FAMILY_STUDIO_PATH}#studio-meetings`}>{t('s4.familyMeet.invitation.viewInStudio')}</Link></>)}
      </div>
      {hasLive && leader && status.kind === 'upcoming' && !compact && <p className="meeting-invitation__local">{t('s4.familyMeet.invitation.finishLiveFirst')}</p>}
    </div>
  </article></FamilyActivitySeen>;
}
