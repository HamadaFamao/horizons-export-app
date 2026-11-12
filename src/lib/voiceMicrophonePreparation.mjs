// Called only by an explicit enable intent. Capture stays local and muted until
// the transport has independently confirmed current publication authority.
export function prepareVoiceMicrophone(participant, cancelled) {
  let stopped = false;
  const owned = new Set();
  let rejectCancelled;
  const cancellation = new Promise((_, reject) => { rejectCancelled = reject; });
  const stopTrack = track => {
    try { track.mediaStreamTrack.enabled = false; } catch { }
    try { track.stop(); } catch { }
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    for (const track of owned) stopTrack(track);
    owned.clear();
    rejectCancelled(Error('voice_microphone_cancelled'));
  };
  const capture = (async () => {
    if (stopped || cancelled()) throw Error('voice_microphone_cancelled');
    const tracks = await participant.createTracks({ audio: true });
    for (const track of tracks) {
      owned.add(track);
      // Disable synchronously before any asynchronous SDK operation.
      track.mediaStreamTrack.enabled = false;
    }
    if (stopped || cancelled()) {
      for (const track of tracks) stopTrack(track);
      owned.clear();
      throw Error('voice_microphone_cancelled');
    }
    if (tracks.length !== 1 || tracks[0].kind !== 'audio') {
      throw Error('voice_media_unsupported');
    }
    const track = tracks[0];
    await track.mute();
    if (stopped || cancelled()) throw Error('voice_microphone_cancelled');
    return track;
  })();
  const ready = Promise.race([capture, cancellation]);
  // Handle a late capture/permission rejection even if authority fails first.
  void ready.catch(() => { stop(); });
  return {
    ready,
    stop,
    adopt(track) { owned.delete(track); },
  };
}
