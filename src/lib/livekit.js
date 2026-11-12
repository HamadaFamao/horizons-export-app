import { prepareVoiceMicrophone } from './voiceMicrophonePreparation.mjs';
import { waitForVoicePublish } from './voicePublishReady.mjs';
import { Room, RoomEvent, Track } from 'livekit-client';
import { voiceActorMap, requireCurrentContext } from './voiceContextProtocol.mjs';

export async function connectVoice(roomUrl, token, { client, context, onRetire = () => {}, onMicrophoneFailure = () => {} }) {
  if (!client || !context) throw Error('voice_context_required');
  const room = new Room({ adaptiveStream: true, dynacast: true });
  const disconnect = room.disconnect.bind(room);
  const attached = new Map();
  let stopped = false, timer, busy = false, checkedAt = null, mapping = new Map();
  let micRequest = 0, micDesired = false, micPromise = null, micQueue = Promise.resolve();
  let microphonePreparation = null;
  let suspended = false, lastFailure = null, nextRefreshAt = 0;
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
  let wakeBusy = false, wakeAttempts = 0, nextWakeAt = 0;
  const wakePendingGrant = own => {
    if (stopped || own.state !== 'GRANT_PENDING' || wakeBusy || wakeAttempts >= 3 || performance.now() < nextWakeAt) return;
    wakeBusy = true; wakeAttempts++; nextWakeAt = performance.now() + 1500;
    void Promise.resolve().then(() => client.rpc('voice_media_wake', { p_context_id: context.context_id }))
      .catch(() => {})
      .finally(() => { wakeBusy = false; });
  };
  const detach = sid => {
    const item = attached.get(sid);
    if (item) { item.track.detach(item.el); item.el.remove(); attached.delete(sid); }
  };
  const fresh = () => !stopped && !suspended && checkedAt !== null && performance.now() - checkedAt < 2500;
  const authorized = () => fresh() && requireCurrentContext(mapping, context).state === 'PUBLISH_ACTIVE'
    && room.localParticipant.permissions?.canPublish === true;
  const enqueueMic = operation => {
    const pending = micQueue.then(operation, operation);
    micQueue = pending.catch(() => {});
    return pending;
  };
  room.resolveVoiceActor = identity => fresh() ? mapping.get(identity)?.actor_id || null : null;
  room.disconnect = async (reason = Error('voice_context_retired')) => {
    if (stopped) return;
    stopped = true; micDesired = false; micRequest++;
    microphonePreparation?.stop();
    clearInterval(timer); mapping.clear();
    for (const sid of attached.keys()) detach(sid);
    onRetire(reason);
    try { await disconnect(); }
    finally { await rpc('voice_media_close', { p_context_id: context.context_id }).catch(() => {}); }
  };
  room.setVoiceMicrophoneEnabled = enabled => {
    if (enabled && micDesired && micPromise) return micPromise;
    if (enabled && micDesired && room.localParticipant.isMicrophoneEnabled && authorized()) return Promise.resolve();
    micDesired = enabled;
    const request = ++micRequest;
    if (!enabled) {
      microphonePreparation?.stop();
      return enqueueMic(() => room.localParticipant.setMicrophoneEnabled(false));
    }
    let failed = false;
    const cancelled = () => stopped || request !== micRequest || failed;
    // Only this explicit enable path creates capture. The existing SDK defaults
    // are preserved; capture and server confirmation run concurrently.
    const preparation = room.localParticipant.getTrackPublication(Track.Source.Microphone)
      ? null : prepareVoiceMicrophone(room.localParticipant, cancelled);
    if (preparation) microphonePreparation = preparation;
    let preparedTrack, published = false;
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
    operation.catch(() => {
      // A failed explicit request must not open the mic later without another
      // click. Only a previously successful intent survives brief suspension.
      failed = true;
      preparation?.stop();
      if (request === micRequest) micDesired = false;
    }).finally(() => {
      if (micPromise === operation) micPromise = null;
      if (microphonePreparation === preparation) microphonePreparation = null;
    });
    return operation;
  };
  const syncAudio = () => {
    room.remoteParticipants.forEach(participant => {
      const row = fresh() ? mapping.get(participant.identity) : null;
      const allowed = row?.state === 'PUBLISH_ACTIVE'
        && !window.mutedUsers?.includes(row.actor_id) && !window.forcedMutedUsers?.includes(row.actor_id);
      participant.audioTrackPublications.forEach(publication => {
        if (!allowed || publication.source !== Track.Source.Microphone) { detach(publication.trackSid); return; }
        if (publication.track && !attached.has(publication.trackSid)) {
          const element = publication.track.attach();
          element.autoplay = true; element.playsInline = true;
          document.body.appendChild(element);
          attached.set(publication.trackSid, { track: publication.track, el: element });
        }
      });
    });
  };
  const suspend = () => {
    for (const sid of attached.keys()) detach(sid);
    if (suspended) return;
    suspended = true;
    // Keep the last explicit intent only within this same, server-verified context.
    void enqueueMic(() => room.localParticipant.setMicrophoneEnabled(false)).catch(() => {});
  };
  const refresh = async () => {
    if (stopped || busy) return;
    const requestedAt = performance.now();
    busy = true; nextRefreshAt = requestedAt + 1000;
    try {
      const rows = await rpc('voice_media_snapshot', { p_room_id: context.room_id });
      if (stopped) return;
      const next = voiceActorMap(rows);
      const own = requireCurrentContext(next, context);
      // Transit time cannot extend the server snapshot's authority window.
      if (performance.now() - requestedAt >= 2500) throw Error('voice_authority_stale');
      mapping = next; checkedAt = requestedAt; suspended = false; lastFailure = null;
      wakePendingGrant(own);
      if (own.state !== 'PUBLISH_ACTIVE') {
        await enqueueMic(() => room.localParticipant.setMicrophoneEnabled(false));
      }
      syncAudio();
      if (micDesired && !micPromise && !room.localParticipant.isMicrophoneEnabled) {
        const resume = room.setVoiceMicrophoneEnabled(true);
        const request = micRequest;
        void resume.catch(error => {
          // A user cancel or retired context has its own state transition.
          if (!stopped && request === micRequest) onMicrophoneFailure(error);
        });
      }
    } catch (error) {
      lastFailure = error;
      const terminal = ['voice_context_retired', 'voice_snapshot_invalid'].includes(error?.message)
        || ['42501', '28000', 'PGRST301', 'PGRST302'].includes(error?.code);
      if (terminal || checkedAt === null) { await room.disconnect(error); return; }
      suspend();
    } finally { busy = false; }
  };
  room.on(RoomEvent.TrackSubscribed, syncAudio);
  room.on(RoomEvent.TrackUnsubscribed, track => detach(track.sid));
  room.on(RoomEvent.Reconnecting, () => { void room.disconnect(Error('voice_reconnecting')); });
  room.on(RoomEvent.Disconnected, reason => {
    const error = Error('voice_disconnected');
    if (typeof reason === 'number' || typeof reason === 'string') error.reason = reason;
    void room.disconnect(error);
  });
  try {
    await room.connect(roomUrl, token);
    if (await rpc('voice_media_connected', { p_context_id: context.context_id }) !== true) throw Error('voice_context_retired');
    await refresh();
    if (stopped) throw lastFailure || Error('voice_authority_unavailable');
    timer = setInterval(() => {
      if (!fresh()) suspend();
      // Audio stays off at 2.5s. A bounded transport hold avoids token churn on
      // brief database/network delays; a long outage still retires the context.
      if (checkedAt !== null && performance.now() - checkedAt >= 12000) {
        void room.disconnect(lastFailure || Error('voice_authority_unavailable')); return;
      }
      if (performance.now() >= nextRefreshAt) void refresh();
    }, 250);
    return room;
  } catch (error) { await room.disconnect(error); throw error; }
}
