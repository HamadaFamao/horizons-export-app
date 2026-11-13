import React from 'react';
import { useTranslation } from 'react-i18next';

function getLocalizedVoiceErrorKey(error) {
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
  if (name === 'NetworkError' || name === 'TimeoutError' || name === 'FunctionsFetchError' || name === 'SignalReconnectError' || name === 'ConnectionError') return 's2.roomCore.audioNetworkRetry';
  return 's2.roomCore.audioConnectRetry';
}

export default function VoiceConnectionStatus({ status, error, onRetry, audioBlocked, onEnableAudio }) {
  const { t } = useTranslation();
  if (status === 'idle' || (status === 'connected' && !audioBlocked)) return null;

  const message =
    status === 'connected' && audioBlocked
      ? t('s2.roomCore.tapToHearRoomAudio')
      : status === 'connecting'
        ? t('s2.roomCore.connectingRoomAudio')
        : status === 'error'
          ? t(getLocalizedVoiceErrorKey(error))
          : '';

  return (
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
      <span>{message}</span>
      {status === 'connected' && audioBlocked && (
        <button
          type="button"
          onClick={onEnableAudio}
          style={{ padding: '8px 12px', border: '1px solid #99751b', borderRadius: 8, fontWeight: 700, flexShrink: 0 }}
        >
          {t('s2.roomCore.enableAudio')}
        </button>
      )}
      {status === 'error' && (
        <button
          type="button"
          onClick={onRetry}
          style={{ padding: '8px 12px', border: '1px solid #99751b', borderRadius: 8, fontWeight: 700, flexShrink: 0 }}
        >
          {t('s2.roomCore.retryAudio')}
        </button>
      )}
    </div>
  );
}
