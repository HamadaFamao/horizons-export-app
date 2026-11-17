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
}) {
  const { t, i18n } = useTranslation();
  const [playerMusicBlocked, setPlayerMusicBlocked] = useState(() =>
    Boolean(roomMusicPlayer?.autoplayBlocked)
  );

  useEffect(() => {
    if (!roomMusicPlayer || typeof roomMusicPlayer.subscribe !== 'function') return undefined;
    return roomMusicPlayer.subscribe((snap) => {
      setPlayerMusicBlocked(Boolean(snap?.autoplayBlocked));
    });
  }, []);

  const showMusicPrompt = Boolean(musicAutoplayBlocked || playerMusicBlocked);
  const showVoiceBar =
    status === 'connecting' ||
    status === 'reconnecting' ||
    status === 'error' ||
    (status === 'connected' && audioBlocked);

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
    <div dir={dir} className="shrink-0 flex flex-col">
      {showVoiceBar && (
        <div
          role="status"
          className="voice-connection-status"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '10px 12px',
            background: '#fff7e6',
            color: '#68480c',
            fontSize: 13,
            flexShrink: 0,
          }}
        >
          <span>{voiceMessage}</span>
          {status === 'connected' && audioBlocked && (
            <button
              type="button"
              onClick={onEnableAudio}
              style={{
                padding: '8px 12px',
                border: '1px solid #99751b',
                borderRadius: 8,
                fontWeight: 700,
                flexShrink: 0,
                cursor: 'pointer',
              }}
            >
              {t('s2.roomCore.enableAudio')}
            </button>
          )}
          {status === 'error' && (
            <button
              type="button"
              onClick={onRetry}
              style={{
                padding: '8px 12px',
                border: '1px solid #99751b',
                borderRadius: 8,
                fontWeight: 700,
                flexShrink: 0,
                cursor: 'pointer',
              }}
            >
              {t('s2.roomCore.retryAudio')}
            </button>
          )}
        </div>
      )}

      {showMusicPrompt && (
        <div
          role="status"
          className="voice-music-autoplay-status"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '8px 12px',
            background: '#ecfdf5',
            color: '#065f46',
            borderBottom: '1px solid #a7f3d0',
            fontSize: 13,
            flexShrink: 0,
          }}
        >
          <span>
            {t('s2.roomCore.tapToHearRoomMusic', { defaultValue: 'Tap to hear room music' })}
          </span>
          <button
            type="button"
            onClick={() => void handleEnableMusic()}
            style={{
              padding: '6px 12px',
              border: '1px solid #047857',
              background: '#10b981',
              color: '#022c22',
              borderRadius: 8,
              fontWeight: 700,
              flexShrink: 0,
              cursor: 'pointer',
            }}
          >
            {t('s2.roomCore.enableMusic', { defaultValue: 'Enable Music' })}
          </button>
        </div>
      )}
    </div>
  );
}
