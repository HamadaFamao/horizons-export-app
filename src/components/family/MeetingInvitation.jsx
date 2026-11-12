import React,{useEffect,useState} from 'react';
import { useFamilyActivity } from '@/context/FamilyActivityContext.js';
import FamilyActivitySeen from '@/components/family/FamilyActivitySeen.jsx';
import { Link } from 'react-router-dom';
import { CalendarDays, Clock, Users, Video } from 'lucide-react';
import { FAMILY_ARCHIVE_PATH } from '@/lib/familyMeetingAssets';
import { FAMILY_MEETING_PATH } from '@/lib/familyMeeting';
import { FAMILY_STUDIO_PATH } from '@/lib/familyStudio';
import { invitationDate, invitationStatus, localTimeZone } from '@/lib/familyMeetingPreparation';
import './meeting-preparation.css';

export default function MeetingInvitation({ plan, familyName, ar = false, now, leader = false, busy = false, compact = false, announcement = false, hasLive = false, onStart, onEdit, onCancel }) {
  const t = (en, arabic) => ar ? arabic : en;
  const [clock,setClock]=useState(now??Date.now());
  useEffect(()=>{const base=now??Date.now(),start=Date.now();setClock(base);const timer=setInterval(()=>setClock(base+Date.now()-start),1000);return()=>clearInterval(timer);},[now]);
  const status = invitationStatus(plan, clock, ar);
  const localZone = localTimeZone();
  const activity = useFamilyActivity();
  const observed = activity.plans?.find(p => p.id === plan.id && p.updated_at === plan.updated_at && p.status === plan.status);
  const receipt = observed && activity.items?.find(item => item.key === observed.activity_key);
  return <FamilyActivitySeen activityKey={receipt?.key} version={receipt?.version}><article className={`meeting-invitation meeting-invitation--${status.kind}`} aria-label={`${t('Meeting invitation','دعوة لقاء')}: ${plan.title}`}>
    <div className="meeting-invitation__mark" aria-hidden="true">{status.kind === 'live' ? <Video size={22} strokeWidth={1.5} /> : <CalendarDays size={22} strokeWidth={1.5} />}</div>
    <div className="meeting-invitation__content">
      <div className="meeting-invitation__meta"><span className="meeting-invitation__status">{status.label}</span>{familyName && <span dir="auto">{familyName}</span>}</div>
      <h3 dir="auto">{plan.title}</h3>
      <p className="meeting-invitation__countdown">{status.detail}</p>
      <p className="meeting-invitation__date"><Clock size={13} aria-hidden="true" /><time dateTime={plan.starts_at}>{invitationDate(plan,ar)}</time><span dir="ltr">{plan.time_zone}</span></p>
      {localZone !== plan.time_zone && <p className="meeting-invitation__local">{t('Your time','بتوقيتك')}: {invitationDate(plan,ar,localZone)} <span dir="ltr">({localZone})</span></p>}
      {!compact && <p className="meeting-invitation__audience"><Users size={13} aria-hidden="true" />{plan.audience==='selected'?t('Selected Members','أعضاء محددون'):plan.audience==='moderators'?t('Moderators Only','المشرفون فقط'):t('Everyone in the Family','كل أفراد العيلة')}</p>}
      <div className="meeting-invitation__actions">{status.kind==='finished'&&plan.meeting_id&&<Link className="preparation-button" to={FAMILY_ARCHIVE_PATH+'&meeting='+encodeURIComponent(plan.meeting_id)}>{t('Open meeting card','افتح بطاقة اللقاء')}</Link>}
        {status.kind === 'live' ? <Link className="preparation-button preparation-button--primary" to={`${FAMILY_MEETING_PATH}&meeting=${encodeURIComponent(plan.meeting_id)}`}>{t('Join meeting','انضم للقاء')}</Link>
          : status.kind === 'upcoming' && (leader && !compact ? <>
            <button className="preparation-button preparation-button--primary" disabled={busy || hasLive} onClick={() => onStart(plan)}>{t('Start meeting','ابدأ اللقاء')}</button>
            <button className="preparation-button" disabled={busy} onClick={() => onEdit(plan)}>{t('Edit','تعديل')}</button>
            <button className="preparation-button preparation-button--quiet" disabled={busy} onClick={() => onCancel(plan)}>{t('Cancel meeting','إلغاء اللقاء')}</button>
          </> : <>{announcement && <button className="preparation-button" disabled>{t('Join meeting · Waiting for leader','انضم للقاء · في انتظار القائد')}</button>}<Link className="preparation-button" to={`${FAMILY_STUDIO_PATH}#studio-meetings`}>{t('View in Studio','افتح في الاستوديو')}</Link></>)}
      </div>
      {hasLive && leader && status.kind === 'upcoming' && !compact && <p className="meeting-invitation__local">{t('Finish the live meeting before starting another.','انهي اللقاء الحالي قبل ما تبدأ لقاء تاني.')}</p>}
    </div>
  </article></FamilyActivitySeen>;
}
