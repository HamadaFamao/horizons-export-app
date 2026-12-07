import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  ChevronDown,
  RefreshCw,
  Lock,
  Plus,
  Star,
  Volume2,
  Clock,
  MonitorUp,
  Eye,
  EyeOff,
  Minus,
  Gift,
  SlidersHorizontal,
  Loader2,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import BroadcastVideo from './BroadcastVideo';
import {
  MULTI_SEAT_SLOT_LAYOUTS,
  resolveSeatSlots,
  resolveStageLayout,
  resolveVisibleSeatCount,
} from '@/lib/broadcastStageLayout';
import { formatLiveDuration } from '@/lib/liveUx';
import './stage-composer.css';

const GAMING_PIP_STORAGE_KEY = 'famo_gaming_pip_v1';

function readGamingPipState() {
  try {
    const raw = localStorage.getItem(GAMING_PIP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        visible: parsed?.visible !== false,
        xPct: Number.isFinite(parsed?.xPct) ? Math.max(10, Math.min(90, parsed.xPct)) : 80,
        yPct: Number.isFinite(parsed?.yPct) ? Math.max(18, Math.min(82, parsed.yPct)) : 70,
        size: Number.isFinite(parsed?.size) ? Math.max(72, Math.min(220, parsed.size)) : 112,
      };
    }
  } catch {
    // Ignore storage read failure
  }
  return { visible: true, xPct: 80, yPct: 70, size: 112 };
}

export default function BroadcastStage({
  state,
  media,
  isHost = false,
  preLive = false,
  onSelect,
  selfId,
  onDevice,
  deviceBusy,
  onLeaveSeat,
  onSwitchCamera,
  pkActive = false,
  now = Date.now(),
  onRequestSeat,
  onOpenGuests,
  onToggleSeatLock,
  onSpotlight,
  onDoubleTapLike,
  onStopScreenShare,
  isGaming = false,
  seatGifts = {},
  onGiftSeat,
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const lastTapRef = useRef(0);
  const stageContainerRef = useRef(null);
  const pipGestureRef = useRef(null);
  const [pipState, setPipState] = useState(() => readGamingPipState());
  const [pipFocused, setPipFocused] = useState(false);
  const [guestControlsOpen, setGuestControlsOpen] = useState(false);
  const guestControlsTimerRef = useRef(null);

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

  useEffect(() => {
    try {
      localStorage.setItem(GAMING_PIP_STORAGE_KEY, JSON.stringify(pipState));
    } catch {
      // Ignore storage write error
    }
  }, [pipState]);
  const { mode, primary, all } = resolveStageLayout(state);
  const b = state.broadcast;
  const fallback =
    b.cover_url ||
    state.channelCover ||
    state.host.avatar_url ||
    '/branding/famo-mark-approved-transparent.png';

  const { maxGuestSeats, slots } = resolveSeatSlots(state);
  const stageMode = pkActive ? 'solo' : mode;
  const showSeatSlots = !pkActive && MULTI_SEAT_SLOT_LAYOUTS.has(mode);
  const targetSlots = resolveVisibleSeatCount(mode, maxGuestSeats);
  const occupiedGuestCount = preLive ? 0 : Math.max(0, primary.length - 1);
  const emptySlotBudget = showSeatSlots ? Math.max(0, targetSlots - occupiedGuestCount) : 0;

  const emptyOrLockedSlots = showSeatSlots
    ? slots.filter((s) => !s.guest).slice(0, emptySlotBudget)
    : [];

  const totalRenderedTiles = (preLive ? 1 : primary.length) + emptyOrLockedSlots.length;

  const tile = (person, main = false) => {
    const mediaTrack = media.tracks.find((tTrack) => tTrack.identity === person.identity);
    const sleeping =
      person.host &&
      !b.host_away &&
      Date.parse(b.host_navigation_until) > Date.now() &&
      !mediaTrack?.track;
    const paused = person.host && (b.host_away || b.state === 'reconnecting');
    const own = person.user_id === selfId;
    const isAudioOnly = !person.host && Boolean(person.audio_only);
    const isCamBlocked = !person.host && Boolean(person.camera_blocked);
    const camera =
      paused || isAudioOnly || isCamBlocked
        ? false
        : own
          ? media.camera
          : mediaTrack?.camera;
    const mic =
      paused || person.mic_blocked
        ? false
        : own
          ? media.mic
          : mediaTrack?.mic;
    const artwork = person.host
      ? fallback
      : person.avatar_url || '/branding/famo-mark-approved-transparent.png';
    const turnRem =
      !person.host && person.seat_expires_at
        ? Math.max(0, Math.ceil((Date.parse(person.seat_expires_at) - now) / 1000))
        : null;
    const isSpotlit = !person.host && b.main_stage_user_id === person.user_id;
    const isOwnGuest = own && !person.host;
    const seatGiftTotal = Number(seatGifts?.[person.user_id] || 0);

    return (
      <article
        key={person.user_id}
        data-participant-id={person.user_id}
        data-host={person.host || undefined}
        data-main={main || undefined}
        data-audio-only={isAudioOnly || undefined}
        className={main ? 'broadcast-main' : 'broadcast-layout-tile'}
        onClick={(e) => {
          if (e.target.closest('button,a,input,select,textarea')) return;
          if (isOwnGuest && !preLive && onDevice && !paused) {
            e.stopPropagation();
            setGuestControlsOpen((v) => !v);
            return;
          }
          if (!(own && totalRenderedTiles === 1)) {
            onSelect?.(person);
          }
        }}
      >
        {(paused || sleeping) && !preLive ? (
          <div className="broadcast-recovery">
            <img src={fallback} alt="" />
            <p role="status">
              {sleeping
                ? t('s3.stage.person_briefly_outside', { name: person.name })
                : b.host_away
                  ? t('s3.stage.person_away', { name: person.name })
                  : t('s3.stage.person_reconnecting', { name: person.name })}
            </p>
            <small>
              {sleeping
                ? t('s3.stage.media_sleeping')
                : b.host_away
                  ? t('s3.stage.camera_mic_paused')
                  : t('s3.stage.waiting_connection')}
            </small>
          </div>
        ) : camera && mediaTrack?.track ? (
          <BroadcastVideo track={mediaTrack.track} local={!!mediaTrack.local} />
        ) : (
          <div className="live-camera-placeholder">
            <img src={artwork} alt="" />
            <div>
              {isAudioOnly ? <Volume2 size={24} className="text-sky-300" /> : <CameraOff size={24} />}
              <strong>
                {isAudioOnly
                  ? isAr
                    ? 'مقعد صوتي فقط'
                    : 'Audio Seat'
                  : isCamBlocked
                    ? isAr
                      ? 'الكاميرا متوقفة'
                      : 'Camera paused'
                    : camera === false
                      ? t('s3.stage.camera_off')
                      : camera
                        ? t('s3.stage.connecting_video')
                        : t('s3.stage.connecting_media')}
              </strong>
              <small>
                {mic
                  ? t('s3.stage.audio_on')
                  : mic === false
                    ? t('s3.stage.mic_is_off')
                    : t('s3.stage.audio_updating')}
              </small>
              {isOwnGuest && !preLive && !guestControlsOpen && (
                <small className="live-guest-tap-hint">
                  {isAr ? 'اضغط على صورتك للتحكم بالصوت والكاميرا' : 'Tap your tile for cam & mic'}
                </small>
              )}
            </div>
          </div>
        )}

        {turnRem !== null && (
          <span className="live-seat-turn-pill" data-urgent={turnRem <= 15 || undefined}>
            <Clock size={10} aria-hidden="true" />
            <span>{formatLiveDuration(turnRem)}</span>
          </span>
        )}

        {isHost && !person.host && !pkActive && person.connected && typeof onSpotlight === 'function' && (
          <button
            type="button"
            className="live-tile-spotlight-btn"
            aria-pressed={isSpotlit}
            title={isSpotlit ? t('s3.participantCard.reclaimMainStage') : t('s3.participantCard.giveMainStage')}
            aria-label={isSpotlit ? t('s3.participantCard.reclaimMainStage') : t('s3.participantCard.giveMainStage')}
            onClick={(e) => {
              e.stopPropagation();
              onSpotlight(person.user_id, !isSpotlit);
            }}
          >
            <Star size={12} className={isSpotlit ? 'fill-current' : ''} />
          </button>
        )}

        <button
          type="button"
          className="live-participant-label"
          disabled={!onSelect}
          onClick={() => onSelect?.(person)}
        >
          <img src={person.avatar_url || '/default-avatar.svg'} alt="" />
          <span>
            {!person.host && person.seat ? `#${person.seat} ` : ''}
            {person.name} · {person.host ? t('s3.stage.role_host') : t('s3.stage.role_guest')}
          </span>
          {!own && mic === false && (
            <MicOff className="live-device-off" size={14} aria-label={t('s3.stage.mic_off')} />
          )}
          {!own && camera === false && !isAudioOnly && (
            <CameraOff className="live-device-off" size={14} aria-label={t('s3.stage.camera_off')} />
          )}
        </button>

        {!person.host && !preLive && (
          <button
            type="button"
            className="live-seat-gift-badge"
            data-testid="guest-seat-gift-counter"
            disabled={own || typeof onGiftSeat !== 'function'}
            title={isAr ? 'دعم الهدايا لهذا المقعد' : 'Seat gift support'}
            onClick={(e) => {
              e.stopPropagation();
              if (!own) onGiftSeat?.(person.user_id);
            }}
          >
            <Gift size={11} aria-hidden="true" />
            <span>{seatGiftTotal >= 1000 ? `${(seatGiftTotal / 1000).toFixed(1).replace(/\.0$/, '')}K` : seatGiftTotal.toLocaleString()}</span>
          </button>
        )}

        {isOwnGuest && !preLive && onDevice && !paused && (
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
            <SlidersHorizontal size={12} aria-hidden="true" />
          </button>
        )}

        {own && onDevice && !paused && preLive && person.host && (
          <div className="live-tile-devices" aria-label={t('s3.stage.your_media_controls')}>
            {!isAudioOnly && (
              <button
                type="button"
                aria-label={camera ? t('s3.stage.turn_camera_off') : t('s3.stage.turn_camera_on')}
                aria-pressed={!!camera}
                disabled={!!deviceBusy || media.status !== 'connected' || isCamBlocked}
                onClick={() => onDevice('camera', !camera)}
              >
                {camera ? <Camera size={18} /> : <CameraOff size={18} />}
              </button>
            )}
            <button
              type="button"
              aria-label={mic ? t('s3.stage.mute_mic') : t('s3.stage.turn_mic_on')}
              aria-pressed={!!mic}
              disabled={!!deviceBusy || media.status !== 'connected' || (!!state.self?.mic_blocked && !mic)}
              onClick={() => onDevice('mic', !mic)}
            >
              {mic ? <Mic size={18} /> : <MicOff size={18} />}
            </button>
            {onSwitchCamera && !isAudioOnly && (
              <button
                type="button"
                aria-label={t('s3.stage.switch_camera')}
                disabled={!!deviceBusy || !camera}
                onClick={onSwitchCamera}
              >
                <RefreshCw size={16} />
              </button>
            )}
          </div>
        )}
      </article>
    );
  };

  const renderSlot = ({ seat, locked }) => {
    const canTap = !preLive && (isHost ? (locked ? typeof onToggleSeatLock === 'function' : typeof onOpenGuests === 'function') : !locked && typeof onRequestSeat === 'function');
    return (
      <article
        key={`slot-${seat}`}
        data-seat-slot={seat}
        data-locked={locked || undefined}
        className="broadcast-layout-tile live-seat-slot"
      >
        <button
          type="button"
          className="live-seat-slot-btn"
          disabled={!canTap}
          onClick={() => {
            if (isHost) {
              if (locked) onToggleSeatLock?.(seat, false);
              else onOpenGuests?.();
            } else if (!locked) {
              onRequestSeat?.();
            }
          }}
        >
          <span className="live-seat-slot-icon">
            {locked ? <Lock size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
          </span>
          <small>
            {locked
              ? isAr
                ? `مقعد ${seat} مغلق`
                : `Seat ${seat} locked`
              : isHost
                ? isAr
                  ? `مقعد ${seat}`
                  : `Seat ${seat}`
                : isAr
                  ? `صعود #${seat}`
                  : `Join #${seat}`}
          </small>
        </button>
      </article>
    );
  };

  const visible = preLive ? all.filter((p) => p.host) : primary;
  const ownGuestPerson = !preLive && !isHost ? visible.find((p) => p.user_id === selfId && !p.host) : null;
  const totalGuestsRendered = Math.max(1, totalRenderedTiles - 1);
  const screenTrackEntry = !preLive ? media.tracks.find((item) => item.screenTrack) : null;
  const hostPerson = visible.find((p) => p.host) || all.find((p) => p.host);
  const hostCameraTrack = hostPerson
    ? media.tracks.find((item) => item.identity === hostPerson.identity && item.camera && item.track)
    : null;

  const renderGuestFloatingDock = () => {
    if (!ownGuestPerson || !guestControlsOpen || !onDevice) return null;
    const isAudioOnly = Boolean(ownGuestPerson.audio_only);
    const isCamBlocked = Boolean(ownGuestPerson.camera_blocked);
    const camOn = !isAudioOnly && !isCamBlocked && Boolean(media.camera);
    const micOn = !ownGuestPerson.mic_blocked && Boolean(media.mic);
    const mediaReady = media.status === 'connected';
    return (
      <div
        className="live-guest-floating-dock"
        data-testid="guest-floating-controls"
        role="toolbar"
        aria-label={t('s3.stage.your_media_controls')}
        onClick={(e) => e.stopPropagation()}
      >
        {!mediaReady && (
          <span className="live-guest-dock-connecting">
            <Loader2 size={13} className="live-spin" />
            <span>{isAr ? 'جاري التوصيل...' : 'Connecting...'}</span>
          </span>
        )}
        {!isAudioOnly && (
          <button
            type="button"
            aria-label={camOn ? t('s3.stage.turn_camera_off') : t('s3.stage.turn_camera_on')}
            aria-pressed={camOn}
            disabled={!!deviceBusy || !mediaReady || isCamBlocked}
            onClick={() => {
              bumpGuestControlsTimer();
              onDevice('camera', !camOn);
            }}
          >
            {camOn ? <Camera size={17} /> : <CameraOff size={17} />}
          </button>
        )}
        <button
          type="button"
          aria-label={micOn ? t('s3.stage.mute_mic') : t('s3.stage.turn_mic_on')}
          aria-pressed={micOn}
          disabled={!!deviceBusy || !mediaReady || (!!state.self?.mic_blocked && !micOn)}
          onClick={() => {
            bumpGuestControlsTimer();
            onDevice('mic', !micOn);
          }}
        >
          {micOn ? <Mic size={17} /> : <MicOff size={17} />}
        </button>
        {onSwitchCamera && !isAudioOnly && (
          <button
            type="button"
            aria-label={t('s3.stage.switch_camera')}
            disabled={!!deviceBusy || !camOn}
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
    );
  };

  const handleStageClickCapture = (e) => {
    if (preLive || typeof onDoubleTapLike !== 'function') return;
    if (e.target.closest('button,a,input,select,textarea')) return;
    const tapNow = Date.now();
    if (tapNow - lastTapRef.current < 320) {
      lastTapRef.current = 0;
      onDoubleTapLike(e.clientX);
    } else {
      lastTapRef.current = tapNow;
    }
  };

  const touchDistance = (touches) => {
    const a = touches[0];
    const bTouch = touches[1];
    if (!a || !bTouch) return 0;
    return Math.hypot(a.clientX - bTouch.clientX, a.clientY - bTouch.clientY);
  };

  const handlePipPointerDown = (e) => {
    if (!isHost) return;
    if (e.target.closest('button')) return;
    if (e.pointerType === 'touch' && pipGestureRef.current?.pinching) return;
    e.stopPropagation();
    setPipFocused(true);
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
    pipGestureRef.current = {
      dragging: true,
      pinching: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originXPct: pipState.xPct,
      originYPct: pipState.yPct,
    };
  };

  const handlePipPointerMove = (e) => {
    const g = pipGestureRef.current;
    if (!g?.dragging || g.pinching || g.pointerId !== e.pointerId) return;
    const rect = stageContainerRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    const dxPct = ((e.clientX - g.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - g.startY) / rect.height) * 100;
    setPipState((prev) => ({
      ...prev,
      xPct: Math.max(10, Math.min(90, g.originXPct + dxPct)),
      yPct: Math.max(18, Math.min(82, g.originYPct + dyPct)),
    }));
  };

  const handlePipPointerUp = (e) => {
    if (pipGestureRef.current?.pointerId === e.pointerId) {
      pipGestureRef.current = null;
    }
  };

  const handlePipTouchStart = (e) => {
    if (!isHost) return;
    if (e.touches.length === 2) {
      e.stopPropagation();
      pipGestureRef.current = {
        pinching: true,
        dragging: false,
        startDist: Math.max(20, touchDistance(e.touches)),
        startSize: pipState.size,
      };
    }
  };

  const handlePipTouchMove = (e) => {
    const g = pipGestureRef.current;
    if (!isHost || !g?.pinching || e.touches.length < 2) return;
    e.preventDefault();
    e.stopPropagation();
    const dist = touchDistance(e.touches);
    const ratio = dist / g.startDist;
    const nextSize = Math.round(Math.max(72, Math.min(220, g.startSize * ratio)));
    setPipState((prev) => ({ ...prev, size: nextSize }));
  };

  const handlePipTouchEnd = (e) => {
    if (pipGestureRef.current?.pinching && e.touches.length < 2) {
      pipGestureRef.current = null;
    }
  };

  if (screenTrackEntry?.screenTrack) {
    return (
      <div className="broadcast-stage" ref={stageContainerRef} onClick={handleStageClickCapture}>
        <div className="live-screen-stage">
          <BroadcastVideo
            track={screenTrackEntry.screenTrack}
            local={Boolean(screenTrackEntry.local)}
          />
          <div className="live-screen-badge">
            <MonitorUp size={13} />
            <span>{isGaming ? (isAr ? '🎮 بث اللعبة' : '🎮 Game Screen') : isAr ? 'مشاركة الشاشة' : 'Screen Share'}</span>
            {isHost && hostCameraTrack?.track && (
              <button
                type="button"
                className="live-screen-pip-toggle"
                data-testid="gaming-pip-toggle-btn"
                onClick={() => setPipState((prev) => ({ ...prev, visible: !prev.visible }))}
              >
                {pipState.visible ? <EyeOff size={11} /> : <Eye size={11} />}
                <span>{pipState.visible ? (isAr ? 'إخفاء الكاميرا' : 'Hide Cam') : isAr ? 'إظهار الكاميرا' : 'Show Cam'}</span>
              </button>
            )}
            {isHost && typeof onStopScreenShare === 'function' && (
              <button type="button" onClick={onStopScreenShare}>
                {isAr ? 'إيقاف' : 'Stop'}
              </button>
            )}
          </div>
          {hostCameraTrack?.track && pipState.visible && (
            <div
              className="live-screen-pip live-screen-pip-circle"
              data-testid="gaming-host-pip-bubble"
              data-focused={pipFocused || undefined}
              style={{
                left: `${pipState.xPct}%`,
                top: `${pipState.yPct}%`,
                width: `${pipState.size}px`,
                height: `${pipState.size}px`,
                transform: 'translate(-50%, -50%)',
              }}
              onPointerDown={handlePipPointerDown}
              onPointerMove={handlePipPointerMove}
              onPointerUp={handlePipPointerUp}
              onPointerCancel={handlePipPointerUp}
              onTouchStart={handlePipTouchStart}
              onTouchMove={handlePipTouchMove}
              onTouchEnd={handlePipTouchEnd}
            >
              <div className="live-screen-pip-circle-inner">
                <BroadcastVideo track={hostCameraTrack.track} local={Boolean(hostCameraTrack.local)} />
              </div>
              {isHost && (
                <div className="live-screen-pip-controls" role="group" aria-label={isAr ? 'تحكم نافذة الكاميرا' : 'Camera bubble controls'}>
                  <button
                    type="button"
                    aria-label={isAr ? 'تصغير الكاميرا' : 'Shrink camera'}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPipState((prev) => ({ ...prev, size: Math.max(72, prev.size - 18) }));
                    }}
                  >
                    <Minus size={11} />
                  </button>
                  <button
                    type="button"
                    aria-label={isAr ? 'تكبير الكاميرا' : 'Enlarge camera'}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPipState((prev) => ({ ...prev, size: Math.min(220, prev.size + 18) }));
                    }}
                  >
                    <Plus size={11} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        {renderGuestFloatingDock()}
      </div>
    );
  }

  return (
    <div className="broadcast-stage" onClick={handleStageClickCapture}>
      <div
        style={{
          '--guest-count': totalGuestsRendered,
          '--max-seats': maxGuestSeats,
          '--rail-rows': Math.max(2, totalGuestsRendered),
          '--rt-rows': Math.max(2, Math.ceil(totalGuestsRendered / 2)),
        }}
        data-anchor={b.stage_presentation?.anchor || 'right'}
        data-count={totalRenderedTiles}
        className={'broadcast-layout live-composed-stage live-composed-' + stageMode}
      >
        {visible.map((p, i) => tile(p, i === 0))}
        {emptyOrLockedSlots.map((slot) => renderSlot(slot))}
      </div>
      {renderGuestFloatingDock()}
    </div>
  );
}
