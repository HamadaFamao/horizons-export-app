import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { getCatalogItemName, STORE_COLLECTION } from '@/features/accessories/catalog';
import './vehicle-entrance.css';

const TONE_GLOW = {
  gold: 'rgba(245, 158, 11, 0.36)',
  rose: 'rgba(244, 114, 182, 0.36)',
  teal: 'rgba(45, 212, 191, 0.36)',
  neon: 'rgba(34, 211, 238, 0.42)',
  sapphire: 'rgba(56, 189, 248, 0.36)',
  emerald: 'rgba(16, 185, 129, 0.36)',
  silver: 'rgba(203, 213, 225, 0.36)',
  violet: 'rgba(168, 85, 247, 0.36)',
  obsidian: 'rgba(212, 175, 55, 0.32)',
};

export default function VehicleEntranceOverlay({
  entrance,
  container = null,
  onComplete,
}) {
  const { t, i18n } = useTranslation();
  const doneRef = useRef(onComplete);
  doneRef.current = onComplete;

  useEffect(() => {
    if (!entrance) return undefined;
    const ms = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 2300 : 4200;
    const timer = setTimeout(() => {
      doneRef.current?.();
    }, ms);
    return () => clearTimeout(timer);
  }, [entrance]);

  if (!entrance || typeof document === 'undefined') return null;

  const matched =
    STORE_COLLECTION.find(
      (x) =>
        (entrance.item_code && x.id === entrance.item_code) ||
        (entrance.item_id && x.catalog_id === entrance.item_id) ||
        (entrance.id && x.id === entrance.id)
    ) || null;

  const motion =
    entrance.style_meta?.motion ||
    matched?.style_meta?.motion ||
    'hyper_drift';
  const tone = entrance.tone || matched?.tone || 'gold';
  const accent = entrance.style_meta?.accent || matched?.style_meta?.accent || '#f59e0b';
  const glow = TONE_GLOW[tone] || TONE_GLOW.gold;
  const imageUrl = entrance.image_url || matched?.image_url;
  const vehicleTitle =
    getCatalogItemName({ ...matched, ...entrance }) ||
    entrance.name_ar ||
    entrance.name ||
    '';

  const target = container instanceof Element ? container : document.body;
  const scoped = target !== document.body;

  return createPortal(
    <div
      className={`famo-vehicle-stage famo-vehicle-stage--${motion}${
        scoped ? ' famo-vehicle-stage--scoped' : ''
      }`}
      style={{ '--veh-accent': accent, '--veh-glow': glow }}
      dir={i18n.dir()}
      role="status"
      aria-live="polite"
    >
      <div className="famo-vehicle-backdrop" />
      <div className="famo-vehicle-track">
        <div className="famo-vehicle-streaks" aria-hidden="true" />
        <div className="famo-vehicle-streaks famo-vehicle-streaks--2" aria-hidden="true" />
        {imageUrl && (
          <img
            src={imageUrl}
            alt={vehicleTitle}
            className="famo-vehicle-craft"
            draggable="false"
          />
        )}
        <button
          type="button"
          onClick={() => doneRef.current?.()}
          className="famo-vehicle-banner"
        >
          {entrance.user_avatar ? (
            <img src={entrance.user_avatar} alt={entrance.user_name || ''} />
          ) : null}
          <span className="famo-vehicle-banner-text">
            <strong>{entrance.user_name || t('phase8.vehicle.arriving_guest')}</strong>
            <span>
              {t('phase8.vehicle.entered_with', {
                vehicle: vehicleTitle,
              })}
            </span>
          </span>
        </button>
      </div>
    </div>,
    target
  );
}
