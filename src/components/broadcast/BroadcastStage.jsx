import React, { useRef } from 'react';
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
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const lastTapRef = useRef(0);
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

    return (
      <article
        key={person.user_id}
        data-participant-id={person.user_id}
        data-host={person.host || undefined}
        data-main={main || undefined}
        data-audio-only={isAudioOnly || undefined}
        className={main ? 'broadcast-main' : 'broadcast-layout-tile'}
        onClick={(e) => {
          if (!e.target.closest('button,a,input,select,textarea') && !(own && totalRenderedTiles === 1)) {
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

        {own && onDevice && !paused && (preLive || !person.host) && (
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
            {onLeaveSeat && (
              <button
                type="button"
                className="live-seat-exit"
                aria-label={t('s3.stage.leave_seat_aria')}
                title={t('s3.stage.leave_seat_title')}
                disabled={!!deviceBusy}
                onClick={onLeaveSeat}
              >
                <ChevronDown size={17} />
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
  const totalGuestsRendered = Math.max(1, totalRenderedTiles - 1);
  const screenTrackEntry = !preLive ? media.tracks.find((item) => item.screenTrack) : null;
  const hostPerson = visible.find((p) => p.host) || all.find((p) => p.host);
  const hostCameraTrack = hostPerson
    ? media.tracks.find((item) => item.identity === hostPerson.identity && item.camera && item.track)
    : null;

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

  if (screenTrackEntry?.screenTrack) {
    return (
      <div className="broadcast-stage" onClick={handleStageClickCapture}>
        <div className="live-screen-stage">
          <BroadcastVideo
            track={screenTrackEntry.screenTrack}
            local={Boolean(screenTrackEntry.local)}
          />
          <div className="live-screen-badge">
            <MonitorUp size={13} />
            <span>{isAr ? 'مشاركة الشاشة' : 'Screen Share'}</span>
            {isHost && typeof onStopScreenShare === 'function' && (
              <button type="button" onClick={onStopScreenShare}>
                {isAr ? 'إيقاف' : 'Stop'}
              </button>
            )}
          </div>
          {hostCameraTrack?.track && (
            <div className="live-screen-pip">
              <BroadcastVideo track={hostCameraTrack.track} local={Boolean(hostCameraTrack.local)} />
            </div>
          )}
        </div>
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
    </div>
  );
}
