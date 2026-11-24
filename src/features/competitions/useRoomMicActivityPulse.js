import { useEffect, useMemo, useRef } from 'react';
import { supabase } from '@/lib/supabaseClient';

const DEFAULT_PULSE_INTERVAL_MS = 20_000;

function isRoomEligibleForMicPulse(room) {
  if (!room) return false;
  if (room.is_active === false) return false;
  if (room.visibility !== 'public') return false;
  if (room.is_locked) {
    if (!room.lock_expires_at) return false;
    const expiresMs = new Date(room.lock_expires_at).getTime();
    if (!Number.isFinite(expiresMs) || expiresMs > Date.now()) return false;
  }
  return true;
}

function isLiveKitMicUnmuted(livekitRoomRef, voiceStatus) {
  if (voiceStatus !== undefined && voiceStatus !== 'connected') return false;
  const localParticipant = livekitRoomRef?.current?.localParticipant;
  if (!localParticipant) return false;
  const micPublication = localParticipant.getTrackPublication?.('microphone');
  if (!micPublication) return false;
  if (micPublication.isMuted === true) return false;
  if (micPublication.track?.isMuted === true) return false;
  return true;
}

/**
 * Periodically records cumulative unmuted microphone activity for seated
 * speakers in public unlocked rooms so Daily Voice Rooms qualification can
 * track genuine active mic time without crediting muted/idle time.
 */
export function useRoomMicActivityPulse({
  roomId,
  userId,
  room,
  micSeats,
  isMicMuted,
  voiceStatus,
  livekitRoomRef,
  intervalMs = DEFAULT_PULSE_INTERVAL_MS,
} = {}) {
  const inFlightRef = useRef(false);
  const latestRef = useRef({
    roomId,
    userId,
    room,
    micSeats,
    isMicMuted,
    voiceStatus,
    livekitRoomRef,
  });
  latestRef.current = {
    roomId,
    userId,
    room,
    micSeats,
    isMicMuted,
    voiceStatus,
    livekitRoomRef,
  };

  const isOnMicSeat = useMemo(() => {
    if (!userId || !Array.isArray(micSeats) || micSeats.length === 0) return false;
    const uid = String(userId);
    return micSeats.some((seat) => seat?.user_id && String(seat.user_id) === uid);
  }, [micSeats, userId]);

  const isRoomEligible = useMemo(() => {
    if (!room) return false;
    if (room.is_active === false || room.visibility !== 'public') return false;
    if (room.is_locked) {
      if (!room.lock_expires_at) return false;
      const expiresMs = new Date(room.lock_expires_at).getTime();
      if (!Number.isFinite(expiresMs) || expiresMs > Date.now()) return false;
    }
    return true;
  }, [room]);

  const canPulse = Boolean(
    roomId &&
      userId &&
      isOnMicSeat &&
      isRoomEligible &&
      !isMicMuted &&
      (voiceStatus === undefined || voiceStatus === 'connected')
  );

  useEffect(() => {
    if (!canPulse) return undefined;

    let active = true;
    const delayMs = Number(intervalMs) > 0 ? Number(intervalMs) : DEFAULT_PULSE_INTERVAL_MS;

    const sendPulse = async () => {
      if (!active || inFlightRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const cur = latestRef.current;
      if (!cur.roomId || !cur.userId || cur.isMicMuted) return;
      if (!isRoomEligibleForMicPulse(cur.room)) return;

      const uid = String(cur.userId);
      const stillOnSeat = Array.isArray(cur.micSeats)
        && cur.micSeats.some((seat) => seat?.user_id && String(seat.user_id) === uid);
      if (!stillOnSeat) return;

      if (!isLiveKitMicUnmuted(cur.livekitRoomRef, cur.voiceStatus)) return;

      inFlightRef.current = true;
      try {
        await supabase.rpc('record_room_mic_unmuted_pulse', {
          p_room_id: cur.roomId,
        });
      } catch {
        // Swallow transient network, throttle, or seat race errors silently.
      } finally {
        inFlightRef.current = false;
      }
    };

    const timerId = setInterval(() => {
      void sendPulse();
    }, delayMs);

    return () => {
      active = false;
      clearInterval(timerId);
    };
  }, [canPulse, roomId, userId, intervalMs]);
}

export default useRoomMicActivityPulse;
