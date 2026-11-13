import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FAMILY_ARCHIVE_PATH } from '@/lib/familyMeetingAssets';
import { meetingDuration } from '@/lib/meetingNotes';
import MeetingFiles from './MeetingFiles';
import MeetingDeleteAction from './MeetingDeleteAction';
import MeetingNotes from './MeetingNotes';
import { MeetingArchivedRecordings } from './MeetingRecording';

export default function MeetingCard({ familyId, meeting, expanded = false, onDeleted }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const [fileCount, setFileCount] = useState(meeting.files || 0);
  const [noteVersion, setNoteVersion] = useState(meeting.notes_version || 0);
  const [open, setOpen] = useState(expanded);
  const participantCount = meeting.participants?.length || 0;
  const recordingCount = meeting.recordings || 0;
  return <details className="meeting-memory" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>
      <strong dir="auto">{meeting.title}</strong>
      <time dateTime={meeting.started_at}>{new Date(meeting.started_at).toLocaleString(locale)}</time>
      <span>{meetingDuration(meeting.duration_seconds)} · {t(participantCount === 1 ? 's4.familyMeet.card.participantsOne' : 's4.familyMeet.card.participantsOther', { count: participantCount })}</span>
      <span>{t(fileCount === 1 ? 's4.familyMeet.card.filesOne' : 's4.familyMeet.card.filesOther', { count: fileCount })} · {t(recordingCount === 1 ? 's4.familyMeet.card.recordingsOne' : 's4.familyMeet.card.recordingsOther', { count: recordingCount })} · {noteVersion ? t('s4.familyMeet.card.notesSaved') : t('s4.familyMeet.card.noNotesYet')}</span>
    </summary>
    {open && <div className="meeting-memory__body">
      <Link className="meeting-button" to={`${FAMILY_ARCHIVE_PATH}&meeting=${encodeURIComponent(meeting.id)}`}>{t('s4.familyMeet.card.openMeetingCard')}</Link>
      {meeting.can_delete && <MeetingDeleteAction familyId={familyId} meetingId={meeting.id} kind="meeting" label={t('s4.familyMeet.card.deleteMeeting')} onDeleted={onDeleted}/>}
      <details className="meeting-material"><summary>{t('s4.familyMeet.card.participantsHeader', { count: participantCount })}</summary><ul className="meeting-memory__people">{meeting.participants?.map(person => <li key={person.user_id}><img src={person.avatar_url || '/default-avatar.svg'} alt=""/><span dir="auto">{person.name}</span></li>)}</ul></details>
      <details className="meeting-material"><summary>{t('s4.familyMeet.card.recordingHeader', { count: recordingCount })}</summary>{!recordingCount && <p>{t('s4.familyMeet.card.noRecording')}</p>}<MeetingArchivedRecordings familyId={familyId} meetingId={meeting.id} canDelete={meeting.can_delete}/></details>
      <details className="meeting-material"><summary>{t('s4.familyMeet.card.filesHeader', { count: fileCount })}</summary><MeetingFiles onFilesCount={setFileCount} familyId={familyId} meetingId={meeting.id}/></details>
      <details className="meeting-material"><summary>{noteVersion ? t('s4.familyMeet.card.notesSavedHeader') : t('s4.familyMeet.card.notesEmptyHeader')}</summary><MeetingNotes onVersion={setNoteVersion} familyId={familyId} meetingId={meeting.id} archive/></details>
      <p className="family-meeting__notice">{t('s4.familyMeet.card.aiSummaryLater')}</p>
    </div>}
  </details>;
}
