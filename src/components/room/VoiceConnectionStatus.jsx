import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { roomMusicPlayer } from '@/lib/roomMusic';

export function getLocalizedVoiceErrorKey(error) {
  const name = error?.name || '';
  const code = typeof error === 'string' ? error : error?.message || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return 's2.roomCore.audioBlockedBrowser';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 's2.roomCore.noMicFound';
  if (name === 'NotReadableError' || name === 'TrackStartError') return 's2.roomCore.micCouldNotStart';
  if (name === 'SecurityError' || code === 'voice_secure_context_required') return 's2.roomCore.micBlockedHttps';
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') return 's2.roomCore.micUnavailable';
  if (name === 'DeviceUnsupportedError' || name === 'NotSupportedError' || code === 'voice_media_unsupported') return 's2.roomCore.browserAudioUnsupported';
  if (code === 'room_admission_required' || (name === 'ConnectionError' && error?.reasonName === 'NotAllowed')) return 's2.roomCore.audioAccessUnconfirmed';
  if (code === 'voice_authority_unavailable' || code === 'voice_authority_stale') return 's2.roomCore.audioVerifyFailed';
  if (code === 'voice_context_retired') return 's2.liveRoom.voiceErrContextRetired';
  if (code === 'voice_not_connected') return 's2.liveRoom.voiceErrNotConnected';
  if (code === 'voice_publish_pending') return 's2.liveRoom.voiceErrPublishPending';
  if (code === 'voice_seat_required' || code === 'voice_publish_not_authorized') return 's2.liveRoom.voiceErrSeatRequired';
  if (code === 'voice_microphone_cancelled') return 's2.liveRoom.voiceErrCancelled';
  if (
    code === 'voice_reconnecting' ||
    name === 'NetworkError' ||
    name === 'TimeoutError' ||
    name === 'FunctionsFetchError' ||
    name === 'SignalReconnectError' ||
    name === 'ConnectionError'
  ) {
    return 's2.roomCore.audioNetworkRetry';
  }
  return 's2.roomCore.audioConnectRetry';
}

export default function VoiceConnectionStatus({
  status,
  error,
  onRetry,
  audioBlocked,
  onEnableAudio,
  musicAutoplayBlocked = false,
  onEnableMusicAudio = null,
  pauseBackdropBlur = false,
}) {
  const { t, i18n } = useTranslation();
  const [playerMusicBlocked, setPlayerMusicBlocked] = useState(() =>
    Boolean(roomMusicPlayer?.autoplayBlocked)
  );
  const isTransientStatus = status === 'connecting' || status === 'reconnecting';
  const [showTransient, setShowTransient] = useState(false);

  useEffect(() => {
    if (!roomMusicPlayer || typeof roomMusicPlayer.subscribe !== 'function') return undefined;
    return roomMusicPlayer.subscribe((snap) => {
      setPlayerMusicBlocked(Boolean(snap?.autoplayBlocked));
    });
  }, []);

  useEffect(() => {
    if (!isTransientStatus) {
      setShowTransient(false);
      return undefined;
    }
    const timer = setTimeout(() => {
      setShowTransient(true);
    }, 750);
    return () => clearTimeout(timer);
  }, [isTransientStatus, status]);

  const showMusicPrompt = Boolean(musicAutoplayBlocked || playerMusicBlocked);
  const showVoiceBar =
    status === 'error' ||
    (status === 'connected' && audioBlocked) ||
    (isTransientStatus && showTransient);

  if (!showVoiceBar && !showMusicPrompt) return null;

  const dir = typeof i18n.dir === 'function' ? i18n.dir() : 'ltr';

  const voiceMessage =
    status === 'connected' && audioBlocked
      ? t('s2.roomCore.tapToHearRoomAudio')
      : status === 'reconnecting'
        ? t('s2.roomCore.reconnectingRoomAudio', { defaultValue: 'Reconnecting room audio...' })
        : status === 'connecting'
          ? t('s2.roomCore.connectingRoomAudio')
          : status === 'error'
            ? t(getLocalizedVoiceErrorKey(error))
            : '';

  const handleEnableMusic = async () => {
    if (typeof onEnableMusicAudio === 'function') {
      await onEnableMusicAudio();
      return;
    }
    await roomMusicPlayer?.unlockAutoplay?.();
  };

  return (
    <div
      dir={dir}
      className="pointer-events-none fixed inset-x-3 top-14 z-40 flex flex-col items-center gap-1.5"
    >
      {showVoiceBar && (
        <div
          role="status"
          className={`voice-connection-status pointer-events-auto w-full max-w-md rounded-2xl border border-amber-200/80 bg-amber-50/95 px-3 py-2 text-xs sm:text-sm text-amber-900 shadow-lg ${
            pauseBackdropBlur ? '' : 'backdrop-blur-md '
          }flex items-center justify-between gap-3`}
        >
          <span className="min-w-0 truncate">{voiceMessage}</span>
          {status === 'connected' && audioBlocked && (
            <button
              type="button"
              onClick={onEnableAudio}
              className="shrink-0 rounded-lg border border-amber-700/60 bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-950 hover:bg-amber-200 transition"
            >
              {t('s2.roomCore.enableAudio')}
            </button>
          )}
          {status === 'error' && (
            <button
              type="button"
              onClick={onRetry}
              className="shrink-0 rounded-lg border border-amber-700/60 bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-950 hover:bg-amber-200 transition"
            >
              {t('s2.roomCore.retryAudio')}
            </button>
          )}
        </div>
      )}

      {showMusicPrompt && (
        <div
          role="status"
          className={`voice-music-autoplay-status pointer-events-auto w-full max-w-md rounded-2xl border border-emerald-200/80 bg-emerald-50/95 px-3 py-2 text-xs sm:text-sm text-emerald-900 shadow-lg ${
            pauseBackdropBlur ? '' : 'backdrop-blur-md '
          }flex items-center justify-between gap-3`}
        >
          <span className="min-w-0 truncate">
            {t('s2.roomCore.tapToHearRoomMusic', { defaultValue: 'Tap to hear room music' })}
          </span>
          <button
            type="button"
            onClick={() => void handleEnableMusic()}
            className="shrink-0 rounded-lg border border-emerald-700/60 bg-emerald-500 px-2.5 py-1 text-xs font-bold text-emerald-950 hover:bg-emerald-400 transition"
          >
            {t('s2.roomCore.enableMusic', { defaultValue: 'Enable Music' })}
          </button>
        </div>
      )}
    </div>
  );
}
