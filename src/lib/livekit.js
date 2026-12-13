import { prepareVoiceMicrophone } from './voiceMicrophonePreparation.mjs';
import { waitForVoicePublish } from './voicePublishReady.mjs';
import { Room, RoomEvent, Track } from 'livekit-client';
import { voiceActorMap, requireCurrentContext } from './voiceContextProtocol.mjs';
import { createVoiceFilterTrackProcessor, disposeVoiceFilters } from './voiceFilters.js';

export const ROOM_MUSIC_TRACK_NAME = 'room-music';
const MUSIC_TRACK_NAMES = new Set(['room-music', 'music']);

export function isRoomMusicPublication(publication) {
  if (!publication) return false;
  const trackName = String(
    publication.trackName || publication.name || publication.track?.name || ''
  )
    .trim()
    .toLowerCase();
  if (MUSIC_TRACK_NAMES.has(trackName)) return true;
  if (
    publication.source !== undefined &&
    publication.source !== Track.Source.Microphone &&
    (publication.kind === Track.Kind.Audio ||
      publication.track?.kind === Track.Kind.Audio ||
      trackName.includes('music'))
  ) {
    return true;
  }
  return false;
}

function canPublishSource(permissions, targetSource) {
  if (!permissions) return true;
  if (permissions.canPublish === false) return false;
  const allowed = permissions.canPublishSources;
  if (!Array.isArray(allowed) || allowed.length === 0) return true;
  return allowed.some((src) => {
    if (src === targetSource) return true;
    const normalized = String(src).toLowerCase();
    return (
      normalized === String(targetSource).toLowerCase() ||
      (targetSource === Track.Source.Unknown && (src === 0 || normalized === 'unknown'))
    );
  });
}

function getLocalTrackPublications(localParticipant) {
  if (!localParticipant) return [];
  const maps = [localParticipant.audioTrackPublications, localParticipant.trackPublications];
  const seen = new Set();
  const list = [];
  for (const map of maps) {
    if (!map || typeof map.values !== 'function') continue;
    for (const pub of map.values()) {
      if (pub && !seen.has(pub)) {
        seen.add(pub);
        list.push(pub);
      }
    }
  }
  return list;
}

export async function unpublishRoomMusicTrack(lkRoom) {
  const lp = lkRoom?.localParticipant;
  if (!lp || typeof lp.unpublishTrack !== 'function') return false;

  const musicPubs = getLocalTrackPublications(lp).filter(
    (pub) => pub.source !== Track.Source.Microphone && isRoomMusicPublication(pub)
  );

  let unpublished = false;
  for (const pub of musicPubs) {
    if (!pub.track) continue;
    try {
      await lp.unpublishTrack(pub.track, true);
      unpublished = true;
    } catch {
      // Ignore already-unpublished music track errors
    }
  }
  return unpublished;
}

export async function publishRoomMusicTrack(lkRoom, audioTrack, options = {}) {
  const lp = lkRoom?.localParticipant;
  if (!lp || !audioTrack || typeof lp.publishTrack !== 'function') return null;
  if (typeof lkRoom.state === 'string' && lkRoom.state !== 'connected') return null;
  if (!canPublishSource(lp.permissions, Track.Source.Unknown)) return null;

  await unpublishRoomMusicTrack(lkRoom);

  const publishOpts = {
    name: options?.name || ROOM_MUSIC_TRACK_NAME,
    source: Track.Source.Unknown,
    ...(options?.publishOptions || {}),
  };

  return lp.publishTrack(audioTrack, publishOpts);
}

export async function connectVoice(
  roomUrl,
  token,
  {
    client,
    context,
    onRetire = () => {},
    onMicrophoneFailure = () => {},
    onReconnecting = () => {},
    onReconnected = () => {},
    reconnectGraceMs = 25000,
    speakerMuted: initialSpeakerMuted = false,
    RoomClass = Room,
  } = {}
) {
  if (!client || !context) throw Error('voice_context_required');
  const room = new RoomClass({ adaptiveStream: true, dynacast: true });
  const rawDisconnect = room.disconnect.bind(room);
  const attached = new Map();
  const localMutedActors = new Set();

  let stopped = false;
  let timer = null;
  let reconnectGraceTimer = null;
  let reconnecting = false;
  let busy = false;
  let checkedAt = null;
  let mapping = new Map();
  let micRequest = 0;
  let micDesired = false;
  let micPromise = null;
  let micQueue = Promise.resolve();
  let microphonePreparation = null;
  let suspended = false;
  let lastFailure = null;
  let nextRefreshAt = 0;
  let speakerMuted = Boolean(initialSpeakerMuted);
  let activeVoiceFilter = 'none';

  const rpc = async (name, args) => {
    const { data, error } = await client.rpc(name, args);
    if (error) {
      const failure = Error('voice_authority_unavailable');
      failure.code = error.code;
      throw failure;
    }
    return data;
  };

  // Wake only a server-confirmed pending grant, after connected() committed.
  // This is a separate, best-effort scheduling RPC; it never grants authority.
  let wakeBusy = false;
  let wakeAttempts = 0;
  let nextWakeAt = 0;
  const wakePendingGrant = (own) => {
    if (
      stopped ||
      own.state !== 'GRANT_PENDING' ||
      wakeBusy ||
      wakeAttempts >= 3 ||
      performance.now() < nextWakeAt
    ) {
      return;
    }
    wakeBusy = true;
    wakeAttempts++;
    nextWakeAt = performance.now() + 1500;
    void Promise.resolve()
      .then(() => client.rpc('voice_media_wake', { p_context_id: context.context_id }))
      .catch(() => {})
      .finally(() => {
        wakeBusy = false;
      });
  };

  const applyElementMuteState = (el) => {
    if (!el) return;
    el.muted = speakerMuted;
    try {
      el.volume = speakerMuted ? 0 : 1;
    } catch {
      // Ignore read-only volume in non-browser environments
    }
  };

  const syncSpeakerMute = () => {
    for (const item of attached.values()) {
      applyElementMuteState(item.el);
    }
  };

  const cleanupAudioElement = (el) => {
    if (!el) return;
    try {
      el.pause?.();
    } catch {}
    try {
      el.srcObject = null;
    } catch {}
    try {
      el.remove?.();
    } catch {}
  };

  const detach = (sid, fallbackTrack = null) => {
    const item = sid ? attached.get(sid) : null;
    const track = item?.track || fallbackTrack;
    if (item) {
      try {
        item.track?.detach?.(item.el);
      } catch {}
      cleanupAudioElement(item.el);
      attached.delete(sid);
    }
    if (track) {
      try {
        const leftover = track.detach?.() || [];
        if (Array.isArray(leftover)) {
          leftover.forEach(cleanupAudioElement);
        }
      } catch {}
      for (const [entrySid, entry] of Array.from(attached.entries())) {
        if (entry.track === track) {
          cleanupAudioElement(entry.el);
          attached.delete(entrySid);
        }
      }
    }
  };

  const clearReconnectGrace = () => {
    if (reconnectGraceTimer) {
      clearTimeout(reconnectGraceTimer);
      reconnectGraceTimer = null;
    }
    reconnecting = false;
  };

  const fresh = () => !stopped && !suspended && checkedAt !== null && performance.now() - checkedAt < 8000;
  const authorized = () =>
    fresh() &&
    requireCurrentContext(mapping, context).state === 'PUBLISH_ACTIVE' &&
    room.localParticipant.permissions?.canPublish === true;

  const enqueueMic = (operation) => {
    const pending = micQueue.then(operation, operation);
    micQueue = pending.catch(() => {});
    return pending;
  };

  const applyPendingFilterToMicTrack = async () => {
    const micPub = room.localParticipant?.getTrackPublication?.(Track.Source.Microphone);
    const micTrack = micPub?.track;
    if (!micTrack) return;
    if (activeVoiceFilter === 'none') {
      if (typeof micTrack.stopProcessor === 'function') {
        await micTrack.stopProcessor(false).catch(() => {});
      }
      return;
    }
    if (typeof micTrack.setProcessor === 'function') {
      const processor = createVoiceFilterTrackProcessor(activeVoiceFilter);
      await micTrack.setProcessor(processor, false);
    }
  };

  room.resolveVoiceActor = (identity) => {
    if (stopped || checkedAt === null) return null;
    return mapping.get(identity)?.actor_id || null;
  };

  room.setSpeakerMuted = (muted) => {
    speakerMuted = Boolean(muted);
    syncSpeakerMute();
    return speakerMuted;
  };

  room.isSpeakerMuted = () => speakerMuted;

  room.setLocalMutedActors = (actorIds) => {
    localMutedActors.clear();
    if (Array.isArray(actorIds) || actorIds instanceof Set) {
      for (const id of actorIds) {
        if (id) localMutedActors.add(String(id));
      }
    }
    syncAudio();
  };

  room.hasRemoteMusicTrack = () => {
    for (const item of attached.values()) {
      if (item.isMusic) return true;
    }
    return false;
  };

  room.publishRoomMusicTrack = (audioTrack, options = {}) =>
    publishRoomMusicTrack(room, audioTrack, options);

  room.unpublishRoomMusicTrack = () => unpublishRoomMusicTrack(room);

  room.setVoiceFilter = async (filterId) => {
    activeVoiceFilter = String(filterId || 'none').trim().toLowerCase() || 'none';
    if (activeVoiceFilter === 'off') activeVoiceFilter = 'none';
    await applyPendingFilterToMicTrack();
    if (activeVoiceFilter === 'none') {
      await disposeVoiceFilters().catch(() => {});
    }
    return activeVoiceFilter;
  };

  let handleVisibilityWake = null;
  room.disconnect = async (reason = Error('voice_context_retired')) => {
    if (stopped) return;
    stopped = true;
    micDesired = false;
    micRequest++;
    clearReconnectGrace();
    if (handleVisibilityWake && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityWake);
      handleVisibilityWake = null;
    }
    microphonePreparation?.stop();
    clearInterval(timer);
    mapping.clear();
    for (const sid of Array.from(attached.keys())) detach(sid);

    const micPub = room.localParticipant?.getTrackPublication?.(Track.Source.Microphone);
    if (micPub?.track && typeof micPub.track.stopProcessor === 'function') {
      await micPub.track.stopProcessor(false).catch(() => {});
    }
    await disposeVoiceFilters().catch(() => {});
    await unpublishRoomMusicTrack(room).catch(() => {});

    onRetire(reason);
    try {
      await rawDisconnect();
    } finally {
      await rpc('voice_media_close', { p_context_id: context.context_id }).catch(() => {});
    }
  };

  room.setVoiceMicrophoneEnabled = (enabled) => {
    if (enabled && micDesired && micPromise) return micPromise;
    if (enabled && micDesired && room.localParticipant.isMicrophoneEnabled && authorized()) {
      return Promise.resolve();
    }
    micDesired = enabled;
    const request = ++micRequest;
    if (!enabled) {
      microphonePreparation?.stop();
      return enqueueMic(async () => {
        const micPub = room.localParticipant?.getTrackPublication?.(Track.Source.Microphone);
        if (micPub?.track && typeof micPub.track.stopProcessor === 'function') {
          await micPub.track.stopProcessor(false).catch(() => {});
        }
        return room.localParticipant.setMicrophoneEnabled(false);
      });
    }
    let failed = false;
    const cancelled = () => stopped || request !== micRequest || failed;
    // Only this explicit enable path creates capture. Existing non-mic tracks (e.g. room-music) are preserved.
    const preparation = room.localParticipant.getTrackPublication(Track.Source.Microphone)
      ? null
      : prepareVoiceMicrophone(room.localParticipant, cancelled);
    if (preparation) microphonePreparation = preparation;
    let preparedTrack;
    let published = false;
    const operation = (async () => {
      const [, track] = await Promise.all([
        waitForVoicePublish({ cancelled, check: authorized }),
        preparation?.ready,
      ]);
      preparedTrack = track;
      return enqueueMic(async () => {
        try {
          if (cancelled()) throw Error('voice_microphone_cancelled');
          if (!authorized()) throw Error('voice_authority_unavailable');
          if (track) {
            // The new publication stays muted throughout SDK negotiation. It
            // cannot transmit captured audio while authority changes in flight.
            await room.localParticipant.publishTrack(track);
            published = true;
            if (cancelled()) throw Error('voice_microphone_cancelled');
            if (!authorized()) throw Error('voice_authority_unavailable');
          }
          await room.localParticipant.setMicrophoneEnabled(true);
          if (cancelled() || !authorized()) {
            if (track) track.mediaStreamTrack.enabled = false;
            await room.localParticipant.setMicrophoneEnabled(false);
            throw Error('voice_microphone_cancelled');
          }
          preparation?.adopt(track);
          if (activeVoiceFilter !== 'none') {
            await applyPendingFilterToMicTrack().catch((filterErr) => {
              console.warn('[VOICE] Failed applying active voice filter on mic enable:', filterErr);
            });
          }
        } catch (error) {
          preparation?.stop();
          // Finish cleanup inside this serialized operation. A newer enable
          // must never adopt a publication that old cleanup will remove later.
          if (published && preparedTrack) {
            await room.localParticipant.unpublishTrack(preparedTrack).catch(() => {});
          }
          throw error;
        }
      });
    })();
    micPromise = operation;
    operation
      .catch(() => {
        // A failed explicit request must not open the mic later without another
        // click. Only a previously successful intent survives brief suspension.
        failed = true;
        preparation?.stop();
        if (request === micRequest) micDesired = false;
      })
      .finally(() => {
        if (micPromise === operation) micPromise = null;
        if (microphonePreparation === preparation) microphonePreparation = null;
      });
    return operation;
  };

  function syncAudio() {
    room.remoteParticipants.forEach((participant) => {
      const row = fresh() ? mapping.get(participant.identity) : null;
      const participantAuthorized = row?.state === 'PUBLISH_ACTIVE';
      participant.audioTrackPublications.forEach((publication) => {
        const isMusicPub = isRoomMusicPublication(publication);
        const isMicPub = publication.source === Track.Source.Microphone;
        const actorId = row?.actor_id;
        const actorMuted =
          !isMusicPub &&
          (localMutedActors.has(String(actorId)) ||
            (typeof window !== 'undefined' &&
              (window.mutedUsers?.includes(actorId) || window.forcedMutedUsers?.includes(actorId))));

        const allowed = participantAuthorized && (isMicPub || isMusicPub) && !actorMuted;

        if (!allowed) {
          detach(publication.trackSid, publication.track);
          return;
        }

        if (publication.track && !attached.has(publication.trackSid)) {
          const element = publication.track.attach();
          element.autoplay = true;
          element.playsInline = true;
          applyElementMuteState(element);
          document.body.appendChild(element);
          attached.set(publication.trackSid, {
            track: publication.track,
            el: element,
            isMusic: isMusicPub,
          });
        }
      });
    });
  }

  const suspend = () => {
    for (const sid of Array.from(attached.keys())) detach(sid);
    if (suspended) return;
    suspended = true;
    // Keep the last explicit intent only within this same, server-verified context.
    void enqueueMic(() => room.localParticipant.setMicrophoneEnabled(false)).catch(() => {});
  };

  const refresh = async () => {
    if (stopped || busy) return;
    const requestedAt = performance.now();
    busy = true;
    nextRefreshAt = requestedAt + 2000;
    try {
      const rows = await rpc('voice_media_snapshot', { p_room_id: context.room_id });
      if (stopped) return;
      const next = voiceActorMap(rows);
      const own = requireCurrentContext(next, context);
      // Transit time cannot extend the server snapshot's authority window.
      if (performance.now() - requestedAt >= 5000) throw Error('voice_authority_stale');
      mapping = next;
      checkedAt = requestedAt;
      suspended = false;
      lastFailure = null;
      wakePendingGrant(own);
      if (own.state !== 'PUBLISH_ACTIVE') {
        await enqueueMic(() => room.localParticipant.setMicrophoneEnabled(false));
      }
      syncAudio();
      if (micDesired && !micPromise && !room.localParticipant.isMicrophoneEnabled) {
        const resume = room.setVoiceMicrophoneEnabled(true);
        const request = micRequest;
        void resume.catch((error) => {
          // A user cancel or retired context has its own state transition.
          if (!stopped && request === micRequest) onMicrophoneFailure(error);
        });
      }
    } catch (error) {
      lastFailure = error;
      const terminal =
        ['voice_context_retired', 'voice_snapshot_invalid'].includes(error?.message) ||
        ['42501', '28000', 'PGRST301', 'PGRST302'].includes(error?.code);
      if (terminal || checkedAt === null) {
        await room.disconnect(error);
        return;
      }
      suspend();
    } finally {
      busy = false;
    }
  };

  room.on(RoomEvent.TrackSubscribed, syncAudio);
  room.on(RoomEvent.TrackUnsubscribed, (track, publication) => {
    detach(publication?.trackSid || track?.sid, track);
  });
  room.on(RoomEvent.TrackUnpublished, (publication) => {
    detach(publication?.trackSid, publication?.track);
  });
  room.on(RoomEvent.ParticipantDisconnected, (participant) => {
    participant?.audioTrackPublications?.forEach?.((pub) => {
      detach(pub.trackSid, pub.track);
    });
  });
  room.on(RoomEvent.TrackMuted, () => syncAudio());
  room.on(RoomEvent.TrackUnmuted, () => syncAudio());

  room.on(RoomEvent.Reconnecting, () => {
    if (stopped) return;
    reconnecting = true;
    try {
      onReconnecting();
    } catch {}
    if (reconnectGraceTimer) {
      clearTimeout(reconnectGraceTimer);
    }
    const graceMs = Math.max(25, Number(reconnectGraceMs) || 25000);
    reconnectGraceTimer = setTimeout(() => {
      reconnectGraceTimer = null;
      if (!stopped && reconnecting) {
        void room.disconnect(Error('voice_reconnecting'));
      }
    }, graceMs);
  });

  room.on(RoomEvent.Reconnected, () => {
    if (stopped) return;
    clearReconnectGrace();
    try {
      onReconnected();
    } catch {}
    void refresh();
  });

  room.on(RoomEvent.Disconnected, (reason) => {
    clearReconnectGrace();
    const error = Error('voice_disconnected');
    if (typeof reason === 'number' || typeof reason === 'string') error.reason = reason;
    void room.disconnect(error);
  });

  try {
    await room.connect(roomUrl, token);
    if ((await rpc('voice_media_connected', { p_context_id: context.context_id })) !== true) {
      throw Error('voice_context_retired');
    }
    await refresh();
    if (stopped) throw lastFailure || Error('voice_authority_unavailable');
    const maxHoldMs = Math.max(30000, (Number(reconnectGraceMs) || 25000) + 5000);
    if (typeof document !== 'undefined') {
      handleVisibilityWake = () => {
        if (document.visibilityState === 'visible' && !stopped && !reconnecting) {
          checkedAt = performance.now();
          void refresh();
        }
      };
      document.addEventListener('visibilitychange', handleVisibilityWake);
    }
    timer = setInterval(() => {
      if (!fresh()) suspend();
      // Audio stays off at 2.5s. A bounded transport hold avoids token churn on
      // brief database/network delays; a long outage still retires the context.
      if (checkedAt !== null && performance.now() - checkedAt >= maxHoldMs) {
        void room.disconnect(lastFailure || Error('voice_authority_unavailable'));
        return;
      }
      if (performance.now() >= nextRefreshAt) void refresh();
    }, 500);
    return room;
  } catch (error) {
    await room.disconnect(error);
    throw error;
  }
}
