import React, { useEffect, useState } from 'react';
import { safeArtwork } from './model';
import { resolveHonorBadgeUrl } from './honorBadgeAssets';
import { useHonorBadgeAssets } from './useHonorBadgeAssets';

function sanitizeOverrideUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('blob:')) return trimmed;
  return safeArtwork(trimmed);
}

/**
 * Renders the linked transparent PNG/WebP artwork for a Career Honor (track, tier),
 * preserving transparency and aspect ratio, or cleanly falls back to `fallback`.
 */
export default function HonorTierBadgeIcon({
  track = 'broadcaster',
  tier,
  size = 16,
  srcOverride,
  fallback = null,
  className = '',
  alt = '',
  title,
  onResolvedChange,
  onImageError,
}) {
  const { map } = useHonorBadgeAssets();
  const [failedUrl, setFailedUrl] = useState(null);

  const resolvedUrl =
    srcOverride !== undefined
      ? sanitizeOverrideUrl(srcOverride)
      : resolveHonorBadgeUrl(map, track, tier);

  const showImage = Boolean(resolvedUrl && failedUrl !== resolvedUrl);

  useEffect(() => {
    setFailedUrl((prev) => (prev && prev !== resolvedUrl ? null : prev));
  }, [resolvedUrl]);

  useEffect(() => {
    onResolvedChange?.(showImage);
  }, [onResolvedChange, showImage]);

  if (!showImage) {
    return fallback;
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      title={title}
      aria-hidden={alt ? undefined : 'true'}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => {
        setFailedUrl(resolvedUrl);
        onImageError?.(resolvedUrl);
      }}
      style={{ width: size, height: size }}
      className={`champ-honor-badge-img${className ? ` ${className}` : ''}`}
    />
  );
}
