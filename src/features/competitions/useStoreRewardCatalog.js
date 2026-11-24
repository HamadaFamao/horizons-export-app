import { useEffect, useMemo, useState } from 'react';
import { fetchStoreCatalogItems } from '@/lib/economyService';

const CACHE_TTL_MS = 60_000;

let cachedRows = null;
let cachedAt = 0;
let inflightPromise = null;

function inferRewardKindFromStoreRow(storeRow) {
  const subtype = storeRow?.subtype || '';
  if (subtype === 'vehicle') return 'vehicle';
  if (subtype === 'badge') return 'title_badge';
  if (subtype === 'avatar_frame') return 'profile_frame';
  if (subtype === 'chat_bubble') return 'accessory';
  if (storeRow?.slot === 'vehicle') return 'vehicle';
  if (storeRow?.slot === 'badge') return 'title_badge';
  if (storeRow?.slot === 'frame') return 'profile_frame';
  return 'accessory';
}

function mergeStyleMeta(existingMeta, liveMeta) {
  if (liveMeta && typeof liveMeta === 'object' && Object.keys(liveMeta).length > 0) {
    return { ...(existingMeta || {}), ...liveMeta };
  }
  return existingMeta;
}

/**
 * Pure merge helper combining server competition reward_catalog rows with live
 * public.store_catalog_items rows, prioritizing live Store images, names, and metadata.
 */
export function mergeRewardCatalogWithStore(serverCatalog = [], storeRows = []) {
  const activeRows = (storeRows || []).filter((r) => r && r.is_active !== false);
  const byVirtualId = new Map();
  const byCode = new Map();

  for (const storeRow of activeRows) {
    if (storeRow.virtual_item_id && !byVirtualId.has(storeRow.virtual_item_id)) {
      byVirtualId.set(storeRow.virtual_item_id, storeRow);
    }
    if (storeRow.item_code && !byCode.has(storeRow.item_code)) {
      byCode.set(storeRow.item_code, storeRow);
    }
  }

  const seenIds = new Set();
  const seenCodes = new Set();

  const merged = (serverCatalog || [])
    .filter(Boolean)
    .map((row) => {
      const virtualKey = row.id || row.virtual_item_id || row.catalog_id;
      const codeKey = row.code || row.item_code || row.design_id;
      const storeRow =
        (virtualKey ? byVirtualId.get(virtualKey) : null) ||
        (row.catalog_id ? byVirtualId.get(row.catalog_id) : null) ||
        (codeKey ? byCode.get(codeKey) : null) ||
        (row.id ? byCode.get(row.id) : null);

      if (row.id) seenIds.add(row.id);
      if (row.catalog_id) seenIds.add(row.catalog_id);
      if (row.code) seenCodes.add(row.code);
      if (row.item_code) seenCodes.add(row.item_code);
      if (row.design_id) seenCodes.add(row.design_id);

      if (!storeRow) return row;

      if (storeRow.virtual_item_id) seenIds.add(storeRow.virtual_item_id);
      if (storeRow.item_code) seenCodes.add(storeRow.item_code);

      return {
        ...row,
        id: row.id || storeRow.virtual_item_id || storeRow.item_code,
        catalog_id: storeRow.virtual_item_id || row.catalog_id || row.id,
        image_url: storeRow.image_url || row.image_url,
        style_meta: mergeStyleMeta(row.style_meta, storeRow.style_meta),
        subtype: storeRow.subtype || row.subtype,
        slot: storeRow.slot || row.slot,
        tone: storeRow.tone || row.tone,
        name: storeRow.name_en || row.name,
        name_en: storeRow.name_en || row.name_en || row.name,
        name_ar: storeRow.name_ar || row.name_ar,
        custom_name_en: storeRow.name_en || row.custom_name_en,
        custom_name_ar: storeRow.name_ar || row.custom_name_ar,
        acquisition: storeRow.acquisition_mode || row.acquisition,
        code: storeRow.item_code || row.code || row.item_code,
        item_code: storeRow.item_code || row.item_code || row.code,
        sort_order: storeRow.sort_order ?? row.sort_order,
        updated_at: storeRow.updated_at || row.updated_at,
      };
    });

  for (const storeRow of activeRows) {
    const id = storeRow.virtual_item_id || storeRow.item_code;
    if (!id || seenIds.has(id)) continue;
    if (storeRow.item_code && seenCodes.has(storeRow.item_code)) continue;

    seenIds.add(id);
    if (storeRow.item_code) seenCodes.add(storeRow.item_code);

    merged.push({
      id,
      catalog_id: storeRow.virtual_item_id || id,
      code: storeRow.item_code || id,
      item_code: storeRow.item_code || id,
      revision: storeRow.revision || 1,
      kind: inferRewardKindFromStoreRow(storeRow),
      subtype: storeRow.subtype || null,
      slot: storeRow.slot || null,
      tone: storeRow.tone || null,
      style_meta: storeRow.style_meta || {},
      image_url: storeRow.image_url || null,
      name: storeRow.name_en || storeRow.name_ar || storeRow.item_code || '',
      name_en: storeRow.name_en || storeRow.item_code || '',
      name_ar: storeRow.name_ar || storeRow.name_en || '',
      custom_name_en: storeRow.name_en || null,
      custom_name_ar: storeRow.name_ar || null,
      acquisition: storeRow.acquisition_mode || 'coins',
      sort_order: storeRow.sort_order ?? null,
      updated_at: storeRow.updated_at || null,
      grant_available: Boolean(storeRow.virtual_item_id),
    });
  }

  return merged;
}

export function clearStoreRewardCatalogCache() {
  cachedRows = null;
  cachedAt = 0;
  inflightPromise = null;
}

async function getLiveStoreRows() {
  if (cachedRows && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedRows;
  }
  if (!inflightPromise) {
    inflightPromise = Promise.resolve()
      .then(() => fetchStoreCatalogItems(false))
      .then((rows) => {
        const active = Array.isArray(rows)
          ? rows.filter((r) => r && r.is_active !== false)
          : [];
        cachedRows = active;
        cachedAt = Date.now();
        return active;
      })
      .catch(() => cachedRows)
      .finally(() => {
        inflightPromise = null;
      });
  }
  return inflightPromise;
}

/**
 * React hook subscribing to live Store catalog items (with 60s module cache and
 * deduped in-flight requests) merged over server reward_catalog rows.
 */
export function useStoreRewardCatalog(serverCatalog = []) {
  const [storeRows, setStoreRows] = useState(() => cachedRows || []);

  useEffect(() => {
    let cancelled = false;
    if (cachedRows && Date.now() - cachedAt < CACHE_TTL_MS) {
      setStoreRows((prev) => (prev === cachedRows ? prev : cachedRows));
      return () => {
        cancelled = true;
      };
    }
    getLiveStoreRows().then((rows) => {
      if (!cancelled && Array.isArray(rows)) {
        setStoreRows((prev) =>
          prev === rows || (prev.length === 0 && rows.length === 0) ? prev : rows
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return useMemo(
    () => mergeRewardCatalogWithStore(serverCatalog, storeRows),
    [serverCatalog, storeRows]
  );
}

export default useStoreRewardCatalog;
