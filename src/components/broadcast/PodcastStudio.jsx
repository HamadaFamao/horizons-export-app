import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  CameraOff,
  ChevronDown,
  Gift,
  Mic,
  MicOff,
  Palette,
  RefreshCw,
  SlidersHorizontal,
  SplitSquareHorizontal,
  UserPlus,
} from 'lucide-react';
import BroadcastVideo from './BroadcastVideo';
import { resolveStageLayout } from '@/lib/broadcastStageLayout';
import './live-podcast-redesign.css';

const PODCAST_STAGE_STORAGE_KEY = 'famo_podcast_stage_v2';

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
        dualSplit: parsed?.dualSplit !== false,
      };
    }
  } catch {
    // Ignore storage read failure
  }
  return { grade: 'warm', dualSplit: true };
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
  onDoubleTapLike,
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const [stageCfg, setStageCfg] = useState(() => readStageConfig());
  const [gradeMenuOpen, setGradeMenuOpen] = useState(false);
  const [guestControlsOpen, setGuestControlsOpen] = useState(false);
  const lastTapRef = useRef(0);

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
  const showEmptyGuestSlot = visiblePeople.length === 1 && stageCfg.dualSplit;
  const totalSlots = visiblePeople.length + (showEmptyGuestSlot ? 1 : 0);
  const slotsKey = totalSlots >= 5 ? 'many' : String(Math.max(1, totalSlots));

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
          const showGuestControls = isOwnGuest && (guestControlsOpen || (!camOn && !micOn));
          const seatGiftTotal = Number(seatGifts?.[p.user_id] || 0);

          return (
            <article
              key={p.user_id || p.identity}
              className="podcast-tile"
              data-host={p.host || undefined}
              data-speaking={micOn || undefined}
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
                  <img src={avatarSrc} alt="" />
                  <small>
                    <CameraOff size={13} aria-hidden="true" />
                    <span>
                      {paused
                        ? t('s3.podcastStudio.paused', { defaultValue: isAr ? 'متوقف مؤقتاً' : 'Paused' })
                        : t('s3.podcastStudio.camera_off', { defaultValue: isAr ? 'الكاميرا مغلقة' : 'Camera off' })}
                    </span>
                  </small>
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
                  <Gift size={11} aria-hidden="true" />
                  <span>{seatGiftTotal >= 1000 ? `${(seatGiftTotal / 1000).toFixed(1).replace(/\.0$/, '')}K` : seatGiftTotal.toLocaleString()}</span>
                </button>
              )}

              {isOwnGuest && !showGuestControls && (
                <button
                  type="button"
                  className="live-seat-controls-hint"
                  data-testid="guest-controls-toggle-hint"
                  aria-label={isAr ? 'إظهار أزرار الصوت والكاميرا' : 'Show mic and camera controls'}
                  onClick={(e) => {
                    e.stopPropagation();
                    setGuestControlsOpen(true);
                  }}
                >
                  <SlidersHorizontal size={12} aria-hidden="true" />
                </button>
              )}

              {showGuestControls && (
                <div
                  className="podcast-tile-devices"
                  data-testid="podcast-guest-device-controls"
                  aria-label={t('s3.stage.your_media_controls')}
                >
                  {!isAudioOnly && (
                    <button
                      type="button"
                      aria-label={camOn ? t('s3.stage.turn_camera_off') : t('s3.stage.turn_camera_on')}
                      aria-pressed={!!camOn}
                      disabled={!!deviceBusy || media?.status !== 'connected' || isCamBlocked}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDevice('camera', !camOn);
                      }}
                    >
                      {camOn ? <Camera size={16} /> : <CameraOff size={16} />}
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={micOn ? t('s3.stage.mute_mic') : t('s3.stage.turn_mic_on')}
                    aria-pressed={!!micOn}
                    disabled={!!deviceBusy || media?.status !== 'connected' || (!!state.self?.mic_blocked && !micOn)}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDevice('mic', !micOn);
                    }}
                  >
                    {micOn ? <Mic size={16} /> : <MicOff size={16} />}
                  </button>
                  {onSwitchCamera && !isAudioOnly && (
                    <button
                      type="button"
                      aria-label={t('s3.stage.switch_camera')}
                      disabled={!!deviceBusy || !camOn}
                      onClick={(e) => {
                        e.stopPropagation();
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
                      onClick={(e) => {
                        e.stopPropagation();
                        onLeaveSeat();
                      }}
                    >
                      <ChevronDown size={15} />
                    </button>
                  )}
                </div>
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

        {showEmptyGuestSlot && (
          <button
            type="button"
            className="podcast-empty-slot"
            data-testid="podcast-empty-guest-slot"
            disabled={preLive}
            onClick={() => {
              if (preLive) return;
              if (isHost) onOpenGuests?.();
              else onRequestSeat?.();
            }}
          >
            <span className="podcast-empty-slot-icon">
              {preLive ? <Mic size={22} /> : <UserPlus size={22} />}
            </span>
            <strong>
              {preLive
                ? isAr
                  ? 'مقعد الضيف #1'
                  : 'Guest Seat #1'
                : isHost
                  ? isAr
                    ? 'دعوة ضيف للبودكاست'
                    : 'Invite Podcast Guest'
                  : isAr
                    ? 'طلب الصعود للبودكاست'
                    : 'Request Guest Seat'}
            </strong>
            <small>
              {preLive
                ? isAr
                  ? 'بث ثنائي متكامل ملء الشاشة'
                  : 'Full-screen dual host & guest stage'
                : isAr
                  ? 'تقسيم متساوٍ بإضاءة استوديو موحدة'
                  : 'Edge-to-edge split with matched studio light'}
            </small>
          </button>
        )}
      </div>

      {!preLive && (isHost || visiblePeople.length === 1) && (
        <div className="podcast-grade-bar" data-testid="podcast-studio-controls">
          <button
            type="button"
            className="podcast-grade-toggle"
            aria-expanded={gradeMenuOpen}
            onClick={() => setGradeMenuOpen((v) => !v)}
          >
            <Palette size={13} aria-hidden="true" />
            <span>{isAr ? 'إضاءة الاستوديو' : 'Studio Light'}</span>
          </button>

          {gradeMenuOpen && (
            <div className="podcast-grade-popover" role="group" aria-label={isAr ? 'إعدادات البودكاست' : 'Studio options'}>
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
              {visiblePeople.length === 1 && (
                <button
                  type="button"
                  aria-pressed={stageCfg.dualSplit}
                  onClick={() => updateStageCfg({ dualSplit: !stageCfg.dualSplit })}
                >
                  <SplitSquareHorizontal size={11} className="inline me-1" aria-hidden="true" />
                  {stageCfg.dualSplit
                    ? isAr
                      ? 'وضع مقعدين'
                      : 'Dual Split'
                    : isAr
                      ? 'شاشة كاملة'
                      : 'Solo Full'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
