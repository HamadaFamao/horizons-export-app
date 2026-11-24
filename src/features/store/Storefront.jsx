import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowLeft,
  ArrowUpRight,
  Backpack,
  Car,
  CheckCircle2,
  Coins,
  CreditCard,
  Crown,
  Gem,
  Hash,
  Lock,
  Sparkles,
  Trophy,
  Wallet,
  X,
} from 'lucide-react';
import AvatarFrame from '../accessories/AvatarFrame';
import {
  CHAMPIONSHIP_FRAMES,
  STORE_COLLECTION,
  accessoryOffer,
  getCatalogItemName,
  getRewardSource,
  mergeStoreCatalogWithDb,
} from '../accessories/catalog';
import VehicleEntranceOverlay from '@/components/cosmetics/VehicleEntranceOverlay';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useCoinsOptional } from '@/contexts/CoinsContext';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import RecipientGiftPicker from '@/components/economy/RecipientGiftPicker';
import PayPalCheckoutModal from '@/components/economy/PayPalCheckoutModal';
import {
  fetchEconomyConfig,
  fetchStoreCatalogItems,
  preloadPayPalSdk,
  purchaseOrGiftStoreCosmetic,
} from '@/lib/economyService';
import { getVipInfo } from '@/utils/vip';
import './store.css';

const CATEGORY_DEFS = [
  { id: 'accessories', key: 'accessories', Icon: Gem },
  { id: 'premium-id', key: 'premiumId', Icon: Hash },
  { id: 'vip', key: 'vip', Icon: Crown },
  { id: 'vehicles', key: 'vehicles', Icon: Car },
];

const SUBTYPE_FILTERS = ['avatar_frame', 'badge', 'chat_bubble'];
const ACQUISITION_GROUPS = ['coins', 'vip', 'reward'];

const VIP_TIER_LABEL = {
  1: 'Spark Week',
  2: 'VIP Silver+',
  3: 'VIP Gold+',
  4: 'VIP Platinum+',
  5: 'VIP Diamond Elite',
};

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
          {offer.minVipTier ? VIP_TIER_LABEL[offer.minVipTier] : t('s4.store.price.vipExclusive')}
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
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState(null);
  const navigate = useNavigate();
  const dir = arabic ? 'rtl' : i18n.dir();

  const { user, profile } = useAuth();
  const { balance, fetchWalletData } = useCoinsOptional();
  const { toast } = useToast();

  const [dbCatalogMap, setDbCatalogMap] = useState({});
  const [ownedIds, setOwnedIds] = useState(new Set());
  const [allowCoinStore, setAllowCoinStore] = useState(true);

  const [isGiftMode, setIsGiftMode] = useState(false);
  const [recipient, setRecipient] = useState(null);
  const [giftMessage, setGiftMessage] = useState('');
  const [checkoutState, setCheckoutState] = useState(null); // { item, paymentMode }
  const [previewVehicle, setPreviewVehicle] = useState(null);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.scrollingElement?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, []);

  const loadStoreState = useCallback(async () => {
    try {
      const [dbRows, invRes, cfg] = await Promise.all([
        fetchStoreCatalogItems(),
        user?.id ? supabase.rpc('cosmetic_inventory_read') : Promise.resolve({ data: null }),
        fetchEconomyConfig(),
      ]);

      const nextMap = {};
      (dbRows || []).forEach((row) => {
        nextMap[row.item_code] = row;
      });
      setDbCatalogMap(nextMap);

      if (cfg) {
        setAllowCoinStore(cfg.allow_coin_store_purchase !== false);
      }

      const invItems = invRes?.data?.items || [];
      const owned = new Set(invItems.filter((x) => x.available).map((x) => x.item_id));
      setOwnedIds(owned);
    } catch {
      /* keep static presentation registry intact on fallback */
    }
  }, [user?.id]);

  useEffect(() => {
    loadStoreState();
    preloadPayPalSdk();
  }, [loadStoreState]);

  const vipInfo = getVipInfo(profile);
  const activeVipTier = vipInfo.isVip ? Number(vipInfo.tier || 0) : 0;

  const mergedItems = useMemo(() => {
    return mergeStoreCatalogWithDb(items, Object.values(dbCatalogMap));
  }, [items, dbCatalogMap]);

  const current = CATEGORY_DEFS.find((c) => c.id === params.get('category')) || CATEGORY_DEFS[0];
  const subtype = SUBTYPE_FILTERS.includes(params.get('type')) ? params.get('type') : 'avatar_frame';
  const filtered = mergedItems.filter((item) =>
    current.id === 'vehicles' ? item.subtype === 'vehicle' : item.subtype === subtype
  );
  const vipStoreItems = mergedItems.filter((item) => item.acquisition === 'vip');

  const isOwnedOrUnlocked = (item) => {
    if (!item) return false;
    if (ownedIds.has(item.catalog_id)) return true;
    if (item.acquisition === 'vip' && activeVipTier >= Number(item.min_vip_tier || 2)) {
      return true;
    }
    return false;
  };

  const openItemCheckout = (item, paymentMode) => {
    if (!user) {
      navigate('/auth');
      return;
    }
    if (isGiftMode && !recipient?.profile_id) {
      toast({ title: t('phase7.gift.select_friend_first'), variant: 'destructive' });
      return;
    }
    setSelected(null);
    setCheckoutState({ item, paymentMode });
  };

  const renderAccessoryCard = (item) => {
    const itemName = getCatalogItemName(item);
    const unlocked = isOwnedOrUnlocked(item);
    const isRewardOnly = item.acquisition === 'reward';
    const rewardSource = isRewardOnly ? getRewardSource(item) : null;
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
            {unlocked
              ? t('phase7.store.owned_badge')
              : isRewardOnly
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
          {rewardSource && (
            <span className="mt-1.5 block rounded-lg border border-[#e6d5e3] bg-[#f7eff6] px-2 py-1 dark:border-[#694469] dark:bg-[#311f32]">
              <span className="line-clamp-2 text-[11px] font-semibold leading-[1.35] text-[#4a3249] dark:text-[#f8e9f6]">
                {t(rewardSource.labelKey)}
              </span>
            </span>
          )}
        </span>
      </button>
    );
  };

  const previewIsRewardOnly = selected?.acquisition === 'reward';
  const previewRewardSource = previewIsRewardOnly ? getRewardSource(selected) : null;

  return (
    <main className="famo-store" dir={dir}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <Link className="inline-flex items-center gap-2 text-xs text-slate-500 hover:text-slate-900" to="/profile">
          <ArrowLeft size={18} />
          {t('s4.store.backToProfile')}
        </Link>

        {user && (
          <div className="flex items-center gap-2">
            <Link
              to="/wallet"
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-bold text-amber-800"
            >
              <Coins size={14} className="text-amber-500" />
              <span dir="ltr">{balance.toLocaleString(locale)}</span>
            </Link>
            <Link
              to="/inventory"
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-bold !text-white"
            >
              <Backpack size={14} />
              {t('phase7.store.my_inventory')}
            </Link>
          </div>
        )}
      </div>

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
                count: mergedItems.filter((item) => item.subtype !== 'vehicle').length,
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

            {ACQUISITION_GROUPS.map((acquisition) => {
              const groupItems = filtered.filter((item) => item.acquisition === acquisition);
              if (groupItems.length === 0) return null;
              return (
                <section className="store-group" key={acquisition} data-collection={acquisition}>
                  <header>
                    <h3>{t(`s4.store.groups.${acquisition}`)}</h3>
                    <span>{groupItems.length}</span>
                  </header>
                  <div className="store-accessories">{groupItems.map(renderAccessoryCard)}</div>
                </section>
              );
            })}
          </>
        ) : (
          <div className="space-y-8">
            <div className={'store-category-feature store-category-feature--' + current.id}>
              <div className="store-feature-art" aria-hidden="true">
                {current.id === 'vip' ? (
                  <Crown />
                ) : current.id === 'premium-id' ? (
                  <span className="store-id-sample">{t('s4.store.famoIdSample')}</span>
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
                ) : (
                  <Link className="store-primary" to="/plans">
                    {t('s4.store.exploreVip')}
                    <ArrowUpRight size={17} />
                  </Link>
                )}
              </div>
            </div>

            {current.id === 'vip' && vipStoreItems.length > 0 && (
              <section className="store-group">
                <header>
                  <h3>{t('s4.store.groups.vip')}</h3>
                  <span>{vipStoreItems.length}</span>
                </header>
                <div className="store-accessories">{vipStoreItems.map(renderAccessoryCard)}</div>
              </section>
            )}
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
                <Dialog.Description>
                  {previewRewardSource
                    ? t('s4.store.rewardSources.dialogSubtitle')
                    : t('s4.store.dialog.description')}
                </Dialog.Description>
                <AccessoryPrice item={selected} />

                {selected.subtype === 'vehicle' && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const v = selected;
                      setSelected(null);
                      setPreviewVehicle({
                        ...v,
                        user_name: profile?.name || user?.name || t('phase8.vehicle.preview_rider'),
                        user_avatar: profile?.avatar_url || '/default-avatar.svg',
                      });
                    }}
                    className="mt-3 rounded-full border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 font-bold text-xs"
                  >
                    <Sparkles className="w-3.5 h-3.5 me-1.5 text-amber-600" />
                    {t('phase8.vehicle.preview_entrance')}
                  </Button>
                )}

                <div className="w-full space-y-3 mt-4 text-start">
                  {selected.acquisition === 'coins' ? (
                    <>
                      <RecipientGiftPicker
                        compact
                        isGiftMode={isGiftMode}
                        onToggleGiftMode={(val) => {
                          setIsGiftMode(val);
                          if (!val) setRecipient(null);
                        }}
                        recipient={recipient}
                        onSelectRecipient={setRecipient}
                        giftMessage={giftMessage}
                        onGiftMessageChange={setGiftMessage}
                      />

                      {!isGiftMode && ownedIds.has(selected.catalog_id) ? (
                        <Button
                          type="button"
                          onClick={() => navigate('/inventory')}
                          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          <CheckCircle2 className="w-4 h-4 me-2" />
                          {t('phase7.store.owned_equip_now')}
                        </Button>
                      ) : (
                        <div className="space-y-2">
                          <Button
                            type="button"
                            disabled={isGiftMode && !recipient}
                            onClick={() => openItemCheckout(selected, 'electronic')}
                            className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold"
                          >
                            <CreditCard className="w-4 h-4 me-2" />
                            {t('phase7.store.pay_usd', {
                              usd: Number(
                                selected.price_usd || Number(selected.price_coins) / 1000
                              ).toFixed(2),
                            })}
                          </Button>

                          {allowCoinStore && (
                            <Button
                              type="button"
                              variant="outline"
                              disabled={isGiftMode && !recipient}
                              onClick={() => openItemCheckout(selected, 'coins')}
                              className="w-full border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100 font-bold"
                            >
                              <Wallet className="w-4 h-4 me-2 text-amber-600" />
                              {isGiftMode
                                ? t('phase7.store.gift_for_coins', {
                                    coins: Number(selected.price_coins || 0).toLocaleString(locale),
                                  })
                                : t('phase7.store.buy_for_coins', {
                                    coins: Number(selected.price_coins || 0).toLocaleString(locale),
                                  })}
                            </Button>
                          )}
                        </div>
                      )}
                    </>
                  ) : selected.acquisition === 'vip' ? (
                    isOwnedOrUnlocked(selected) ? (
                      <Button
                        type="button"
                        onClick={() => navigate('/inventory')}
                        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                      >
                        <CheckCircle2 className="w-4 h-4 me-2" />
                        {t('phase7.store.vip_unlocked_equip')}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        onClick={() => navigate('/plans')}
                        className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold"
                      >
                        <Crown className="w-4 h-4 me-2" />
                        {t('phase7.store.unlock_with_vip', {
                          tier: VIP_TIER_LABEL[selected.min_vip_tier || 2],
                        })}
                      </Button>
                    )
                  ) : previewRewardSource ? (
                    <div className="space-y-2.5">
                      <div className="rounded-xl border border-amber-300/80 bg-amber-50/90 px-3.5 py-2.5 text-center text-xs font-bold leading-relaxed text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/75 dark:text-amber-100">
                        {t(previewRewardSource.labelKey)}
                      </div>
                      <Button
                        type="button"
                        onClick={() => {
                          setSelected(null);
                          navigate(previewRewardSource.route);
                        }}
                        className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold"
                      >
                        <Trophy className="w-4 h-4 me-2" />
                        {t('s4.store.rewardSources.viewChampionshipCta')}
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      onClick={() => {
                        setSelected(null);
                        navigate('/championships');
                      }}
                      className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold"
                    >
                      <Trophy className="w-4 h-4 me-2" />
                      {t('s4.store.dialog.rewardNote')}
                    </Button>
                  )}
                </div>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {checkoutState && (
        <PayPalCheckoutModal
          open={Boolean(checkoutState)}
          onOpenChange={(open) => {
            if (!open) setCheckoutState(null);
          }}
          paymentMode={checkoutState.paymentMode}
          orderKind="store_item"
          itemKey={checkoutState.item.id}
          title={getCatalogItemName(checkoutState.item)}
          subtitle={t('s4.store.heroTitle')}
          amountUsd={
            checkoutState.item.price_usd || Number(checkoutState.item.price_coins) / 1000
          }
          amountCoins={checkoutState.item.price_coins}
          walletCoinsBalance={balance}
          recipient={isGiftMode ? recipient : null}
          giftMessage={isGiftMode ? giftMessage : ''}
          onPayWithCoins={async () => {
            const res = await purchaseOrGiftStoreCosmetic({
              itemCode: checkoutState.item.id,
              recipientProfileId: isGiftMode ? recipient?.profile_id : null,
              message: isGiftMode ? giftMessage : null,
              expectedCoins: checkoutState.item.price_coins,
            });
            await Promise.all([loadStoreState(), fetchWalletData()]);
            return res;
          }}
          onSuccess={async () => {
            await Promise.all([loadStoreState(), fetchWalletData()]);
          }}
        />
      )}

      <VehicleEntranceOverlay
        entrance={previewVehicle}
        onComplete={() => setPreviewVehicle(null)}
      />
    </main>
  );
}

export default function StorePage({ premiumIdAvailable = false }) {
  return <Storefront premiumIdAvailable={premiumIdAvailable} />;
}
