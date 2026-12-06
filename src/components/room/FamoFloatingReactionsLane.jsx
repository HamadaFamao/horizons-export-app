import React from 'react';
import { FAMO_BRAND_EMOJI_IDS, ROOM_EMOJIS } from '@/lib/roomEmojis';
import FamoHeartMark from '@/components/FamoHeartMark';

// Weight Famo Heart slightly higher alongside all 4 custom animated Famo Lottie emojis
const BRAND_MAP = Object.fromEntries(
  ROOM_EMOJIS.filter((e) => FAMO_BRAND_EMOJI_IDS.includes(e.id)).map((e) => [e.id, e])
);

export const FAMO_TAP_POOL = [
  BRAND_MAP.revolving_heart,
  BRAND_MAP.revolving_heart,
  BRAND_MAP.famo_fire,
  BRAND_MAP.famo_crown,
  BRAND_MAP.famo_star,
  BRAND_MAP.famo_bravo,
].filter(Boolean);

export function pickRandomFamoTapItem() {
  if (!FAMO_TAP_POOL.length) {
    return { id: 'revolving_heart', label: 'Famo Heart', src: '/emojis/famo-heart.json' };
  }
  return FAMO_TAP_POOL[Math.floor(Math.random() * FAMO_TAP_POOL.length)];
}

export function FamoFloatingEmojiContent({ item, size = 44, EmojiAsset }) {
  if (!item || item.id === 'revolving_heart') {
    return <FamoHeartMark size={Math.max(24, size - 2)} />;
  }
  if (EmojiAsset) {
    return (
      <EmojiAsset
        src={item.src}
        alt={item.label}
        loop
        autoplay
        className="object-contain select-none pointer-events-none"
        style={{ width: `${size}px`, height: `${size}px` }}
      />
    );
  }
  return <FamoHeartMark size={Math.max(24, size - 2)} />;
}
