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
  Clock,
  Coins,
  CreditCard,
  Crown,
  Gem,
  Hash,
  Infinity as InfinityIcon,
  Loader2,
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
  equipStoreAwardNow,
  fetchEconomyConfig,
  fetchStoreCatalogItems,
  preloadPayPalSdk,
  purchaseOrGiftStoreCosmetic,
} from '@/lib/economyService';
import {
  computeDurationSavingsPct,
  formatRemainingValidity,
  getSeasonalBadgeLabel,
  isSeasonalItemActiveNow,
  isSeasonalItemVisible,
  resolveStoreDurationOptions,
  sortSeasonalFirst,
} from '@/lib/seasonalCatalog';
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
          {offer.hasMultipleDurations
            ? t('phase19.store.price_from_coins', {
                amount: offer.price.toLocaleString(locale),
                defaultValue: `From ${offer.price.toLocaleString(locale)} Coins`,
              })
            : t('s4.store.price.coinsAmount', { amount: offer.price.toLocaleString(locale) })}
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
  const isArLocale = arabic || locale.toLowerCase().startsWith('ar');
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState(null);
  const [selectedDurationDays, setSelectedDurationDays] = useState(null);
  const [equipNow, setEquipNow] = useState(true);
  const [equippingAwardId, setEquippingAwardId] = useState(null);
  const navigate = useNavigate();
  const dir = arabic ? 'rtl' : i18n.dir();

  const { user, profile } = useAuth();
  const { balance, fetchWalletData } = useCoinsOptional();
  const { toast } = useToast();

  const [dbCatalogMap, setDbCatalogMap] = useState({});
  const [ownedIds, setOwnedIds] = useState(new Set());
  const [ownedByItemId, setOwnedByItemId] = useState(() => new Map());
  const [allowCoinStore, setAllowCoinStore] = useState(true);

  const [isGiftMode, setIsGiftMode] = useState(false);
  const [recipient, setRecipient] = useState(null);
  const [giftMessage, setGiftMessage] = useState('');
  const [checkoutState, setCheckoutState] = useState(null); // { item, paymentMode, durationDays, durationLabel, priceCoins, priceUsd }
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
      const owned = new Set();
      const nextOwnedMap = new Map();
      invItems
        .filter((x) => x.available)
        .forEach((x) => {
          if (x.item_id) {
            owned.add(x.item_id);
            const prev = nextOwnedMap.get(x.item_id);
            if (
              !prev ||
              (x.equipped && !prev.equipped) ||
              (!x.expires_at && prev.expires_at)
            ) {
              nextOwnedMap.set(x.item_id, {
                award_id: x.award_id,
                slot: x.slot,
                expires_at: x.expires_at || null,
                equipped: Boolean(x.equipped),
              });
            }
          }
        });
      setOwnedIds(owned);
      setOwnedByItemId(nextOwnedMap);
    } catch {
      /* keep static presentation registry intact on fallback */
    }
  }, [user?.id]);

  useEffect(() => {
    loadStoreState();
    preloadPayPalSdk();
  }, [loadStoreState]);

  useEffect(() => {
    if (!selected) {
      setSelectedDurationDays(null);
      return;
    }
    const opts = resolveStoreDurationOptions(selected);
    setSelectedDurationDays(opts[0]?.days ?? null);
  }, [selected]);

  const vipInfo = getVipInfo(profile);
  const activeVipTier = vipInfo.isVip ? Number(vipInfo.tier || 0) : 0;

  const mergedItems = useMemo(() => {
    return mergeStoreCatalogWithDb(items, Object.values(dbCatalogMap));
  }, [items, dbCatalogMap]);

  const visibleItems = useMemo(() => {
    return mergedItems.filter((item) => item.is_active !== false && isSeasonalItemVisible(item));
  }, [mergedItems]);

  const current = CATEGORY_DEFS.find((c) => c.id === params.get('category')) || CATEGORY_DEFS[0];
  const subtype = SUBTYPE_FILTERS.includes(params.get('type')) ? params.get('type') : 'avatar_frame';
  const filtered = useMemo(() => {
    const subset = visibleItems.filter((item) =>
      current.id === 'vehicles' ? item.subtype === 'vehicle' : item.subtype === subtype
    );
    return sortSeasonalFirst(subset);
  }, [visibleItems, current.id, subtype]);

  const vipStoreItems = useMemo(() => {
    return sortSeasonalFirst(visibleItems.filter((item) => item.acquisition === 'vip'));
  }, [visibleItems]);

  const isOwnedOrUnlocked = (item) => {
    if (!item) return false;
    if (ownedIds.has(item.catalog_id)) return true;
    if (item.acquisition === 'vip' && activeVipTier >= Number(item.min_vip_tier || 2)) {
      return true;
    }
    return false;
  };

  const formatTierLabel = useCallback(
    (opt) => {
      if (!opt) return '';
      if (isArLocale && opt.label_ar) return opt.label_ar;
      if (!isArLocale && opt.label_en) return opt.label_en;
      if (opt.days != null && Number(opt.days) > 0) {
        return t('phase19.store.duration_days', { days: opt.days });
      }
      return t('phase19.store.duration_permanent');
    },
    [isArLocale, t]
  );

  const selectedDurationOptions = useMemo(() => {
    return resolveStoreDurationOptions(selected);
  }, [selected]);

  const activeDurationOption = useMemo(() => {
    if (!selectedDurationOptions.length) return null;
    return (
      selectedDurationOptions.find((opt) => (opt.days ?? null) === (selectedDurationDays ?? null)) ||
      selectedDurationOptions[0]
    );
  }, [selectedDurationOptions, selectedDurationDays]);

  const activePriceCoins = activeDurationOption?.price_coins ?? Number(selected?.price_coins || 0);
  const activePriceUsd =
    activeDurationOption?.price_usd ??
    Number(selected?.price_usd || (activePriceCoins > 0 ? activePriceCoins / 1000 : 0));
  const activeDurationLabel = activeDurationOption ? formatTierLabel(activeDurationOption) : '';

  const openPreview = (item) => {
    const opts = resolveStoreDurationOptions(item);
    setSelectedDurationDays(opts[0]?.days ?? null);
    setSelected(item);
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
    const opts = resolveStoreDurationOptions(item);
    const chosen =
      opts.find((opt) => (opt.days ?? null) === (selectedDurationDays ?? null)) || opts[0] || null;
    const priceCoins = chosen?.price_coins ?? Number(item.price_coins || 0);
    const priceUsd =
      chosen?.price_usd ?? Number(item.price_usd || (priceCoins > 0 ? priceCoins / 1000 : 0));
    const durationDays = chosen ? chosen.days ?? null : item.default_duration_days ?? null;
    const durationLabel = chosen ? formatTierLabel(chosen) : '';

    setSelected(null);
    setCheckoutState({
      item,
      paymentMode,
      durationDays,
      durationLabel,
      priceCoins,
      priceUsd,
    });
  };

  const handleEquipOwnedNow = async (slot, awardId) => {
    if (!slot || !awardId) return;
    setEquippingAwardId(awardId);
    try {
      await equipStoreAwardNow(slot, awardId);
      await loadStoreState();
      toast({
        title: t('phase19.store.equip_success_title'),
        description: t('phase19.store.equip_success_desc'),
      });
    } catch (err) {
      toast({
        title: t('common.error'),
        description: err?.message || t('phase7.paypal.error_title'),
        variant: 'destructive',
      });
    } finally {
      setEquippingAwardId(null);
    }
  };

  const renderAccessoryCard = (item) => {
    const itemName = getCatalogItemName(item);
    const unlocked = isOwnedOrUnlocked(item);
    const ownedRecord = item.catalog_id ? ownedByItemId.get(item.catalog_id) || null : null;
    const isRewardOnly = item.acquisition === 'reward';
    const rewardSource = isRewardOnly ? getRewardSource(item) : null;
    const seasonalActive = isSeasonalItemActiveNow(item);
    const seasonalLabel = seasonalActive
      ? getSeasonalBadgeLabel(item, isArLocale) || t('phase19.store.seasonal_badge')
      : null;
    const offer = accessoryOffer(item);

    return (
      <button
        type="button"
        key={item.id}
        className={'store-accessory store-accessory--' + item.tone}
        onClick={() => openPreview(item)}
        aria-label={t('s4.store.previewAria', { name: itemName })}
      >
        <span className="store-accessory-stage">
          {seasonalLabel && (
            <span className="store-seasonal-ribbon">
              <Sparkles size={11} />
              <span>{seasonalLabel}</span>
            </span>
          )}
          <span className="store-edition">
            {ownedRecord?.equipped
              ? t('phase19.store.equipped_badge')
              : unlocked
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
          <div className="store-meta-badges">
            <AccessoryPrice item={item} />
            {offer.kind === 'coins' && (
              <span className="store-duration-pill">
                {offer.hasMultipleDurations ? (
                  <>
                    <Clock size={12} />
                    {t('phase19.store.multi_duration_badge')}
                  </>
                ) : offer.durationDays != null && offer.durationDays > 0 ? (
                  <>
                    <Clock size={12} />
                    {t('phase19.store.days_badge', { days: offer.durationDays })}
                  </>
                ) : (
                  <>
                    <InfinityIcon size={12} />
                    {t('phase19.store.permanent_badge')}
                  </>
                )}
              </span>
            )}
          </div>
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
  const previewSeasonalActive = selected ? isSeasonalItemActiveNow(selected) : false;
  const previewSeasonalLabel = previewSeasonalActive
    ? getSeasonalBadgeLabel(selected, isArLocale) || t('phase19.store.seasonal_badge')
    : null;
  const selectedOwnedRecord = selected?.catalog_id ? ownedByItemId.get(selected.catalog_id) || null : null;
  const selectedValidity = selectedOwnedRecord ? formatRemainingValidity(selectedOwnedRecord.expires_at) : null;
  const selectedIsPermanentlyOwned = Boolean(selectedOwnedRecord && !selectedOwnedRecord.expires_at);
  const selectedIsTimedOwned = Boolean(
    selectedOwnedRecord && selectedOwnedRecord.expires_at && !selectedValidity?.expired
  );
  const selectedEquipSlot = selected?.slot || selectedOwnedRecord?.slot || null;

  return (
    <main className="famo-store" dir={dir}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <Link className="inline-flex items-center gap-2 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100" to="/profile">
          <ArrowLeft size={18} />
          {t('s4.store.backToProfile')}
        </Link>

        {user && (
          <div className="flex items-center gap-2">
            <Link
              to="/wallet"
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-bold text-amber-800 dark:bg-amber-950/70 dark:border-amber-700/60 dark:text-amber-200"
            >
              <Coins size={14} className="text-amber-500" />
              <span dir="ltr">{balance.toLocaleString(locale)}</span>
            </Link>
            <Link
              to="/inventory"
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-bold !text-white dark:bg-slate-800"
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
                count: visibleItems.filter((item) => item.subtype !== 'vehicle').length,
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
                {previewSeasonalLabel && (
                  <span className="store-seasonal-ribbon store-seasonal-ribbon--dialog mt-2">
                    <Sparkles size={12} />
                    <span>{previewSeasonalLabel}</span>
                  </span>
                )}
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
                    className="mt-3 rounded-full border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 font-bold text-xs dark:border-amber-500/40 dark:bg-amber-950/70 dark:text-amber-100 dark:hover:bg-amber-900/80"
                  >
                    <Sparkles className="w-3.5 h-3.5 me-1.5 text-amber-600 dark:text-amber-400" />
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

                      {!isGiftMode && selectedOwnedRecord && (
                        <div className="store-owned-panel space-y-2.5">
                          <div className="flex items-center justify-between gap-2 text-xs font-bold">
                            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                              {selectedIsTimedOwned ? (
                                <Clock className="w-4 h-4 shrink-0" />
                              ) : (
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                              )}
                              {selectedIsPermanentlyOwned
                                ? t('phase19.store.owned_permanent_note')
                                : selectedValidity?.days === 0 && selectedValidity?.hours === 0
                                  ? t('phase19.store.remaining_less_hour')
                                  : t('phase19.store.remaining_validity', {
                                      days: selectedValidity?.days ?? 0,
                                      hours: selectedValidity?.hours ?? 0,
                                    })}
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {selectedOwnedRecord.equipped ? (
                              <span className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-100 px-3 py-2 text-xs font-bold text-emerald-800 border border-emerald-300 dark:bg-emerald-950/80 dark:border-emerald-700/60 dark:text-emerald-200">
                                <CheckCircle2 className="w-4 h-4" />
                                {t('phase19.store.equipped_active')}
                              </span>
                            ) : (
                              <Button
                                type="button"
                                disabled={
                                  !selectedEquipSlot ||
                                  equippingAwardId === selectedOwnedRecord.award_id
                                }
                                onClick={() =>
                                  handleEquipOwnedNow(
                                    selectedEquipSlot,
                                    selectedOwnedRecord.award_id
                                  )
                                }
                                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                              >
                                {equippingAwardId === selectedOwnedRecord.award_id ? (
                                  <Loader2 className="w-4 h-4 animate-spin me-1.5" />
                                ) : (
                                  <Sparkles className="w-4 h-4 me-1.5" />
                                )}
                                {equippingAwardId === selectedOwnedRecord.award_id
                                  ? t('phase19.store.equipping_btn')
                                  : t('phase19.store.equip_now_btn')}
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                setSelected(null);
                                navigate('/inventory');
                              }}
                              className="font-bold text-xs dark:border-slate-700 dark:text-slate-100"
                            >
                              <Backpack className="w-4 h-4 me-1.5" />
                              {t('phase19.store.open_inventory')}
                            </Button>
                          </div>
                        </div>
                      )}

                      {(isGiftMode || !selectedIsPermanentlyOwned) && (
                        <>
                          {selectedIsTimedOwned && !isGiftMode && (
                            <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 dark:bg-amber-950/60 dark:border-amber-700/50 dark:text-amber-200">
                              {t('phase19.store.extend_or_upgrade_hint')}
                            </p>
                          )}

                          {selectedDurationOptions.length > 0 && (
                            <div className="space-y-1.5">
                              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-300">
                                {t('phase19.store.choose_duration')}
                              </span>
                              <div className="store-duration-tiers">
                                {selectedDurationOptions.map((opt) => {
                                  const isSelected =
                                    (opt.days ?? null) === (activeDurationOption?.days ?? null);
                                  const tierKey = opt.days === null ? 'perm' : String(opt.days);
                                  const savingsPct = computeDurationSavingsPct(
                                    opt,
                                    selectedDurationOptions
                                  );
                                  return (
                                    <button
                                      key={tierKey}
                                      type="button"
                                      aria-pressed={isSelected}
                                      onClick={() => setSelectedDurationDays(opt.days ?? null)}
                                      className="store-duration-tier"
                                    >
                                      {savingsPct > 0 && (
                                        <span className="store-duration-tier-save">
                                          {t('phase21.store.save_pct', {
                                            pct: savingsPct,
                                            defaultValue: `Save ${savingsPct}%`,
                                          })}
                                        </span>
                                      )}
                                      <span className="store-duration-tier-label">
                                        {formatTierLabel(opt)}
                                      </span>
                                      <span className="store-duration-tier-coins" dir="ltr">
                                        <Coins size={12} />
                                        {Number(opt.price_coins).toLocaleString(locale)}
                                      </span>
                                      <span className="store-duration-tier-usd" dir="ltr">
                                        ${Number(opt.price_usd).toFixed(2)} USD
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div className="space-y-2">
                            <Button
                              type="button"
                              disabled={isGiftMode && !recipient}
                              onClick={() => openItemCheckout(selected, 'electronic')}
                              className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold dark:bg-indigo-600 dark:hover:bg-indigo-500"
                            >
                              <CreditCard className="w-4 h-4 me-2" />
                              {t('phase7.store.pay_usd', {
                                usd: Number(activePriceUsd || 0).toFixed(2),
                              })}
                            </Button>

                            {allowCoinStore && (
                              <Button
                                type="button"
                                variant="outline"
                                disabled={isGiftMode && !recipient}
                                onClick={() => openItemCheckout(selected, 'coins')}
                                className="w-full border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100 font-bold dark:border-amber-600/60 dark:bg-amber-950/60 dark:text-amber-100 dark:hover:bg-amber-900/70"
                              >
                                <Wallet className="w-4 h-4 me-2 text-amber-600 dark:text-amber-400" />
                                {isGiftMode
                                  ? activeDurationLabel
                                    ? t('phase19.store.gift_for_coins_duration', {
                                        duration: activeDurationLabel,
                                        coins: Number(activePriceCoins || 0).toLocaleString(locale),
                                      })
                                    : t('phase7.store.gift_for_coins', {
                                        coins: Number(activePriceCoins || 0).toLocaleString(locale),
                                      })
                                  : activeDurationLabel
                                    ? t('phase19.store.buy_for_coins_duration', {
                                        duration: activeDurationLabel,
                                        coins: Number(activePriceCoins || 0).toLocaleString(locale),
                                      })
                                    : t('phase7.store.buy_for_coins', {
                                        coins: Number(activePriceCoins || 0).toLocaleString(locale),
                                      })}
                              </Button>
                            )}
                          </div>
                        </>
                      )}
                    </>
                  ) : selected.acquisition === 'vip' ? (
                    isOwnedOrUnlocked(selected) ? (
                      selectedOwnedRecord ? (
                        <div className="space-y-2">
                          {selectedOwnedRecord.equipped ? (
                            <div className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-100 px-4 py-2.5 text-xs font-bold text-emerald-800 border border-emerald-300 dark:bg-emerald-950/80 dark:border-emerald-700/60 dark:text-emerald-200">
                              <CheckCircle2 className="w-4 h-4" />
                              {t('phase19.store.equipped_active')}
                            </div>
                          ) : (
                            <Button
                              type="button"
                              disabled={
                                !selectedEquipSlot ||
                                equippingAwardId === selectedOwnedRecord.award_id
                              }
                              onClick={() =>
                                handleEquipOwnedNow(
                                  selectedEquipSlot,
                                  selectedOwnedRecord.award_id
                                )
                              }
                              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                            >
                              {equippingAwardId === selectedOwnedRecord.award_id ? (
                                <Loader2 className="w-4 h-4 animate-spin me-2" />
                              ) : (
                                <Sparkles className="w-4 h-4 me-2" />
                              )}
                              {t('phase19.store.equip_now_btn')}
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              setSelected(null);
                              navigate('/inventory');
                            }}
                            className="w-full font-bold dark:border-slate-700 dark:text-slate-100"
                          >
                            <Backpack className="w-4 h-4 me-2" />
                            {t('phase19.store.open_inventory')}
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          onClick={() => navigate('/inventory')}
                          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          <CheckCircle2 className="w-4 h-4 me-2" />
                          {t('phase7.store.vip_unlocked_equip')}
                        </Button>
                      )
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
                        <p>{t(previewRewardSource.labelKey)}</p>
                        <p className="mt-1 text-[11px] font-medium opacity-90">
                          {t('phase21.store.reward_only_cycle_note', {
                            defaultValue:
                              'Exclusive championship/event prize — not for sale. Remains valid until the next cycle winner is crowned.',
                          })}
                        </p>
                      </div>
                      <Button
                        type="button"
                        onClick={() => {
                          setSelected(null);
                          navigate(previewRewardSource.route);
                        }}
                        className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold dark:bg-indigo-600 dark:hover:bg-indigo-500"
                      >
                        <Trophy className="w-4 h-4 me-2" />
                        {t('s4.store.rewardSources.viewChampionshipCta')}
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="rounded-xl border border-amber-300/80 bg-amber-50/90 px-3.5 py-2.5 text-center text-xs font-bold leading-relaxed text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/75 dark:text-amber-100">
                        {t('phase21.store.reward_only_cycle_note', {
                          defaultValue:
                            'Exclusive championship/event prize — not for sale. Remains valid until the next cycle winner is crowned.',
                        })}
                      </div>
                      <Button
                        type="button"
                        onClick={() => {
                          setSelected(null);
                          navigate('/championships');
                        }}
                        className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold dark:bg-indigo-600 dark:hover:bg-indigo-500"
                      >
                        <Trophy className="w-4 h-4 me-2" />
                        {t('s4.store.dialog.rewardNote')}
                      </Button>
                    </div>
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
          amountUsd={checkoutState.priceUsd}
          amountCoins={checkoutState.priceCoins}
          storeDurationDays={checkoutState.durationDays}
          durationLabel={checkoutState.durationLabel}
          showEquipToggle={!isGiftMode}
          equipNow={equipNow}
          onToggleEquipNow={setEquipNow}
          walletCoinsBalance={balance}
          recipient={isGiftMode ? recipient : null}
          giftMessage={isGiftMode ? giftMessage : ''}
          onPayWithCoins={async () => {
            const res = await purchaseOrGiftStoreCosmetic({
              itemCode: checkoutState.item.id,
              recipientProfileId: isGiftMode ? recipient?.profile_id : null,
              message: isGiftMode ? giftMessage : null,
              expectedCoins: checkoutState.priceCoins,
              durationDays: checkoutState.durationDays,
              equipNow: !isGiftMode && equipNow,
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
