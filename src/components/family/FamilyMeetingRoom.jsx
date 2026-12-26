import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import {
  ArrowLeft,
  Clock,
  Coffee,
  Circle,
  Crown,
  Folder,
  Hand,
  LogIn,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  MoreHorizontal,
  RefreshCw,
  Users,
  Video,
  VideoOff,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import useFamilyMeeting from '@/hooks/useFamilyMeeting';
import useTemporaryMeetingRecording from '@/hooks/useTemporaryMeetingRecording';
import { supabase } from '@/lib/supabaseClient';
import { FAMILY_STUDIO_PATH } from '@/lib/familyStudio';
import { canManageMeeting, meetingError } from '@/lib/familyMeeting';
import { emptyMedia, mediaMessage } from '@/lib/familyMeetingMedia';
import { FAMILY_ARCHIVE_PATH } from '@/lib/familyMeetingAssets';
import {
  familyMeetingUnmuteMember,
  toggleFamilyMeetingHand,
} from '@/lib/familyHubService';
import FamilyHeadquarters from './FamilyHeadquarters';
import MeetingPreparation from './MeetingPreparation.jsx';
import {
  MeetingSharedScreen,
  MeetingScreenControls,
  MeetingScreenStatus,
} from './MeetingScreenShare.jsx';
import MeetingBackgroundControl from './MeetingBackgroundControl.jsx';
import MeetingFiles from './MeetingFiles.jsx';
import MeetingNotes from './MeetingNotes.jsx';
import MeetingLiveChat from './MeetingLiveChat.jsx';
import {
  TemporaryRecordingControl,
  TemporaryRecordingNotice,
} from './TemporaryMeetingRecording.jsx';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import './family-meeting.css';

function formatDuration(startedAt) {
  if (!startedAt) return '00:00';
  const sec = Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(rem)}` : `${pad(mins)}:${pad(rem)}`;
}

export default function FamilyMeetingRoom({ family }) {
  const { user } = useAuth();
  const state = useFamilyMeeting(family?.id, user?.id);
  const recording = useTemporaryMeetingRecording(family?.id, user?.id, state);
  const navigate = useNavigate();
  const [search] = useSearchParams();
  if (!family) return <FamilyHeadquarters family={null} />;
  return (
    <FamilyMeetingView
      family={family}
      userId={user?.id}
      state={state}
      recording={recording}
      invitationMeetingId={search.get('meeting')}
      initialPanel={search.get('panel')}
      preparation={<MeetingPreparation family={family} room onStarted={state.refresh} />}
      onBack={() => navigate(FAMILY_STUDIO_PATH)}
    />
  );
}

function CameraTrack({ track, local, name }) {
  const { t } = useTranslation();
  const video = useRef(null);
  useEffect(() => {
    const element = video.current;
    if (!track || !element) return;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track]);
  return (
    <video
      ref={video}
      autoPlay
      playsInline
      muted={local}
      className="meeting-person__video"
      aria-label={t('s4.familyMeet.room.personCamera', {
        name: name || t('s4.familyMeet.room.familyMember'),
      })}
    />
  );
}

export function FamilyMeetingView({
  family,
  userId,
  state,
  recording,
  onBack,
  preparation,
  invitationMeetingId,
  initialPanel,
}) {
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
  const { data, loading, pending, error, run, refresh } = state;
  const media = state.media || emptyMedia;

  const [showParticipants, setShowParticipants] = useState(false);
  const [showChat, setShowChat] = useState(initialPanel === 'chat');
  const showChatRef = useRef(showChat);
  showChatRef.current = showChat;
  const [unreadChat, setUnreadChat] = useState(0);
  const [showMore, setShowMore] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [showFiles, setShowFiles] = useState(initialPanel === 'files');
  const [showNotes, setShowNotes] = useState(initialPanel === 'notes');
  const [raisedHands, setRaisedHands] = useState(() => new Set());
  const [elapsed, setElapsed] = useState('00:00');
  const [muteAllBusy, setMuteAllBusy] = useState(false);

  const lastMeeting = useRef(null);
  const [finishedMeeting, setFinishedMeeting] = useState(null);
  const heading = useRef(null);
  const toolbar = useRef(null);
  const [toolbarHeight, setToolbarHeight] = useState(96);

  const meeting = data?.meeting;

  useEffect(() => {
    if (!toolbar.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) =>
      setToolbarHeight(
        entries[0].borderBoxSize?.[0]?.blockSize || entries[0].contentRect.height + 24
      )
    );
    observer.observe(toolbar.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (meeting) {
      lastMeeting.current = meeting;
      setFinishedMeeting(null);
    } else if (data && !loading && lastMeeting.current) {
      setFinishedMeeting(lastMeeting.current);
      lastMeeting.current = null;
    }
  }, [meeting, data, loading]);

  useEffect(() => {
    setConfirmation(null);
    setUnreadChat(0);
  }, [meeting?.id]);

  // Live duration timer
  useEffect(() => {
    if (!meeting?.started_at) {
      setElapsed('00:00');
      return;
    }
    setElapsed(formatDuration(meeting.started_at));
    const timer = setInterval(() => setElapsed(formatDuration(meeting.started_at)), 1000);
    return () => clearInterval(timer);
  }, [meeting?.started_at]);

  // Real-time Raise Hand sync
  useEffect(() => {
    if (!meeting?.id) {
      setRaisedHands(new Set());
      return;
    }
    let active = true;
    const loadHands = async () => {
      const { data: rows } = await supabase
        .from('family_meeting_hands')
        .select('user_id')
        .eq('meeting_id', meeting.id);
      if (active && Array.isArray(rows)) {
        setRaisedHands(new Set(rows.map((r) => r.user_id)));
      }
    };
    loadHands();
    const channel = supabase
      .channel(`meeting_hands_${meeting.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'family_meeting_hands',
          filter: `meeting_id=eq.${meeting.id}`,
        },
        () => loadHands()
      )
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [meeting?.id]);

  // Background unread chat counter while chat modal is closed
  useEffect(() => {
    if (!meeting?.id) return;
    const ch = supabase
      .channel(`meeting_chat_unread_${meeting.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'family_meeting_messages',
          filter: `meeting_id=eq.${meeting.id}`,
        },
        (payload) => {
          const row = payload.new;
          if (!showChatRef.current && row && row.sender_user_id !== userId) {
            setUnreadChat((prev) => prev + 1);
          }
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [meeting?.id, userId]);

  const toggleChat = () => {
    setShowChat((prev) => {
      if (!prev) setUnreadChat(0);
      return !prev;
    });
  };

  const joined = ['connecting', 'connected', 'reconnecting'].includes(media.status);
  const leader = canManageMeeting(data);
  const moderator = data?.can_moderate === true || leader;
  const livePeople = new Map(media.participants.map((p) => [p.user_id, p]));
  const participants = (data?.participants || [])
    .filter(
      (person) =>
        media.status !== 'connected' ||
        livePeople.has(person.user_id) ||
        person.connection !== 'connected'
    )
    .map((person) => ({
      ...person,
      ...livePeople.get(person.user_id),
      role: person.role,
      connection: livePeople.has(person.user_id)
        ? media.status === 'reconnecting'
          ? 'reconnecting'
          : 'connected'
        : joined && person.connection === 'connected'
        ? 'disconnected'
        : person.connection || 'connecting',
    }));
  for (const person of media.participants) {
    if (!participants.some((p) => p.user_id === person.user_id)) {
      participants.push({ ...person, connection: media.status });
    }
  }
  const self = livePeople.get(userId);
  const myHandRaised = raisedHands.has(userId);
  const disabled = loading || !!pending || !!error;

  const leaveAndBack = async () => {
    if (!joined || (await run('leave'))) onBack();
  };

  const confirm = async () => {
    if (await run(confirmation.action, confirmation.userId)) setConfirmation(null);
  };

  const handleToggleHand = async (targetId = null, nextRaised = !myHandRaised) => {
    if (!meeting?.id) return;
    try {
      await toggleFamilyMeetingHand({
        familyId: family.id,
        meetingId: meeting.id,
        raised: nextRaised,
        targetUserId: targetId,
      });
    } catch {
      /* ignore */
    }
  };

  const handleUnmute = async (targetUserId) => {
    if (!meeting?.id) return;
    try {
      await familyMeetingUnmuteMember({
        familyId: family.id,
        meetingId: meeting.id,
        targetUserId,
      });
      await refresh();
    } catch {
      /* ignore */
    }
  };

  const handleMuteAll = async () => {
    if (!meeting?.id || muteAllBusy) return;
    const targets = participants.filter(
      (p) =>
        p.user_id !== userId &&
        !p.muted_by_leader &&
        (data?.role === 'leader' || p.role !== 'leader')
    );
    if (!targets.length) return;
    setMuteAllBusy(true);
    try {
      for (const p of targets) {
        await run('mute', p.user_id);
      }
      await refresh();
    } finally {
      setMuteAllBusy(false);
    }
  };

  if (invitationMeetingId && data && !loading && meeting?.id !== invitationMeetingId) {
    return (
      <main className="family-meeting" dir={dir}>
        <div className="family-meeting__shell">
          <div className="family-meeting__empty">
            <Coffee size={38} />
            <h1>{t('s4.familyMeet.room.finishedOrChangedTitle')}</h1>
            <p>{t('s4.familyMeet.room.finishedOrChangedSubtitle')}</p>
            <Link
              className="meeting-button"
              to={FAMILY_ARCHIVE_PATH + '&meeting=' + encodeURIComponent(invitationMeetingId)}
            >
              {t('s4.familyMeet.room.openMeetingCard')}
            </Link>
            <Link className="meeting-button" to={FAMILY_STUDIO_PATH}>
              {t('s4.familyMeet.room.backToStudio')}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main
      className={`family-meeting family-meeting--collaboration${
        data?.screen?.active ? ' family-meeting--sharing' : ''
      }`}
      style={{ '--meeting-toolbar-height': `${toolbarHeight}px` }}
      dir={dir}
    >
      <Helmet>
        <title>{t('s4.familyMeet.room.pageTitle')}</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <div className="family-meeting__shell">
        <header className="family-meeting__navigation">
          {joined ? (
            <button onClick={leaveAndBack}>
              <ArrowLeft size={16} className="rtl:rotate-180" />
              {t('s4.familyMeet.room.leaveAndReturn')}
            </button>
          ) : (
            <Link to={FAMILY_STUDIO_PATH}>
              <ArrowLeft size={16} className="rtl:rotate-180" />
              {t('s4.familyMeet.room.backToStudio')}
            </Link>
          )}
          <span>
            <img src="/branding/famo-mark-approved-transparent.png" alt="Famo" />{' '}
            {t('s4.familyMeet.room.brandStudio')}
          </span>
        </header>

        <section className="family-meeting__room" aria-labelledby="meeting-title">
          <header className="family-meeting__heading">
            <div>
              <p className="family-meeting__eyebrow" dir="auto">
                {data?.family_name || family.name || t('s4.familyMeet.room.yourFamily')}
              </p>
              <h1 id="meeting-title" ref={heading} tabIndex={-1} dir="auto">
                {meeting?.title || t('s4.familyMeet.room.familyMeeting')}
              </h1>
            </div>
            <div className="family-meeting__status">
              <span>
                <Circle size={8} fill="currentColor" />
                {meeting
                  ? t('s4.familyMeet.room.meetingActive')
                  : t('s4.familyMeet.room.waiting')}
              </span>
              {meeting?.started_at && (
                <span className="font-mono text-xs bg-stone-100 px-2.5 py-1 rounded-full" dir="ltr">
                  <Clock size={13} />
                  {elapsed}
                </span>
              )}
              <span aria-live="polite">
                <Users size={16} />
                {participants.length}
              </span>
              {meeting && moderator && participants.some((p) => p.user_id !== userId && !p.muted_by_leader) && (
                <button
                  type="button"
                  className="meeting-button"
                  disabled={disabled || muteAllBusy}
                  onClick={handleMuteAll}
                >
                  <VolumeX size={15} />
                  {isAr ? 'كتم الجميع' : 'Mute All'}
                </button>
              )}
              {meeting && leader && (
                <button
                  className="meeting-button meeting-button--end"
                  disabled={disabled}
                  onClick={() => setConfirmation({ action: 'end' })}
                >
                  {t('s4.familyMeet.room.endMeeting')}
                </button>
              )}
            </div>
          </header>

          {media.error && (
            <div className="family-meeting__error" role="alert">
              <p>{mediaMessage(media.error)}</p>
            </div>
          )}
          {pending === 'leave' && (
            <p className="family-meeting__notice" role="status">
              {t('s4.familyMeet.room.leavingMeeting')}
            </p>
          )}
          {media.devicePending && !self?.[media.devicePending] && (
            <p className="family-meeting__notice" role="status">
              {media.devicePending === 'microphone'
                ? t('s4.familyMeet.room.startingMicrophone')
                : t('s4.familyMeet.room.startingCamera')}
            </p>
          )}
          {joined && !media.canPlayAudio && (
            <div className="family-meeting__error" role="status">
              <p>{t('s4.familyMeet.room.tapToHear')}</p>
              <button className="meeting-button" onClick={state.startAudio}>
                {t('s4.familyMeet.room.enableSound')}
              </button>
            </div>
          )}
          {joined && media.mutedByLeader && (
            <p className="family-meeting__notice" role="status">
              {t('s4.familyMeet.room.mutedByHostNotice')}
            </p>
          )}
          {error && (
            <div className="family-meeting__error" role="alert">
              <p>{meetingError(error)}</p>
              <button className="meeting-button" onClick={refresh} disabled={!!pending}>
                {t('s4.familyMeet.room.retry')}
              </button>
            </div>
          )}

          <MeetingScreenStatus state={state} leader={moderator} />
          <TemporaryRecordingNotice recording={recording} />
          {finishedMeeting && (
            <Link
              className="meeting-button"
              to={FAMILY_ARCHIVE_PATH + '&meeting=' + encodeURIComponent(finishedMeeting.id)}
            >
              {t('s4.familyMeet.room.openFinishedCard')}
            </Link>
          )}

          <div
            className={`family-meeting__body${
              showParticipants ? ' family-meeting__body--with-list' : ''
            }`}
          >
            <div className="family-meeting__stage" aria-busy={loading || !!pending}>
              {loading ? (
                <p role="status">{t('s4.familyMeet.room.openingRoom')}</p>
              ) : !data ? (
                <div className="family-meeting__empty">
                  <Coffee size={38} />
                  <h2>{t('s4.familyMeet.room.letsReconnect')}</h2>
                  <p>{t('s4.familyMeet.room.reconnectHint')}</p>
                </div>
              ) : !meeting ? (
                <div className="family-meeting__empty">
                  <span className="family-meeting__table">
                    <Coffee size={38} strokeWidth={1.3} />
                  </span>
                  <h2>{t('s4.familyMeet.room.noActiveMeeting')}</h2>
                  <p>
                    {leader
                      ? t('s4.familyMeet.room.bringFamilyTogether')
                      : t('s4.familyMeet.room.waitingForLeader')}
                  </p>
                  {data?.role === 'moderator' && leader ? (
                    <button
                      className="meeting-button meeting-button--primary"
                      disabled={disabled}
                      onClick={() => run('start')}
                    >
                      <LogIn size={17} />
                      {t('s4.familyMeet.room.startMeeting')}
                    </button>
                  ) : (
                    preparation ||
                    (leader && (
                      <Link
                        className="meeting-button meeting-button--primary"
                        to={`${FAMILY_STUDIO_PATH}#studio-meetings`}
                      >
                        <LogIn size={17} />
                        {t('s4.familyMeet.room.startMeeting')}
                      </Link>
                    ))
                  )}
                </div>
              ) : (
                <>
                  <MeetingSharedScreen state={state} userId={userId} leader={moderator} />
                  {participants.length ? (
                    <div
                      className="family-meeting__cards"
                      aria-label={t('s4.familyMeet.room.meetingParticipantsAria')}
                    >
                      {participants.map((person) => {
                        const displayName = person.name || t('s4.familyMeet.room.familyMember');
                        const handUp = raisedHands.has(person.user_id);
                        return (
                          <article className="meeting-person relative" key={person.user_id}>
                            {handUp && (
                              <span
                                className="absolute top-2.5 end-2.5 rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-xs font-bold text-amber-800 flex items-center gap-1"
                                title={isAr ? 'رافع يده' : 'Hand raised'}
                              >
                                <Hand size={12} />
                                <span>{isAr ? 'يد مرفوعة' : 'Raised'}</span>
                              </span>
                            )}
                            {person.camera && person.videoTrack ? (
                              <CameraTrack
                                track={person.videoTrack}
                                local={person.user_id === userId}
                                name={displayName}
                              />
                            ) : (
                              <div className="meeting-person__avatar">
                                <img
                                  src={person.avatar_url || '/default-avatar.svg'}
                                  alt=""
                                  onError={(e) => {
                                    e.currentTarget.onerror = null;
                                    e.currentTarget.src = '/default-avatar.svg';
                                  }}
                                />
                              </div>
                            )}
                            <span
                              className={`meeting-person__connection${
                                person.speaking ? ' meeting-person__connection--speaking' : ''
                              }`}
                            >
                              <Circle size={7} fill="currentColor" />
                              {person.speaking
                                ? t('s4.familyMeet.room.speaking')
                                : person.connection === 'connected'
                                ? t('s4.familyMeet.room.connected')
                                : person.connection === 'reconnecting'
                                ? t('s4.familyMeet.room.reconnecting')
                                : person.connection === 'disconnected'
                                ? t('s4.familyMeet.room.disconnected')
                                : t('s4.familyMeet.room.connecting')}
                            </span>
                            <h2 dir="auto">
                              {displayName}
                              {person.user_id === userId && (
                                <small> ({t('s4.familyMeet.room.you')})</small>
                              )}
                            </h2>
                            {person.role === 'leader' ? (
                              <span className="meeting-person__role">
                                <Crown size={13} />
                                {t('s4.familyMeet.room.roleLeader')}
                              </span>
                            ) : person.role === 'moderator' ? (
                              <span className="meeting-person__role">
                                {t('s4.familyMeet.room.roleModerator')}
                              </span>
                            ) : (
                              <span className="meeting-person__role">
                                {t('s4.familyMeet.room.roleMember')}
                              </span>
                            )}
                            <p className="meeting-person__microphone">
                              {person.microphone ? <Mic size={14} /> : <MicOff size={14} />}
                              {person.muted_by_leader
                                ? t('s4.familyMeet.room.mutedByHost')
                                : person.microphone
                                ? t('s4.familyMeet.room.micOn')
                                : t('s4.familyMeet.room.micMuted')}
                            </p>
                            {moderator &&
                              person.user_id !== userId &&
                              (data?.role === 'leader' || person.role !== 'leader') && (
                                <div className="meeting-person__actions">
                                  {person.muted_by_leader ? (
                                    <button
                                      disabled={disabled}
                                      onClick={() => handleUnmute(person.user_id)}
                                      className="text-emerald-700 font-semibold"
                                    >
                                      {isAr ? 'إلغاء الكتم' : 'Unmute'}
                                    </button>
                                  ) : (
                                    <button
                                      disabled={disabled}
                                      onClick={() => run('mute', person.user_id)}
                                    >
                                      {t('s4.familyMeet.room.mute')}
                                    </button>
                                  )}
                                  {leader && handUp && (
                                    <button
                                      disabled={disabled}
                                      onClick={() => handleToggleHand(person.user_id, false)}
                                    >
                                      {isAr ? 'خفض اليد' : 'Lower hand'}
                                    </button>
                                  )}
                                  <button
                                    disabled={disabled}
                                    onClick={() =>
                                      setConfirmation({
                                        action: 'remove',
                                        userId: person.user_id,
                                        name: displayName,
                                      })
                                    }
                                  >
                                    {t('s4.familyMeet.room.remove')}
                                  </button>
                                </div>
                              )}
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="family-meeting__empty">
                      <Users size={36} />
                      <h2>{t('s4.familyMeet.room.placeWaitingTitle')}</h2>
                      <p>{t('s4.familyMeet.room.beFirstToJoin')}</p>
                    </div>
                  )}
                </>
              )}
            </div>

            {showParticipants && (
              <aside
                className="family-meeting__participants"
                id="meeting-participant-list"
                aria-label={t('s4.familyMeet.room.participantsListAria')}
              >
                <h2>
                  {t('s4.familyMeet.room.participants')} <span>{participants.length}</span>
                </h2>
                {participants.length ? (
                  <ul>
                    {participants.map((person) => (
                      <li key={person.user_id}>
                        <img src={person.avatar_url || '/default-avatar.svg'} alt="" />
                        <span dir="auto">
                          {person.name || t('s4.familyMeet.room.familyMember')}
                        </span>
                        {raisedHands.has(person.user_id) && (
                          <Hand size={13} className="text-amber-600 shrink-0" />
                        )}
                        {person.microphone ? <Mic size={14} /> : <MicOff size={14} />}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{t('s4.familyMeet.room.everyoneHasPlace')}</p>
                )}
              </aside>
            )}
          </div>
        </section>

        {/* Sleek Compact Bottom Toolbar (5 core controls + More) */}
        <footer
          ref={toolbar}
          className="family-meeting__toolbar"
          aria-label={t('s4.familyMeet.room.meetingControlsAria')}
        >
          <button
            className={`meeting-button ${
              joined ? 'meeting-button--end' : 'meeting-button--primary'
            }`}
            disabled={!joined && (disabled || !meeting || data?.self?.removed)}
            onClick={() => run(joined ? 'leave' : 'join')}
          >
            {joined ? <LogOut size={17} /> : <LogIn size={17} />}
            <span>{joined ? (isAr ? 'خروج' : 'Leave') : (isAr ? 'انضمام' : 'Join')}</span>
          </button>

          <button
            className="meeting-button"
            disabled={media.status !== 'connected' || !!media.devicePending || media.mutedByLeader}
            aria-pressed={self?.microphone === true}
            onClick={() => state.device('microphone', !self?.microphone)}
          >
            {self?.microphone ? <Mic size={18} /> : <MicOff size={18} />}
            <span>{isAr ? 'مايك' : 'Mic'}</span>
          </button>

          <button
            className="meeting-button"
            disabled={media.status !== 'connected' || !!media.devicePending}
            aria-pressed={self?.camera === true}
            onClick={() => state.device('camera', !self?.camera)}
          >
            {self?.camera ? <Video size={18} /> : <VideoOff size={18} />}
            <span>{isAr ? 'كاميرا' : 'Camera'}</span>
          </button>

          <button
            className="meeting-button relative"
            disabled={!meeting || data?.self?.removed}
            onClick={toggleChat}
          >
            <MessageSquare size={18} />
            <span>{isAr ? 'شات' : 'Chat'}</span>
            {unreadChat > 0 && (
              <span className="absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center px-1">
                {unreadChat}
              </span>
            )}
          </button>

          <button
            className={`meeting-button ${
              myHandRaised ? '!bg-amber-100 !border-amber-400 !text-amber-900' : ''
            }`}
            disabled={!meeting || data?.self?.removed}
            onClick={() => handleToggleHand(null, !myHandRaised)}
          >
            <Hand size={17} />
            <span>{isAr ? 'يد' : 'Hand'}</span>
          </button>

          <button
            className="meeting-button"
            onClick={() => setShowMore(true)}
            aria-label={isAr ? 'المزيد من الأدوات' : 'More tools'}
          >
            <MoreHorizontal size={19} />
            <span>{isAr ? 'المزيد' : 'More'}</span>
          </button>
        </footer>
      </div>

      {/* Live In-Meeting Chat Dialog (kept mounted while meeting active for unread tracking) */}
      <Dialog
        open={showChat && !!meeting}
        onOpenChange={(open) => {
          setShowChat(open);
          if (open) setUnreadChat(0);
        }}
      >
        <DialogContent className="meeting-content-dialog max-w-md h-[75dvh] flex flex-col" dir={dir}>
          <DialogHeader>
            <DialogTitle>{isAr ? 'شات الاجتماع المباشر' : 'Meeting Live Chat'}</DialogTitle>
            <DialogDescription>
              {isAr
                ? 'محادثة كتابية فورية مع جميع الحاضرين في هذا الاجتماع.'
                : 'Real-time text chat with everyone in this meeting.'}
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 min-h-0">
            {meeting && (
              <MeetingLiveChat
                familyId={family.id}
                meetingId={meeting.id}
                userId={userId}
                open={showChat}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Secondary Controls ("More") Dialog */}
      <Dialog open={showMore} onOpenChange={setShowMore}>
        <DialogContent className="max-w-sm" dir={dir}>
          <DialogHeader>
            <DialogTitle>{isAr ? 'أدوات الاجتماع' : 'Meeting Tools'}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-2">
            <button
              className="meeting-button justify-start"
              onClick={() => {
                setShowParticipants((v) => !v);
                setShowMore(false);
              }}
            >
              <Users size={17} />
              <span>
                {t('s4.familyMeet.room.participants')} ({participants.length})
              </span>
            </button>
            {self?.camera && state.switchCamera && (
              <button
                className="meeting-button justify-start"
                disabled={!!media.devicePending}
                onClick={() => {
                  state.switchCamera();
                  setShowMore(false);
                }}
              >
                <RefreshCw size={17} />
                <span>{isAr ? 'تبديل الكاميرا (أمامية / خلفية)' : 'Switch Camera'}</span>
              </button>
            )}
            <MeetingScreenControls
              state={state}
              userId={userId}
              leader={moderator}
              participants={participants}
            />
            <MeetingBackgroundControl state={state} />
            <button
              className="meeting-button justify-start"
              disabled={!meeting || data?.self?.removed}
              onClick={() => {
                setShowFiles(true);
                setShowMore(false);
              }}
            >
              <Folder size={17} />
              {t('s4.familyMeet.room.files')}
            </button>
            <button
              className="meeting-button justify-start"
              disabled={!meeting || data?.self?.removed}
              onClick={() => {
                setShowNotes(true);
                setShowMore(false);
              }}
            >
              {t('s4.familyMeet.room.notes')}
            </button>
            <TemporaryRecordingControl
              recording={recording}
              host={leader}
              connected={media.status === 'connected'}
            />
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showNotes && !!meeting} onOpenChange={setShowNotes}>
        <DialogContent className="meeting-content-dialog" dir={dir}>
          <DialogHeader>
            <DialogTitle>{t('s4.familyMeet.room.sharedNotesTitle')}</DialogTitle>
            <DialogDescription>{t('s4.familyMeet.room.sharedNotesDesc')}</DialogDescription>
          </DialogHeader>
          {meeting && <MeetingNotes familyId={family.id} meetingId={meeting.id} />}
        </DialogContent>
      </Dialog>

      <Dialog open={showFiles && !!meeting} onOpenChange={setShowFiles}>
        <DialogContent className="meeting-content-dialog" dir={dir}>
          <DialogHeader>
            <DialogTitle>{t('s4.familyMeet.room.meetingFilesTitle')}</DialogTitle>
            <DialogDescription>{t('s4.familyMeet.room.meetingFilesDesc')}</DialogDescription>
          </DialogHeader>
          {meeting && (
            <MeetingFiles
              familyId={family.id}
              meetingId={meeting.id}
              canUpload={media.status === 'connected'}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!confirmation}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirmation(null);
        }}
      >
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle>
              {confirmation?.action === 'end'
                ? t('s4.familyMeet.room.endConfirmTitle')
                : t('s4.familyMeet.room.removeConfirmTitle')}
            </DialogTitle>
            <DialogDescription>
              {confirmation?.action === 'end'
                ? t('s4.familyMeet.room.endConfirmDesc')
                : t('s4.familyMeet.room.removeConfirmDesc', {
                    name: confirmation?.name || t('s4.familyMeet.room.thisMember'),
                  })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              className="meeting-button"
              disabled={!!pending}
              onClick={() => setConfirmation(null)}
            >
              {t('s4.familyMeet.room.cancel')}
            </button>
            <button
              className="meeting-button meeting-button--end"
              disabled={disabled}
              onClick={confirm}
            >
              {confirmation?.action === 'end'
                ? t('s4.familyMeet.room.endMeeting')
                : t('s4.familyMeet.room.removeParticipant')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
