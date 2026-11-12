import React,{useState} from 'react';
import {Link} from 'react-router-dom';
import {FAMILY_ARCHIVE_PATH} from '@/lib/familyMeetingAssets';
import {meetingDuration} from '@/lib/meetingNotes';
import MeetingFiles from './MeetingFiles';
import MeetingDeleteAction from './MeetingDeleteAction';
import MeetingNotes from './MeetingNotes';
import {MeetingArchivedRecordings} from './MeetingRecording';

export default function MeetingCard({familyId,meeting,ar=false,expanded=false,onDeleted}) {
 const [fileCount,setFileCount]=useState(meeting.files||0),[noteVersion,setNoteVersion]=useState(meeting.notes_version||0);
 const [open,setOpen]=useState(expanded),t=(en,arabic)=>ar?arabic:en;
 return <details className="meeting-memory" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary><strong dir="auto">{meeting.title}</strong><time dateTime={meeting.started_at}>{new Date(meeting.started_at).toLocaleString(ar?'ar':'en')}</time><span>{meetingDuration(meeting.duration_seconds,ar)} · {meeting.participants?.length||0} {t('participants','مشاركين')}</span><span>{fileCount} {t('files','ملفات')} · {meeting.recordings||0} {t('recordings','تسجيلات')} · {noteVersion?t('Notes saved','الملاحظات محفوظة'):t('No notes yet','لا توجد ملاحظات بعد')}</span></summary>
  {open&&<div className="meeting-memory__body">
   <Link className="meeting-button" to={`${FAMILY_ARCHIVE_PATH}&meeting=${encodeURIComponent(meeting.id)}`}>{t('Open meeting card','افتح بطاقة اللقاء')}</Link>
   {meeting.can_delete&&<MeetingDeleteAction familyId={familyId} meetingId={meeting.id} kind="meeting" label={t('Delete meeting','حذف اللقاء')} ar={ar} onDeleted={onDeleted}/>}
   <details className="meeting-material"><summary>{t('Participants','المشاركون')} · {meeting.participants?.length||0}</summary><ul className="meeting-memory__people">{meeting.participants?.map(person=><li key={person.user_id}><img src={person.avatar_url||'/default-avatar.svg'} alt=""/><span dir="auto">{person.name}</span></li>)}</ul></details>
   <details className="meeting-material"><summary>{t('Recording','التسجيل')} · {meeting.recordings||0}</summary>{!meeting.recordings&&<p>{t('No recording is available for this meeting.','لا يوجد تسجيل متاح لهذا اللقاء.')}</p>}<MeetingArchivedRecordings familyId={familyId} meetingId={meeting.id} ar={ar} canDelete={meeting.can_delete}/></details>
   <details className="meeting-material"><summary>{t('Files','الملفات')} · {fileCount}</summary><MeetingFiles onFilesCount={setFileCount} familyId={familyId} meetingId={meeting.id} ar={ar}/></details>
   <details className="meeting-material"><summary>{t('Notes','الملاحظات')} · {noteVersion?t('Saved','محفوظة'):t('Empty','فارغة')}</summary><MeetingNotes onVersion={setNoteVersion} familyId={familyId} meetingId={meeting.id} ar={ar} archive/></details>
   <p className="family-meeting__notice">{t('AI Summary · Coming later','ملخص الذكاء الاصطناعي · لاحقًا')}</p>
  </div>}
 </details>;
}
