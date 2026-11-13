import React, { useLayoutEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowUpRight,
  ArrowLeft,
  Lock,
  Coins,
  Crown,
  Gem,
  Car,
  Hash,
  X,
  Sparkles,
  Trophy,
} from 'lucide-react';
import AvatarFrame from '../accessories/AvatarFrame';
import {
  CHAMPIONSHIP_FRAMES,
  STORE_COLLECTION,
  accessoryOffer,
  getCatalogItemName,
} from '../accessories/catalog';
import './store.css';

const CATEGORY_DEFS = [
  { id: 'accessories', key: 'accessories', Icon: Gem },
  { id: 'premium-id', key: 'premiumId', Icon: Hash },
  { id: 'vip', key: 'vip', Icon: Crown },
  { id: 'vehicles', key: 'vehicles', Icon: Car },
];

const SUBTYPE_FILTERS = ['avatar_frame', 'badge', 'chat_bubble'];
const ACQUISITION_GROUPS = ['reward', 'vip', 'coins'];

export function ItemArtwork({ item, animated = false }) {
  return item.subtype === 'avatar_frame' ? (
    <AvatarFrame item={item} animated={animated} />
  ) : (
    <img className="store-item-art" src={item.image_url} alt="" loading="lazy" />
  );
}

export function AccessoryPrice({ item }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const offer = accessoryOffer(item);

  return (
    <span className={'store-price store-price--' + offer.kind} data-offer={offer.kind}>
      {offer.kind === 'reward' ? (
        <>
          <Lock size={14} />
          {t('s4.store.price.rewards')}
        </>
      ) : offer.kind === 'vip' ? (
        <>
          <Crown size={15} />
          {t('s4.store.price.vipExclusive')}
        </>
      ) : offer.kind === 'coins' ? (
        <>
          <Coins size={15} />
          {t('s4.store.price.coinsAmount', { amount: offer.price.toLocaleString(locale) })}
        </>
      ) : (
        <>
          <Coins size={15} />
          {t('s4.store.price.comingSoon')}
        </>
      )}
    </span>
  );
}

export function Storefront({ arabic = false, items = STORE_COLLECTION, premiumIdAvailable = false }) {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState(null);
  const navigate = useNavigate();
  const dir = arabic ? 'rtl' : i18n.dir();

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.scrollingElement?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, []);

  const current = CATEGORY_DEFS.find((c) => c.id === params.get('category')) || CATEGORY_DEFS[0];
  const subtype = SUBTYPE_FILTERS.includes(params.get('type')) ? params.get('type') : 'avatar_frame';
  const filtered = items.filter((item) =>
    current.id === 'vehicles' ? item.subtype === 'vehicle' : item.subtype === subtype
  );

  return (
    <main className="famo-store" dir={dir}>
      <Link className="famo-store-back" to="/profile">
        <ArrowLeft size={20} />
        {t('s4.store.backToProfile')}
      </Link>

      <header className="famo-store-hero">
        <div>
          <span className="store-kicker">{t('s4.store.heroKicker')}</span>
          <h1>{t('s4.store.heroTitle')}</h1>
          <p>{t('s4.store.heroSubtitle')}</p>
        </div>
        <div className="famo-store-hero-art" aria-hidden="true">
          <AvatarFrame item={CHAMPIONSHIP_FRAMES[0]} animated />
          <Sparkles size={25} />
        </div>
      </header>

      <nav className="store-categories" aria-label={t('s4.store.categoriesAria')}>
        {CATEGORY_DEFS.map(({ id, key, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              if (id === 'premium-id' && premiumIdAvailable) {
                navigate('/premium-id');
                return;
              }
              setParams({ category: id });
            }}
            aria-current={current.id === id ? 'page' : undefined}
          >
            <span className={'store-category-icon store-category-icon--' + id}>
              <Icon size={25} />
            </span>
            <strong>{t(`s4.store.categories.${key}.name`)}</strong>
            <small>{t(`s4.store.categories.${key}.tagline`)}</small>
            <ArrowUpRight className="store-category-arrow" size={16} />
          </button>
        ))}
      </nav>

      <section className="store-collection" aria-labelledby="store-collection-title">
        <header>
          <div>
            <span className="store-kicker">{t('s4.store.collectionKicker')}</span>
            <h2 id="store-collection-title">{t(`s4.store.categories.${current.key}.name`)}</h2>
          </div>
          {current.id === 'accessories' && (
            <span className="store-count">
              {t('s4.store.designsCount', {
                count: items.filter((item) => item.subtype !== 'vehicle').length,
              })}
            </span>
          )}
        </header>

        {['accessories', 'vehicles'].includes(current.id) ? (
          <>
            <p className="store-intro">{t('s4.store.collectionIntro')}</p>
            {current.id === 'accessories' && (
              <div className="store-filters" aria-label={t('s4.store.accessoryTypesAria')}>
                {SUBTYPE_FILTERS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={subtype === id}
                    onClick={() => setParams({ category: 'accessories', type: id })}
                  >
                    {t(`s4.store.filters.${id}`)}
                  </button>
                ))}
              </div>
            )}

            {ACQUISITION_GROUPS.map((acquisition) => (
              <section className="store-group" key={acquisition} data-collection={acquisition}>
                <header>
                  <h3>{t(`s4.store.groups.${acquisition}`)}</h3>
                  <span>{filtered.filter((x) => x.acquisition === acquisition).length}</span>
                </header>
                <div className="store-accessories">
                  {filtered
                    .filter((item) => item.acquisition === acquisition)
                    .map((item) => {
                      const itemName = getCatalogItemName(item);
                      return (
                        <button
                          type="button"
                          key={item.id}
                          className={'store-accessory store-accessory--' + item.tone}
                          onClick={() => setSelected(item)}
                          aria-label={t('s4.store.previewAria', { name: itemName })}
                        >
                          <span className="store-accessory-stage">
                            <span className="store-edition">
                              {item.acquisition === 'reward'
                                ? t('s4.store.edition.reward')
                                : item.acquisition === 'vip'
                                  ? t('s4.store.edition.vip')
                                  : t('s4.store.edition.original')}
                            </span>
                            <ItemArtwork item={item} />
                            <span className="store-preview-hint">
                              {t('s4.store.exploreDesign')} <ArrowUpRight size={13} />
                            </span>
                          </span>
                          <span className="store-accessory-meta">
                            <strong>{itemName}</strong>
                            <small>
                              {item.subtype === 'vehicle'
                                ? t('s4.store.subtypes.vehicle')
                                : item.subtype === 'chat_bubble'
                                  ? t('s4.store.subtypes.chat_bubble')
                                  : item.subtype === 'badge'
                                    ? t('s4.store.subtypes.badge')
                                    : t('s4.store.subtypes.avatar_frame')}
                            </small>
                            <AccessoryPrice item={item} />
                          </span>
                        </button>
                      );
                    })}
                </div>
              </section>
            ))}

            <aside className="store-release-note">
              <Lock size={16} />
              <p>{t('s4.store.releaseNote')}</p>
            </aside>
          </>
        ) : (
          <div className={'store-category-feature store-category-feature--' + current.id}>
            <div className="store-feature-art" aria-hidden="true">
              {current.id === 'vip' ? (
                <Crown />
              ) : current.id === 'premium-id' ? (
                <span className="store-id-sample">{t('s4.store.famoIdSample')}</span>
              ) : current.id === 'vehicles' ? (
                <Car />
              ) : (
                <Gem />
              )}
            </div>
            <div>
              <span className="store-kicker">{t('s4.store.distinctlyYours')}</span>
              <h3>{t(`s4.store.categories.${current.key}.tagline`)}</h3>
              <p>
                {current.id === 'vip'
                  ? t('s4.store.featureVipDesc')
                  : current.id === 'premium-id' && premiumIdAvailable
                    ? t('s4.store.featurePremiumIdDesc')
                    : t('s4.store.featurePreparingDesc')}
              </p>
              {current.id === 'premium-id' && premiumIdAvailable ? (
                <Link className="store-primary" to="/premium-id">
                  {t('s4.store.explorePremiumIds')}
                  <ArrowUpRight size={17} />
                </Link>
              ) : current.id === 'vip' ? (
                <Link className="store-primary" to="/plans">
                  {t('s4.store.exploreVip')}
                  <ArrowUpRight size={17} />
                </Link>
              ) : (
                <span className="store-soon">
                  <Lock size={15} />
                  {t('s4.store.comingSoon')}
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      <Link className="store-championship-link" to="/championships">
        <Trophy size={24} />
        <span>
          <strong>{t('s4.store.championshipBannerTitle')}</strong>
          <small>{t('s4.store.championshipBannerDesc')}</small>
        </span>
        <ArrowUpRight size={22} />
      </Link>

      <Dialog.Root
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="store-dialog-overlay" />
          <Dialog.Content className="store-dialog" dir={dir}>
            {selected && (
              <>
                <Dialog.Close className="store-close" aria-label={t('s4.store.dialog.closeAria')}>
                  <X size={20} />
                </Dialog.Close>
                <span className="store-kicker">{t('s4.store.dialog.kicker')}</span>
                <ItemArtwork item={selected} animated />
                <Dialog.Title>{getCatalogItemName(selected)}</Dialog.Title>
                <Dialog.Description>{t('s4.store.dialog.description')}</Dialog.Description>
                <AccessoryPrice item={selected} />
                <p>
                  {selected.acquisition === 'reward'
                    ? t('s4.store.dialog.rewardNote')
                    : t('s4.store.dialog.salePendingNote')}
                </p>
                <Dialog.Close className="store-primary">{t('s4.store.dialog.done')}</Dialog.Close>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </main>
  );
}

export default function StorePage({ premiumIdAvailable = false }) {
  return <Storefront premiumIdAvailable={premiumIdAvailable} />;
}
