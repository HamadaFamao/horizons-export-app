import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import {
  ArrowLeft,
  Check,
  Clock,
  Coffee,
  Coins,
  Crown,
  Disc,
  Folder,
  Hand,
  Headphones,
  Loader2,
  LogIn,
  LogOut,
  Mic,
  MicOff,
  Minimize2,
  MoreHorizontal,
  RefreshCw,
  Share2,
  Square,
  UserPlus,
  Users,
  Video,
  VideoOff,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import useFamilyMeeting from '@/hooks/useFamilyMeeting';
import useTemporaryMeetingRecording from '@/hooks/useTemporaryMeetingRecording';
import useMobileKeyboardViewport from '@/hooks/useMobileKeyboardViewport';
import { useToast } from '@/components/ui/use-toast';
import { supabase } from '@/lib/supabaseClient';
import { FAMILY_STUDIO_PATH } from '@/lib/familyStudio';
import { canManageMeeting, meetingError } from '@/lib/familyMeeting';
import { emptyMedia, mediaMessage } from '@/lib/familyMeetingMedia';
import { FAMILY_ARCHIVE_PATH } from '@/lib/familyMeetingAssets';
import {
  familyMeetingUnmuteMember,
  getFamilyRecordingQuota,
  purchaseFamilyRecordingHour,
  saveFamilyMeetingRecording,
  sendFamilyMeetingInviteBlast,
  syncFamilyMeetingPresence,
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

export default function FamilyMeetingRoom({
  family,
  onMinimize = null,
  onExitMeeting = null,
  onMeetingEnded = null,
  isMinimized = false,
  onMetaChange = null,
}) {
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
      userProfile={user}
      state={state}
      recording={recording}
      invitationMeetingId={search.get('meeting')}
      initialPanel={search.get('panel')}
      preparation={<MeetingPreparation family={family} room onStarted={state.refresh} />}
      onMinimize={onMinimize}
      isMinimized={isMinimized}
      onMeetingEnded={onMeetingEnded}
      onBack={() => (onExitMeeting ? onExitMeeting() : navigate(FAMILY_STUDIO_PATH))}
      onMetaChange={onMetaChange}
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
      className="w-full h-full object-cover"
      aria-label={t('s4.familyMeet.room.personCamera', {
        name: name || t('s4.familyMeet.room.familyMember'),
      })}
    />
  );
}

export function FamilyMeetingView({
  family,
  userId,
  userProfile = null,
  state,
  recording,
  onBack,
  onMinimize = null,
  onMeetingEnded = null,
  isMinimized = false,
  onMetaChange = null,
  preparation,
  invitationMeetingId,
  initialPanel,
}) {
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
  const { toast } = useToast();
  const { data, loading, pending, error, run, refresh } = state;
  const media = state.media || emptyMedia;
  const meeting = data?.meeting;

  // Mobile keyboard-safe viewport (Android VirtualKeyboard API + iOS visualViewport)
  const { containerStyle, keyboardOpen } = useMobileKeyboardViewport();
  const [joiningSeat, setJoiningSeat] = useState(false);

  const [showAttendees, setShowAttendees] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showFiles, setShowFiles] = useState(initialPanel === 'files');
  const [showNotes, setShowNotes] = useState(initialPanel === 'notes');
  const [confirmation, setConfirmation] = useState(null);
  const [attendees, setAttendees] = useState([]);
  const [elapsed, setElapsed] = useState('00:00');
  const [muteAllBusy, setMuteAllBusy] = useState(false);
  const [sharingInvite, setSharingInvite] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // 48h Saved Recording & Weekly Quota (Point #5)
  const [recQuota, setRecQuota] = useState(null);
  const [buyingHour, setBuyingHour] = useState(false);
  const [savingRec, setSavingRec] = useState(false);
  const [savedRecId, setSavedRecId] = useState(null);
  const recStartedAtRef = useRef(null);

  const lastMeeting = useRef(null);
  const [finishedMeeting, setFinishedMeeting] = useState(null);

  useEffect(() => {
    if (meeting) {
      lastMeeting.current = meeting;
      setFinishedMeeting(null);
      onMetaChange?.({
        meetingId: meeting.id,
        title: meeting.title || family.name,
        startedAt: meeting.started_at,
      });
    } else if (data && !loading && lastMeeting.current) {
      setFinishedMeeting(lastMeeting.current);
      lastMeeting.current = null;
    }
  }, [meeting, data, loading, family.name, onMetaChange]);

  // Auto-dismiss minimized floating bar when the meeting ends remotely
  useEffect(() => {
    if (!meeting && finishedMeeting && isMinimized) {
      onMeetingEnded?.();
    }
  }, [meeting, finishedMeeting, isMinimized, onMeetingEnded]);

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

  // Presence sync: distinguishes Attendees (Listeners) vs On-Stage Speakers (Point #11)
  useEffect(() => {
    if (!family?.id || !meeting?.id || !userId) {
      setAttendees([]);
      return;
    }
    let active = true;
    const sync = (action) =>
      syncFamilyMeetingPresence({
        familyId: family.id,
        meetingId: meeting.id,
        action,
      })
        .then((res) => {
          if (active && Array.isArray(res?.attendees)) {
            setAttendees(res.attendees);
          }
        })
        .catch(() => {});

    sync('enter');
    const hb = setInterval(() => sync('heartbeat'), 20000);
    const ch = supabase
      .channel(`meeting_presence_${meeting.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'family_meeting_presence',
          filter: `meeting_id=eq.${meeting.id}`,
        },
        () => sync('heartbeat')
      )
      .subscribe();

    return () => {
      active = false;
      clearInterval(hb);
      supabase.removeChannel(ch);
    };
  }, [family?.id, meeting?.id, userId]);

  // Load weekly recording quota (Point #5)
  useEffect(() => {
    if (!family?.id) return;
    getFamilyRecordingQuota(family.id)
      .then((res) => setRecQuota(res))
      .catch(() => {});
  }, [family?.id, savedRecId]);

  // Auto-save finished recording for 48-hour replay when local recording produces a blob
  useEffect(() => {
    if (recording?.local?.status === 'recording' && !recStartedAtRef.current) {
      recStartedAtRef.current = Date.now();
    }
    const blob = recording?.local?.blob;
    if (blob && meeting?.id && !savingRec && !savedRecId) {
      const durationSec = recStartedAtRef.current
        ? Math.max(1, Math.round((Date.now() - recStartedAtRef.current) / 1000))
        : 60;
      recStartedAtRef.current = null;
      setSavingRec(true);
      const storagePath = `${family.id}/${meeting.id}/${Date.now()}.webm`;
      supabase.storage
        .from('family-meeting-recordings')
        .upload(storagePath, blob, {
          contentType: blob.type || 'video/webm',
          upsert: false,
        })
        .then(async ({ error: upErr }) => {
          if (upErr) throw upErr;
          const saved = await saveFamilyMeetingRecording({
            familyId: family.id,
            meetingId: meeting.id,
            storagePath,
            durationSeconds: durationSec,
            sizeBytes: blob.size || 0,
          });
          setSavedRecId(saved?.recording?.id || 'done');
          toast({
            title: isAr ? 'تم حفظ التسجيل لمدة 48 ساعة' : 'Recording saved for 48h',
            description: isAr
              ? 'يمكن لجميع أعضاء العائلة مشاهدته من الأرشيف لمدة 48 ساعة.'
              : 'All family members can replay it in the archive for 48 hours.',
          });
        })
        .catch(() => {
          toast({
            variant: 'destructive',
            title: isAr ? 'تعذر حفظ التسجيل' : 'Failed to save recording',
          });
        })
        .finally(() => setSavingRec(false));
    }
  }, [recording?.local?.status, recording?.local?.blob, meeting?.id, family.id, isAr, savingRec, savedRecId, toast]);

  const joinedStage = ['connecting', 'connected', 'reconnecting'].includes(media.status);
  const leader = canManageMeeting(data);
  const moderator = data?.can_moderate === true || leader;

  const livePeople = new Map(media.participants.map((p) => [p.user_id, p]));
  const onStagePeople = (data?.participants || [])
    .filter((p) => livePeople.has(p.user_id) || p.connection === 'connected')
    .map((p) => ({ ...p, ...livePeople.get(p.user_id) }));
  for (const person of media.participants) {
    if (!onStagePeople.some((p) => p.user_id === person.user_id)) {
      onStagePeople.push(person);
    }
  }

  const myPresence = attendees.find((a) => a.user_id === userId) || null;
  const myStageRequested = Boolean(myPresence?.stage_requested);
  const myStageInvited = Boolean(myPresence?.stage_invited);
  const myStageApproved = Boolean(myPresence?.stage_approved);
  const pendingRequests = attendees.filter((a) => a.stage_requested && !a.on_stage);
  const self = livePeople.get(userId);
  const disabled = loading || !!pending || !!error;
  const autoJoiningRef = useRef(false);

  const presenceAction = async (action, targetUserId = null) => {
    if (!meeting?.id) return;
    try {
      const res = await syncFamilyMeetingPresence({
        familyId: family.id,
        meetingId: meeting.id,
        action,
        targetUserId,
      });
      if (Array.isArray(res?.attendees)) setAttendees(res.attendees);
    } catch {
      /* ignore */
    }
  };

  const handleEnterStage = async () => {
    if (joiningSeat) return;
    setJoiningSeat(true);
    try {
      await Promise.all([presenceAction('set_on_stage'), run('join')]);
    } finally {
      setJoiningSeat(false);
    }
  };

  // Instant 1-step join: when leader approves a member's stage request, enter stage automatically.
  useEffect(() => {
    if (!meeting?.id || !myStageApproved) {
      if (!myStageApproved) autoJoiningRef.current = false;
      return;
    }
    if (joinedStage || autoJoiningRef.current) return;
    autoJoiningRef.current = true;
    handleEnterStage().finally(() => {
      autoJoiningRef.current = false;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meeting?.id, myStageApproved, joinedStage]);

  // Ensure leaders/moderators who started the meeting also show as on_stage in presence.
  useEffect(() => {
    if (!meeting?.id || media.status !== 'connected') return;
    if (!myPresence?.on_stage && (moderator || myStageApproved)) {
      presenceAction('set_on_stage');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meeting?.id, media.status, myPresence?.on_stage, moderator, myStageApproved]);

  const handleStepDownToListen = async () => {
    await presenceAction('step_down');
    await run('leave');
    toast({
      title: isAr ? 'أنت الآن في وضع الاستماع' : 'Now listening',
      description: isAr
        ? 'تم ترك مقعد المشاركة مع بقاء حضورك ظاهراً في الاجتماع.'
        : 'You stepped down to listen and remain visible in attendees.',
    });
  };

  const handleLeaveRoomCompletely = async () => {
    if (meeting?.id) await presenceAction('leave_room');
    if (joinedStage) await run('leave');
    onBack();
  };

  const handleShareInvite = async () => {
    if (!meeting?.id || sharingInvite) return;
    setSharingInvite(true);
    try {
      const url = `${window.location.origin}/profile?space=family-meeting&meeting=${meeting.id}`;
      if (moderator) {
        await sendFamilyMeetingInviteBlast({
          familyId: family.id,
          meetingId: meeting.id,
          meetingTitle: meeting.title || family.name,
        }).catch(() => {});
      }
      await navigator.clipboard.writeText(url).catch(() => {});
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
      toast({
        title: isAr ? 'تم إرسال دعوة الحضور' : 'Meeting invite sent',
        description: isAr
          ? moderator
            ? 'أُرسلت الدعوة في شات العائلة والإشعارات وتم نسخ الرابط.'
            : 'تم نسخ رابط دعوة الاجتماع للمشاركة.'
          : moderator
          ? 'Posted in Family Chat, notified members, and copied the link.'
          : 'Meeting invite link copied to clipboard.',
      });
    } finally {
      setSharingInvite(false);
    }
  };

  const handleBuyExtraHour = async () => {
    setBuyingHour(true);
    try {
      const updated = await purchaseFamilyRecordingHour(family.id);
      setRecQuota(updated);
      toast({
        title: isAr ? 'تم إضافة 60 دقيقة تسجيل' : 'Added +60 recording minutes',
        description: isAr ? 'تم خصم 500 عملة بنجاح.' : '500 Coins deducted.',
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذر شراء ساعة إضافية' : 'Purchase failed',
        description:
          err?.code === 'insufficient_coins'
            ? isAr
              ? 'رصيد العملات غير كافٍ (المطلوب 500 عملة).'
              : 'Insufficient Coins (500 Coins required).'
            : err?.message,
      });
    } finally {
      setBuyingHour(false);
    }
  };

  const handleUnmute = async (targetUserId) => {
    if (!meeting?.id) return;
    await familyMeetingUnmuteMember({
      familyId: family.id,
      meetingId: meeting.id,
      targetUserId,
    }).catch(() => {});
    await refresh();
  };

  const handleMuteAll = async () => {
    if (!meeting?.id || muteAllBusy) return;
    const targets = onStagePeople.filter(
      (p) =>
        p.user_id !== userId &&
        !p.muted_by_leader &&
        (data?.role === 'leader' || p.role !== 'leader')
    );
    if (!targets.length) return;
    setMuteAllBusy(true);
    try {
      for (const p of targets) await run('mute', p.user_id);
      await refresh();
    } finally {
      setMuteAllBusy(false);
    }
  };

  const confirm = async () => {
    const action = confirmation?.action;
    if (await run(action, confirmation?.userId)) {
      setConfirmation(null);
      if (action === 'end') {
        toast({
          title: isAr ? 'تم إنهاء الاجتماع' : 'Meeting ended',
        });
        onBack();
      }
    }
  };

  const totalAttendeesCount = Math.max(attendees.length, onStagePeople.length);

  if (invitationMeetingId && data && !loading && meeting?.id !== invitationMeetingId) {
    return (
      <main className="min-h-screen bg-[#f8f6f2] p-4 flex items-center justify-center" dir={dir}>
        <div className="max-w-md w-full rounded-2xl border border-stone-200 bg-white p-6 text-center space-y-3">
          <Coffee size={36} className="mx-auto text-stone-400" />
          <h1 className="text-lg font-bold">{t('s4.familyMeet.room.finishedOrChangedTitle')}</h1>
          <p className="text-xs text-stone-500">{t('s4.familyMeet.room.finishedOrChangedSubtitle')}</p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Link
              className="meeting-button"
              to={FAMILY_ARCHIVE_PATH + '&meeting=' + encodeURIComponent(invitationMeetingId)}
            >
              {t('s4.familyMeet.room.openMeetingCard')}
            </Link>
            <button type="button" className="meeting-button" onClick={onBack}>
              {t('s4.familyMeet.room.backToStudio')}
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <div
      dir={dir}
      style={containerStyle}
      className="fixed inset-x-0 z-[70] flex flex-col overflow-hidden bg-slate-950 text-white"
    >
      <Helmet>
        <title>{meeting?.title || (isAr ? 'اجتماع العائلة' : 'Family Meeting')} · Famo</title>
        <meta name="robots" content="noindex" />
      </Helmet>

      {/* 1) Compact Unified Header (Minimize + Attendees + Invite Share + End) */}
      <header className="shrink-0 flex items-center justify-between gap-2 px-2.5 sm:px-4 py-2 border-b border-white/10 bg-slate-900/90 backdrop-blur">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={handleLeaveRoomCompletely}
            className="h-9 w-9 rounded-full flex items-center justify-center hover:bg-white/10 text-slate-200 shrink-0"
            title={isAr ? 'مغادرة اللقاء' : 'Leave Meeting'}
          >
            <ArrowLeft size={18} className="rtl:rotate-180" />
          </button>
          {onMinimize && (
            <button
              type="button"
              onClick={onMinimize}
              className="h-9 w-9 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20 text-slate-100 shrink-0"
              title={isAr ? 'تصغير والرجوع لاحقاً' : 'Minimize'}
            >
              <Minimize2 size={15} />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-xs sm:text-sm font-extrabold text-white truncate" dir="auto">
              {meeting?.title || family.name || (isAr ? 'اجتماع العائلة' : 'Family Meeting')}
            </h1>
            <div className="flex items-center gap-2 text-[10px] text-slate-400">
              {meeting ? (
                <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span dir="ltr">{elapsed}</span>
                </span>
              ) : (
                <span>{isAr ? 'في انتظار البدء' : 'Waiting to start'}</span>
              )}
              <span>•</span>
              <span>
                {isAr
                  ? `على المنصة: ${onStagePeople.length}`
                  : `On stage: ${onStagePeople.length}`}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Attendees Button (Point #8 & #11) */}
          <button
            type="button"
            onClick={() => setShowAttendees(true)}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 h-8 text-xs font-bold text-white hover:bg-white/20"
          >
            <Users size={14} className="text-sky-300" />
            <span>{totalAttendeesCount}</span>
          </button>

          {/* Direct Share Invite Button (Point #10) */}
          {meeting && (
            <button
              type="button"
              onClick={handleShareInvite}
              disabled={sharingInvite}
              className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 h-8 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
              title={isAr ? 'إرسال دعوة حضور' : 'Share invite'}
            >
              {copiedInvite ? <Check size={14} /> : <Share2 size={14} />}
              <span className="hidden sm:inline">{isAr ? 'دعوة' : 'Invite'}</span>
            </button>
          )}

          {meeting && leader && (
            <button
              type="button"
              onClick={() => setConfirmation({ action: 'end' })}
              className="rounded-full bg-rose-600 hover:bg-rose-500 px-2.5 h-8 text-[11px] font-bold text-white"
            >
              {isAr ? 'إنهاء' : 'End'}
            </button>
          )}
        </div>
      </header>

      {/* Banners: Alerts, Invited to Stage, Pending Hand Requests (Point #9) */}
      <div className="shrink-0">
        {media.error && (
          <div className="px-3 py-1.5 bg-rose-50 text-rose-700 text-[11px] border-b border-rose-200" role="alert">
            {mediaMessage(media.error)}
          </div>
        )}
        {error && (
          <div className="px-3 py-1.5 bg-rose-50 text-rose-700 text-[11px] border-b border-rose-200 flex items-center justify-between gap-2" role="alert">
            <span>{meetingError(error)}</span>
            <button type="button" onClick={refresh} className="underline font-bold">
              {isAr ? 'إعادة' : 'Retry'}
            </button>
          </div>
        )}
        {recording?.local?.status === 'recording' && (
          <div className="px-3 py-1 bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center gap-1.5">
            <Disc size={13} className="animate-pulse" />
            {isAr ? 'جاري تسجيل الاجتماع (سيُحفظ 48 ساعة)' : 'Recording in progress (saved 48h)'}
          </div>
        )}
        {savingRec && (
          <div className="px-3 py-1 bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center gap-1.5">
            <Loader2 size={13} className="animate-spin" />
            {isAr ? 'جاري حفظ التسجيل في الأرشيف...' : 'Saving recording to archive...'}
          </div>
        )}

        {/* Member received invitation from Leader/Moderator */}
        {myStageInvited && !joinedStage && meeting && (
          <div className="px-3 py-2 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-emerald-900">
              {isAr ? 'تمت دعوتك للمشاركة على مقعد الصوت/الفيديو!' : 'You are invited to join the stage!'}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleEnterStage}
                className="rounded-lg bg-emerald-600 text-white px-3 py-1 text-[11px] font-bold"
              >
                {isAr ? 'قبول المشاركة' : 'Accept'}
              </button>
              <button
                type="button"
                onClick={() => presenceAction('cancel_request')}
                className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px]"
              >
                {isAr ? 'رفض' : 'Decline'}
              </button>
            </div>
          </div>
        )}

        {/* Leader/Moderator sees pending Raise Hand / Stage Requests with Accept/Decline (Point #9) */}
        {moderator && pendingRequests.length > 0 && meeting && (
          <div className="px-3 py-1.5 bg-amber-50 border-b border-amber-200 flex items-center gap-2 overflow-x-auto text-xs">
            <Hand size={14} className="text-amber-700 shrink-0" />
            {pendingRequests.map((req) => (
              <div
                key={req.user_id}
                className="inline-flex items-center gap-1.5 rounded-full bg-white border border-amber-300 ps-2 pe-1 py-0.5 shrink-0"
              >
                <span className="font-bold text-stone-800">{req.display_name}</span>
                <button
                  type="button"
                  onClick={() => presenceAction('approve_stage', req.user_id)}
                  className="rounded-full bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-bold"
                >
                  {isAr ? 'قبول' : 'Accept'}
                </button>
                <button
                  type="button"
                  onClick={() => presenceAction('decline_stage', req.user_id)}
                  className="rounded-full bg-rose-100 text-rose-700 px-2 py-0.5 text-[10px] font-bold"
                >
                  {isAr ? 'رفض' : 'Decline'}
                </button>
              </div>
            ))}
          </div>
        )}

        <MeetingScreenStatus state={state} leader={moderator} />
        {finishedMeeting && (
          <div className="px-3 py-2 bg-stone-100 border-b flex items-center justify-between text-xs">
            <span>{isAr ? 'انتهى الاجتماع.' : 'Meeting ended.'}</span>
            <Link
              className="underline font-bold text-indigo-700"
              to={FAMILY_ARCHIVE_PATH + '&meeting=' + encodeURIComponent(finishedMeeting.id)}
            >
              {isAr ? 'فتح بطاقة اللقاء' : 'Open Meeting Card'}
            </Link>
          </div>
        )}
      </div>

      {/* 2) Coordinated Voice-Room Stage + Inline Integrated Live Chat (Points #7 & #8) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden bg-slate-950">
        {loading ? (
          <div className="flex-1 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            {t('s4.familyMeet.room.openingRoom')}
          </div>
        ) : !meeting ? (
          <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center text-center gap-4 bg-gradient-to-b from-slate-900 via-slate-950 to-slate-950">
            <div className="h-20 w-20 rounded-full bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shadow-[0_0_30px_rgba(16,185,129,0.2)]">
              <Coffee size={36} className="text-emerald-300" />
            </div>
            <h2 className="text-xl font-extrabold text-white">
              {t('s4.familyMeet.room.noActiveMeeting')}
            </h2>
            <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
              {leader
                ? t('s4.familyMeet.room.bringFamilyTogether')
                : t('s4.familyMeet.room.waitingForLeader')}
            </p>
            {leader ? (
              <button
                type="button"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm px-7 py-3 shadow-lg shadow-emerald-500/25 disabled:opacity-50"
                disabled={disabled}
                onClick={() => run('start')}
              >
                <LogIn size={18} />
                {t('s4.familyMeet.room.startMeeting')}
              </button>
            ) : (
              preparation
            )}
          </div>
        ) : (
          <>
            {/* Top / Left: Voice-Room Studio-Glass Stage & Tappable Empty Seat */}
            <div
              className={`shrink-0 lg:flex-1 ${
                keyboardOpen ? 'max-h-[26%]' : 'max-h-[45%]'
              } lg:max-h-full overflow-y-auto p-3 border-b lg:border-b-0 lg:border-e border-white/10 bg-gradient-to-b from-slate-900 via-slate-950 to-slate-950 space-y-2.5 transition-all`}
            >
              <MeetingSharedScreen state={state} userId={userId} leader={moderator} />

              <div className="flex items-center justify-between text-[11px] font-bold text-slate-300 px-1">
                <span>
                  {isAr
                    ? `المتحدثون على المنصة (${onStagePeople.length})`
                    : `On-Stage Speakers (${onStagePeople.length})`}
                </span>
                {moderator &&
                  onStagePeople.some((p) => p.user_id !== userId && !p.muted_by_leader) && (
                    <button
                      type="button"
                      disabled={muteAllBusy}
                      onClick={handleMuteAll}
                      className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300"
                    >
                      <VolumeX size={13} />
                      {isAr ? 'كتم الجميع' : 'Mute All'}
                    </button>
                  )}
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-3 gap-2.5">
                {onStagePeople.map((person) => {
                  const displayName = person.name || t('s4.familyMeet.room.familyMember');
                  const hasVideo = Boolean(person.camera && person.videoTrack);
                  return (
                    <div
                      key={person.user_id}
                      className={`relative rounded-2xl border backdrop-blur overflow-hidden flex flex-col items-center p-2 transition-all ${
                        person.speaking
                          ? 'bg-emerald-950/50 border-emerald-400 ring-2 ring-emerald-400/70 shadow-[0_0_20px_rgba(16,185,129,0.4)]'
                          : 'bg-white/5 border-white/10'
                      }`}
                    >
                      <div
                        className={`relative flex items-center justify-center overflow-hidden ${
                          hasVideo
                            ? 'w-full aspect-square max-h-24 rounded-xl bg-slate-800'
                            : `w-14 h-14 rounded-full bg-slate-800 mt-1 ${
                                person.speaking ? 'ring-2 ring-emerald-400' : 'ring-1 ring-white/20'
                              }`
                        }`}
                      >
                        {hasVideo ? (
                          <CameraTrack
                            track={person.videoTrack}
                            local={person.user_id === userId}
                            name={displayName}
                          />
                        ) : (
                          <img
                            src={person.avatar_url || '/default-avatar.svg'}
                            alt=""
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = '/default-avatar.svg';
                            }}
                          />
                        )}
                        <span
                          className={`absolute bottom-0.5 end-0.5 h-5 w-5 rounded-full flex items-center justify-center border border-slate-950 ${
                            person.microphone
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-rose-500 text-white'
                          }`}
                        >
                          {person.microphone ? <Mic size={10} /> : <MicOff size={10} />}
                        </span>
                      </div>

                      <div className="w-full mt-1.5 text-center truncate text-[11px] font-bold text-slate-100" dir="auto">
                        {person.role === 'leader' && (
                          <Crown size={11} className="inline text-amber-400 me-0.5" />
                        )}
                        {displayName}
                      </div>

                      {moderator &&
                        person.user_id !== userId &&
                        (data?.role === 'leader' || person.role !== 'leader') && (
                          <div className="w-full mt-1 flex items-center gap-1">
                            {person.muted_by_leader ? (
                              <button
                                type="button"
                                onClick={() => handleUnmute(person.user_id)}
                                className="flex-1 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-bold py-0.5"
                              >
                                {isAr ? 'إلغاء كتم' : 'Unmute'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => run('mute', person.user_id)}
                                className="flex-1 rounded-md bg-white/10 text-slate-200 text-[10px] font-bold py-0.5"
                              >
                                {isAr ? 'كتم' : 'Mute'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmation({
                                  action: 'remove',
                                  userId: person.user_id,
                                  name: displayName,
                                })
                              }
                              className="rounded-md bg-rose-500/20 text-rose-300 text-[10px] font-bold px-1.5 py-0.5"
                            >
                              ×
                            </button>
                          </div>
                        )}
                    </div>
                  );
                })}

                {/* Optimistic Connecting Seat Tile for Instant Tap Feedback */}
                {(joiningSeat || media.status === 'connecting' || pending === 'join') &&
                  !onStagePeople.some((p) => p.user_id === userId) && (
                    <div className="relative rounded-2xl border border-emerald-400/70 bg-emerald-950/40 ring-2 ring-emerald-400/50 flex flex-col items-center justify-center p-2 min-h-[92px] animate-pulse">
                      <div className="relative w-14 h-14 rounded-full bg-slate-800 overflow-hidden ring-2 ring-emerald-400 flex items-center justify-center">
                        <img
                          src={myPresence?.avatar_url || userProfile?.avatar_url || '/default-avatar.svg'}
                          alt=""
                          className="w-full h-full object-cover opacity-75"
                        />
                        <Loader2 className="w-5 h-5 text-emerald-300 animate-spin absolute" />
                      </div>
                      <span className="mt-1.5 text-[10px] font-bold text-emerald-300">
                        {isAr ? 'جاري الصعود...' : 'Joining...'}
                      </span>
                    </div>
                  )}

                {/* Tappable Empty Voice-Room Seat Slot */}
                {!joinedStage && !joiningSeat && pending !== 'join' && !data?.self?.removed && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      if (moderator || myStageInvited || myStageApproved) {
                        handleEnterStage();
                      } else {
                        presenceAction(myStageRequested ? 'cancel_request' : 'request_stage');
                      }
                    }}
                    className={`rounded-2xl border border-dashed flex flex-col items-center justify-center gap-1.5 p-2 min-h-[92px] transition-all disabled:opacity-50 ${
                      myStageRequested
                        ? 'border-amber-400/60 bg-amber-500/10 text-amber-200'
                        : 'border-white/25 bg-white/[0.04] hover:bg-emerald-500/10 hover:border-emerald-400/60 text-slate-200'
                    }`}
                  >
                    <span className="h-10 w-10 rounded-full border border-current/40 flex items-center justify-center">
                      {moderator || myStageInvited || myStageApproved ? (
                        <Mic size={16} />
                      ) : (
                        <Hand size={16} />
                      )}
                    </span>
                    <span className="text-[11px] font-bold">
                      {moderator || myStageInvited || myStageApproved
                        ? isAr
                          ? '+ مشاركة'
                          : '+ Join Seat'
                        : myStageRequested
                        ? isAr
                          ? 'تم الطلب'
                          : 'Requested'
                        : isAr
                        ? '+ طلب مقعد'
                        : '+ Request'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Bottom / Right: ALWAYS-VISIBLE Inline Integrated Live Chat (Point #7) */}
            <div className="flex-1 min-h-0 lg:max-w-[400px] lg:w-[400px] flex flex-col p-2.5 bg-slate-950 overflow-hidden">
              <MeetingLiveChat
                familyId={family.id}
                meetingId={meeting.id}
                userId={userId}
                open={true}
              />
            </div>
          </>
        )}
      </div>

      {/* 3) Always-Visible Unified Bottom Controls Bar (auto-hides on mobile when typing so chat stays above keyboard) */}
      {meeting && (
        <footer
          className={`shrink-0 ${
            keyboardOpen ? 'hidden lg:flex' : 'flex'
          } items-center justify-around gap-1.5 px-2.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] border-t border-white/10 bg-slate-900/95 backdrop-blur`}
        >
          {joinedStage ? (
            <button
              type="button"
              onClick={handleStepDownToListen}
              className="flex-1 max-w-[130px] h-10 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-1"
            >
              <Headphones size={15} />
              <span>{isAr ? 'استماع' : 'Listen'}</span>
            </button>
          ) : moderator || myStageInvited || myStageApproved ? (
            <button
              type="button"
              disabled={disabled || joiningSeat || data?.self?.removed}
              onClick={handleEnterStage}
              className="flex-1 max-w-[130px] h-10 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1 disabled:opacity-50"
            >
              {joiningSeat || pending === 'join' ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Mic size={15} />
              )}
              <span>
                {joiningSeat || pending === 'join'
                  ? isAr
                    ? 'جاري...'
                    : 'Joining...'
                  : isAr
                  ? 'مشاركة'
                  : 'Join Stage'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={disabled || data?.self?.removed}
              onClick={() =>
                presenceAction(myStageRequested ? 'cancel_request' : 'request_stage')
              }
              className={`flex-1 max-w-[140px] h-10 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1 border ${
                myStageRequested
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-emerald-500 border-emerald-500 text-slate-950'
              }`}
            >
              <Hand size={15} />
              <span>
                {myStageRequested
                  ? isAr
                    ? 'إلغاء الطلب'
                    : 'Cancel'
                  : isAr
                  ? 'طلب مشاركة'
                  : 'Request Stage'}
              </span>
            </button>
          )}

          {joinedStage && (
            <>
              <button
                type="button"
                disabled={media.status !== 'connected' || !!media.devicePending || media.mutedByLeader}
                onClick={() => state.device('microphone', !self?.microphone)}
                className={`h-10 w-10 rounded-full border flex items-center justify-center shrink-0 ${
                  self?.microphone
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                    : 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                }`}
                title={isAr ? 'مايك' : 'Mic'}
              >
                {self?.microphone ? <Mic size={18} /> : <MicOff size={18} />}
              </button>

              <button
                type="button"
                disabled={media.status !== 'connected' || !!media.devicePending}
                onClick={() => state.device('camera', !self?.camera)}
                className={`h-10 w-10 rounded-full border flex items-center justify-center shrink-0 ${
                  self?.camera
                    ? 'bg-indigo-500/25 border-indigo-400/60 text-indigo-200'
                    : 'bg-white/10 border-white/15 text-slate-300'
                }`}
                title={isAr ? 'كاميرا' : 'Camera'}
              >
                {self?.camera ? <Video size={18} /> : <VideoOff size={18} />}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowFiles(true)}
            className="h-10 px-3 rounded-full border border-white/15 bg-white/10 text-slate-100 text-xs font-bold inline-flex items-center gap-1"
            title={isAr ? 'ملفات وصور' : 'Files'}
          >
            <Folder size={16} />
            <span className="hidden sm:inline">{isAr ? 'ملفات' : 'Files'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMore(true)}
            className="h-10 px-3 rounded-full border border-white/15 bg-white/10 text-slate-100 text-xs font-bold inline-flex items-center gap-1"
          >
            <MoreHorizontal size={17} />
            <span className="hidden sm:inline">{isAr ? 'المزيد' : 'More'}</span>
          </button>
        </footer>
      )}

      {/* Attendees Drawer with "دعوة للمشاركة" button beside each listener (Point #8 & #11) */}
      <Dialog open={showAttendees} onOpenChange={setShowAttendees}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-md max-h-[80dvh] overflow-y-auto" dir={dir}>
          <DialogHeader>
            <DialogTitle>
              {isAr
                ? `الحاضرون في اللقاء (${totalAttendeesCount})`
                : `Meeting Attendees (${totalAttendeesCount})`}
            </DialogTitle>
            <DialogDescription>
              {isAr
                ? `المتحدثون على المنصة: ${onStagePeople.length} · المستمعون: ${Math.max(0, totalAttendeesCount - onStagePeople.length)}`
                : `On stage: ${onStagePeople.length} · Listening: ${Math.max(0, totalAttendeesCount - onStagePeople.length)}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {attendees.length === 0 ? (
              <p className="text-xs text-stone-500 py-4 text-center">
                {isAr ? 'لا يوجد حاضرون بعد.' : 'No attendees yet.'}
              </p>
            ) : (
              attendees.map((att) => (
                <div
                  key={att.user_id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 p-2.5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={att.avatar_url || '/default-avatar.svg'}
                      alt=""
                      className="w-8 h-8 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate flex items-center gap-1">
                        {att.role === 'leader' && <Crown size={12} className="text-amber-500" />}
                        <span>{att.display_name}</span>
                      </div>
                      <div className="text-[10px] text-stone-500">
                        {att.on_stage
                          ? isAr
                            ? 'مشارك على المنصة'
                            : 'On stage'
                          : isAr
                          ? 'مستمع'
                          : 'Listening'}
                      </div>
                    </div>
                  </div>
                  {moderator && !att.on_stage && att.user_id !== userId && (
                    <button
                      type="button"
                      onClick={() => presenceAction('invite_stage', att.user_id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 text-white px-2.5 py-1 text-[11px] font-bold shrink-0"
                    >
                      <UserPlus size={12} />
                      {att.stage_invited
                        ? isAr
                          ? 'تمت الدعوة'
                          : 'Invited'
                        : isAr
                        ? 'دعوة للمشاركة'
                        : 'Invite'}
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Secondary Controls ("More") with 48h Recording Quota & +1h Coins Purchase (Point #5) */}
      <Dialog open={showMore} onOpenChange={setShowMore}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-sm" dir={dir}>
          <DialogHeader>
            <DialogTitle>{isAr ? 'أدوات الاجتماع' : 'Meeting Tools'}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-2">
            {/* 48-Hour Recording Quota Card */}
            {moderator && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-rose-900">
                  <span className="inline-flex items-center gap-1">
                    <Disc size={14} />
                    {isAr ? 'تسجيل الاجتماع (48 ساعة)' : '48h Saved Recording'}
                  </span>
                  <span dir="ltr">
                    {recQuota ? `${recQuota.remaining_minutes}m` : '60m'}
                  </span>
                </div>
                <p className="text-[10px] text-rose-800/80">
                  {isAr
                    ? '60 دقيقة مجانية أسبوعياً تُحفظ 48 ساعة في الأرشيف. الساعة الإضافية بـ 500 عملة.'
                    : '60 free mins/week saved 48h in archive. Extra hour costs 500 Coins.'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {recording?.local?.status === 'recording' ? (
                    <button
                      type="button"
                      onClick={() => {
                        recording.stop();
                        setShowMore(false);
                      }}
                      className="flex-1 rounded-lg bg-rose-600 text-white py-1.5 text-xs font-bold inline-flex items-center justify-center gap-1"
                    >
                      <Square size={13} />
                      {isAr ? 'إيقاف وحفظ' : 'Stop & Save'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        !joinedStage ||
                        recording?.pending ||
                        (recQuota && recQuota.remaining_minutes <= 0)
                      }
                      onClick={() => {
                        setSavedRecId(null);
                        recording.start();
                        setShowMore(false);
                      }}
                      className="flex-1 rounded-lg bg-rose-600 text-white py-1.5 text-xs font-bold inline-flex items-center justify-center gap-1 disabled:opacity-50"
                    >
                      <Disc size={13} />
                      {isAr ? 'بدء التسجيل' : 'Start Recording'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={buyingHour}
                    onClick={handleBuyExtraHour}
                    className="rounded-lg border border-amber-300 bg-amber-50 text-amber-900 px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <Coins size={12} />
                    {isAr ? '+1 ساعة (500)' : '+1h (500)'}
                  </button>
                </div>
              </div>
            )}

            {self?.camera && state.switchCamera && (
              <button
                className="meeting-button justify-start"
                onClick={() => {
                  state.switchCamera();
                  setShowMore(false);
                }}
              >
                <RefreshCw size={16} />
                {isAr ? 'تبديل الكاميرا (أمامية / خلفية)' : 'Switch Camera'}
              </button>
            )}
            <MeetingScreenControls
              state={state}
              userId={userId}
              leader={moderator}
              participants={onStagePeople}
            />
            <MeetingBackgroundControl state={state} />
            <button
              className="meeting-button justify-start"
              onClick={() => {
                setShowNotes(true);
                setShowMore(false);
              }}
            >
              {t('s4.familyMeet.room.notes')}
            </button>
            <button
              className="meeting-button justify-start text-rose-700"
              onClick={() => {
                setShowMore(false);
                handleLeaveRoomCompletely();
              }}
            >
              <LogOut size={16} />
              {isAr ? 'مغادرة الاجتماع نهائياً' : 'Leave Room Completely'}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showFiles && !!meeting} onOpenChange={setShowFiles}>
        <DialogContent className="meeting-content-dialog w-[calc(100vw-1rem)] max-w-lg" dir={dir}>
          <DialogHeader>
            <DialogTitle>{isAr ? 'الصور والملفات المشاركة' : 'Shared Images & Files'}</DialogTitle>
            <DialogDescription>
              {isAr
                ? 'ارفع صوراً أو مستندات لتظهر فوراً لجميع الحاضرين وفي أرشيف اللقاء.'
                : 'Upload images or documents visible to all attendees and saved in archive.'}
            </DialogDescription>
          </DialogHeader>
          {meeting && (
            <MeetingFiles familyId={family.id} meetingId={meeting.id} canUpload={true} />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={showNotes && !!meeting} onOpenChange={setShowNotes}>
        <DialogContent className="meeting-content-dialog w-[calc(100vw-1rem)] max-w-lg" dir={dir}>
          <DialogHeader>
            <DialogTitle>{t('s4.familyMeet.room.sharedNotesTitle')}</DialogTitle>
            <DialogDescription>{t('s4.familyMeet.room.sharedNotesDesc')}</DialogDescription>
          </DialogHeader>
          {meeting && <MeetingNotes familyId={family.id} meetingId={meeting.id} />}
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
    </div>
  );
}
