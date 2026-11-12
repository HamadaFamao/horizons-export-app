// Optional presentation metadata, independent of post IDs and media playback order.
// Future adapters must supply only backend-authorized records. This is not access control.
export const CONTENT_CONTAINER_TYPES = ['series', 'episode', 'collection', 'creator-library'];
export function contentNavigationContext(value) {
  if (!value || !CONTENT_CONTAINER_TYPES.includes(value.kind) ||
      typeof value.id !== 'string' || !value.id.trim() ||
      typeof value.title !== 'string' || !value.title.trim() ||
      !/^\/(?!\/)/.test(value.href || '') || /[\\\s]/.test(value.href)) return null;
  return { kind: value.kind, id: value.id, title: value.title, href: value.href,
    position: Number.isInteger(value.position) && value.position >= 1 ? value.position : null };
}
