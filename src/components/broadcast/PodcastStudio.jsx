import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  CameraOff,
  ChevronDown,
  Gift,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Palette,
  RefreshCw,
  SlidersHorizontal,
  SplitSquareHorizontal,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import BroadcastVideo from './BroadcastVideo';
import { resolveSeatSlots, resolveStageLayout } from '@/lib/broadcastStageLayout';
import './live-podcast-redesign.css';

const PODCAST_STAGE_STORAGE_KEY = 'famo_podcast_stage_v2';
export const PODCAST_MAX_GUESTS = 5;
export const PODCAST_SEAT_PRESETS = [
  { guests: 1, total: 2, labelAr: '٢ مقاعد (1+1)', labelEn: '2 Seats (1+1)' },
  { guests: 3, total: 4, labelAr: '٤ مقاعد (1+3)', labelEn: '4 Seats (1+3)' },
  { guests: 5, total: 6, labelAr: '٦ مقاعد (1+5)', labelEn: '6 Seats (1+5)' },
];

const STAGE_GRADES = {
  warm: {
    id: 'warm',
    labelAr: 'دافئ',
    labelEn: 'Warm',
    filter: 'contrast(1.06) saturate(1.12) sepia(0.08) brightness(1.02)',
    wash: 'rgba(245, 158, 11, 0.06)',
  },
  midnight: {
    id: 'midnight',
    labelAr: 'ليلي',
    labelEn: 'Midnight',
    filter: 'contrast(1.08) saturate(0.95) brightness(0.98)',
    wash: 'rgba(99, 102, 241, 0.09)',
  },
  broadcast: {
    id: 'broadcast',
    labelAr: 'إذاعي',
    labelEn: 'Studio',
    filter: 'contrast(1.07) saturate(1.06) brightness(1.03)',
    wash: 'rgba(14, 165, 233, 0.05)',
  },
  natural: {
    id: 'natural',
    labelAr: 'طبيعي',
    labelEn: 'Natural',
    filter: 'none',
    wash: null,
  },
};

function readStageConfig() {
  try {
    const raw = localStorage.getItem(PODCAST_STAGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        grade: STAGE_GRADES[parsed?.grade] ? parsed.grade : 'warm',
        showEmptySeats: parsed?.showEmptySeats !== undefined ? Boolean(parsed.showEmptySeats) : parsed?.dualSplit !== false,
      };
    }
  } catch {
    // Ignore storage read failure
  }
  return { grade: 'warm', showEmptySeats: true };
}

export default function PodcastStudio({
  state,
  media,
  isHost = false,
  preLive = false,
  selfId = null,
  onDevice,
  deviceBusy = '',
  onSwitchCamera,
  onLeaveSeat,
  seatGifts = {},
  onGiftSeat,
  onSelect,
  onOpenGuests,
  onRequestSeat,
  onToggleSeatLock,
  onConfigureSeats,
  onDoubleTapLike,
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const [stageCfg, setStageCfg] = useState(() => readStageConfig());
  const [gradeMenuOpen, setGradeMenuOpen] = useState(false);
  const [guestControlsOpen, setGuestControlsOpen] = useState(false);
  const lastTapRef = useRef(0);
  const guestControlsTimerRef = useRef(null);
  const wasOwnGuestRef = useRef(false);
  const ownGuestOnStage = !preLive && !isHost && Boolean(selfId && state?.guests?.some((g) => g.user_id === selfId));
  const ownGuestConnected = ownGuestOnStage && media?.status === 'connected';

  useEffect(() => {
    if (!ownGuestOnStage) {
      wasOwnGuestRef.current = false;
      setGuestControlsOpen(false);
      return;
    }
    if (ownGuestConnected && !wasOwnGuestRef.current) {
      wasOwnGuestRef.current = true;
      setGuestControlsOpen(true);
    }
  }, [ownGuestOnStage, ownGuestConnected]);

  useEffect(() => {
    clearTimeout(guestControlsTimerRef.current);
    if (guestControlsOpen) {
      guestControlsTimerRef.current = setTimeout(() => {
        setGuestControlsOpen(false);
      }, 6000);
    }
    return () => clearTimeout(guestControlsTimerRef.current);
  }, [guestControlsOpen]);

  const bumpGuestControlsTimer = () => {
    clearTimeout(guestControlsTimerRef.current);
    guestControlsTimerRef.current = setTimeout(() => {
      setGuestControlsOpen(false);
    }, 6000);
  };

  const updateStageCfg = (patch) => {
    setStageCfg((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PODCAST_STAGE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage write error
      }
      return next;
    });
  };

  const b = state?.broadcast || {};
  const people = resolveStageLayout(state).all;
  const grade = STAGE_GRADES[stageCfg.grade] || STAGE_GRADES.warm;

  const visiblePeople = preLive ? people.filter((p) => p.host) : people;
  const ownGuestPerson = !preLive && !isHost
    ? visiblePeople.find((p) => selfId && p.user_id === selfId && !p.host)
    : null;
  const maxPodcastGuests = Math.max(1, Math.min(PODCAST_MAX_GUESTS, Number(b.max_guest_seats || 3)));
  const activeSpeakers = new Set(Array.isArray(media?.activeSpeakers) ? media.activeSpeakers : []);
  const allSeatSlots = resolveSeatSlots({
    ...state,
    broadcast: { ...b, max_guest_seats: maxPodcastGuests },
  }).slots;
  const emptySeatSlots = stageCfg.showEmptySeats
    ? allSeatSlots.filter((sl) => preLive || !sl.guest)
    : [];
  const totalSlots = Math.min(6, visiblePeople.length + emptySeatSlots.length);
  const slotsKey = String(Math.max(1, totalSlots));

  const handleStageClickCapture = (e) => {
    if (preLive || typeof onDoubleTapLike !== 'function') return;
    if (e.target.closest('button,a,input,select,textarea')) return;
    const now = Date.now();
    if (now - lastTapRef.current < 320) {
      lastTapRef.current = 0;
      onDoubleTapLike(e.clientX);
    } else {
      lastTapRef.current = now;
    }
  };

  return (
    <section
      className="live-podcast-stage"
      data-testid="podcast-studio-stage"
      aria-label={t('s3.podcastStudio.aria_label', { defaultValue: 'Podcast Studio' })}
      onClick={handleStageClickCapture}
    >
      <div
        className="podcast-stage-grid"
        data-slots={slotsKey}
        style={{ '--podcast-stage-grade': grade.filter }}
      >
        {visiblePeople.map((p) => {
          const trk = media?.tracks?.find((item) => item.identity === p.identity);
          const paused = Boolean(p.host && (b.host_away || b.state === 'reconnecting'));
          const own = Boolean(selfId && p.user_id === selfId);
          const isAudioOnly = !p.host && Boolean(p.audio_only);
          const isCamBlocked = !p.host && Boolean(p.camera_blocked);
          const camOn = paused || isAudioOnly || isCamBlocked ? false : Boolean(own ? media?.camera : trk?.camera) && Boolean(trk?.track);
          const micOn = paused || p.mic_blocked ? false : Boolean(own ? media?.mic : trk?.mic);
          const avatarSrc = p.avatar_url || (p.host ? b.cover_url : null) || '/default-avatar.svg';
          const roleLabel = p.host
            ? t('s3.podcastStudio.role_host', { defaultValue: isAr ? 'المذيع' : 'Host' })
            : t('s3.podcastStudio.role_guest', { defaultValue: isAr ? 'ضيف' : 'Guest' });
          const isOwnGuest = own && !p.host && !preLive && typeof onDevice === 'function' && !paused;
          const seatGiftTotal = Number(seatGifts?.[p.user_id] || 0);
          const isSpeaking = Boolean(micOn && (activeSpeakers.size ? activeSpeakers.has(p.identity) : false));

          return (
            <article
              key={p.user_id || p.identity}
              className="podcast-tile"
              data-host={p.host || undefined}
              data-audio-only={isAudioOnly || undefined}
              data-mic-on={micOn || undefined}
              data-speaking={isSpeaking || undefined}
              onClick={(e) => {
                if (e.target.closest('button,a,input,select,textarea')) return;
                if (isOwnGuest) {
                  e.stopPropagation();
                  setGuestControlsOpen((v) => !v);
                }
              }}
            >
              {camOn ? (
                <BroadcastVideo track={trk.track} local={Boolean(trk.local)} />
              ) : (
                <div className="podcast-tile-avatar">
                  <div className="podcast-avatar-ring" data-speaking={isSpeaking || undefined}>
                    <img src={avatarSrc} alt="" />
                  </div>
                  <small>
                    {isAudioOnly ? <Mic size={13} aria-hidden="true" /> : <CameraOff size={13} aria-hidden="true" />}
                    <span>
                      {paused
                        ? t('s3.podcastStudio.paused', { defaultValue: isAr ? 'متوقف مؤقتاً' : 'Paused' })
                        : isAudioOnly
                          ? (isAr ? 'صوتي فقط' : 'Audio seat')
                          : t('s3.podcastStudio.camera_off', { defaultValue: isAr ? 'الكاميرا مغلقة' : 'Camera off' })}
                    </span>
                  </small>
                  {isOwnGuest && !guestControlsOpen && (
                    <small className="live-guest-tap-hint">
                      {isAr ? 'اضغط على صورتك للتحكم بالصوت والكاميرا' : 'Tap your tile for cam & mic'}
                    </small>
                  )}
                </div>
              )}

              {grade.wash && (
                <div className="podcast-tile-wash" style={{ background: grade.wash }} aria-hidden="true" />
              )}

              {!p.host && !preLive && (
                <button
                  type="button"
                  className="live-seat-gift-badge"
                  data-testid="guest-seat-gift-counter"
                  disabled={own || typeof onGiftSeat !== 'function'}
                  title={isAr ? 'دعم الهدايا لهذا المقعد' : 'Seat gift support'}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!own) onGiftSeat?.(p.user_id);
                  }}
                >
                  <Gift size={9} aria-hidden="true" />
                  <span>{seatGiftTotal >= 1000 ? `${(seatGiftTotal / 1000).toFixed(1).replace(/\.0$/, '')}K` : seatGiftTotal.toLocaleString()}</span>
                </button>
              )}

              {isOwnGuest && (
                <button
                  type="button"
                  className="live-seat-controls-hint"
                  data-testid="guest-controls-toggle-hint"
                  data-open={guestControlsOpen || undefined}
                  aria-expanded={guestControlsOpen}
                  aria-label={
                    guestControlsOpen
                      ? isAr
                        ? 'إخفاء أزرار الصوت والكاميرا'
                        : 'Hide mic and camera controls'
                      : isAr
                        ? 'إظهار أزرار الصوت والكاميرا'
                        : 'Show mic and camera controls'
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    setGuestControlsOpen((v) => !v);
                  }}
                >
                  <SlidersHorizontal size={10} aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                className="podcast-tile-pill"
                data-host={p.host || undefined}
                disabled={!onSelect}
                onClick={() => onSelect?.(p)}
              >
                <img src={avatarSrc} alt="" />
                <span>
                  {p.name || roleLabel} · {roleLabel}
                </span>
                {!micOn && <MicOff size={12} className="text-rose-400 shrink-0" aria-hidden="true" />}
              </button>
            </article>
          );
        })}

        {emptySeatSlots.map((slot) => {
          const locked = !preLive && Boolean(slot.locked);
          const seatTestId = slot.seat === 1 ? 'podcast-empty-guest-slot' : `podcast-empty-guest-slot-${slot.seat}`;
          return (
            <div
              key={`podcast-seat-${slot.seat}`}
              className="podcast-empty-slot-wrap"
              data-locked={locked || undefined}
            >
              <button
                type="button"
                className="podcast-empty-slot"
                data-testid={seatTestId}
                data-locked={locked || undefined}
                disabled={preLive || (locked && !isHost)}
                onClick={() => {
                  if (preLive) return;
                  if (locked) {
                    if (isHost) onToggleSeatLock?.(slot.seat, false);
                    return;
                  }
                  if (isHost) onOpenGuests?.();
                  else onRequestSeat?.();
                }}
              >
                <span className="podcast-empty-slot-icon">
                  {locked ? <Lock size={19} /> : preLive ? <Mic size={19} /> : <UserPlus size={19} />}
                </span>
                <strong>
                  {locked
                    ? (isAr ? `مقعد #${slot.seat} مقفل` : `Seat #${slot.seat} Locked`)
                    : preLive
                      ? (isAr ? `مقعد الضيف #${slot.seat}` : `Guest Seat #${slot.seat}`)
                      : isHost
                        ? (isAr ? `دعوة ضيف #${slot.seat}` : `Invite Guest #${slot.seat}`)
                        : (isAr ? `طلب مقعد #${slot.seat}` : `Request Seat #${slot.seat}`)}
                </strong>
                {totalSlots <= 4 && (
                  <small>
                    {locked
                      ? (isHost ? (isAr ? 'اضغط لفتح المقعد' : 'Tap to unlock seat') : (isAr ? 'مغلق حالياً' : 'Locked by host'))
                      : (isAr ? 'انضمام صوت أو فيديو' : 'Join with mic or camera')}
                  </small>
                )}
              </button>
              {!preLive && isHost && typeof onToggleSeatLock === 'function' && (
                <button
                  type="button"
                  className="podcast-seat-lock-btn"
                  aria-label={locked ? (isAr ? `فتح مقعد ${slot.seat}` : `Unlock seat ${slot.seat}`) : (isAr ? `قفل مقعد ${slot.seat}` : `Lock seat ${slot.seat}`)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSeatLock(slot.seat, !locked);
                  }}
                >
                  <Lock size={12} aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {(isHost || (!preLive && visiblePeople.length === 1)) && (
        <div className="podcast-grade-bar" data-testid="podcast-studio-controls">
          <button
            type="button"
            className="podcast-grade-toggle"
            aria-expanded={gradeMenuOpen}
            onClick={() => setGradeMenuOpen((v) => !v)}
          >
            {isHost ? <Users size={13} aria-hidden="true" /> : <Palette size={13} aria-hidden="true" />}
            <span>
              {isHost
                ? (isAr ? `المقاعد (${1 + maxPodcastGuests}) · الاستوديو` : `Seats (${1 + maxPodcastGuests}) · Studio`)
                : (isAr ? 'إضاءة الاستوديو' : 'Studio Light')}
            </span>
          </button>

          {gradeMenuOpen && (
            <div className="podcast-grade-popover" role="group" aria-label={isAr ? 'إعدادات البودكاست' : 'Studio options'}>
              {isHost && typeof onConfigureSeats === 'function' && (
                <div className="podcast-seat-presets" role="group" aria-label={isAr ? 'عدد مقاعد البودكاست' : 'Podcast seat capacity'}>
                  {PODCAST_SEAT_PRESETS.map((preset) => (
                    <button
                      key={preset.guests}
                      type="button"
                      aria-pressed={maxPodcastGuests === preset.guests}
                      onClick={() => onConfigureSeats(preset.guests)}
                    >
                      {isAr ? preset.labelAr : preset.labelEn}
                    </button>
                  ))}
                </div>
              )}
              <div className="podcast-grade-row">
                {Object.values(STAGE_GRADES).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={stageCfg.grade === g.id}
                    onClick={() => updateStageCfg({ grade: g.id })}
                  >
                    {isAr ? g.labelAr : g.labelEn}
                  </button>
                ))}
                {isHost && (
                  <button
                    type="button"
                    aria-pressed={stageCfg.showEmptySeats}
                    onClick={() => updateStageCfg({ showEmptySeats: !stageCfg.showEmptySeats })}
                  >
                    <SplitSquareHorizontal size={11} className="inline me-1" aria-hidden="true" />
                    {stageCfg.showEmptySeats
                      ? (isAr ? 'إظهار المقاعد الفارغة' : 'Show Empty Seats')
                      : (isAr ? 'المشاركون فقط' : 'Occupied Only')}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {ownGuestPerson && guestControlsOpen && typeof onDevice === 'function' && !(b.host_away || b.state === 'reconnecting') && (
        <div
          className="live-guest-floating-dock"
          data-testid="guest-floating-controls"
          role="toolbar"
          aria-label={t('s3.stage.your_media_controls')}
          onClick={(e) => e.stopPropagation()}
        >
          {media?.status !== 'connected' && (
            <span className="live-guest-dock-connecting">
              <Loader2 size={13} className="live-spin" />
              <span>{isAr ? 'جاري التوصيل...' : 'Connecting...'}</span>
            </span>
          )}
          {!ownGuestPerson.audio_only && (
            <button
              type="button"
              aria-label={media?.camera ? t('s3.stage.turn_camera_off') : t('s3.stage.turn_camera_on')}
              aria-pressed={!ownGuestPerson.camera_blocked && Boolean(media?.camera)}
              disabled={!!deviceBusy || media?.status !== 'connected' || Boolean(ownGuestPerson.camera_blocked)}
              onClick={() => {
                bumpGuestControlsTimer();
                onDevice('camera', !media?.camera);
              }}
            >
              {!ownGuestPerson.camera_blocked && media?.camera ? <Camera size={17} /> : <CameraOff size={17} />}
            </button>
          )}
          <button
            type="button"
            aria-label={media?.mic ? t('s3.stage.mute_mic') : t('s3.stage.turn_mic_on')}
            aria-pressed={!ownGuestPerson.mic_blocked && Boolean(media?.mic)}
            disabled={!!deviceBusy || media?.status !== 'connected' || (!!state.self?.mic_blocked && !media?.mic)}
            onClick={() => {
              bumpGuestControlsTimer();
              onDevice('mic', !media?.mic);
            }}
          >
            {!ownGuestPerson.mic_blocked && media?.mic ? <Mic size={17} /> : <MicOff size={17} />}
          </button>
          {onSwitchCamera && !ownGuestPerson.audio_only && (
            <button
              type="button"
              aria-label={t('s3.stage.switch_camera')}
              disabled={!!deviceBusy || !media?.camera}
              onClick={() => {
                bumpGuestControlsTimer();
                onSwitchCamera();
              }}
            >
              <RefreshCw size={15} />
            </button>
          )}
          {onLeaveSeat && (
            <button
              type="button"
              className="live-seat-exit"
              aria-label={t('s3.stage.leave_seat_aria')}
              title={t('s3.stage.leave_seat_title')}
              disabled={!!deviceBusy}
              onClick={() => {
                setGuestControlsOpen(false);
                onLeaveSeat();
              }}
            >
              <ChevronDown size={17} />
            </button>
          )}
          <button
            type="button"
            className="live-guest-dock-close"
            aria-label={isAr ? 'إغلاق أدوات المقعد' : 'Close controls'}
            onClick={() => setGuestControlsOpen(false)}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </section>
  );
}
