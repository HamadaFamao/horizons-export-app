import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Backpack, Check, Lock, RefreshCw } from 'lucide-react';
import AvatarFrame from '@/features/accessories/AvatarFrame';
import { STORE_COLLECTION, getCatalogItemName } from '@/features/accessories/catalog';
import { createInventoryController } from './adapter';
import './inventory.css';

const SLOT_KEYS = ['frame', 'badge', 'chat_bubble'];

function resolveInventoryItemName(item) {
  const matched = STORE_COLLECTION.find(
    (design) => design.catalog_id === item.item_id && design.revision === item.revision
  );
  return matched ? getCatalogItemName(matched) : item.name;
}

export function EquippedPreview({ items = [] }) {
  const { t } = useTranslation();
  const equipped = (slot) => items.find((x) => x.slot === slot && x.equipped && x.available);
  const frame = equipped('frame');
  const badge = equipped('badge');
  const bubble = equipped('chat_bubble');
  const design =
    frame &&
    STORE_COLLECTION.find((x) => x.catalog_id === frame.item_id && x.revision === frame.revision);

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
      </div>
    </section>
  );
}

export function InventoryView({ state, onRefresh, onEquip, arabic = false, local = false }) {
  const { t, i18n } = useTranslation();
  const [tab, setTab] = useState('frame');
  const [now, setNow] = useState(Date.now());
  const dir = arabic ? 'rtl' : i18n.dir();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Client clock can only hide a stale appearance; server remains the equip authority.
  const items = (state.data?.items || []).map((x) => ({
    ...x,
    available: x.available && (!x.expires_at || Date.parse(x.expires_at) > now),
  }));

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
        <button
          type="button"
          className="bag-refresh"
          disabled={state.busy}
          onClick={onRefresh}
          aria-label={t('s4.inventory.refreshAria')}
        >
          <RefreshCw size={19} />
        </button>
      </header>

      {local && <p className="bag-local">{t('s4.inventory.localModeNotice')}</p>}
      <p className="bag-notice">
        <Lock size={15} />
        {t('s4.inventory.purchasesClosedNotice')}
      </p>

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
                {t(`s4.inventory.slots.${key}`)}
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
                    <span className="bag-eyebrow">{t('s4.inventory.championshipReward')}</span>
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
    return () => {
      window.removeEventListener('focus', refresh);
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
