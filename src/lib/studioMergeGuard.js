/**
 * Determines whether publishing must be blocked until a media merge / video assembly
 * finishes, preventing photos, overlays, or audio tracks from being published separately.
 *
 * Returns a reason code string when blocked, or `null` when safe to publish.
 */
export function getPublishMergeBlockReason({
  type,
  selectedTrack,
  editorState,
  slideshowStudioOpen = false,
  slideshowBusy = false,
  mergingPhotoAudio = false,
  bakingBg = false,
  customVideoOverlay = null,
} = {}) {
  if (slideshowBusy || mergingPhotoAudio || bakingBg || slideshowStudioOpen) {
    return 'merging_in_progress';
  }

  if (type === 'photo' && Boolean(selectedTrack)) {
    return 'unmerged_photo_audio';
  }

  if (type === 'photo' && Boolean(customVideoOverlay?.url && customVideoOverlay.visible !== false)) {
    return 'unmerged_photo_video';
  }

  const comp = editorState?.composition;
  const hasPendingSlideshowPayload = Boolean(
    comp &&
      (comp.photos?.length || comp.sound || comp.customVideoOverlay)
  );
  if (hasPendingSlideshowPayload && !editorState?.compositionAssembled) {
    return 'unmerged_slideshow';
  }

  return null;
}
