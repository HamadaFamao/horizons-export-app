import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Clock, Disc, FileText, Loader2, Save } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { FAMILY_ARCHIVE_PATH } from '@/lib/familyMeetingAssets';
import { meetingDuration } from '@/lib/meetingNotes';
import {
  getFamilyMeetingSummary,
  listFamilyMeetingSavedRecordings,
  upsertFamilyMeetingSummary,
} from '@/lib/familyHubService';
import MeetingFiles from './MeetingFiles';
import MeetingDeleteAction from './MeetingDeleteAction';
import MeetingNotes from './MeetingNotes';

export default function MeetingCard({ familyId, meeting, expanded = false, onDeleted }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');

  const [fileCount, setFileCount] = useState(meeting.files || 0);
  const [noteVersion, setNoteVersion] = useState(meeting.notes_version || 0);
  const [open, setOpen] = useState(expanded);

  // Summary & Key points (Point #6)
  const [summaryText, setSummaryText] = useState('');
  const [keyPoints, setKeyPoints] = useState('');
  const [canEditSummary, setCanEditSummary] = useState(false);
  const [savingSummary, setSavingSummary] = useState(false);
  const [summarySavedMsg, setSummarySavedMsg] = useState('');

  // 48-Hour Saved Recordings (Point #5)
  const [savedRecordings, setSavedRecordings] = useState([]);
  const [playingUrls, setPlayingUrls] = useState({});

  useEffect(() => {
    if (!open || !familyId || !meeting?.id) return;
    let active = true;
    getFamilyMeetingSummary({ familyId, meetingId: meeting.id })
      .then((res) => {
        if (!active) return;
        setCanEditSummary(Boolean(res?.can_edit));
        setSummaryText(res?.summary_text || '');
        setKeyPoints(res?.key_points || '');
      })
      .catch(() => {});

    listFamilyMeetingSavedRecordings({ familyId, meetingId: meeting.id })
      .then(async (res) => {
        if (!active) return;
        const recs = Array.isArray(res?.recordings) ? res.recordings : [];
        setSavedRecordings(recs);
        const urlMap = {};
        for (const r of recs) {
          const { data } = await supabase.storage
            .from('family-meeting-recordings')
            .createSignedUrl(r.storage_path, 3600);
          if (data?.signedUrl) urlMap[r.id] = data.signedUrl;
        }
        if (active) setPlayingUrls(urlMap);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, familyId, meeting?.id]);

  const handleSaveSummary = async () => {
    setSavingSummary(true);
    setSummarySavedMsg('');
    try {
      await upsertFamilyMeetingSummary({
        familyId,
        meetingId: meeting.id,
        summaryText,
        keyPoints,
      });
      setSummarySavedMsg(isAr ? 'تم حفظ الملخص وأهم النقاط' : 'Summary & key points saved');
    } catch {
      setSummarySavedMsg(isAr ? 'تعذر الحفظ' : 'Failed to save');
    } finally {
      setSavingSummary(false);
    }
  };

  const hoursLeft = (expiresAt) => {
    const diff = Date.parse(expiresAt) - Date.now();
    return Math.max(0, Math.ceil(diff / 3600000));
  };

  const participantCount = meeting.participants?.length || 0;
  const recordingCount = savedRecordings.length || meeting.recordings || 0;

  return (
    <details className="meeting-memory" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <strong dir="auto">{meeting.title}</strong>
        <time dateTime={meeting.started_at}>
          {new Date(meeting.started_at).toLocaleString(locale)}
        </time>
        <span>
          {meetingDuration(meeting.duration_seconds)} ·{' '}
          {t(
            participantCount === 1
              ? 's4.familyMeet.card.participantsOne'
              : 's4.familyMeet.card.participantsOther',
            { count: participantCount }
          )}
        </span>
        <span>
          {fileCount} {isAr ? 'ملفات/صور' : 'files'} · {recordingCount}{' '}
          {isAr ? 'تسجيلات' : 'recordings'} ·{' '}
          {noteVersion
            ? t('s4.familyMeet.card.notesSaved')
            : t('s4.familyMeet.card.noNotesYet')}
        </span>
      </summary>

      {open && (
        <div className="meeting-memory__body space-y-3">
          <div className="flex flex-wrap gap-2">
            <Link
              className="meeting-button"
              to={`${FAMILY_ARCHIVE_PATH}&meeting=${encodeURIComponent(meeting.id)}`}
            >
              {t('s4.familyMeet.card.openMeetingCard')}
            </Link>
            {meeting.can_delete && (
              <MeetingDeleteAction
                familyId={familyId}
                meetingId={meeting.id}
                kind="meeting"
                label={t('s4.familyMeet.card.deleteMeeting')}
                onDeleted={onDeleted}
              />
            )}
          </div>

          {/* Post-Meeting Summary & Key Points (Point #6) */}
          <details className="meeting-material" open>
            <summary className="gap-1.5">
              <FileText className="w-4 h-4 text-indigo-600" />
              {isAr ? 'ملخص اللقاء وأهم النقاط' : 'Meeting Summary & Key Points'}
            </summary>
            <div className="p-3 space-y-2.5">
              {canEditSummary ? (
                <>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-stone-700">
                      {isAr ? 'ملخص الاجتماع' : 'Summary'}
                    </label>
                    <textarea
                      rows={3}
                      value={summaryText}
                      onChange={(e) => setSummaryText(e.target.value)}
                      placeholder={
                        isAr ? 'اكتب ملخص ما دار في الاجتماع...' : 'Write the meeting summary...'
                      }
                      className="w-full rounded-xl border border-stone-200 bg-white p-2.5 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-stone-700">
                      {isAr ? 'أهم النقاط والقرارات' : 'Key Points & Decisions'}
                    </label>
                    <textarea
                      rows={3}
                      value={keyPoints}
                      onChange={(e) => setKeyPoints(e.target.value)}
                      placeholder={
                        isAr ? '- نقطة 1\n- نقطة 2' : '- Point 1\n- Point 2'
                      }
                      className="w-full rounded-xl border border-stone-200 bg-white p-2.5 text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={savingSummary}
                      onClick={handleSaveSummary}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#486348] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {savingSummary ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      {isAr ? 'حفظ الملخص' : 'Save Summary'}
                    </button>
                    {summarySavedMsg && (
                      <span className="text-[11px] text-emerald-700">{summarySavedMsg}</span>
                    )}
                  </div>
                </>
              ) : summaryText || keyPoints ? (
                <div className="space-y-2 text-xs text-stone-700 whitespace-pre-wrap">
                  {summaryText && <p>{summaryText}</p>}
                  {keyPoints && (
                    <div className="rounded-lg bg-amber-50/70 border border-amber-200 p-2.5">
                      <strong className="block mb-1">
                        {isAr ? 'أهم النقاط:' : 'Key Points:'}
                      </strong>
                      {keyPoints}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-stone-500">
                  {isAr ? 'لم يُكتب ملخص لهذا الاجتماع بعد.' : 'No summary added yet.'}
                </p>
              )}
            </div>
          </details>

          {/* 48-Hour Replay Recordings (Point #5) */}
          <details className="meeting-material" open={savedRecordings.length > 0}>
            <summary className="gap-1.5">
              <Disc className="w-4 h-4 text-rose-600" />
              {isAr
                ? `تسجيلات الاجتماع (محفوظة 48 ساعة) (${savedRecordings.length})`
                : `Meeting Recordings (48h Replay) (${savedRecordings.length})`}
            </summary>
            <div className="p-3 space-y-3">
              {savedRecordings.length === 0 ? (
                <p className="text-xs text-stone-500">
                  {isAr
                    ? 'لا توجد تسجيلات متاحة حالياً (تُحذف التسجيلات تلقائياً بعد 48 ساعة).'
                    : 'No active recordings (saved recordings expire after 48 hours).'}
                </p>
              ) : (
                savedRecordings.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-stone-200 bg-white p-2.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-stone-700">
                        {new Date(rec.created_at).toLocaleString(locale)} ·{' '}
                        {meetingDuration(rec.duration_seconds)}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-amber-800 font-bold">
                        <Clock className="w-3 h-3" />
                        {isAr
                          ? `متاح ${hoursLeft(rec.expires_at)} ساعة`
                          : `${hoursLeft(rec.expires_at)}h left`}
                      </span>
                    </div>
                    {playingUrls[rec.id] ? (
                      <video
                        controls
                        playsInline
                        preload="metadata"
                        src={playingUrls[rec.id]}
                        className="w-full rounded-lg bg-black max-h-[300px]"
                      />
                    ) : (
                      <p className="text-[11px] text-stone-500">
                        {isAr ? 'جاري تجهيز رابط التشغيل...' : 'Loading playback link...'}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </details>

          {/* Post-Meeting Images & Files (Leader/Moderator can upload after meeting!) */}
          <details className="meeting-material" open>
            <summary>
              {isAr ? `الملفات والصور (${fileCount})` : `Files & Images (${fileCount})`}
            </summary>
            <div className="p-3">
              <MeetingFiles
                onFilesCount={setFileCount}
                familyId={familyId}
                meetingId={meeting.id}
                canUpload={canEditSummary}
              />
            </div>
          </details>

          <details className="meeting-material">
            <summary>
              {t('s4.familyMeet.card.participantsHeader', { count: participantCount })}
            </summary>
            <ul className="meeting-memory__people">
              {meeting.participants?.map((person) => (
                <li key={person.user_id}>
                  <img src={person.avatar_url || '/default-avatar.svg'} alt="" />
                  <span dir="auto">{person.name}</span>
                </li>
              ))}
            </ul>
          </details>

          <details className="meeting-material">
            <summary>
              {noteVersion
                ? t('s4.familyMeet.card.notesSavedHeader')
                : t('s4.familyMeet.card.notesEmptyHeader')}
            </summary>
            <MeetingNotes onVersion={setNoteVersion} familyId={familyId} meetingId={meeting.id} archive />
          </details>
        </div>
      )}
    </details>
  );
}
