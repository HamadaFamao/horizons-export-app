import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Crown,
  Gem,
  Gift,
  Info,
  Moon,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Star,
  Ticket,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { mapSeasonalErrorKey, seasonalAction, seasonalRead } from './seasonal-api';
import ScratchWindowCanvas from './ScratchWindowCanvas';
import { SeasonalCoverArt, SeasonalSymbolIcon } from './symbols';
import {
  DEFAULT_RAMADAN_SYMBOLS,
  DEFAULT_WINTER_SYMBOLS,
  buildDemoScratchWindows,
  computeDayUnlockInfo,
  formatCountdownParts,
  formatSeasonSubtitle,
  formatSeasonTitle,
  formatSymbolLabel,
  isSafeHybridCompliantPayout,
  normalizeGiftCode,
  summarizeOddsTable,
} from './model';
import './seasonal-calendar.css';

const AMBIENT_MOTES = [
  { left: '6%', size: 7, dur: '11s', delay: '0s', sway: '16px' },
  { left: '14%', size: 5, dur: '14s', delay: '-4s', sway: '-18px' },
  { left: '22%', size: 8, dur: '12.5s', delay: '-2s', sway: '22px' },
  { left: '31%', size: 6, dur: '15s', delay: '-7s', sway: '-14px' },
  { left: '40%', size: 7, dur: '10.5s', delay: '-3s', sway: '14px' },
  { left: '51%', size: 5, dur: '13.5s', delay: '-6s', sway: '-20px' },
  { left: '60%', size: 8, dur: '11.5s', delay: '-1s', sway: '19px' },
  { left: '69%', size: 6, dur: '14.5s', delay: '-8s', sway: '-15px' },
  { left: '78%', size: 7, dur: '12s', delay: '-5s', sway: '17px' },
  { left: '86%', size: 5, dur: '13s', delay: '-9s', sway: '-18px' },
  { left: '93%', size: 8, dur: '10s', delay: '-2.5s', sway: '12px' },
];

const VIP_TIER_DEFAULTS = {
  1: 'Spark Week',
  2: 'VIP Silver',
  3: 'VIP Gold',
  4: 'VIP Platinum',
  5: 'VIP Diamond',
};

function formatVipBadgeText(tier, days, t) {
  const tierNum = Number(tier || 0);
  const daysNum = Number(days || 0);
  if (!tierNum || !daysNum) return '';
  const tierName = t(`s3.seasonal.vipTiers.t${tierNum}`, {
    defaultValue: VIP_TIER_DEFAULTS[tierNum] || `VIP ${tierNum}`,
  });
  return `${tierName} · ${daysNum}d`;
}

export default function SeasonalCalendarPage() {
  const { slug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { user, profile } = useAuth();

  const isAr = i18n.language?.startsWith('ar');
  const dir = i18n.dir() || (isAr ? 'rtl' : 'ltr');
  const locale = i18n.resolvedLanguage || i18n.language || (isAr ? 'ar' : 'en');

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorKey, setErrorKey] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedCardId, setSelectedCardId] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [scratchingDay, setScratchingDay] = useState(null);
  const [winBanner, setWinBanner] = useState(null);

  // Modals
  const [oddsOpen, setOddsOpen] = useState(false);
  const [oddsTrack, setOddsTrack] = useState('premium');
  const [demoOpen, setDemoOpen] = useState(false);
  const [demoRevealedDays, setDemoRevealedDays] = useState([]);

  const [claimLoyaltyOpen, setClaimLoyaltyOpen] = useState(false);
  const [loyaltyDedication, setLoyaltyDedication] = useState('');
  const [claimingLoyalty, setClaimingLoyalty] = useState(false);

  const [buyOpen, setBuyOpen] = useState(false);
  const [buyDedication, setBuyDedication] = useState('');
  const [buyingCard, setBuyingCard] = useState(false);

  const [giftFriendOpen, setGiftFriendOpen] = useState(false);
  const [friendPidInput, setFriendPidInput] = useState('');
  const [lookingUpFriend, setLookingUpFriend] = useState(false);
  const [friendLookupResult, setFriendLookupResult] = useState(null);
  const [friendDedication, setFriendDedication] = useState('');
  const [friendMessage, setFriendMessage] = useState('');
  const [sendingFriendGift, setSendingFriendGift] = useState(false);

  const [giftCodesOpen, setGiftCodesOpen] = useState(false);
  const [giftCodesTab, setGiftCodesTab] = useState('generate');
  const [codeDedication, setCodeDedication] = useState('');
  const [codeMessage, setCodeMessage] = useState('');
  const [creatingCode, setCreatingCode] = useState(false);
  const [latestGeneratedCode, setLatestGeneratedCode] = useState(null);

  const [redeemCodeInput, setRedeemCodeInput] = useState('');
  const [previewingCode, setPreviewingCode] = useState(false);
  const [codePreview, setCodePreview] = useState(null);
  const [redeemingCode, setRedeemingCode] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const handledUrlCodeRef = useRef('');

  const loadDetail = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
        setErrorKey(null);
      }
      try {
        const res = await seasonalRead.getSeasonDetail({ slug });
        if (res?.available === false) {
          setDetail(res);
          setErrorKey('s3.seasonal.errors.season_not_found');
        } else {
          setDetail(res);
          if (res?.server_now) {
            const parsed = Date.parse(res.server_now);
            if (Number.isFinite(parsed)) setNowMs(parsed);
          }
          const cards = Array.isArray(res?.my_cards) ? res.my_cards : [];
          setSelectedCardId((prev) =>
            prev && cards.some((c) => c.id === prev) ? prev : cards[0]?.id || null
          );
        }
      } catch (err) {
        if (!silent) {
          setErrorKey(mapSeasonalErrorKey(err));
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [slug]
  );

  useEffect(() => {
    void loadDetail();
  }, [loadDetail, user?.id]);

  // Pre-fill default dedication from logged-in user profile name
  useEffect(() => {
    const fallbackName = profile?.name || user?.user_metadata?.name || '';
    if (fallbackName) {
      setLoyaltyDedication((prev) => prev || fallbackName);
      setBuyDedication((prev) => prev || fallbackName);
    }
  }, [profile?.name, user?.user_metadata?.name]);

  const season = detail?.season || null;
  const viewer = detail?.viewer || {};
  const myCards = useMemo(() => (Array.isArray(detail?.my_cards) ? detail.my_cards : []), [detail]);
  const myGiftCodes = useMemo(
    () => (Array.isArray(detail?.my_gift_codes) ? detail.my_gift_codes : []),
    [detail]
  );

  const activeCard = useMemo(
    () => myCards.find((c) => c.id === selectedCardId) || myCards[0] || null,
    [myCards, selectedCardId]
  );

  const countdown = useMemo(
    () =>
      season
        ? formatCountdownParts(season.starts_on, season.today_in_tz, nowMs)
        : { started: true, days: 0, hours: 0, minutes: 0, seconds: 0 },
    [season, nowMs]
  );

  const isEarlyBird = Boolean(
    season && (season.today_in_tz < season.starts_on || !countdown.started)
  );

  useEffect(() => {
    if (!isEarlyBird) return undefined;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [isEarlyBird]);

  // Auto-open ?code= query parameter OR pending gift code saved before sign-up/sign-in
  useEffect(() => {
    const rawFromUrl = searchParams.get('code');
    const rawFromStorage =
      typeof window !== 'undefined' ? window.localStorage.getItem('pending_seasonal_gift_code') : '';
    const cleaned = normalizeGiftCode(rawFromUrl || rawFromStorage || '');
    if (!cleaned || handledUrlCodeRef.current === cleaned) return;
    handledUrlCodeRef.current = cleaned;
    setRedeemCodeInput(cleaned);
    if (rawFromUrl) {
      setGiftCodesTab('redeem');
      setGiftCodesOpen(true);
    }

    setPreviewingCode(true);
    seasonalRead
      .previewGiftCode(cleaned)
      .then((res) => setCodePreview(res))
      .catch(() => {})
      .finally(() => setPreviewingCode(false));
  }, [searchParams, user?.id]);

  const symbolsList = useMemo(() => {
    if (Array.isArray(season?.symbols_config) && season.symbols_config.length > 0) {
      return season.symbols_config;
    }
    return season?.theme_preset === 'ramadan_lanterns'
      ? DEFAULT_RAMADAN_SYMBOLS
      : DEFAULT_WINTER_SYMBOLS;
  }, [season]);

  const symbolsByKey = useMemo(() => {
    const map = new Map();
    symbolsList.forEach((sym) => {
      if (sym?.key) map.set(sym.key, sym);
    });
    return map;
  }, [symbolsList]);

  const { topPrizeCoins, topVipDays } = useMemo(() => {
    let maxCoins = 0;
    let maxVip = 0;
    symbolsList.forEach((sym) => {
      maxCoins = Math.max(maxCoins, Number(sym?.premium_coins || 0));
      maxVip = Math.max(maxVip, Number(sym?.premium_vip_days || 0));
    });
    return {
      topPrizeCoins: maxCoins || 1000000,
      topVipDays: maxVip || 30,
    };
  }, [symbolsList]);

  const demoWindows = useMemo(
    () => buildDemoScratchWindows(season?.theme_preset || 'winter_advent', symbolsList),
    [season?.theme_preset, symbolsList]
  );

  const demoFirstSymbol = symbolsList[0] || DEFAULT_WINTER_SYMBOLS[0];
  const demoCollectedCount = useMemo(() => {
    if (demoRevealedDays.includes(3)) {
      return Number(demoFirstSymbol?.count_required || 3);
    }
    if (demoRevealedDays.includes(2) && demoRevealedDays.includes(1)) return 2;
    if (demoRevealedDays.includes(2) || demoRevealedDays.includes(1)) return 1;
    return 0;
  }, [demoRevealedDays, demoFirstSymbol]);

  const handleCopy = async (text, idKey) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(idKey);
      toast({
        title: t('s3.seasonal.common.copiedTitle', { defaultValue: 'Copied!' }),
      });
      setTimeout(() => setCopiedId((curr) => (curr === idKey ? null : curr)), 1800);
    } catch {
      toast({
        title: t('s3.seasonal.common.copyFailed', { defaultValue: 'Could not copy automatically' }),
        variant: 'destructive',
      });
    }
  };

  const buildShareLink = useCallback(
    (code) => {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const targetSlug = season?.slug || slug || 'winter-advent-2026';
      return `${origin}/seasonal/${targetSlug}?code=${encodeURIComponent(code)}`;
    },
    [season?.slug, slug]
  );

  const buildWhatsAppHref = useCallback(
    (code, dedication) => {
      const shareUrl = buildShareLink(code);
      const seasonTitle = formatSeasonTitle(season, isAr);
      const coinsFmt = Number(topPrizeCoins || 0).toLocaleString(locale);
      const msg = isAr
        ? `أرسلت لك بطاقة مفاجآت FAMO مدفوعة مسبقاً (${seasonTitle})${dedication ? ` إلى: ${dedication}` : ''}! اربح حتى ${coinsFmt} عملة + اشتراك VIP، واحصل مجاناً على بطاقة الولاء عند التسجيل. افتح الرابط واستبدل الكود ${code}: ${shareUrl}`
        : `I sent you a prepaid FAMO Seasonal Gift Card (${seasonTitle})${dedication ? ` for ${dedication}` : ''}! Win up to ${coinsFmt} Coins + VIP Days, plus unlock a 100% Free Loyalty Gems card on joining! Use code ${code} or open: ${shareUrl}`;
      return `https://wa.me/?text=${encodeURIComponent(msg)}`;
    },
    [buildShareLink, isAr, locale, season, topPrizeCoins]
  );

  const handleContinueGiftToAuth = useCallback(
    (code) => {
      const cleaned = normalizeGiftCode(code || redeemCodeInput);
      if (typeof window !== 'undefined') {
        if (cleaned) {
          window.localStorage.setItem('pending_seasonal_gift_code', cleaned);
        }
        window.sessionStorage.setItem(
          'lastRoute',
          `${window.location.pathname}${window.location.search}`
        );
      }
      setGiftCodesOpen(false);
      navigate('/auth');
    },
    [navigate, redeemCodeInput]
  );

  const handleClaimLoyalty = async (e) => {
    if (e) e.preventDefault();
    if (!user) {
      navigate('/auth');
      return;
    }
    setClaimingLoyalty(true);
    try {
      const res = await seasonalAction.claimFreeLoyaltyCard({
        slug: season?.slug || slug,
        seasonId: season?.id,
        dedicationTo: loyaltyDedication.trim() || null,
      });
      setClaimLoyaltyOpen(false);
      toast({
        title: t('s3.seasonal.loyalty.claimSuccessTitle', {
          defaultValue: 'Free Loyalty Card Activated!',
        }),
        description: t('s3.seasonal.loyalty.claimSuccessBody', {
          defaultValue: 'Your 100% Free Withdrawable Gems card is ready.',
        }),
      });
      if (res?.card?.id) {
        setSelectedCardId(res.card.id);
      }
      await loadDetail({ silent: true });
    } catch (err) {
      toast({
        title: t('s3.seasonal.errors.genericTitle', { defaultValue: 'Action could not be completed' }),
        description: t(mapSeasonalErrorKey(err), { defaultValue: 'Please try again.' }),
        variant: 'destructive',
      });
    } finally {
      setClaimingLoyalty(false);
    }
  };

  const handleBuyPremiumCard = async (e) => {
    if (e) e.preventDefault();
    if (!user) {
      navigate('/auth');
      return;
    }
    setBuyingCard(true);
    try {
      const res = await seasonalAction.buyPremiumCard({
        slug: season?.slug || slug,
        seasonId: season?.id,
        expectedPriceCoins: season?.premium_price_coins,
        dedicationTo: buyDedication.trim() || null,
      });
      setBuyOpen(false);
      toast({
        title: t('s3.seasonal.buy.successTitle', { defaultValue: 'Coins Card Unlocked!' }),
        description: t('s3.seasonal.buy.successBody', {
          defaultValue: 'Your Coins & VIP seasonal scratch card is ready.',
        }),
      });
      if (res?.card?.id) {
        setSelectedCardId(res.card.id);
      }
      await loadDetail({ silent: true });
    } catch (err) {
      const errKey = mapSeasonalErrorKey(err);
      if (errKey === 's3.seasonal.errors.price_changed_reconfirm_required') {
        await loadDetail({ silent: true });
      }
      toast({
        title: t('s3.seasonal.errors.genericTitle', { defaultValue: 'Purchase failed' }),
        description: t(errKey, { defaultValue: 'Please check your Coins balance and try again.' }),
        variant: 'destructive',
      });
    } finally {
      setBuyingCard(false);
    }
  };

  const handleLookupFriend = async (e) => {
    if (e) e.preventDefault();
    const cleaned = String(friendPidInput || '').replace(/[^\d]/g, '');
    if (!cleaned) return;
    setLookingUpFriend(true);
    setFriendLookupResult(null);
    try {
      const res = await seasonalRead.lookupRecipient(cleaned);
      setFriendLookupResult(res);
      if (res?.found && !res.is_self && res.name) {
        setFriendDedication((prev) => prev || res.name);
      }
    } catch (err) {
      toast({
        title: t('s3.seasonal.errors.genericTitle', { defaultValue: 'Lookup failed' }),
        description: t(mapSeasonalErrorKey(err), { defaultValue: 'Could not look up Profile ID.' }),
        variant: 'destructive',
      });
    } finally {
      setLookingUpFriend(false);
    }
  };

  const handleSendFriendGift = async (e) => {
    e.preventDefault();
    if (!user) {
      navigate('/auth');
      return;
    }
    setSendingFriendGift(true);
    try {
      const res = await seasonalAction.giftCardToFriend({
        slug: season?.slug || slug,
        seasonId: season?.id,
        recipientProfileId: friendPidInput,
        dedicationTo: friendDedication.trim() || null,
        giftMessage: friendMessage.trim() || null,
      });
      setGiftFriendOpen(false);
      setFriendPidInput('');
      setFriendLookupResult(null);
      setFriendDedication('');
      setFriendMessage('');
      toast({
        title: t('s3.seasonal.gift.friendSuccessTitle', { defaultValue: 'Gift Card Sent!' }),
        description: t('s3.seasonal.gift.friendSuccessBody', {
          name: res?.recipient_name || `#${res?.recipient_profile_id || ''}`,
          defaultValue: `Sent a gifted calendar card to ${res?.recipient_name || 'your friend'}.`,
        }),
      });
      await loadDetail({ silent: true });
    } catch (err) {
      toast({
        title: t('s3.seasonal.errors.genericTitle', { defaultValue: 'Could not send gift' }),
        description: t(mapSeasonalErrorKey(err), { defaultValue: 'Please check recipient ID and Coins.' }),
        variant: 'destructive',
      });
    } finally {
      setSendingFriendGift(false);
    }
  };

  const handleCreateGiftCode = async (e) => {
    e.preventDefault();
    if (!user) {
      navigate('/auth');
      return;
    }
    setCreatingCode(true);
    try {
      const res = await seasonalAction.createGiftCode({
        slug: season?.slug || slug,
        seasonId: season?.id,
        dedicationTo: codeDedication.trim() || null,
        giftMessage: codeMessage.trim() || null,
      });
      setLatestGeneratedCode(res?.gift_code || null);
      setCodeDedication('');
      setCodeMessage('');
      toast({
        title: t('s3.seasonal.gift.codeCreatedTitle', { defaultValue: 'Gift Code Created!' }),
        description: res?.gift_code?.code || '',
      });
      await loadDetail({ silent: true });
    } catch (err) {
      toast({
        title: t('s3.seasonal.errors.genericTitle', { defaultValue: 'Could not create gift code' }),
        description: t(mapSeasonalErrorKey(err), { defaultValue: 'Please check your Coins balance.' }),
        variant: 'destructive',
      });
    } finally {
      setCreatingCode(false);
    }
  };

  const handlePreviewModalCode = async (e) => {
    if (e) e.preventDefault();
    const cleaned = normalizeGiftCode(redeemCodeInput);
    setRedeemCodeInput(cleaned);
    if (!cleaned) return;
    setPreviewingCode(true);
    try {
      const res = await seasonalRead.previewGiftCode(cleaned);
      setCodePreview(res);
    } catch (err) {
      toast({
        title: t('s3.seasonal.hub.redeemErrorTitle', { defaultValue: 'Could not check gift code' }),
        description: t(mapSeasonalErrorKey(err), { defaultValue: 'Please try again.' }),
        variant: 'destructive',
      });
    } finally {
      setPreviewingCode(false);
    }
  };

  const handleRedeemModalCode = async (overrideCode = null) => {
    const cleaned = normalizeGiftCode(
      typeof overrideCode === 'string' ? overrideCode : redeemCodeInput
    );
    if (!cleaned) return;
    if (!user) {
      handleContinueGiftToAuth(cleaned);
      return;
    }
    setRedeemingCode(true);
    try {
      const res = await seasonalAction.redeemGiftCode(cleaned);
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem('pending_seasonal_gift_code');
      }
      setGiftCodesOpen(false);
      setRedeemCodeInput('');
      setCodePreview(null);
      if (searchParams.has('code')) {
        const next = new URLSearchParams(searchParams);
        next.delete('code');
        setSearchParams(next, { replace: true });
      }
      toast({
        title: t('s3.seasonal.gift.redeemSuccessTitle', {
          defaultValue: 'Gift Calendar Unlocked!',
        }),
        description: t('s3.seasonal.gift.redeemSuccessBody', {
          defaultValue: 'Your gifted scratch calendar card is ready.',
        }),
      });
      if (res?.season_slug && res.season_slug !== season?.slug) {
        navigate(`/seasonal/${res.season_slug}`);
        return;
      }
      if (res?.card?.id) {
        setSelectedCardId(res.card.id);
      }
      await loadDetail({ silent: true });
    } catch (err) {
      toast({
        title: t('s3.seasonal.hub.redeemErrorTitle', { defaultValue: 'Could not redeem gift code' }),
        description: t(mapSeasonalErrorKey(err), { defaultValue: 'Please verify the code and try again.' }),
        variant: 'destructive',
      });
    } finally {
      setRedeemingCode(false);
    }
  };

  const handleScratchDay = async (day) => {
    if (!activeCard?.id) return false;
    setScratchingDay(day);
    try {
      const res = await seasonalAction.scratchDay({
        cardId: activeCard.id,
        day,
      });

      const updatedCard = res?.card;
      if (updatedCard) {
        setDetail((prev) => {
          if (!prev) return prev;
          const prevCards = Array.isArray(prev.my_cards) ? prev.my_cards : [];
          const nextCards = prevCards.map((c) => (c.id === updatedCard.id ? updatedCard : c));
          return {
            ...prev,
            my_cards: nextCards,
            viewer: {
              ...(prev.viewer || {}),
              wallet_coins:
                res.wallet_coins != null ? res.wallet_coins : prev.viewer?.wallet_coins,
              wallet_gems: res.wallet_gems != null ? res.wallet_gems : prev.viewer?.wallet_gems,
            },
          };
        });
      }

      if (!res?.already_scratched && (res?.instant_win || res?.tier_win)) {
        const instCoins = Number(res?.instant_win?.coins || 0);
        const instGems = Number(res?.instant_win?.gems || 0);
        const tierCoins = Number(res?.tier_win?.coins || 0);
        const tierGems = Number(res?.tier_win?.gems || 0);
        const vipDays = Number(res?.tier_win?.vip_days || 0);
        const vipTier = Number(res?.tier_win?.vip_tier || 0);

        const compliant = isSafeHybridCompliantPayout(activeCard.card_tier, {
          coins: instCoins + tierCoins,
          gems: instGems + tierGems,
          vipDays,
        });

        if (compliant) {
          setWinBanner({
            day,
            cardTier: activeCard.card_tier,
            instantWin: res.instant_win,
            tierWin: res.tier_win,
            coinsTotal: instCoins + tierCoins,
            gemsTotal: instGems + tierGems,
            vipTier,
            vipDays,
          });
          toast({
            title: t('s3.seasonal.win.toastTitle', {
              day,
              defaultValue: `Day ${day} Prize Unlocked!`,
            }),
            description:
              activeCard.card_tier === 'loyalty_free'
                ? `+${(instGems + tierGems).toLocaleString(locale)} ${t('s3.seasonal.common.gemsUnit', { defaultValue: 'Gems' })}`
                : `+${(instCoins + tierCoins).toLocaleString(locale)} ${t('s3.seasonal.common.coinsUnit', { defaultValue: 'Coins' })}${
                    vipDays > 0 ? ` · ${formatVipBadgeText(vipTier, vipDays, t)}` : ''
                  }`,
          });
        }
      }

      void loadDetail({ silent: true });
      return true;
    } catch (err) {
      toast({
        title: t('s3.seasonal.errors.genericTitle', { defaultValue: 'Could not scratch window' }),
        description: t(mapSeasonalErrorKey(err), { defaultValue: 'Please try again.' }),
        variant: 'destructive',
      });
      return false;
    } finally {
      setScratchingDay(null);
    }
  };

  const handleDemoReveal = (demoDay) => {
    setDemoRevealedDays((prev) => (prev.includes(demoDay) ? prev : [...prev, demoDay]));
    return true;
  };

  const oddsSummary = useMemo(
    () => summarizeOddsTable(detail?.prize_odds, oddsTrack),
    [detail?.prize_odds, oddsTrack]
  );

  const themePreset = season?.theme_preset || 'winter_advent';
  const isRamadan = themePreset === 'ramadan_lanterns';
  const calendarDaysCount = Math.max(1, Math.min(31, Number(season?.days_count || 24)));

  const dayCells = useMemo(() => {
    if (!season) return [];
    const cardDaysByNum = new Map();
    if (Array.isArray(activeCard?.days)) {
      activeCard.days.forEach((d) => cardDaysByNum.set(Number(d.day), d));
    }

    const list = [];
    for (let day = 1; day <= calendarDaysCount; day += 1) {
      const unlockInfo = computeDayUnlockInfo(season, day, season.today_in_tz);
      const serverDay = cardDaysByNum.get(day);
      const status = activeCard
        ? serverDay?.status || unlockInfo.status
        : 'locked';
      const symbolKey = serverDay?.symbol_key || 'seasonal_spark';
      const symMeta = symbolsByKey.get(symbolKey);

      list.push({
        day,
        status,
        unlockDate: serverDay?.unlock_date || unlockInfo.unlockDateStr,
        isRamadanLastTen: unlockInfo.isRamadanLastTen,
        corners: Array.isArray(serverDay?.corners) ? serverDay.corners : [],
        instantWinAmount: Number(serverDay?.instant_win_amount || 0),
        symbolKey,
        symbolImageUrl: symMeta?.image_url || '',
        symbolLabel: formatSymbolLabel(symMeta || symbolKey, isAr),
      });
    }
    return list;
  }, [activeCard, calendarDaysCount, isAr, season, symbolsByKey]);

  const cardTierLabel = (tier) => {
    if (tier === 'loyalty_free') {
      return t('s3.seasonal.card.tierLoyalty', {
        defaultValue: '100% Free Loyalty · Withdrawable Gems',
      });
    }
    if (tier === 'gifted') {
      return t('s3.seasonal.card.tierGifted', {
        defaultValue: 'Gifted Card · Gift Coins + VIP Only',
      });
    }
    return t('s3.seasonal.card.tierPremium', {
      defaultValue: 'Coins Card · Gift Coins + VIP Only',
    });
  };

  return (
    <>
      <AppHeader />
      <main className="seasonal-page" dir={dir} data-theme={themePreset}>
        {/* Subtle Theme Ambient Snowfall / Golden Ramadan Motes */}
        {season && themePreset !== 'custom' && (
          <div
            className={`seasonal-ambient ${
              isRamadan ? 'seasonal-ambient--ramadan' : 'seasonal-ambient--winter'
            }`}
            aria-hidden="true"
          >
            {AMBIENT_MOTES.map((mote, idx) => (
              <span
                key={idx}
                className="seasonal-mote"
                style={{
                  left: mote.left,
                  width: `${mote.size}px`,
                  height: `${mote.size}px`,
                  '--mote-dur': mote.dur,
                  '--mote-delay': mote.delay,
                  '--mote-sway': mote.sway,
                }}
              />
            ))}
          </div>
        )}

        {/* Top Bar */}
        <div className="seasonal-topbar">
          <Link to="/seasonal" className="seasonal-back-link">
            <ArrowLeft size={14} className="seasonal-back-arrow" aria-hidden="true" />
            <span>{t('s3.seasonal.common.allCalendars', { defaultValue: 'All Seasonal Calendars' })}</span>
          </Link>

          <div className="seasonal-topbar-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsMuted((m) => !m)}
              aria-pressed={isMuted}
            >
              {isMuted ? (
                <VolumeX size={14} className="me-1.5" aria-hidden="true" />
              ) : (
                <Volume2 size={14} className="me-1.5" aria-hidden="true" />
              )}
              <span>
                {isMuted
                  ? t('s3.seasonal.common.soundMuted', { defaultValue: 'Sound Off' })
                  : t('s3.seasonal.common.soundOn', { defaultValue: 'Sound On' })}
              </span>
            </Button>

            {season && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setOddsTrack(
                      activeCard?.card_tier === 'loyalty_free' ? 'loyalty_free' : 'premium'
                    );
                    setOddsOpen(true);
                  }}
                >
                  <Info size={14} className="me-1.5" aria-hidden="true" />
                  <span>{t('s3.seasonal.odds.openBtn', { defaultValue: 'Prizes & Odds' })}</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  className="bg-amber-500 text-slate-950 hover:bg-amber-400 font-bold"
                  onClick={() => {
                    setDemoRevealedDays([]);
                    setDemoOpen(true);
                  }}
                >
                  <Sparkles size={14} className="me-1.5" aria-hidden="true" />
                  <span>
                    {t('s3.seasonal.demo.openBtn', {
                      defaultValue: 'Try Interactive Demo Scratch',
                    })}
                  </span>
                </Button>
              </>
            )}
          </div>
        </div>

        {loading ? (
          <div className="space-y-4">
            <div className="seasonal-hero animate-pulse min-h-[220px]" />
            <div className="seasonal-calendar-grid">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                <div key={i} className="seasonal-window animate-pulse min-h-[180px]" />
              ))}
            </div>
          </div>
        ) : errorKey || !season ? (
          <div className="seasonal-redeem-bar text-center py-10">
            <AlertTriangle size={28} className="mx-auto text-amber-500" aria-hidden="true" />
            <h1 className="text-lg font-extrabold mt-2 mb-1">
              {t(errorKey || 's3.seasonal.errors.season_not_found', {
                defaultValue: 'Seasonal calendar not found.',
              })}
            </h1>
            <div className="flex justify-center gap-2 mt-3">
              <Button type="button" variant="outline" onClick={() => void loadDetail()}>
                <RefreshCw size={14} className="me-1.5" />
                <span>{t('s3.seasonal.common.retry', { defaultValue: 'Try Again' })}</span>
              </Button>
              <Button asChild>
                <Link to="/seasonal">
                  {t('s3.seasonal.common.allCalendars', { defaultValue: 'All Seasonal Calendars' })}
                </Link>
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* Festive Hero + Animated Cover + Glowing Early-Bird Countdown */}
            <section className="seasonal-hero" aria-labelledby="seasonal-page-title">
              <SeasonalCoverArt
                themePreset={themePreset}
                coverImageUrl={season.cover_image_url}
              />
              <div className="seasonal-hero-grid">
                <div>
                  <span className="seasonal-eyebrow">
                    {isRamadan ? (
                      <Moon size={14} aria-hidden="true" />
                    ) : (
                      <Snowflake size={14} aria-hidden="true" />
                    )}
                    <span>
                      {t(`s3.seasonal.themes.${themePreset}`, {
                        defaultValue: isRamadan ? 'Ramadan Lanterns' : 'Winter Advent',
                      })}
                    </span>
                  </span>
                  <h1 id="seasonal-page-title">{formatSeasonTitle(season, isAr)}</h1>
                  <p className="seasonal-hero-sub">{formatSeasonSubtitle(season, isAr)}</p>

                  <div className="seasonal-hero-badges">
                    <span className="seasonal-hero-pill">
                      <Calendar size={14} aria-hidden="true" />
                      <span dir="ltr">
                        {season.starts_on} → {season.ends_on}
                      </span>
                    </span>
                    <span className="seasonal-hero-pill">
                      <Sparkles size={14} aria-hidden="true" />
                      <span>
                        {t('s3.seasonal.hub.daysCountPill', {
                          count: calendarDaysCount,
                          defaultValue: `${calendarDaysCount} Windows`,
                        })}
                      </span>
                    </span>
                    <span className="seasonal-hero-pill">
                      <Clock size={14} aria-hidden="true" />
                      <span>
                        {t('s3.seasonal.hero.claimDeadlinePill', {
                          date: season.claim_deadline,
                          defaultValue: `Claim until ${season.claim_deadline}`,
                        })}
                      </span>
                    </span>
                    <span className="seasonal-hero-pill border-amber-300/50 bg-amber-400/20 text-amber-100">
                      <Crown size={14} aria-hidden="true" />
                      <span dir="auto">
                        {t('s3.seasonal.hero.topCoinsVipPill', {
                          coins: Number(topPrizeCoins).toLocaleString(locale),
                          vipDays: topVipDays,
                          defaultValue: `Up to ${Number(topPrizeCoins).toLocaleString(locale)} Coins + ${topVipDays}d VIP`,
                        })}
                      </span>
                    </span>
                  </div>

                  <div className="seasonal-hero-cta">
                    <Button
                      type="button"
                      size="lg"
                      className="bg-amber-400 text-slate-950 hover:bg-amber-300 font-bold"
                      onClick={() => {
                        setDemoRevealedDays([]);
                        setDemoOpen(true);
                      }}
                    >
                      <Sparkles size={16} className="me-2" aria-hidden="true" />
                      <span>
                        {t('s3.seasonal.demo.openBtn', {
                          defaultValue: 'Try Interactive Demo Scratch',
                        })}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="lg"
                      onClick={() => {
                        setOddsTrack(
                          activeCard?.card_tier === 'loyalty_free' ? 'loyalty_free' : 'premium'
                        );
                        setOddsOpen(true);
                      }}
                    >
                      <Info size={16} className="me-2" aria-hidden="true" />
                      <span>{t('s3.seasonal.odds.openBtn', { defaultValue: 'Prizes & Odds' })}</span>
                    </Button>
                  </div>
                </div>

                {isEarlyBird ? (
                  <div className="seasonal-countdown-panel" role="region" aria-label={t('s3.seasonal.hero.earlyBirdTitle', { defaultValue: 'Early-Bird Countdown' })}>
                    <div className="seasonal-countdown-head">
                      <Sparkles size={16} aria-hidden="true" className="text-amber-300 shrink-0" />
                      <span>
                        {t('s3.seasonal.hero.earlyBirdTitle', {
                          defaultValue: 'Early-Bird Access · Window 1 Opens In',
                        })}
                      </span>
                    </div>
                    <div className="seasonal-countdown-boxes" dir="ltr">
                      <div className="seasonal-countdown-box">
                        <strong>{String(countdown.days).padStart(2, '0')}</strong>
                        <span>{t('s3.seasonal.countdown.days', { defaultValue: 'Days' })}</span>
                      </div>
                      <div className="seasonal-countdown-box">
                        <strong>{String(countdown.hours).padStart(2, '0')}</strong>
                        <span>{t('s3.seasonal.countdown.hours', { defaultValue: 'Hours' })}</span>
                      </div>
                      <div className="seasonal-countdown-box">
                        <strong>{String(countdown.minutes).padStart(2, '0')}</strong>
                        <span>{t('s3.seasonal.countdown.minutes', { defaultValue: 'Min' })}</span>
                      </div>
                      <div className="seasonal-countdown-box">
                        <strong>{String(countdown.seconds).padStart(2, '0')}</strong>
                        <span>{t('s3.seasonal.countdown.seconds', { defaultValue: 'Sec' })}</span>
                      </div>
                    </div>
                    <p className="seasonal-countdown-note">
                      {t('s3.seasonal.hero.earlyBirdNote', {
                        date: season.starts_on,
                        tz: season.timezone,
                        defaultValue: `Claim your Free Loyalty card, buy Coins cards, or send Gift Codes early! Scratching opens on ${season.starts_on} (${season.timezone}).`,
                      })}
                    </p>
                  </div>
                ) : (
                  <div className="seasonal-countdown-panel">
                    <div className="seasonal-countdown-head">
                      <Sparkles size={16} aria-hidden="true" />
                      <span>
                        {t('s3.seasonal.hero.liveWindowTitle', {
                          day: season.current_day_number || 1,
                          total: calendarDaysCount,
                          defaultValue: `Day ${season.current_day_number || 1} of ${calendarDaysCount} Active`,
                        })}
                      </span>
                    </div>
                    <p className="seasonal-countdown-note">
                      {t('s3.seasonal.hero.twoWaysSummary', {
                        defaultValue:
                          'Two Ways to Win: match 3 of 4 corners inside any window for an instant reward, plus collect matching seasonal symbols across all windows.',
                      })}
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* Prepaid External Gift Invitation Banner (from ?code= or pending invite) */}
            {codePreview?.valid && (
              <section className="seasonal-guest-gift-banner" role="status">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="seasonal-track-badge seasonal-track-badge--premium">
                      <Gift size={14} aria-hidden="true" />
                      <span>
                        {t('s3.seasonal.gift.guestBannerTitle', {
                          title: isAr
                            ? codePreview.season_title_ar || codePreview.season_title_en
                            : codePreview.season_title_en || codePreview.season_title_ar,
                          defaultValue: `Prepaid Gift Card for ${codePreview.season_title_en || formatSeasonTitle(season, isAr)}`,
                        })}
                      </span>
                    </span>
                    <span dir="ltr" className="font-mono text-xs font-extrabold opacity-80">
                      {codePreview.code}
                    </span>
                  </div>
                  <p className="text-xs font-semibold m-0">
                    {t('s3.seasonal.gift.fromSenderLabel', {
                      name: codePreview.sender_name || '',
                      id: codePreview.sender_profile_id || '—',
                      defaultValue: `From ${codePreview.sender_name || 'Friend'} (#${codePreview.sender_profile_id || '—'})`,
                    })}
                    {codePreview.dedication_to
                      ? ` · ${t('s3.seasonal.card.dedicationPrefix', {
                          defaultValue: 'To / إلى:',
                        })} ${codePreview.dedication_to}`
                      : ''}
                    {codePreview.gift_message ? ` — “${codePreview.gift_message}”` : ''}
                  </p>
                  <p className="text-xs text-muted-foreground m-0">
                    {t('s3.seasonal.gift.guestBannerPrizeNote', {
                      coins: Number(
                        codePreview.top_prize_coins || topPrizeCoins
                      ).toLocaleString(locale),
                      vipDays: Number(codePreview.top_vip_days || topVipDays),
                      defaultValue: `Prepaid card ready to scratch — win up to ${Number(
                        codePreview.top_prize_coins || topPrizeCoins
                      ).toLocaleString(locale)} Coins + ${Number(
                        codePreview.top_vip_days || topVipDays
                      )}d VIP, plus unlock a 100% Free Loyalty Gems card on joining!`,
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {viewer?.authenticated ? (
                    <Button
                      type="button"
                      disabled={redeemingCode}
                      className="bg-amber-500 text-slate-950 hover:bg-amber-400 font-bold"
                      onClick={() => void handleRedeemModalCode(codePreview.code)}
                    >
                      <Gift size={15} className="me-1.5" />
                      <span>
                        {redeemingCode
                          ? t('s3.seasonal.gift.redeemingBtn', { defaultValue: 'Claiming...' })
                          : t('s3.seasonal.gift.redeemNowBannerBtn', {
                              defaultValue: 'Redeem Gift Card Now',
                            })}
                      </span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      className="bg-amber-500 text-slate-950 hover:bg-amber-400 font-bold"
                      onClick={() => handleContinueGiftToAuth(codePreview.code)}
                    >
                      <Sparkles size={15} className="me-1.5" />
                      <span>
                        {t('s3.seasonal.gift.guestCreateAccountBtn', {
                          defaultValue: 'Create Free Account & Claim Gift',
                        })}
                      </span>
                    </Button>
                  )}
                </div>
              </section>
            )}

            {/* Staff Fair-Play Exclusion Banner */}
            {viewer?.is_staff && (
              <div className="seasonal-staff-banner" role="status">
                <ShieldCheck size={20} className="text-blue-500 flex-shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <strong className="block">
                    {t('s3.seasonal.staff.exclusionTitle', {
                      defaultValue: 'Staff Fair-Play Exclusion (Loyalty Free Track)',
                    })}
                  </strong>
                  <span className="text-muted-foreground">
                    {t('s3.seasonal.staff.exclusionBody', {
                      defaultValue:
                        'Staff accounts are excluded from Free Loyalty Gem entries to keep Withdrawable Gems fair for players. You can still test the Interactive Demo or unlock Coins-only cards.',
                    })}
                  </span>
                </div>
              </div>
            )}

            {/* Action Strip */}
            <section className="seasonal-action-bar" aria-label={t('s3.seasonal.actions.sectionAria', { defaultValue: 'Calendar Actions' })}>
              {/* 1. Claim Free Loyalty Card */}
              <div className="seasonal-action-tile seasonal-action-tile--loyalty">
                <div className="seasonal-action-tile-title">
                  <span className="inline-flex items-center gap-1.5">
                    <Gem size={15} className="text-emerald-600 dark:text-emerald-400" />
                    {t('s3.seasonal.actions.loyaltyTitle', { defaultValue: 'Free Loyalty Card' })}
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    {t('s3.seasonal.tracks.loyaltyBadge', { defaultValue: '100% Free' })}
                  </span>
                </div>
                <p>
                  {t('s3.seasonal.actions.loyaltyDesc', {
                    defaultValue: '0 Coins · Awards Withdrawable Gems. 18+ & KYC applies.',
                  })}{' '}
                  <Link to="/wallet" className="seasonal-wallet-link">
                    {t('s3.seasonal.compliance.walletLink', { defaultValue: 'Wallet' })}
                  </Link>
                </p>
                {viewer?.is_staff ? (
                  <Button type="button" variant="outline" size="sm" disabled>
                    {t('s3.seasonal.staff.excludedBtn', { defaultValue: 'Staff Fair-Play Excluded' })}
                  </Button>
                ) : !viewer?.authenticated ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => navigate('/auth')}>
                    {t('s3.seasonal.actions.signInToClaim', { defaultValue: 'Sign In to Claim Free' })}
                  </Button>
                ) : viewer?.has_loyalty_card ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const loyaltyCard = myCards.find((c) => c.card_tier === 'loyalty_free');
                      if (loyaltyCard) setSelectedCardId(loyaltyCard.id);
                    }}
                  >
                    <CheckCircle2 size={14} className="me-1.5 text-emerald-600" />
                    <span>{t('s3.seasonal.actions.loyaltyClaimedBtn', { defaultValue: 'View My Loyalty Card' })}</span>
                  </Button>
                ) : !season.loyalty_enabled ? (
                  <Button type="button" size="sm" variant="outline" disabled>
                    {t('s3.seasonal.actions.loyaltyPaused', { defaultValue: 'Loyalty Track Paused' })}
                  </Button>
                ) : !viewer?.loyalty_eligible ? (
                  <Button type="button" size="sm" variant="outline" disabled>
                    {t('s3.seasonal.actions.loyaltyActivityNeeded', {
                      days: season.loyalty_min_activity_days,
                      defaultValue: `Requires ${season.loyalty_min_activity_days}+ Account Days`,
                    })}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-500 text-white"
                    onClick={() => setClaimLoyaltyOpen(true)}
                  >
                    <Gem size={14} className="me-1.5" />
                    <span>{t('s3.seasonal.actions.claimFreeBtn', { defaultValue: 'Claim 100% Free Card' })}</span>
                  </Button>
                )}
              </div>

              {/* 2. Buy Coins Card */}
              <div className="seasonal-action-tile seasonal-action-tile--premium">
                <div className="seasonal-action-tile-title">
                  <span className="inline-flex items-center gap-1.5">
                    <Coins size={15} className="text-amber-600 dark:text-amber-400" />
                    {t('s3.seasonal.actions.buyTitle', { defaultValue: 'Buy Coins Card' })}
                  </span>
                  <span dir="ltr" className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                    {Number(season.premium_price_coins || 0).toLocaleString(locale)}{' '}
                    {t('s3.seasonal.common.coinsUnit', { defaultValue: 'Coins' })}
                  </span>
                </div>
                <p>
                  {t('s3.seasonal.actions.buyDescWinning', {
                    coins: Number(topPrizeCoins).toLocaleString(locale),
                    defaultValue: `Win up to ${Number(topPrizeCoins).toLocaleString(locale)} Gift Coins + VIP Days! In-app rewards (no Gems).`,
                  })}
                </p>
                {!viewer?.authenticated ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => navigate('/auth')}>
                    {t('s3.seasonal.actions.signInToBuy', { defaultValue: 'Sign In to Unlock' })}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={season.status !== 'active'}
                    onClick={() => setBuyOpen(true)}
                  >
                    <Coins size={14} className="me-1.5" />
                    <span>{t('s3.seasonal.actions.buyCardBtn', { defaultValue: 'Unlock Card with Coins' })}</span>
                  </Button>
                )}
              </div>

              {/* 3. Gift to Friend */}
              <div className="seasonal-action-tile">
                <div className="seasonal-action-tile-title">
                  <span className="inline-flex items-center gap-1.5">
                    <Send size={15} className="text-sky-600 dark:text-sky-400" />
                    {t('s3.seasonal.actions.giftFriendTitle', { defaultValue: 'Gift to Friend' })}
                  </span>
                </div>
                <p>
                  {t('s3.seasonal.actions.giftFriendDescWinning', {
                    coins: Number(topPrizeCoins).toLocaleString(locale),
                    defaultValue: `Send a winning card (up to ${Number(topPrizeCoins).toLocaleString(locale)} Coins + VIP) directly by FAMO Profile ID.`,
                  })}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={season.status !== 'active'}
                  onClick={() => {
                    if (!viewer?.authenticated) {
                      navigate('/auth');
                      return;
                    }
                    setGiftFriendOpen(true);
                  }}
                >
                  <Gift size={14} className="me-1.5" />
                  <span>{t('s3.seasonal.actions.giftFriendBtn', { defaultValue: 'Send to Friend' })}</span>
                </Button>
              </div>

              {/* 4. Prepaid Gift Coupons (Outside & Inside FAMO) */}
              <div className="seasonal-action-tile">
                <div className="seasonal-action-tile-title">
                  <span className="inline-flex items-center gap-1.5">
                    <Ticket size={15} className="text-violet-600 dark:text-violet-400" />
                    {t('s3.seasonal.actions.giftCodesTitleExternal', {
                      defaultValue: 'Prepaid Gift Coupons',
                    })}
                  </span>
                </div>
                <p>
                  {t('s3.seasonal.actions.giftCodesDescExternal', {
                    coins: Number(topPrizeCoins).toLocaleString(locale),
                    defaultValue: `Create prepaid winning coupons (up to ${Number(topPrizeCoins).toLocaleString(locale)} Coins + VIP) to invite friends outside FAMO or redeem a code.`,
                  })}
                </p>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                      setGiftCodesTab('generate');
                      setGiftCodesOpen(true);
                    }}
                  >
                    <Share2 size={13} className="me-1" />
                    <span>{t('s3.seasonal.actions.shareBtn', { defaultValue: 'Share' })}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="flex-1"
                    onClick={() => {
                      setGiftCodesTab('redeem');
                      setGiftCodesOpen(true);
                    }}
                  >
                    <Ticket size={13} className="me-1" />
                    <span>{t('s3.seasonal.actions.redeemBtn', { defaultValue: 'Redeem' })}</span>
                  </Button>
                </div>
              </div>
            </section>

            {/* Win Celebration Banner */}
            {winBanner && (
              <div className="seasonal-win-banner" role="status">
                <div className="flex items-center gap-3">
                  <Crown size={24} className="flex-shrink-0" aria-hidden="true" />
                  <div>
                    <strong className="block text-sm font-extrabold">
                      {t('s3.seasonal.win.bannerTitle', {
                        day: winBanner.day,
                        defaultValue: `Congratulations! Day ${winBanner.day} Reward Unlocked`,
                      })}
                    </strong>
                    <span className="text-xs font-semibold">
                      {winBanner.cardTier === 'loyalty_free'
                        ? t('s3.seasonal.win.bannerLoyaltySummary', {
                            gems: Number(winBanner.gemsTotal || 0).toLocaleString(locale),
                            defaultValue: `+${Number(winBanner.gemsTotal || 0).toLocaleString(locale)} Withdrawable Gems added to your wallet!`,
                          })
                        : t('s3.seasonal.win.bannerPremiumSummary', {
                            coins: Number(winBanner.coinsTotal || 0).toLocaleString(locale),
                            vip:
                              winBanner.vipDays > 0
                                ? ` + ${formatVipBadgeText(winBanner.vipTier, winBanner.vipDays, t)}`
                                : '',
                            defaultValue: `+${Number(winBanner.coinsTotal || 0).toLocaleString(locale)} Gift Coins${
                              winBanner.vipDays > 0
                                ? ` + ${formatVipBadgeText(winBanner.vipTier, winBanner.vipDays, t)}`
                                : ''
                            } credited!`,
                          })}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWinBanner(null)}
                  className="p-1.5 rounded-full hover:bg-black/10"
                  aria-label={t('s3.seasonal.common.dismiss', { defaultValue: 'Dismiss' })}
                >
                  <X size={16} />
                </button>
              </div>
            )}

            {/* Card Switcher Pills (when user owns multiple cards) */}
            {myCards.length > 1 && (
              <div
                className="seasonal-card-switcher"
                role="tablist"
                aria-label={t('s3.seasonal.card.switcherAria', {
                  defaultValue: 'Your seasonal cards',
                })}
              >
                {myCards.map((card, index) => {
                  const selected = activeCard?.id === card.id;
                  const shortCode = card.serial_code?.slice(-6) || `#${index + 1}`;
                  const tierTag =
                    card.card_tier === 'loyalty_free'
                      ? t('s3.seasonal.card.shortLoyalty', { defaultValue: 'Free Gems' })
                      : card.card_tier === 'gifted'
                        ? t('s3.seasonal.card.shortGifted', { defaultValue: 'Gift' })
                        : t('s3.seasonal.card.shortPremium', { defaultValue: 'Coins+VIP' });
                  return (
                    <button
                      key={card.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      className="seasonal-card-tab"
                      onClick={() => setSelectedCardId(card.id)}
                    >
                      <span>{tierTag}</span>
                      <span dir="ltr">· {card.scratched_count}/{calendarDaysCount}</span>
                      <span dir="ltr" className="opacity-75 text-[11px]">({shortCode})</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Active Card Header (Dedication, Serial, Sender Info, Totals) */}
            {activeCard ? (
              <section className="seasonal-active-card-banner" aria-label={t('s3.seasonal.card.activeAria', { defaultValue: 'Active scratch card' })}>
                <div className="seasonal-active-card-top">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`seasonal-track-badge ${
                          activeCard.card_tier === 'loyalty_free'
                            ? 'seasonal-track-badge--loyalty'
                            : 'seasonal-track-badge--premium'
                        }`}
                      >
                        {activeCard.card_tier === 'loyalty_free' ? (
                          <Gem size={13} aria-hidden="true" />
                        ) : (
                          <Coins size={13} aria-hidden="true" />
                        )}
                        <span>{cardTierLabel(activeCard.card_tier)}</span>
                      </span>

                      {activeCard.gifted_by_name && (
                        <span className="seasonal-status-pill">
                          <Gift size={12} aria-hidden="true" />
                          <span>
                            {t('s3.seasonal.gift.fromSenderLabel', {
                              name: activeCard.gifted_by_name,
                              id: activeCard.gifted_by_profile_id || '—',
                              defaultValue: `From ${activeCard.gifted_by_name} (#${activeCard.gifted_by_profile_id || '—'})`,
                            })}
                          </span>
                        </span>
                      )}
                    </div>

                    <p className="seasonal-dedication">
                      {t('s3.seasonal.card.dedicationPrefix', { defaultValue: 'To / إلى:' })}{' '}
                      <bdi dir="auto">
                        {activeCard.dedication_to ||
                          profile?.name ||
                          t('s3.seasonal.card.defaultOwner', { defaultValue: 'Player' })}
                      </bdi>
                    </p>

                    {activeCard.gift_message && (
                      <blockquote className="seasonal-gift-quote">
                        “{activeCard.gift_message}”
                      </blockquote>
                    )}
                  </div>

                  <div className="seasonal-card-meta-pills">
                    <button
                      type="button"
                      className="seasonal-serial-pill"
                      onClick={() => void handleCopy(activeCard.serial_code, 'serial')}
                      title={t('s3.seasonal.card.copySerial', { defaultValue: 'Copy serial code' })}
                    >
                      <span dir="ltr">{activeCard.serial_code}</span>
                      {copiedId === 'serial' ? <Check size={12} /> : <Copy size={12} />}
                    </button>

                    <span className="seasonal-status-pill" dir="ltr">
                      {activeCard.scratched_count} / {calendarDaysCount}{' '}
                      {t('s3.seasonal.card.scratchedUnit', { defaultValue: 'scratched' })}
                    </span>

                    {activeCard.card_tier === 'loyalty_free' ? (
                      <span className="seasonal-track-badge seasonal-track-badge--loyalty" dir="ltr">
                        <Gem size={13} />
                        {Number(activeCard.total_gems_won || 0).toLocaleString(locale)}{' '}
                        {t('s3.seasonal.common.gemsUnit', { defaultValue: 'Gems' })}
                      </span>
                    ) : (
                      <>
                        <span className="seasonal-track-badge seasonal-track-badge--premium" dir="ltr">
                          <Coins size={13} />
                          {Number(activeCard.total_coins_won || 0).toLocaleString(locale)}{' '}
                          {t('s3.seasonal.common.coinsUnit', { defaultValue: 'Coins' })}
                        </span>
                        {Number(activeCard.total_vip_days_won || 0) > 0 && (
                          <span className="seasonal-track-badge seasonal-track-badge--premium" dir="ltr">
                            <Crown size={13} />
                            +{activeCard.total_vip_days_won}d VIP
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {activeCard.card_tier === 'loyalty_free' && (
                  <div className="seasonal-kyc-note">
                    <span>
                      {t('s3.seasonal.compliance.kycNotice', {
                        defaultValue:
                          '18+ only. Identity verification (KYC) applies before withdrawing Gems.',
                      })}
                    </span>
                    <Link to="/wallet" className="seasonal-wallet-link">
                      {t('s3.seasonal.compliance.walletLink', { defaultValue: 'Open Wallet' })}
                    </Link>
                  </div>
                )}
              </section>
            ) : (
              <section className="seasonal-active-card-banner">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h2 className="text-base font-extrabold m-0">
                      {t('s3.seasonal.card.noCardTitle', {
                        defaultValue: 'No Scratch Card Selected Yet',
                      })}
                    </h2>
                    <p className="text-sm text-muted-foreground mt-1 mb-0">
                      {t('s3.seasonal.card.noCardBody', {
                        defaultValue:
                          'Claim your 100% Free Loyalty Card, unlock a Coins card above, redeem a Gift Code, or try the Interactive Demo Scratch!',
                      })}
                    </p>
                  </div>
                  <Button
                    type="button"
                    className="bg-amber-400 text-slate-950 hover:bg-amber-300 font-bold"
                    onClick={() => {
                      setDemoRevealedDays([]);
                      setDemoOpen(true);
                    }}
                  >
                    <Sparkles size={15} className="me-1.5" />
                    <span>
                      {t('s3.seasonal.demo.openBtn', {
                        defaultValue: 'Try Interactive Demo Scratch',
                      })}
                    </span>
                  </Button>
                </div>
              </section>
            )}

            {/* Main Board Split: 24/30-Window Calendar Grid + 10-Symbol Cumulative Collection Ladder */}
            <section className="seasonal-board-layout" aria-label={t('s3.seasonal.board.aria', { defaultValue: 'Calendar Windows and Symbol Ladder' })}>
              <div>
                <div className="seasonal-section-head">
                  <div>
                    <h2>
                      {t('s3.seasonal.board.gridTitle', {
                        count: calendarDaysCount,
                        defaultValue: `${calendarDaysCount}-Window Scratch Calendar`,
                      })}
                    </h2>
                    <p>
                      {isRamadan
                        ? t('s3.seasonal.board.ramadanGridHint', {
                            defaultValue:
                              'Rub metallic foil to reveal 4 corner amounts + your hidden Ramadan symbol. Golden borders mark the Last 10 Nights.',
                          })
                        : t('s3.seasonal.board.gridHint', {
                            defaultValue:
                              'Drag across the metallic foil (or use Quick Reveal) to uncover 4 corners + your hidden seasonal symbol.',
                          })}
                    </p>
                  </div>
                </div>

                <div className="seasonal-calendar-grid">
                  {dayCells.map((cell) => (
                    <ScratchWindowCanvas
                      key={`${activeCard?.id || 'preview'}-${cell.day}`}
                      day={cell.day}
                      status={cell.status}
                      unlockDate={cell.unlockDate}
                      isRamadanLastTen={cell.isRamadanLastTen}
                      themePreset={themePreset}
                      cardTier={activeCard?.card_tier || 'premium'}
                      corners={cell.corners}
                      instantWinAmount={cell.instantWinAmount}
                      symbolKey={cell.symbolKey}
                      symbolImageUrl={cell.symbolImageUrl}
                      symbolLabel={cell.symbolLabel}
                      isMuted={isMuted}
                      isBusy={scratchingDay === cell.day}
                      onReveal={handleScratchDay}
                    />
                  ))}
                </div>
              </div>

              {/* Sticky / Adjacent 10-Symbol Cumulative Collection Ladder */}
              <aside
                className="seasonal-ladder"
                aria-labelledby="seasonal-ladder-heading"
              >
                <div>
                  <h2 id="seasonal-ladder-heading" className="text-base font-extrabold m-0 flex items-center gap-2">
                    <Crown size={18} className="text-amber-500" aria-hidden="true" />
                    <span>
                      {t('s3.seasonal.ladder.title', {
                        defaultValue: '10-Symbol Collection Ladder',
                      })}
                    </span>
                  </h2>
                  <p className="text-xs text-muted-foreground mt-1 mb-0">
                    {t('s3.seasonal.ladder.subtitle', {
                      defaultValue:
                        'Collect required matching symbols across the calendar on one card to unlock milestone rewards.',
                    })}
                  </p>
                </div>

                <div className="seasonal-ladder-list">
                  {symbolsList.map((sym, idx) => {
                    const req = Math.max(1, Number(sym.count_required || 3));
                    const collected = Math.max(
                      0,
                      Number(activeCard?.symbol_counts?.[sym.key] || 0)
                    );
                    const claimed =
                      Array.isArray(activeCard?.claimed_tiers) &&
                      activeCard.claimed_tiers.includes(sym.key);
                    const pct = Math.min(100, Math.round((collected / req) * 100));
                    const isGrand = idx === symbolsList.length - 1;
                    const isLoyaltyCard = activeCard?.card_tier === 'loyalty_free';
                    const vipText = formatVipBadgeText(
                      sym.premium_vip_tier,
                      sym.premium_vip_days,
                      t
                    );

                    return (
                      <div
                        key={sym.key}
                        className={[
                          'seasonal-ladder-row',
                          claimed ? 'seasonal-ladder-row--claimed' : '',
                          isGrand ? 'seasonal-ladder-row--grand' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        <div className="w-9 h-9 rounded-lg bg-background border border-border flex items-center justify-center">
                          <SeasonalSymbolIcon
                            symbolKey={sym.key}
                            imageUrl={sym.image_url}
                            size={28}
                            alt={formatSymbolLabel(sym, isAr)}
                          />
                        </div>

                        <div className="seasonal-ladder-meta">
                          <div className="seasonal-ladder-top">
                            <strong className="truncate font-bold">
                              {formatSymbolLabel(sym, isAr)}
                            </strong>
                            <span
                              dir="ltr"
                              className="text-xs font-extrabold whitespace-nowrap"
                            >
                              {claimed ? '✓ ' : ''}
                              {collected} / {req}
                            </span>
                          </div>

                          <div className="seasonal-ladder-progress-track" aria-hidden="true">
                            <div
                              className="seasonal-ladder-progress-fill"
                              style={{ width: `${pct}%` }}
                            />
                          </div>

                          <div className="seasonal-ladder-reward">
                            {isLoyaltyCard ? (
                              <span dir="ltr" className="font-bold text-emerald-700 dark:text-emerald-300">
                                {Number(sym.loyalty_gems || 0).toLocaleString(locale)}{' '}
                                {t('s3.seasonal.common.gemsUnit', { defaultValue: 'Gems' })}
                              </span>
                            ) : activeCard ? (
                              <span dir="ltr" className="font-bold text-amber-700 dark:text-amber-300">
                                {Number(sym.premium_coins || 0).toLocaleString(locale)}{' '}
                                {t('s3.seasonal.common.coinsUnit', { defaultValue: 'Coins' })}
                                {vipText ? ` · ${vipText}` : ''}
                              </span>
                            ) : (
                              <span dir="ltr">
                                {Number(sym.premium_coins || 0).toLocaleString(locale)}{' '}
                                {t('s3.seasonal.common.coinsUnit', { defaultValue: 'Coins' })}
                                {vipText ? ` · ${vipText}` : ''} /{' '}
                                {Number(sym.loyalty_gems || 0).toLocaleString(locale)}{' '}
                                {t('s3.seasonal.common.gemsUnit', { defaultValue: 'Gems' })}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </aside>
            </section>
          </>
        )}

        {/* MODAL 1: Interactive Demo Scratch */}
        <Dialog open={demoOpen} onOpenChange={setDemoOpen}>
          <DialogContent dir={dir} className="seasonal-dialog-content max-w-3xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles size={18} className="text-amber-500" aria-hidden="true" />
                <span>
                  {t('s3.seasonal.demo.modalTitle', {
                    defaultValue: 'Interactive Demo Scratch (Preview)',
                  })}
                </span>
              </DialogTitle>
              <DialogDescription>
                {t('s3.seasonal.demo.modalDesc', {
                  defaultValue:
                    'Try scratching the metallic foil below! Demo mode uses sample windows — no Coins spent and no real prizes credited.',
                })}
              </DialogDescription>
            </DialogHeader>

            <div className="flex items-center justify-between gap-2 flex-wrap px-3 py-2 rounded-xl bg-muted/60 border border-border text-xs">
              <div className="flex items-center gap-2">
                <SeasonalSymbolIcon
                  symbolKey={demoFirstSymbol?.key}
                  imageUrl={demoFirstSymbol?.image_url}
                  size={22}
                />
                <span className="font-bold">
                  {t('s3.seasonal.demo.progressLabel', {
                    symbol: formatSymbolLabel(demoFirstSymbol, isAr),
                    count: demoCollectedCount,
                    required: Number(demoFirstSymbol?.count_required || 3),
                    defaultValue: `${formatSymbolLabel(demoFirstSymbol, isAr)}: ${demoCollectedCount} / ${Number(demoFirstSymbol?.count_required || 3)}`,
                  })}
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setDemoRevealedDays([])}
              >
                <RefreshCw size={13} className="me-1.5" />
                <span>{t('s3.seasonal.demo.resetBtn', { defaultValue: 'Reset Foil' })}</span>
              </Button>
            </div>

            <div className="seasonal-demo-grid">
              {demoWindows.map((win) => {
                const isWinRevealed = demoRevealedDays.includes(win.day);
                const demoLabelKey =
                  win.demoKind === 'instant_win'
                    ? 's3.seasonal.demo.win1Label'
                    : win.demoKind === 'near_miss'
                      ? 's3.seasonal.demo.win2Label'
                      : 's3.seasonal.demo.win3Label';
                return (
                  <div key={win.day} className="flex flex-col gap-1.5 min-w-0">
                    <span className="text-xs font-bold text-muted-foreground truncate">
                      {t(demoLabelKey, {
                        count: win.countRequired,
                        defaultValue: win.label,
                      })}
                    </span>
                    <ScratchWindowCanvas
                      day={win.day}
                      status={isWinRevealed ? 'scratched' : 'ready'}
                      themePreset={themePreset}
                      cardTier="demo"
                      corners={win.corners}
                      instantWinAmount={win.instantWinAmount}
                      symbolKey={win.symbolKey}
                      symbolImageUrl={symbolsByKey.get(win.symbolKey)?.image_url || ''}
                      symbolLabel={formatSymbolLabel(
                        symbolsByKey.get(win.symbolKey) || win.symbolKey,
                        isAr
                      )}
                      isMuted={isMuted}
                      isDemo
                      onReveal={handleDemoReveal}
                    />
                  </div>
                );
              })}
            </div>

            {(demoRevealedDays.includes(1) || demoRevealedDays.includes(3)) && (
              <div className="seasonal-win-banner m-0" role="status">
                <div className="flex items-center gap-2.5 text-xs font-bold">
                  <Crown size={18} className="flex-shrink-0" aria-hidden="true" />
                  <span>
                    {demoRevealedDays.includes(3)
                      ? t('s3.seasonal.demo.completeBanner', {
                          symbol: formatSymbolLabel(demoFirstSymbol, isAr),
                          count: Number(demoFirstSymbol?.count_required || 3),
                          defaultValue: `Demo Collection Complete! ${Number(demoFirstSymbol?.count_required || 3)}x ${formatSymbolLabel(demoFirstSymbol, isAr)} unlocks a milestone reward.`,
                        })
                      : t('s3.seasonal.demo.instantBanner', {
                          defaultValue: 'Demo 3-of-4 Match! Instant corner prize highlighted in gold.',
                        })}
                  </span>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* MODAL 2: Prizes & Odds */}
        <Dialog open={oddsOpen} onOpenChange={setOddsOpen}>
          <DialogContent dir={dir} className="seasonal-dialog-content max-w-3xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Info size={18} className="text-amber-500" aria-hidden="true" />
                <span>
                  {t('s3.seasonal.odds.modalTitle', {
                    defaultValue: 'Two Ways to Win · Prizes & Fixed Deck Odds',
                  })}
                </span>
              </DialogTitle>
              <DialogDescription>
                {t('s3.seasonal.odds.modalDesc', {
                  defaultValue:
                    '1) Instant 3-of-4 matching corners in a daily window. 2) Cumulative 10-symbol collection across all windows on one card.',
                })}
              </DialogDescription>
            </DialogHeader>

            <div className="flex gap-2 flex-wrap">
              <Button
                type="button"
                size="sm"
                variant={oddsTrack === 'premium' ? 'default' : 'outline'}
                onClick={() => setOddsTrack('premium')}
              >
                <Coins size={14} className="me-1.5" />
                <span>
                  {t('s3.seasonal.odds.tabPremium', {
                    defaultValue: 'Coins & Gifted Track (Coins + VIP)',
                  })}
                </span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant={oddsTrack === 'loyalty_free' ? 'default' : 'outline'}
                onClick={() => setOddsTrack('loyalty_free')}
              >
                <Gem size={14} className="me-1.5" />
                <span>
                  {t('s3.seasonal.odds.tabLoyalty', {
                    defaultValue: 'Free Loyalty Track (Withdrawable Gems)',
                  })}
                </span>
              </Button>
            </div>

            <div className="flex items-center justify-between gap-3 flex-wrap text-xs bg-muted/50 px-3 py-2 rounded-xl border border-border">
              <span>
                {t('s3.seasonal.odds.deckRemaining', {
                  remaining: Number(oddsSummary.remainingCards || 0).toLocaleString(locale),
                  total: Number(oddsSummary.totalCards || 0).toLocaleString(locale),
                  defaultValue: `Remaining Deck Slots: ${oddsSummary.remainingCards} / ${oddsSummary.totalCards}`,
                })}
              </span>
              {season?.claim_deadline && (
                <span>
                  {t('s3.seasonal.odds.claimDeadlineInfo', {
                    date: season.claim_deadline,
                    days: season.claim_deadline_days,
                    defaultValue: `Claim Deadline: ${season.claim_deadline} (${season.claim_deadline_days}d after end)`,
                  })}
                </span>
              )}
            </div>

            <div className="seasonal-odds-table-wrap">
              <table className="seasonal-odds-table">
                <thead>
                  <tr>
                    <th>{t('s3.seasonal.odds.colPrize', { defaultValue: 'Prize Tier' })}</th>
                    <th>{t('s3.seasonal.odds.colRule', { defaultValue: 'Requirement' })}</th>
                    <th>{t('s3.seasonal.odds.colReward', { defaultValue: 'Reward' })}</th>
                    <th>{t('s3.seasonal.odds.colRemaining', { defaultValue: 'Remaining' })}</th>
                    <th>{t('s3.seasonal.odds.colOdds', { defaultValue: 'Deck Odds' })}</th>
                  </tr>
                </thead>
                <tbody>
                  {oddsSummary.rows.map((row, idx) => {
                    const isSymbol = row.kind === 'symbol';
                    const label = isSymbol
                      ? formatSymbolLabel(row, isAr)
                      : t('s3.seasonal.odds.instantMatchLabel', {
                          defaultValue: 'Instant 3-of-4 Corner Match',
                        });
                    const vipText =
                      oddsTrack === 'premium'
                        ? formatVipBadgeText(row.vipTier, row.vipDays, t)
                        : '';
                    return (
                      <tr key={`${row.kind}-${row.symbol_key || row.instant_amount}-${idx}`}>
                        <td>
                          <div className="flex items-center gap-2">
                            {isSymbol ? (
                              <SeasonalSymbolIcon
                                symbolKey={row.symbol_key}
                                imageUrl={row.image_url || symbolsByKey.get(row.symbol_key)?.image_url}
                                size={22}
                              />
                            ) : (
                              <Star size={18} className="text-amber-500 flex-shrink-0" />
                            )}
                            <span className="font-semibold">{label}</span>
                          </div>
                        </td>
                        <td dir="ltr">
                          {isSymbol
                            ? `${row.count_required || '—'}x`
                            : t('s3.seasonal.odds.threeOfFour', { defaultValue: '3 / 4' })}
                        </td>
                        <td dir="ltr" className="font-bold">
                          {oddsTrack === 'loyalty_free'
                            ? `${Number(row.gems || 0).toLocaleString(locale)} ${t('s3.seasonal.common.gemsUnit', { defaultValue: 'Gems' })}`
                            : `${Number(row.coins || 0).toLocaleString(locale)} ${t('s3.seasonal.common.coinsUnit', { defaultValue: 'Coins' })}${
                                vipText ? ` + ${vipText}` : ''
                              }`}
                        </td>
                        <td dir="ltr">
                          {Number(row.remaining_slots || 0).toLocaleString(locale)} /{' '}
                          {Number(row.total_slots || 0).toLocaleString(locale)}
                        </td>
                        <td dir="ltr">{row.oddsRatioText}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="seasonal-kyc-note">
              <span>
                {t('s3.seasonal.compliance.kycNotice', {
                  defaultValue:
                    '18+ only. Identity verification (KYC) applies before withdrawing Gems.',
                })}
              </span>
              <Link to="/wallet" className="seasonal-wallet-link" onClick={() => setOddsOpen(false)}>
                {t('s3.seasonal.compliance.walletLink', { defaultValue: 'Open Wallet' })}
              </Link>
            </div>
          </DialogContent>
        </Dialog>

        {/* MODAL 3: Claim Free Loyalty Card */}
        <Dialog open={claimLoyaltyOpen} onOpenChange={setClaimLoyaltyOpen}>
          <DialogContent dir={dir} className="seasonal-dialog-content max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Gem size={18} className="text-emerald-500" />
                <span>
                  {t('s3.seasonal.loyalty.modalTitle', {
                    defaultValue: 'Claim 100% Free Loyalty Card',
                  })}
                </span>
              </DialogTitle>
              <DialogDescription>
                {t('s3.seasonal.loyalty.modalDesc', {
                  defaultValue:
                    'Costs 0 Coins. Rewards Withdrawable Gems from the season loyalty prize pool.',
                })}
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleClaimLoyalty} className="space-y-4">
              <div>
                <label
                  htmlFor="loyalty-dedication-input"
                  className="block text-xs font-bold mb-1.5"
                >
                  {t('s3.seasonal.card.dedicationInputLabel', {
                    defaultValue: 'Dedication Name ("To / إلى")',
                  })}
                </label>
                <Input
                  id="loyalty-dedication-input"
                  value={loyaltyDedication}
                  maxLength={80}
                  onChange={(e) => setLoyaltyDedication(e.target.value)}
                  placeholder={profile?.name || ''}
                />
              </div>

              <div className="seasonal-kyc-note">
                <span>
                  {t('s3.seasonal.compliance.kycNotice', {
                    defaultValue:
                      '18+ only. Identity verification (KYC) applies before withdrawing Gems.',
                  })}
                </span>
                <Link to="/wallet" className="seasonal-wallet-link">
                  {t('s3.seasonal.compliance.walletLink', { defaultValue: 'Open Wallet' })}
                </Link>
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setClaimLoyaltyOpen(false)}>
                  {t('s3.seasonal.common.cancel', { defaultValue: 'Cancel' })}
                </Button>
                <Button
                  type="submit"
                  className="bg-emerald-600 hover:bg-emerald-500 text-white"
                  disabled={claimingLoyalty}
                >
                  {claimingLoyalty
                    ? t('s3.seasonal.common.processing', { defaultValue: 'Claiming...' })
                    : t('s3.seasonal.actions.claimFreeBtn', { defaultValue: 'Claim 100% Free Card' })}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* MODAL 4: Buy Coins Card */}
        <Dialog open={buyOpen} onOpenChange={setBuyOpen}>
          <DialogContent dir={dir} className="seasonal-dialog-content max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Coins size={18} className="text-amber-500" />
                <span>
                  {t('s3.seasonal.buy.modalTitle', { defaultValue: 'Unlock Coins Scratch Card' })}
                </span>
              </DialogTitle>
              <DialogDescription>
                {t('s3.seasonal.buy.modalDesc', {
                  defaultValue: 'Awards Gift Coins and VIP Days ONLY (never Withdrawable Gems).',
                })}
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleBuyPremiumCard} className="space-y-4">
              <div className="p-3 rounded-xl bg-muted/60 border border-border text-xs space-y-1">
                <div className="flex justify-between">
                  <span>{t('s3.seasonal.buy.priceLabel', { defaultValue: 'Card Price' })}</span>
                  <strong dir="ltr">
                    {Number(season?.premium_price_coins || 0).toLocaleString(locale)}{' '}
                    {t('s3.seasonal.common.coinsUnit', { defaultValue: 'Coins' })}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>{t('s3.seasonal.buy.balanceLabel', { defaultValue: 'Your Coins Balance' })}</span>
                  <strong dir="ltr">
                    {Number(viewer?.wallet_coins || 0).toLocaleString(locale)}{' '}
                    {t('s3.seasonal.common.coinsUnit', { defaultValue: 'Coins' })}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>{t('s3.seasonal.buy.ownedLabel', { defaultValue: 'Cards Limit' })}</span>
                  <strong dir="ltr">
                    {Number(viewer?.premium_cards_count || 0)} /{' '}
                    {Number(season?.max_premium_cards_per_user || 10)}
                  </strong>
                </div>
              </div>

              {Number(viewer?.wallet_coins || 0) < Number(season?.premium_price_coins || 0) && (
                <div className="text-xs text-amber-700 dark:text-amber-300 flex items-center justify-between gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30">
                  <span>
                    {t('s3.seasonal.errors.insufficient_coins', {
                      defaultValue: 'Not enough Coins in your wallet.',
                    })}
                  </span>
                  <Link to="/wallet?tab=coins" className="seasonal-wallet-link">
                    {t('s3.seasonal.tracks.topUpCoinsLink', { defaultValue: 'Open Wallet' })}
                  </Link>
                </div>
              )}

              <div>
                <label htmlFor="buy-dedication-input" className="block text-xs font-bold mb-1.5">
                  {t('s3.seasonal.card.dedicationInputLabel', {
                    defaultValue: 'Dedication Name ("To / إلى")',
                  })}
                </label>
                <Input
                  id="buy-dedication-input"
                  value={buyDedication}
                  maxLength={80}
                  onChange={(e) => setBuyDedication(e.target.value)}
                  placeholder={profile?.name || ''}
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setBuyOpen(false)}>
                  {t('s3.seasonal.common.cancel', { defaultValue: 'Cancel' })}
                </Button>
                <Button type="submit" disabled={buyingCard}>
                  {buyingCard
                    ? t('s3.seasonal.common.processing', { defaultValue: 'Unlocking...' })
                    : t('s3.seasonal.buy.confirmBtn', { defaultValue: 'Unlock Card' })}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* MODAL 5: Gift to Friend (Profile ID Lookup + Dedication) */}
        <Dialog open={giftFriendOpen} onOpenChange={setGiftFriendOpen}>
          <DialogContent dir={dir} className="seasonal-dialog-content max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Gift size={18} className="text-amber-500" />
                <span>
                  {t('s3.seasonal.gift.friendModalTitle', {
                    defaultValue: 'Gift a Scratch Calendar to a Friend',
                  })}
                </span>
              </DialogTitle>
              <DialogDescription>
                {t('s3.seasonal.gift.friendModalDesc', {
                  coins: Number(season?.premium_price_coins || 0).toLocaleString(locale),
                  defaultValue: `Costs ${Number(season?.premium_price_coins || 0).toLocaleString(locale)} Coins. Recipient wins Gift Coins + VIP Days ONLY.`,
                })}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <form onSubmit={handleLookupFriend} className="flex gap-2">
                <Input
                  value={friendPidInput}
                  onChange={(e) => setFriendPidInput(e.target.value.replace(/[^\d]/g, ''))}
                  placeholder={t('s3.seasonal.gift.profileIdPlaceholder', {
                    defaultValue: 'Friend Profile ID (e.g. 10025)',
                  })}
                  dir="ltr"
                />
                <Button type="submit" variant="outline" disabled={lookingUpFriend || !friendPidInput}>
                  {lookingUpFriend
                    ? t('s3.seasonal.common.checking', { defaultValue: 'Finding...' })
                    : t('s3.seasonal.gift.lookupBtn', { defaultValue: 'Find' })}
                </Button>
              </form>

              {friendLookupResult && (
                <div className="p-2.5 rounded-xl border border-border bg-muted/50 text-xs">
                  {friendLookupResult.found ? (
                    friendLookupResult.is_self ? (
                      <span className="text-destructive font-semibold">
                        {t('s3.seasonal.errors.cannot_gift_to_self', {
                          defaultValue: 'You cannot gift a card to your own account.',
                        })}
                      </span>
                    ) : (
                      <div className="flex items-center gap-2.5">
                        <UserCheck size={16} className="text-emerald-500" />
                        <div>
                          <strong className="block">{friendLookupResult.name}</strong>
                          <span dir="ltr" className="text-muted-foreground">
                            #{friendLookupResult.profile_id}
                          </span>
                        </div>
                      </div>
                    )
                  ) : (
                    <span className="text-destructive font-semibold">
                      {t('s3.seasonal.errors.recipient_not_found', {
                        defaultValue: 'No active FAMO profile found with that ID.',
                      })}
                    </span>
                  )}
                </div>
              )}

              <form onSubmit={handleSendFriendGift} className="space-y-3">
                <div>
                  <label htmlFor="friend-dedication-input" className="block text-xs font-bold mb-1">
                    {t('s3.seasonal.card.dedicationInputLabel', {
                      defaultValue: 'Dedication Name ("To / إلى")',
                    })}
                  </label>
                  <Input
                    id="friend-dedication-input"
                    value={friendDedication}
                    maxLength={80}
                    onChange={(e) => setFriendDedication(e.target.value)}
                    placeholder={friendLookupResult?.name || ''}
                  />
                </div>
                <div>
                  <label htmlFor="friend-msg-input" className="block text-xs font-bold mb-1">
                    {t('s3.seasonal.gift.messageLabel', {
                      defaultValue: 'Personal Message (Optional)',
                    })}
                  </label>
                  <Input
                    id="friend-msg-input"
                    value={friendMessage}
                    maxLength={200}
                    onChange={(e) => setFriendMessage(e.target.value)}
                    placeholder={t('s3.seasonal.gift.messagePlaceholder', {
                      defaultValue: 'Warm wishes for a joyful season!',
                    })}
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <Button type="button" variant="outline" onClick={() => setGiftFriendOpen(false)}>
                    {t('s3.seasonal.common.cancel', { defaultValue: 'Cancel' })}
                  </Button>
                  <Button
                    type="submit"
                    disabled={
                      sendingFriendGift || !friendPidInput || Boolean(friendLookupResult?.is_self)
                    }
                  >
                    {sendingFriendGift
                      ? t('s3.seasonal.common.processing', { defaultValue: 'Sending...' })
                      : t('s3.seasonal.gift.sendConfirmBtn', { defaultValue: 'Send Gift Card' })}
                  </Button>
                </div>
              </form>
            </div>
          </DialogContent>
        </Dialog>

        {/* MODAL 6: Gift Codes (Generate + WhatsApp Share + Redeem) */}
        <Dialog open={giftCodesOpen} onOpenChange={setGiftCodesOpen}>
          <DialogContent dir={dir} className="seasonal-dialog-content max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Ticket size={18} className="text-violet-500" />
                <span>
                  {t('s3.seasonal.gift.codesModalTitle', {
                    defaultValue: 'Shareable Gift Codes',
                  })}
                </span>
              </DialogTitle>
              <DialogDescription>
                {t('s3.seasonal.gift.codesModalDescExternal', {
                  coins: Number(topPrizeCoins).toLocaleString(locale),
                  defaultValue: `Create a prepaid Gift Coupon (up to ${Number(topPrizeCoins).toLocaleString(locale)} Coins + VIP) to send via WhatsApp to friends inside or outside FAMO, or redeem a code.`,
                })}
              </DialogDescription>
            </DialogHeader>

            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={giftCodesTab === 'generate' ? 'default' : 'outline'}
                onClick={() => setGiftCodesTab('generate')}
              >
                {t('s3.seasonal.gift.tabGenerate', { defaultValue: 'Generate Code' })}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={giftCodesTab === 'redeem' ? 'default' : 'outline'}
                onClick={() => setGiftCodesTab('redeem')}
              >
                {t('s3.seasonal.gift.tabRedeem', { defaultValue: 'Redeem Code' })}
              </Button>
            </div>

            {giftCodesTab === 'generate' ? (
              <div className="space-y-4">
                <form onSubmit={handleCreateGiftCode} className="space-y-3">
                  <div>
                    <label htmlFor="code-dedication-input" className="block text-xs font-bold mb-1">
                      {t('s3.seasonal.card.dedicationInputLabel', {
                        defaultValue: 'Dedication Name ("To / إلى")',
                      })}
                    </label>
                    <Input
                      id="code-dedication-input"
                      value={codeDedication}
                      maxLength={80}
                      onChange={(e) => setCodeDedication(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="code-message-input" className="block text-xs font-bold mb-1">
                      {t('s3.seasonal.gift.messageLabel', {
                        defaultValue: 'Personal Message (Optional)',
                      })}
                    </label>
                    <Input
                      id="code-message-input"
                      value={codeMessage}
                      maxLength={200}
                      onChange={(e) => setCodeMessage(e.target.value)}
                    />
                  </div>
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={creatingCode || season?.status !== 'active'}
                  >
                    {creatingCode
                      ? t('s3.seasonal.common.processing', { defaultValue: 'Generating...' })
                      : t('s3.seasonal.gift.generateBtn', {
                          coins: Number(season?.premium_price_coins || 0).toLocaleString(locale),
                          defaultValue: `Generate Gift Code (${Number(season?.premium_price_coins || 0).toLocaleString(locale)} Coins)`,
                        })}
                  </Button>
                </form>

                {latestGeneratedCode?.code && (
                  <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <strong dir="ltr" className="font-mono text-sm">
                        {latestGeneratedCode.code}
                      </strong>
                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleCopy(latestGeneratedCode.code, 'new-code')}
                        >
                          <Copy size={13} className="me-1" />
                          <span>{t('s3.seasonal.common.copyCode', { defaultValue: 'Code' })}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void handleCopy(buildShareLink(latestGeneratedCode.code), 'new-link')
                          }
                        >
                          <Copy size={13} className="me-1" />
                          <span>{t('s3.seasonal.common.copyLink', { defaultValue: 'Link' })}</span>
                        </Button>
                      </div>
                    </div>
                    <Button asChild size="sm" variant="secondary" className="w-full">
                      <a
                        href={buildWhatsAppHref(
                          latestGeneratedCode.code,
                          latestGeneratedCode.dedication_to
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Share2 size={14} className="me-1.5" />
                        <span>
                          {t('s3.seasonal.gift.whatsappBtn', {
                            defaultValue: 'Send WhatsApp Invite',
                          })}
                        </span>
                      </a>
                    </Button>
                  </div>
                )}

                {myGiftCodes.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-extrabold text-muted-foreground uppercase m-0">
                      {t('s3.seasonal.gift.myCodesHeading', {
                        defaultValue: 'Your Purchased Gift Codes',
                      })}
                    </h3>
                    <div className="space-y-2 max-h-56 overflow-y-auto">
                      {myGiftCodes.map((gc) => (
                        <div
                          key={gc.id}
                          className="p-2.5 rounded-xl border border-border bg-muted/40 flex items-center justify-between gap-2 flex-wrap text-xs"
                        >
                          <div className="min-w-0">
                            <strong dir="ltr" className="font-mono block">
                              {gc.code}
                            </strong>
                            <span className="text-muted-foreground">
                              {t(`s3.seasonal.gift.codeStatus.${gc.status}`, {
                                defaultValue: gc.status,
                              })}
                              {gc.dedication_to ? ` · ${gc.dedication_to}` : ''}
                              {gc.redeemer_name ? ` · ${gc.redeemer_name}` : ''}
                            </span>
                          </div>
                          {gc.status === 'active' && (
                            <div className="flex gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => void handleCopy(buildShareLink(gc.code), gc.id)}
                              >
                                <Copy size={12} />
                              </Button>
                              <Button asChild size="sm" variant="outline">
                                <a
                                  href={buildWhatsAppHref(gc.code, gc.dedication_to)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={t('s3.seasonal.gift.whatsappBtn', {
                                    defaultValue: 'Send WhatsApp Invite',
                                  })}
                                >
                                  <Share2 size={12} />
                                </a>
                              </Button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <form onSubmit={handlePreviewModalCode} className="flex gap-2">
                  <Input
                    value={redeemCodeInput}
                    onChange={(e) => setRedeemCodeInput(normalizeGiftCode(e.target.value))}
                    placeholder="FAMO-WIN-XXXX-XXXX"
                    dir="ltr"
                    className="seasonal-redeem-input"
                  />
                  <Button type="submit" variant="outline" disabled={previewingCode || !redeemCodeInput}>
                    {previewingCode
                      ? t('s3.seasonal.common.checking', { defaultValue: 'Checking...' })
                      : t('s3.seasonal.gift.previewBtn', { defaultValue: 'Preview' })}
                  </Button>
                </form>

                {codePreview && (
                  <div className="seasonal-code-preview" role="status">
                    {codePreview.valid ? (
                      <div className="seasonal-code-preview-meta w-full">
                        <strong className="text-sm">
                          {isAr
                            ? codePreview.season_title_ar || codePreview.season_title_en
                            : codePreview.season_title_en || codePreview.season_title_ar}
                        </strong>
                        <span className="text-xs text-muted-foreground">
                          {t('s3.seasonal.gift.fromSenderLabel', {
                            name: codePreview.sender_name || '',
                            id: codePreview.sender_profile_id || '',
                            defaultValue: `From ${codePreview.sender_name || 'Friend'} (#${codePreview.sender_profile_id || '—'})`,
                          })}
                          {codePreview.dedication_to
                            ? ` · ${t('s3.seasonal.card.dedicationPrefix', {
                                defaultValue: 'To / إلى:',
                              })} ${codePreview.dedication_to}`
                            : ''}
                        </span>
                        {codePreview.gift_message && (
                          <em className="text-xs">“{codePreview.gift_message}”</em>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs font-semibold text-destructive">
                        {t(
                          mapSeasonalErrorKey(
                            codePreview.error ||
                              (codePreview.status && codePreview.status !== 'active'
                                ? `gift_code_${codePreview.status}`
                                : 'invalid_gift_code')
                          ),
                          { defaultValue: 'This gift code is unavailable or invalid.' }
                        )}
                      </div>
                    )}
                  </div>
                )}

                <Button
                  type="button"
                  className="w-full"
                  disabled={redeemingCode || !redeemCodeInput}
                  onClick={() => void handleRedeemModalCode()}
                >
                  {redeemingCode
                    ? t('s3.seasonal.gift.redeemingBtn', { defaultValue: 'Claiming...' })
                    : !viewer?.authenticated
                      ? t('s3.seasonal.gift.guestCreateAccountBtn', {
                          defaultValue: 'Create Free Account & Claim Gift',
                        })
                      : t('s3.seasonal.gift.redeemBtn', { defaultValue: 'Redeem Gift Card' })}
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </main>
    </>
  );
}
