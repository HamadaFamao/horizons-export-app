import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { safeArtwork } from './model';
import { STORE_COLLECTION, getCatalogItemName } from '../accessories/catalog';
import AvatarFrame from '../accessories/AvatarFrame';
import { useStoreRewardCatalog } from './useStoreRewardCatalog';

function matchesDesign(design, row) {
  return (
    design.catalog_id === row.id ||
    design.id === row.id ||
    (row.catalog_id && design.catalog_id === row.catalog_id) ||
    (row.code && design.id === row.code) ||
    (row.item_code && design.id === row.item_code) ||
    (row.design_id && design.id === row.design_id)
  );
}

function matchesRewardKind(item, kind) {
  if (!item || !kind) return false;
  if (kind === 'profile_frame') {
    return item.kind === 'profile_frame' || item.subtype === 'avatar_frame';
  }
  if (kind === 'title_badge') {
    return item.kind === 'title_badge' || item.subtype === 'badge';
  }
  if (kind === 'vehicle') {
    return item.kind === 'vehicle' || item.subtype === 'vehicle';
  }
  if (kind === 'accessory') {
    return (
      item.kind === 'accessory' ||
      item.subtype === 'chat_bubble' ||
      item.subtype === 'accessory'
    );
  }
  return item.kind === kind;
}

// Enrich a catalog row with matching static design metadata while always prioritizing live Store assets and names.
export function catalogPresentation(row) {
  if (!row) return null;
  const design =
    STORE_COLLECTION.find(
      (x) => matchesDesign(x, row) && (row.revision == null || x.revision === row.revision)
    ) || STORE_COLLECTION.find((x) => matchesDesign(x, row));
  const mergedStyleMeta =
    row.style_meta && typeof row.style_meta === 'object' && Object.keys(row.style_meta).length > 0
      ? { ...(design?.style_meta || {}), ...row.style_meta }
      : row.style_meta || design?.style_meta;

  return {
    ...design,
    ...row,
    slug: row.slug || design?.slug,
    name_en: row.name_en || row.name || design?.defaultNameEn || design?.name,
    name_ar: row.name_ar || design?.defaultNameAr || design?.name_ar,
    custom_name_en: row.custom_name_en || row.name_en || undefined,
    custom_name_ar: row.custom_name_ar || row.name_ar || undefined,
    subtype: row.subtype || design?.subtype,
    slot: row.slot || design?.slot,
    tone: row.tone || design?.tone,
    style_meta: mergedStyleMeta,
    image_url: row.image_url || design?.image_url,
  };
}

export function resolveRewardItem(reward, catalog = []) {
  if (!reward?.item_id) return null;
  const matchesId = (x) =>
    x.id === reward.item_id ||
    x.catalog_id === reward.item_id ||
    x.code === reward.item_id ||
    x.item_code === reward.item_id;
  const row =
    (catalog || []).find(
      (x) => matchesId(x) && (reward.revision == null || x.revision === reward.revision)
    ) || (catalog || []).find(matchesId);
  if (row) return localizedCatalogPresentation(row);
  const design =
    STORE_COLLECTION.find(
      (x) =>
        (x.catalog_id === reward.item_id || x.id === reward.item_id) &&
        (reward.revision == null || x.revision === reward.revision)
    ) ||
    STORE_COLLECTION.find(
      (x) => x.catalog_id === reward.item_id || x.id === reward.item_id
    );
  return design ? localizedCatalogPresentation(design) : null;
}

export function localizedCatalogPresentation(row, t) {
  const base = catalogPresentation(row);
  if (!base) return null;
  const translatedName =
    getCatalogItemName({
      ...base,
      name_en: base.name_en || base.name,
      name_ar: base.name_ar,
      custom_name_en: row?.custom_name_en || row?.name_en,
      custom_name_ar: row?.custom_name_ar || row?.name_ar,
    }) ||
    base.name ||
    base.name_en ||
    base.name_ar ||
    '';
  const typeKey =
    base.subtype === 'chat_bubble'
      ? 's3.competitions.catalog.typeChatBubble'
      : base.subtype === 'avatar_frame'
        ? 's3.competitions.catalog.typeFrame'
        : base.kind === 'title_badge' || base.subtype === 'badge'
          ? 's3.competitions.catalog.typeBadge'
          : base.kind === 'vehicle' || base.subtype === 'vehicle'
            ? 's3.competitions.catalog.typeVehicle'
            : 's3.competitions.catalog.typeAccessory';
  const acqKey =
    base.acquisition === 'reward'
      ? 's3.competitions.catalog.acqRewards'
      : base.acquisition === 'vip'
        ? 's3.competitions.catalog.acqVip'
        : base.acquisition === 'coins'
          ? 's3.competitions.catalog.acqCoins'
          : '';
  return {
    ...base,
    localizedName: translatedName,
    typeLabel: t ? t(typeKey) : '',
    acquisitionLabel: acqKey && t ? t(acqKey) : '',
  };
}

export default function RewardCatalogPicker({ catalog = [], kind, value, onChange, label, ar, disabled }) {
  const [filter, setFilter] = useState('all');
  const { t, i18n } = useTranslation();
  const langOpts = ar === true && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const liveCatalog = useStoreRewardCatalog(catalog);
  const items = (liveCatalog || [])
    .filter((x) => matchesRewardKind(x, kind))
    .map((row) => localizedCatalogPresentation(row, (key) => t(key, langOpts)));
  const selected = items.find((x) => x.id === value);

  const filterTabs = [
    ['all', 's3.competitions.catalog.filterAll'],
    ['reward', 's3.competitions.catalog.filterRewards'],
    ['vip', 's3.competitions.catalog.filterVip'],
    ['coins', 's3.competitions.catalog.filterCoins'],
  ];

  return (
    <div className="champ-catalog-picker">
      <label>
        {t('s3.competitions.catalog.catalogItemLabel', langOpts)}
        <select
          disabled={disabled}
          aria-label={t('s3.competitions.catalog.selectAria', { label, ...langOpts })}
          value={value || ''}
          onChange={(e) => onChange(items.find((x) => x.id === e.target.value))}
        >
          <option value="">{t('s3.competitions.catalog.chooseItem', langOpts)}</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.localizedName}
            </option>
          ))}
        </select>
      </label>
      <div className="champ-catalog-filters" aria-label={t('s3.competitions.catalog.collectionAria', langOpts)}>
        {filterTabs.map(([id, key]) => (
          <button type="button" key={id} disabled={disabled} aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {t(key, langOpts)}
          </button>
        ))}
      </div>
      <div className="champ-catalog-grid">
        {items
          .filter((x) => filter === 'all' || x.acquisition === filter)
          .map((item) => {
            const artUrl = safeArtwork(item.image_url);
            return (
              <button
                type="button"
                disabled={disabled}
                key={item.id}
                aria-pressed={value === item.id}
                onClick={() => onChange(item)}
              >
                {item.subtype === 'avatar_frame' && artUrl ? (
                  <AvatarFrame item={item} compact />
                ) : (
                  <img src={artUrl || '/default-avatar.svg'} alt="" loading="lazy" />
                )}
                <strong>{item.localizedName}</strong>
                <small>{item.typeLabel}</small>
                <small>
                  {item.acquisition === 'coins'
                    ? t('s3.competitions.catalog.priceNotSet', langOpts)
                    : item.acquisitionLabel}
                </small>
              </button>
            );
          })}
      </div>
      {selected && (
        <p className="champ-muted">
          {t('s3.competitions.catalog.pinnedRevision', { revision: selected.revision, ...langOpts })}
        </p>
      )}
    </div>
  );
}
