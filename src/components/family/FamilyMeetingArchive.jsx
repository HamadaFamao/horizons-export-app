import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Archive } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { callMeetingAssets, meetingAssetMessage } from '@/lib/familyMeetingAssets';
import { FAMILY_STUDIO_PATH } from '@/lib/familyStudio';
import FamilyHeadquarters from './FamilyHeadquarters';
import MeetingCard from './MeetingCard';
import MeetingDeleteAction from './MeetingDeleteAction';
import './family-meeting.css';

export default function FamilyMeetingArchive({ family }) {
  const { t, i18n } = useTranslation();
  const [search] = useSearchParams();
  const selected = search.get('meeting');
  const [deletions, setDeletions] = useState([]);
  const [canDelete, setCanDelete] = useState(false);
  const [items, setItems] = useState([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [more, setMore] = useState(false);
  const [before, setBefore] = useState(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!family?.id) return;
    let valid = true;
    setPending(true);
    setError(null);
    if (!before || selected) setItems([]);
    callMeetingAssets(supabase, {
      familyId: family.id,
      action: selected ? 'card' : 'archive',
      meetingId: selected || undefined,
      before,
    })
      .then(result => {
        if (valid) {
          setCanDelete(result.can_delete === true);
          setDeletions(result.pending_deletions || []);
          const normalized = selected ? { meetings: [result] } : result;
          setItems(previous =>
            before && !selected
              ? [...previous, ...normalized.meetings.filter(m => !previous.some(old => old.id === m.id))]
              : normalized.meetings
          );
          setMore(!selected && normalized.meetings.length === 30);
        }
      })
      .catch(err => {
        if (valid) setError(err.message);
      })
      .finally(() => {
        if (valid) setPending(false);
      });
    return () => {
      valid = false;
    };
  }, [family?.id, before, retry, selected]);

  if (!family) return <FamilyHeadquarters family={null} />;

  return (
    <main className="family-meeting" dir={i18n.dir()}>
      <div className="family-meeting__shell">
        <header className="family-meeting__navigation">
          <Link to={FAMILY_STUDIO_PATH}>
            <ArrowLeft size={16} />
            {t('s4.familyCore.archive.backToStudio')}
          </Link>
          <span>{t('s4.familyCore.archive.brandBadge')}</span>
        </header>
        <section className="family-meeting__room meeting-archive">
          <header>
            <p className="family-meeting__eyebrow" dir="auto">{family.name}</p>
            <h1>
              <Archive size={25} />
              {t('s4.familyCore.archive.title')}
            </h1>
            <p>{t('s4.familyCore.archive.subtitle')}</p>
          </header>
          {error && (
            <p role="alert">
              {meetingAssetMessage(error)}{' '}
              <button className="meeting-button" onClick={() => setRetry(value => value + 1)}>
                {t('s4.familyCore.archive.retry')}
              </button>
            </p>
          )}
          {!items.length && !pending && !error && <p>{t('s4.familyCore.archive.empty')}</p>}
          {selected && (
            <Link className="meeting-button" to="/profile?space=family-archive" onClick={() => setBefore(null)}>
              {t('s4.familyCore.archive.allMeetings')}
            </Link>
          )}
          {canDelete && !selected && (
            <MeetingDeleteAction
              familyId={family.id}
              kind="history"
              label={t('s4.familyCore.archive.deleteEntireHistory')}
              onDeleted={() => {
                setItems([]);
                setBefore(null);
                setRetry(value => value + 1);
              }}
            />
          )}
          {deletions.map(job => (
            <MeetingDeleteAction
              key={job.id}
              familyId={family.id}
              meetingId={job.meeting_id}
              itemId={job.item_id}
              operationId={job.id}
              kind={job.kind}
              label={t('s4.familyCore.archive.resumeDeletion')}
              onDeleted={() => setRetry(value => value + 1)}
            />
          ))}
          {items.map(meeting => (
            <MeetingCard
              key={meeting.id}
              expanded={!!selected}
              familyId={family.id}
              meeting={meeting}
              onDeleted={() => {
                setItems(previous => previous.filter(item => item.id !== meeting.id));
                setRetry(value => value + 1);
              }}
            />
          ))}
          {pending && <p role="status">{t('s4.familyCore.archive.loading')}</p>}
          {more && !pending && (
            <button className="meeting-button" onClick={() => setBefore(items.at(-1).ended_at)}>
              {t('s4.familyCore.archive.olderMeetings')}
            </button>
          )}
        </section>
      </div>
    </main>
  );
}
