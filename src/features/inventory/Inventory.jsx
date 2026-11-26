import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Backpack, Check, Play, RefreshCw, ShoppingBag } from 'lucide-react';
import AvatarFrame from '@/features/accessories/AvatarFrame';
import { STORE_COLLECTION, getCatalogItemName } from '@/features/accessories/catalog';
import VehicleEntranceOverlay from '@/components/cosmetics/VehicleEntranceOverlay';
import { createInventoryController } from './adapter';
import './inventory.css';

const SLOT_KEYS = ['frame', 'badge', 'chat_bubble', 'vehicle'];

function resolveInventoryItemName(item) {
  const matched = STORE_COLLECTION.find(
    (design) => design.catalog_id === item.item_id && design.revision === item.revision
  );
  if (matched) return getCatalogItemName({ ...matched, ...item });
  return getCatalogItemName(item) || item.name;
}

export function EquippedPreview({ items = [] }) {
  const { t } = useTranslation();
  const equipped = (slot) => items.find((x) => x.slot === slot && x.equipped && x.available);
  const frame = equipped('frame');
  const badge = equipped('badge');
  const bubble = equipped('chat_bubble');
  const vehicle = equipped('vehicle');
  const design =
    frame &&
    (STORE_COLLECTION.find(
      (x) => x.catalog_id === frame.item_id && x.revision === frame.revision
    ) ||
      frame);

  return (
    <section className="bag-preview" aria-label={t('s4.inventory.equippedPreviewAria')}>
      <div className="bag-portrait">
        <AvatarFrame item={design || null}>
          <span className="bag-monogram">f</span>
        </AvatarFrame>
      </div>
      <div>
        <strong>{t('s4.inventory.yourLook')}</strong>
        {badge && (
          <img
            className="bag-badge"
            src={badge.image_url}
            alt={resolveInventoryItemName(badge)}
          />
        )}
        <p>{t('s4.inventory.privatePreview')}</p>
        <div className={'bag-message' + (bubble ? ' bag-message--art' : '')}>
          {bubble && <img src={bubble.image_url} alt="" />}
          <span>{t('s4.inventory.sampleGreeting')}</span>
        </div>
        {vehicle && (
          <div className="mt-2 inline-flex items-center gap-2 rounded-full bg-white/80 px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-200">
            <img src={vehicle.image_url} alt="" className="w-5 h-5 object-contain" />
            <span>{resolveInventoryItemName(vehicle)}</span>
          </div>
        )}
      </div>
    </section>
  );
}

export function InventoryView({ state, onRefresh, onEquip, arabic = false, local = false }) {
  const { t, i18n } = useTranslation();
  const [tab, setTab] = useState('frame');
  const [now, setNow] = useState(Date.now());
  const [previewVehicle, setPreviewVehicle] = useState(null);
  const dir = arabic ? 'rtl' : i18n.dir();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const items = (state.data?.items || []).map((x) => ({
    ...x,
    available: x.available && (!x.expires_at || Date.parse(x.expires_at) > now),
  }));

  const getOriginLabel = (item) => {
    if (item.mode === 'vip_entitlement') return t('phase7.inventory.source_vip');
    if (item.mode === 'store_gift') return t('phase7.inventory.source_gift');
    if (item.mode === 'store_purchase') return t('phase7.inventory.source_store');
    return t('s4.inventory.championshipReward');
  };

  return (
    <main className="famo-bag" dir={dir}>
      <header>
        <div>
          <span className="bag-eyebrow">{t('s4.inventory.eyebrow')}</span>
          <h1>
            <Backpack aria-hidden="true" />
            {t('s4.inventory.title')}
          </h1>
          <p>{t('s4.inventory.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/store"
            className="bag-store-cta inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-4 py-2 text-xs font-bold !text-white !no-underline hover:bg-rose-700 transition-colors"
          >
            <ShoppingBag size={15} />
            {t('phase7.inventory.open_store')}
          </Link>
          <button
            type="button"
            className="bag-refresh"
            disabled={state.busy}
            onClick={onRefresh}
            aria-label={t('s4.inventory.refreshAria')}
          >
            <RefreshCw size={19} />
          </button>
        </div>
      </header>

      {local && <p className="bag-local">{t('s4.inventory.localModeNotice')}</p>}

      {state.error ? (
        <div role="alert" className="bag-notice">
          {t('s4.inventory.verifyError')}
          <button type="button" onClick={onRefresh}>
            {t('s4.inventory.retry')}
          </button>
        </div>
      ) : state.loading ? (
        <p role="status">{t('s4.inventory.loading')}</p>
      ) : (
        <>
          <EquippedPreview items={items} />
          <div role="tablist" aria-label={t('s4.inventory.accessoryTypesAria')}>
            {SLOT_KEYS.map((key) => (
              <button
                key={key}
                id={'bag-tab-' + key}
                role="tab"
                aria-selected={tab === key}
                aria-controls="bag-panel"
                onClick={() => setTab(key)}
              >
                {key === 'vehicle' ? t('s4.store.subtypes.vehicle') : t(`s4.inventory.slots.${key}`)}
              </button>
            ))}
          </div>
          <section id="bag-panel" role="tabpanel" aria-labelledby={'bag-tab-' + tab} className="bag-grid">
            {!items.some((x) => x.slot === tab) && (
              <p className="bag-empty">{t('s4.inventory.emptySlot')}</p>
            )}
            {items
              .filter((x) => x.slot === tab)
              .map((x) => (
                <article
                  key={x.award_id}
                  className={'bag-item' + (x.equipped && x.available ? ' bag-item--equipped' : '')}
                >
                  <div className="bag-art">
                    <img src={x.image_url} alt="" loading="lazy" />
                  </div>
                  <div className="bag-item-copy">
                    <span className="bag-eyebrow">{getOriginLabel(x)}</span>
                    <h2>{resolveInventoryItemName(x)}</h2>
                    <p>
                      {!x.available
                        ? t('s4.inventory.expiredOrUnavailable')
                        : x.expires_at
                          ? t('s4.inventory.untilDate', {
                              date: new Date(x.expires_at).toLocaleDateString(locale),
                            })
                          : t('s4.inventory.noExpiry')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={state.busy || !x.available}
                        onClick={() => onEquip(x.slot, x.equipped ? null : x.award_id)}
                      >
                        {x.equipped && x.available ? (
                          <>
                            <Check size={16} />
                            {t('s4.inventory.equippedRemove')}
                          </>
                        ) : (
                          t('s4.inventory.equip')
                        )}
                      </button>
                      {x.slot === 'vehicle' && x.available && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewVehicle({
                              ...x,
                              user_name: t('phase8.vehicle.preview_rider'),
                            })
                          }
                          className="!bg-slate-800 !text-amber-300"
                        >
                          <Play size={14} />
                          {t('phase8.vehicle.preview_entrance')}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
          </section>
        </>
      )}

      <footer>
        <p>{t('s4.inventory.giftBagFooter')}</p>
        <Link to="/rooms">{t('s4.inventory.openRooms')}</Link>
      </footer>

      <VehicleEntranceOverlay
        entrance={previewVehicle}
        onComplete={() => setPreviewVehicle(null)}
      />
    </main>
  );
}

export default function Inventory({ adapter, arabic = false, local = false }) {
  const [snapshot, setSnapshot] = useState(null);
  const controller = useRef(null);
  const state =
    snapshot?.adapter === adapter
      ? snapshot.state
      : { loading: true, data: null, error: null, busy: false };

  useEffect(() => {
    const active = createInventoryController(adapter, (nextState) =>
      setSnapshot({ adapter, state: nextState })
    );
    controller.current = active;
    active.read();
    const refresh = () => active.read();
    window.addEventListener('focus', refresh);
    window.addEventListener('famo-cosmetics-changed', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('famo-cosmetics-changed', refresh);
      active.dispose();
      if (controller.current === active) controller.current = null;
    };
  }, [adapter]);

  return (
    <InventoryView
      state={state}
      onRefresh={() => controller.current?.read()}
      onEquip={(slot, id) => controller.current?.equip(slot, id)}
      arabic={arabic}
      local={local}
    />
  );
}
