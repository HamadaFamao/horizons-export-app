export function recordedDraftStage(state, file, stage) {
  if (!state?.embeddedAudio || !(file instanceof Blob) || !file.size || !/^video\/(webm|mp4)(;|$)/.test(file.type)) throw Error('A saved recording with embedded audio is required.');
  if (!['studio', 'compose'].includes(stage)) throw Error('Invalid draft stage');
  return {...state, draftStage: stage};
}
