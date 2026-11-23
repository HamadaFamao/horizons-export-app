import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { safeArtwork } from './model';
import { STORE_COLLECTION, getCatalogItemName } from '../accessories/catalog';

// Only enrich a server-authorized catalog row with matching immutable design metadata.
export function catalogPresentation(row) {
  if (!row) return null;
  const design = STORE_COLLECTION.find(
    x => (x.catalog_id === row.id || x.id === row.id) && (row.revision == null || x.revision === row.revision)
  );
  return {
    ...design,
    ...row,
    name_en: row.name_en || row.name || design?.defaultNameEn || design?.name,
    name_ar: row.name_ar || design?.defaultNameAr || design?.name_ar,
    subtype: row.subtype || design?.subtype,
    tone: row.tone || design?.tone,
    style_meta: row.style_meta || design?.style_meta,
    image_url: row.image_url || design?.image_url,
  };
}

export function resolveRewardItem(reward, catalog = []) {
  if (!reward?.item_id) return null;
  const row = (catalog || []).find(
    x => x.id === reward.item_id && (reward.revision == null || x.revision === reward.revision)
  ) || (catalog || []).find(x => x.id === reward.item_id);
  if (row) return localizedCatalogPresentation(row);
  const design = STORE_COLLECTION.find(
    x => x.catalog_id === reward.item_id && (reward.revision == null || x.revision === reward.revision)
  ) || STORE_COLLECTION.find(x => x.catalog_id === reward.item_id);
  return design ? localizedCatalogPresentation(design) : null;
}

export function localizedCatalogPresentation(row, t) {
  const base = catalogPresentation(row);
  const translatedName = getCatalogItemName({ ...base, name_en: base.name, name_ar: base.name_ar })
    || base.name
    || base.name_ar
    || '';
  const typeKey = base.subtype === 'chat_bubble'
    ? 's3.competitions.catalog.typeChatBubble'
    : base.subtype === 'avatar_frame'
      ? 's3.competitions.catalog.typeFrame'
      : base.kind === 'title_badge'
        ? 's3.competitions.catalog.typeBadge'
        : base.kind === 'vehicle'
          ? 's3.competitions.catalog.typeVehicle'
          : 's3.competitions.catalog.typeAccessory';
  const acqKey = base.acquisition === 'reward'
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

export default function RewardCatalogPicker({ catalog, kind, value, onChange, label, ar, disabled }) {
  const [filter, setFilter] = useState('all');
  const { t, i18n } = useTranslation();
  const langOpts = ar === true && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const items = catalog.filter(x => x.kind === kind).map(row => localizedCatalogPresentation(row, key => t(key, langOpts)));
  const selected = items.find(x => x.id === value);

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
          onChange={e => onChange(items.find(x => x.id === e.target.value))}
        >
          <option value="">{t('s3.competitions.catalog.chooseItem', langOpts)}</option>
          {items.map(item => (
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
          .filter(x => filter === 'all' || x.acquisition === filter)
          .map(item => (
            <button
              type="button"
              disabled={disabled}
              key={item.id}
              aria-pressed={value === item.id}
              onClick={() => onChange(item)}
            >
              <img src={safeArtwork(item.image_url) || '/default-avatar.svg'} alt="" loading="lazy" />
              <strong>{item.localizedName}</strong>
              <small>{item.typeLabel}</small>
              <small>
                {item.acquisition === 'coins'
                  ? t('s3.competitions.catalog.priceNotSet', langOpts)
                  : item.acquisitionLabel}
              </small>
            </button>
          ))}
      </div>
      {selected && (
        <p className="champ-muted">
          {t('s3.competitions.catalog.pinnedRevision', { revision: selected.revision, ...langOpts })}
        </p>
      )}
    </div>
  );
}
