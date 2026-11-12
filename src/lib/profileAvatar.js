// An installed server adapter must supply a fresh caller-bound manifest and
// authorized image bytes. A public thumbnail is never an original fallback.
export function avatarOpeningAllowed(media) {
  return media?.manifest?.enforced === true && media.manifest.avatar?.canEnlarge === true
    && media.manifest.avatar.delivery === 'authorized-stream' && typeof media.loadOriginal === 'function';
}
export async function loadAvatarOriginal(media) {
  if (!avatarOpeningAllowed(media)) throw Error('This profile photo cannot be opened.');
  const blob=await media.loadOriginal();
  if (!(blob instanceof Blob) || !['image/jpeg','image/png','image/webp'].includes(blob.type) || blob.size===0) throw Error('Photo unavailable. Please try again.');
  return blob;
}
