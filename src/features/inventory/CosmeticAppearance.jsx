import React from 'react';
import { STORE_COLLECTION, getCatalogItemName } from '@/features/accessories/catalog';
import './appearance.css';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ITEM_CODE_RE = /^[a-z0-9][a-z0-9_-]{1,80}$/i;

export function isTrustedCosmeticAssetUrl(url) {
  if (typeof url !== 'string' || !url || url.includes('..') || url.includes('\\')) {
    return false;
  }
  if (url.startsWith('/accessories/') && !url.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.supabase.co') &&
      parsed.pathname.startsWith('/storage/v1/object/public/')
    );
  } catch {
    return false;
  }
}

function safeCssValue(val) {
  return typeof val === 'string' &&
    val.length <= 160 &&
    !/[;{}\\]|(?:url|expression|image-set)\s*\(/i.test(val)
    ? val
    : null;
}

// Renders either curated repository designs or approved catalog metadata returned by server RPCs.
export function cosmeticDesign(item, subtype) {
  if (!item || item.revision !== 1) return null;
  const matched = STORE_COLLECTION.find(
    (x) =>
      x.catalog_id === item.item_id &&
      x.revision === item.revision &&
      x.subtype === subtype
  );
  if (matched) {
    return {
      ...matched,
      image_url: isTrustedCosmeticAssetUrl(item.image_url) ? item.image_url : matched.image_url,
      style_meta: { ...(matched.style_meta || {}), ...(item.style_meta || {}) },
      tone: item.tone || matched.tone,
    };
  }
  const slotToSubtype = {
    frame: 'avatar_frame',
    badge: 'badge',
    chat_bubble: 'chat_bubble',
    vehicle: 'vehicle',
  };
  if (
    UUID_RE.test(String(item.item_id || '')) &&
    ITEM_CODE_RE.test(String(item.item_code || '')) &&
    item.slot &&
    slotToSubtype[item.slot] === subtype &&
    isTrustedCosmeticAssetUrl(item.image_url)
  ) {
    return {
      id: item.item_code,
      catalog_id: item.item_id,
      subtype,
      name: item.name || '',
      name_ar: item.name_ar || item.name || '',
      image_url: item.image_url,
      tone: item.tone || 'gold',
      style_meta: item.style_meta || {},
    };
  }
  return null;
}

export function CosmeticAvatar({
  appearance,
  children,
  compact = false,
  size = 'default',
  className = '',
}) {
  const item = cosmeticDesign(appearance?.frame, 'avatar_frame');
  const resolvedSize = size && size !== 'default' ? size : compact ? 'compact' : 'default';
  const sizeClass =
    resolvedSize === 'seat'
      ? ' cosmetic-avatar--seat'
      : resolvedSize === 'compact'
        ? ' cosmetic-avatar--compact'
        : '';
  const extraClass = className ? ` ${className}` : '';
  return item ? (
    <span
      className={`cosmetic-avatar${sizeClass}${extraClass}`}
      data-cosmetic-frame={item.id}
    >
      {children}
      <img
        className="cosmetic-frame-art"
        src={item.image_url}
        alt=""
        aria-hidden="true"
      />
    </span>
  ) : (
    children
  );
}

export function CosmeticBadge({ appearance, className = '' }) {
  const item = cosmeticDesign(appearance?.badge, 'badge');
  if (!item) return null;
  const label = getCatalogItemName(item) || item.name;
  return (
    <img
      className={`cosmetic-badge${className ? ` ${className}` : ''}`}
      src={item.image_url}
      alt={label}
      title={label}
      data-cosmetic-badge={item.id}
    />
  );
}

export function bubbleStyle(appearance) {
  const x = cosmeticDesign(appearance?.chat_bubble, 'chat_bubble');
  if (!x) return {};
  const meta = x.style_meta || {};
  const style = {};
  const bg = safeCssValue(meta.bg);
  const border = safeCssValue(meta.border);
  const text = safeCssValue(meta.text);
  if (bg) style['--bubble-bg'] = bg;
  if (border) style['--bubble-border'] = border;
  if (text) style['--bubble-text'] = text;
  return {
    'data-cosmetic-bubble': x.id,
    ...(Object.keys(style).length ? { style } : {}),
  };
}
