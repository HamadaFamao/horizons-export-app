import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  FlipHorizontal2,
  Mic,
  Music,
  RefreshCw,
  Eye,
  Users,
  LayoutGrid,
  Shield,
  ShieldCheck,
  Image,
  MessageCircle,
  Download,
  Moon,
  Power,
  Radio,
  Sparkles,
  LogOut,
  Maximize2,
  Megaphone,
  Volume2,
  VolumeX,
  Target,
  BarChart3,
  MonitorUp,
  MonitorOff,
  Globe,
  Link2,
  Lock,
  Loader2,
} from 'lucide-react';
import TriviaGameIcon from '@/components/games/TriviaGameIcon';
import LiveAppearance from './LiveAppearance';
import LiveWelcomeEditor from './LiveWelcomeEditor';
import { readBroadcastDiagnostics } from '@/lib/broadcastDiagnostics';
import { useGiftAudio } from '@/contexts/GiftAudioContext';

const SLOW_MODE_PRESETS = [0, 5, 10, 15, 30, 60];
const VISIBILITY_INFO = [
  {
    id: 'public',
    Icon: Globe,
    ar: 'عام',
    en: 'Public',
    arHelp: 'يظهر في صفحة البث المباشر الرئيسية والجميع يستطيع الدخول والمشاهدة.',
    enHelp: 'Listed in Live Discovery so anyone can find and join.',
  },
  {
    id: 'unlisted',
    Icon: Link2,
    ar: 'غير مدرج',
    en: 'Unlisted',
    arHelp: 'لا يظهر في البحث أو القائمة العامة، ولا يدخله إلا من يملك الرابط أو الدعوة.',
    enHelp: 'Hidden from discovery feeds; anyone with the link can join.',
  },
  {
    id: 'private',
    Icon: Lock,
    ar: 'خاص',
    en: 'Private',
    arHelp: 'مغلق ولا يدخله إلا المصرّح لهم أو من تدعوهم شخصيًا.',
    enHelp: 'Invite-only; locked to explicitly approved users.',
  },
];

export default function ClassicStudioTools({
  state,
  userId,
  media,
  isHost,
  publisher,
  canPlayMusic = false,
  connected,
  busy,
  deviceBusy,
  preLive,
  setPanel,
  setAudienceView,
  onCamera,
  onMic,
  onSwitch,
  onToggleMirror,
  onAway,
  onEnd,
  onAppearance,
  sessionCover,
  setSessionCover,
  pkDiagnostics,
  pkEntryRef,
  onLeave,
  leaveDisabled,
  onToggleChrome,
  chromeHidden,
  onOpenTrivia,
  triviaActive = false,
  pkActive = false,
  canModerate = false,
  onChatSettings,
  onScreenShare,
  onChangeVisibility,
  visibilityBusy = false,
}) {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const giftAudio = useGiftAudio();
  const giftAudioStatus = isHost
    ? giftAudio.hostMuted
      ? t('phase8.gift_audio.host_muted_all', { defaultValue: 'Muted for all' })
      : t('phase8.gift_audio.host_active_all', { defaultValue: 'On for all' })
    : giftAudio.hostMuted
      ? giftAudio.personalOverride === 'unmuted'
        ? t('phase8.gift_audio.personal_unmuted_badge', { defaultValue: 'On (only you)' })
        : t('phase8.gift_audio.host_muted_by_host', { defaultValue: 'Muted by host' })
      : giftAudio.personalOverride === 'muted'
        ? t('phase8.gift_audio.personal_muted_badge', { defaultValue: 'Muted (only you)' })
        : t('phase8.gift_audio.host_active_badge', { defaultValue: 'Gift audio on' });
  const onGiftAudioToggle = () => {
    if (isHost) {
      void giftAudio.toggleHostMute();
    } else {
      giftAudio.togglePersonalMute();
    }
  };
  const giftAudioButton = (
    <button
      type="button"
      disabled={giftAudio.busy || !giftAudio.contextId}
      aria-pressed={!giftAudio.effectiveMuted}
      onClick={onGiftAudioToggle}
    >
      {giftAudio.effectiveMuted ? <VolumeX /> : <Volume2 />}
      <span>
        {t('phase8.gift_audio.studio_label', { defaultValue: 'Gift & Vehicle Audio' })}{' '}
        <small>{giftAudioStatus}</small>
      </span>
    </button>
  );

  const b = state.broadcast;
  const paused = isHost && (b.host_away || b.state === 'reconnecting');
  const diagnostic =
    import.meta.env.DEV || new URLSearchParams(location.search).get('liveDiagnostics') === '1';
  const exportTrace = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ version: 1, samples: readBroadcastDiagnostics(), pk: pkDiagnostics?.() || [] }, null, 2)], {
        type: 'application/json',
      })
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'famo-live-lifecycle.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const qualityLabel =
    media.status === 'connected'
      ? media.quality && media.quality !== 'unknown'
        ? t(`s3.studioTools.quality_${media.quality}`, { defaultValue: media.quality })
        : t('s3.studioTools.live')
      : t(`s3.studioTools.status_${media.status}`, { defaultValue: media.status });

  const canDisplayShare =
    isHost &&
    !pkActive &&
    typeof onScreenShare === 'function';

  const slowModeVal = Number(b.slow_mode_seconds || 0);
  const historyVisible = b.chat_history_visible !== false;

  return (
    <section className="classic-studio-tools">
      <div className="classic-studio-status">
        <Radio size={15} />
        <span>
          {media.status === 'connected' ? t('s3.studioTools.connected') : t('s3.studioTools.connecting')} · {qualityLabel}
        </span>
      </div>

      {publisher && <h3>{t('s3.studioTools.cameraAndAudio')}</h3>}
      {publisher && (
        <div className="classic-control-grid" aria-label={t('s3.studioTools.cameraAndMicAria')}>
          <button disabled={!connected || !!deviceBusy || !!paused} aria-pressed={media.camera} onClick={onCamera}>
            <Camera />
            <span>
              {t('s3.studioTools.camera')} <small>{media.camera ? t('s3.studioTools.on') : t('s3.studioTools.off')}</small>
            </span>
          </button>
          <button
            disabled={!connected || !!deviceBusy || !!paused || !!state.self?.mic_blocked}
            aria-pressed={media.mic}
            onClick={onMic}
          >
            <Mic />
            <span>
              {t('s3.studioTools.microphone')} <small>{media.mic ? t('s3.studioTools.on') : t('s3.studioTools.off')}</small>
            </span>
          </button>
          <button disabled={!connected || !!deviceBusy || !media.camera} onClick={onSwitch}>
            <RefreshCw />
            <span>{t('s3.studioTools.flipCamera')}</span>
          </button>
          {onToggleMirror && (
            <button
              type="button"
              data-testid="classic-tools-mirror-btn"
              disabled={!connected || !!deviceBusy || !media.camera}
              aria-pressed={Boolean(media.videoFilter?.mirror)}
              onClick={onToggleMirror}
            >
              <FlipHorizontal2 />
              <span>
                {isAr ? 'وضع المرآة' : 'Mirror Camera'}{' '}
                <small>{media.videoFilter?.mirror ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'متوقف' : 'OFF'}</small>
              </span>
            </button>
          )}
          {(isHost || canPlayMusic) && (
            <button disabled={!connected || !!b.host_away} onClick={() => setPanel('music')}>
              <Music />
              <span>
                {t('s3.studioTools.musicLibrary')}
                {media.musicPlaying && (
                  <>
                    {' '}
                    <small>{t('s3.studioTools.playing')}</small>
                  </>
                )}
              </span>
            </button>
          )}
          <button disabled={!connected || !!b.host_away} onClick={() => setPanel('audio')}>
            <Radio />
            <span>{t('s3.studioTools.audioEffects')}</span>
          </button>
          <button disabled={!connected || !!b.host_away} onClick={() => setPanel('soundboard')}>
            <Volume2 />
            <span>{isAr ? 'لوحة المؤثرات' : 'Soundboard'}</span>
          </button>
          {canDisplayShare && (
            <button
              disabled={!connected || !!b.host_away}
              aria-pressed={Boolean(media.screenSharing)}
              onClick={onScreenShare}
            >
              {media.screenSharing ? <MonitorOff /> : <MonitorUp />}
              <span>
                {isAr ? 'مشاركة الشاشة' : 'Screen Share'}{' '}
                <small>{media.screenSharing ? (isAr ? 'نشطة' : 'ON') : isAr ? 'إيقاف' : 'OFF'}</small>
              </span>
            </button>
          )}
          {giftAudioButton}
        </div>
      )}

      {publisher && <h3>{t('s3.studioTools.presentation')}</h3>}
      {isHost && (
        <details>
          <summary>
            <MessageCircle />
            {t('s3.studioTools.welcomeMessage')}
          </summary>
          <LiveWelcomeEditor id={b.id} />
        </details>
      )}

      <div className="classic-control-grid">
        {isHost && (
          <button
            onClick={() => {
              setPanel(null);
              setAudienceView(true);
            }}
          >
            <Eye />
            <span>{t('s3.studioTools.audienceView')}</span>
          </button>
        )}
        {publisher && (
          <button className="live-tool-tile--filters" disabled={!connected || !!b.host_away} onClick={() => setPanel('filters')}>
            <Sparkles />
            <span>{t('s3.studioTools.filters')}</span>
          </button>
        )}
        {isHost && (
          <button className="live-tool-tile--layout" onClick={() => setPanel('layout')}>
            <LayoutGrid />
            <span>{t('s3.studioTools.stageComposer')}</span>
          </button>
        )}
        {isHost && (
          <button className="live-tool-tile--goal" onClick={() => setPanel('goal')}>
            <Target />
            <span>{isAr ? 'هدف الهدايا' : 'Gift Goal'}</span>
          </button>
        )}
        {(canModerate || b.qa_enabled || Boolean(b.active_poll)) && (
          <button className="live-tool-tile--poll" onClick={() => setPanel('interact')}>
            <BarChart3 />
            <span>{isAr ? 'استطلاع وأسئلة' : 'Polls & Q&A'}</span>
          </button>
        )}
        {typeof onOpenTrivia === 'function' && (
          <button
            type="button"
            className="live-tool-tile--dash"
            data-testid="broadcast-open-trivia-btn"
            disabled={Boolean(pkActive) || Boolean(b?.host_away)}
            aria-pressed={Boolean(triviaActive)}
            onClick={() => {
              setPanel(null);
              onOpenTrivia();
            }}
          >
            <TriviaGameIcon className="w-6 h-6 shrink-0" live={Boolean(triviaActive)} />
            <span>
              {t('phase10.trivia.studioToolLabel', { defaultValue: 'Dash Quiz' })}
              {triviaActive && <small>{t('s2.gamesLobby.live', { defaultValue: 'LIVE' })}</small>}
            </span>
          </button>
        )}
      </div>

      {isHost && typeof onChangeVisibility === 'function' && (
        <div className="live-sheet-card mt-3">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <strong className="text-xs">{isAr ? 'خصوصية البث المباشر' : 'Live Visibility'}</strong>
            {visibilityBusy && <Loader2 size={14} className="live-spin text-sky-400" />}
          </div>
          <div className="live-sheet-chip-row">
            {VISIBILITY_INFO.map(({ id, Icon, ar, en }) => (
              <button
                key={id}
                type="button"
                className="live-sheet-chip inline-flex items-center gap-1"
                aria-pressed={(b.visibility || 'public') === id}
                disabled={busy || visibilityBusy || (pkActive && id !== (b.visibility || 'public'))}
                onClick={() => void onChangeVisibility(id)}
              >
                <Icon size={13} />
                <span>{isAr ? ar : en}</span>
              </button>
            ))}
          </div>
          <div className="live-visibility-helper mt-2">
            {pkActive
              ? isAr
                ? 'لا يمكن تبديل الخصوصية أثناء معركة PK النشطة.'
                : 'Privacy cannot change while a PK battle is active.'
              : (() => {
                  const cur = VISIBILITY_INFO.find((v) => v.id === (b.visibility || 'public')) || VISIBILITY_INFO[0];
                  return isAr ? cur.arHelp : cur.enHelp;
                })()}
          </div>
        </div>
      )}

      {canModerate && typeof onChatSettings === 'function' && (
        <div className="live-sheet-card mt-3">
          <strong className="text-xs">{isAr ? 'إعدادات الدردشة المباشرة' : 'Live Chat Settings'}</strong>
          <div>
            <small className="block text-[11px] text-slate-300 mb-1.5">
              {isAr ? 'الوضع البطيء للرسائل:' : 'Slow mode interval:'}
            </small>
            <div className="live-sheet-chip-row">
              {SLOW_MODE_PRESETS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={busy}
                  className="live-sheet-chip"
                  aria-pressed={slowModeVal === sec}
                  onClick={() => void onChatSettings({ slowModeSeconds: sec })}
                >
                  {sec === 0 ? (isAr ? 'إيقاف' : 'Off') : `${sec}${isAr ? 'ث' : 's'}`}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer">
            <span>{isAr ? 'إظهار سجل الدردشة للزوار الجدد' : 'Show chat history to new viewers'}</span>
            <input
              type="checkbox"
              disabled={busy}
              checked={historyVisible}
              onChange={(e) => void onChatSettings({ chatHistoryVisible: e.target.checked })}
            />
          </label>
        </div>
      )}

      {isHost && <div className="live-more-pk" ref={pkEntryRef} />}

      <h3>{t('s3.studioTools.peopleAndLive')}</h3>
      <div className="classic-control-grid">
        <button onClick={() => setPanel('audience')}>
          <Users />
          <span>{isHost ? t('s3.studioTools.audienceAndModeration') : t('s3.studioTools.peopleInLive')}</span>
        </button>
        {isHost && (
          <button onClick={() => setPanel('moderators')}>
            <Shield />
            <span>{t('s3.studioTools.channelModerators')}</span>
          </button>
        )}
        {isHost && diagnostic && (
          <button onClick={exportTrace}>
            <Download />
            <span>{t('s3.studioTools.qaTrace')}</span>
          </button>
        )}
      </div>

      <div className="classic-control-grid">
        {!publisher && giftAudioButton}
        {onToggleChrome && (
          <button aria-pressed={chromeHidden} onClick={onToggleChrome}>
            <Maximize2 />
            <span>{chromeHidden ? t('s3.studioTools.showControls') : t('s3.studioTools.focusOnVideo')}</span>
          </button>
        )}
        {!isHost && onLeave && (
          <button disabled={leaveDisabled} onClick={onLeave}>
            <LogOut />
            <span>{t('s3.studioTools.leaveLive')}</span>
          </button>
        )}
      </div>

      {isHost && <h3>{t('s3.studioTools.channel')}</h3>}
      {isHost && (
        <details>
          <summary>
            <Image />
            {t('s3.studioTools.channelLiveCover')}
          </summary>
          <LiveAppearance
            userId={userId}
            cover={(sessionCover ? b.cover_url : state.channelCover) || state.host.avatar_url}
            busy={busy || !!deviceBusy}
            sessionScope={sessionCover}
            onScope={setSessionCover}
            onChange={onAppearance}
          />
        </details>
      )}
      {isHost && (
        <div className="classic-control-grid">
          <button
            onClick={() => {
              setPanel(null);
              navigate(`/ads?format=promoted_room_live&broadcast=${b.id}`);
            }}
          >
            <Megaphone />
            <span>{t('phase6.live.promote_live', { defaultValue: 'Promote Live' })}</span>
          </button>
          <button
            onClick={() => {
              setPanel(null);
              navigate(`/ads?tab=delegations&broadcast=${b.id}`);
            }}
          >
            <ShieldCheck />
            <span>{t('s4.dualTrack.delegateToAgencyCta', { defaultValue: 'Delegate to Ad Agency' })}</span>
          </button>
        </div>
      )}
      {isHost && (
        <div className="classic-session-actions">
          {!preLive && !b.host_away && (
            <button className="classic-away-action" disabled={busy} onClick={onAway}>
              <Moon />
              <span>
                {t('s3.studioTools.stepAway')}
                <small>{t('s3.studioTools.cameraAndMicOff')}</small>
              </span>
            </button>
          )}
          <button className="classic-end-action live-tool-tile--end" onClick={onEnd}>
            <Power />
            <span>{t('s3.studioTools.endLive')}</span>
          </button>
        </div>
      )}
    </section>
  );
}
