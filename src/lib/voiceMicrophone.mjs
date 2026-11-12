// Keep raw provider and database errors out of the visible UI. Device permission
// failures and room connection failures require different recovery actions.
export function voiceFailureMessage(error, {phase = 'microphone'} = {}) {
  const name = error?.name || '';
  const code = typeof error === 'string' ? error : error?.message || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return phase === 'playback'
      ? 'Your browser blocked audio playback. Select Enable audio to listen.'
      : 'Microphone access is blocked. Allow it in your browser and device settings, then try again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'No microphone was found. Connect or enable an input device, then try again.';
  if (name === 'NotReadableError' || name === 'TrackStartError') return 'The microphone could not start. Check your input device and close other apps using it, then try again.';
  if (name === 'SecurityError' || code === 'voice_secure_context_required') return 'The browser blocked microphone access. Open Famo over HTTPS and check the site permissions.';
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') return 'The selected microphone is unavailable. Check your browser input device and try again.';
  if (name === 'DeviceUnsupportedError' || name === 'NotSupportedError' || code === 'voice_media_unsupported') return 'This browser cannot use room audio. Update it or open Famo in a supported browser.';
  if (code === 'voice_publish_pending') return 'Microphone access is still being confirmed. Please wait briefly, then try again.';
  if (code === 'voice_seat_required' || code === 'voice_publish_not_authorized') return 'Take an available mic seat or wait for the host to approve your request.';
  if (code === 'voice_microphone_cancelled') return 'The microphone request was cancelled. You can try again when the room audio is ready.';
  if (code === 'voice_context_retired') return 'Your room audio session changed. Reconnect to continue.';
  if (code === 'voice_not_connected') return 'Room audio is still connecting. Please wait before turning on your microphone.';
  if (code === 'room_admission_required' || (name === 'ConnectionError' && error.reasonName === 'NotAllowed')) return 'Room audio access could not be confirmed. Rejoin the room and try again.';
  if (code === 'voice_authority_unavailable' || code === 'voice_authority_stale') return 'The room audio connection could not be verified. Reconnect to try again.';
  if (name === 'NetworkError' || name === 'TimeoutError' || name === 'FunctionsFetchError' || name === 'SignalReconnectError' || name === 'ConnectionError') return 'Room audio could not connect. Check your internet connection and retry audio.';
  if (phase === 'playback') return 'Audio playback could not start. Check your output device and select Enable audio to try again.';
  return phase === 'connection'
    ? 'Room audio could not connect. Select Retry audio to try again.'
    : 'The microphone could not start. Check the audio connection and try again.';
}

export function voiceConnectionMessage({status, error, audioBlocked}) {
  if (status === 'connected' && audioBlocked) return 'Tap to hear room audio.';
  if (status === 'connecting') return 'Connecting room audio…';
  if (status === 'error') return voiceFailureMessage(error, {phase: 'connection'});
  return '';
}

export async function changeVoiceMicrophone(room, muted, hasSeat) {
  if (!room || room.state !== 'connected') throw new Error('voice_not_connected');
  if (!muted && !hasSeat) throw new Error('voice_seat_required');
  // Request media only through the existing transport; server authority remains unchanged.
  if (typeof room.setVoiceMicrophoneEnabled !== 'function') throw new Error('voice_context_required');
  await room.setVoiceMicrophoneEnabled(!muted);
  return muted;
}
