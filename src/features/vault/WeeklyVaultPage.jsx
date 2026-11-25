import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Crown,
  Gem,
  Gift,
  HelpCircle,
  KeyRound,
  Lock,
  Play,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Star,
  Ticket,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import {
  DEFAULT_VAULT_TIERS,
  MAIN_MAX_NUMBER,
  MAIN_PICK_COUNT,
  STAR_MAX_NUMBER,
  WEEKDAY_KEYS,
  estimateVaultUsdReserve,
  formatVaultCountdown,
  formatVaultSubtitle,
  formatVaultTierLabel,
  formatVaultTitle,
  normalizeVaultGiftCode,
  quickPickCombination,
  runDemoVaultDraw,
  validateCombination,
} from './model';
import { mapVaultErrorKey, vaultAction, vaultRead } from './vault-api';
import './weekly-vault.css';

const PENDING_COUPON_STORAGE_KEY = 'pending_vault_gift_code';

function computeExactVaultOdds(mainMax = MAIN_MAX_NUMBER, starMax = STAR_MAX_NUMBER) {
  const n = Math.max(MAIN_PICK_COUNT, Math.floor(Number(mainMax) || MAIN_MAX_NUMBER));
  const s = Math.max(1, Math.floor(Number(starMax) || STAR_MAX_NUMBER));
  let comb = 1;
  for (let i = 1; i <= MAIN_PICK_COUNT; i += 1) {
    comb = (comb * (n - i + 1)) / i;
  }
  return Math.round(comb) * s;
}

function toggleMainPick(currentList, num, limit = MAIN_PICK_COUNT) {
  const safeList = Array.isArray(currentList) ? currentList : [];
  if (safeList.includes(num)) {
    return safeList.filter((item) => item !== num).sort((a, b) => a - b);
  }
  if (safeList.length >= limit) {
    return safeList;
  }
  return [...safeList, num].sort((a, b) => a - b);
}

async function computeSha256Hex(text) {
  if (
    typeof window === 'undefined' ||
    !window.crypto ||
    !window.crypto.subtle ||
    typeof TextEncoder === 'undefined'
  ) {
    throw new Error('crypto_unavailable');
  }
  const encoded = new TextEncoder().encode(String(text || ''));
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function buildVaultShareUrl(code) {
  return `https://getfamo.com/weekly-vault?code=${encodeURIComponent(
    normalizeVaultGiftCode(code)
  )}`;
}

function buildVaultWhatsAppUrl({
  code,
  dedication,
  topCoins,
  topVipDays,
  isAr,
  locale,
}) {
  const shareUrl = buildVaultShareUrl(code);
  const coinsFmt = Number(topCoins || 0).toLocaleString(locale);
  const text = isAr
    ? `أرسلت لك تذكرة هدية مدفوعة مسبقاً في خزنة الأسبوع FAMO${
        dedication ? ` إلى: ${dedication}` : ''
      }! اختر 5 أرقام + نجمة واربح حتى ${coinsFmt} عملة + ${topVipDays} يوم VIP (وبطاقة ولاء مجانية عند الانضمام). استخدم الكود ${code}: ${shareUrl}`
    : `I sent you a prepaid FAMO Weekly Vault 5+1 ticket${
        dedication ? ` for ${dedication}` : ''
      }! Pick your numbers for a chance at ${coinsFmt} Coins + ${topVipDays}d VIP (plus unlock Free Loyalty Gems on joining). Redeem code ${code}: ${shareUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function formatUtcClock(hour, minute) {
  const hh = String(Math.max(0, Math.min(23, Number(hour ?? 19)))).padStart(2, '0');
  const mm = String(Math.max(0, Math.min(59, Number(minute ?? 0)))).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatShortDate(isoStr, locale) {
  if (!isoStr) return '—';
  const parsed = Date.parse(isoStr);
  if (!Number.isFinite(parsed)) return '—';
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(parsed));
  } catch {
    return new Date(parsed).toISOString().slice(0, 16).replace('T', ' ');
  }
}

function InlineComboPicker({
  pickedMain,
  pickedStar,
  mainMax,
  starMax,
  onToggleMain,
  onSelectStar,
  onQuickPick,
  t,
  idPrefix,
}) {
  const mainNumbers = useMemo(
    () => Array.from({ length: mainMax }, (_, idx) => idx + 1),
    [mainMax]
  );
  const starNumbers = useMemo(
    () => Array.from({ length: starMax }, (_, idx) => idx + 1),
    [starMax]
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap" dir="ltr">
          {Array.from({ length: MAIN_PICK_COUNT }, (_, idx) => {
            const val = pickedMain[idx];
            return (
              <span
                key={`${idPrefix}-slot-${idx}`}
                className={`vault-mini-ball ${val != null ? 'vault-mini-ball--matched' : ''}`}
              >
                {val != null ? val : '?'}
              </span>
            );
          })}
          <span className="vault-slot-plus">+</span>
          <span
            className={`vault-mini-ball ${
              pickedStar != null ? 'vault-mini-ball--star-matched' : 'vault-mini-ball--star'
            }`}
          >
            {pickedStar != null ? pickedStar : <Star size={12} aria-hidden="true" />}
          </span>
        </div>

        <Button type="button" size="sm" variant="outline" onClick={onQuickPick}>
          <Shuffle size={13} className="me-1.5" aria-hidden="true" />
          <span>{t('s3.vault.picker.quickPick', { defaultValue: 'Quick Pick' })}</span>
        </Button>
      </div>

      <div>
        <div className="text-[11px] font-bold mb-1.5 opacity-80">
          {t('s3.vault.picker.mainPrompt', {
            count: MAIN_PICK_COUNT,
            max: mainMax,
            defaultValue: `Pick ${MAIN_PICK_COUNT} Main Numbers (1-${mainMax})`,
          })}
        </div>
        <div className="vault-mini-grid" dir="ltr">
          {mainNumbers.map((num) => {
            const isSelected = pickedMain.includes(num);
            return (
              <button
                key={`${idPrefix}-m-${num}`}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onToggleMain(num)}
                className={`vault-mini-pick-btn ${
                  isSelected ? 'vault-mini-pick-btn--selected' : ''
                }`}
              >
                {num}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="text-[11px] font-bold mb-1.5 opacity-80">
          {t('s3.vault.picker.starPrompt', {
            max: starMax,
            defaultValue: `Pick 1 Star Number (1-${starMax})`,
          })}
        </div>
        <div className="flex flex-wrap gap-1.5" dir="ltr">
          {starNumbers.map((sNum) => {
            const isStarSelected = pickedStar === sNum;
            return (
              <button
                key={`${idPrefix}-s-${sNum}`}
                type="button"
                aria-pressed={isStarSelected}
                onClick={() => onSelectStar(sNum)}
                className={`vault-mini-pick-btn px-2.5 min-w-[36px] ${
                  isStarSelected ? 'vault-mini-pick-btn--star-selected' : ''
                }`}
              >
                <Star size={11} className="me-1" aria-hidden="true" />
                {sNum}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PrizesAndRulesPanel({
  tiers,
  mainMax,
  starMax,
  usdPerGem,
  config,
  isAr,
  locale,
  t,
  onNavigateClose,
}) {
  const totalCombinations = useMemo(
    () => computeExactVaultOdds(mainMax, starMax),
    [mainMax, starMax]
  );

  const rulesCopy = isAr
    ? config?.rules_ar || config?.rules_en
    : config?.rules_en || config?.rules_ar;

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs font-semibold flex items-start gap-2 leading-relaxed">
        <Sparkles size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
        <span className="min-w-0 break-words">
          {t('s3.vault.prizes.oddsNote', {
            mainMax,
            starMax,
            odds: totalCombinations.toLocaleString(locale),
            defaultValue: `Exact 5+1 Odds: C(${mainMax},5) × ${starMax} = ${totalCombinations.toLocaleString(locale)} combinations`,
          })}
        </span>
      </div>

      {/* Mobile stacked tier cards (< 640px, zero horizontal scrolling) */}
      <div className="vault-prize-cards">
        {tiers.map((tier) => {
          const tierGems = Number(tier?.loyalty_gems || 0);
          const tierUsd = estimateVaultUsdReserve(tierGems, usdPerGem);
          const tierCoins = Number(tier?.premium_coins || 0);
          const vipTier = Number(tier?.premium_vip_tier || 0);
          const vipDays = Number(tier?.premium_vip_days || 0);
          return (
            <article key={`m-${tier.key}`} className="vault-prize-card">
              <div className="vault-prize-card-head">
                <strong className="text-sm font-black">{formatVaultTierLabel(tier, isAr)}</strong>
                <span dir="ltr" className="vault-prize-match-pill">
                  <span>
                    {tier.main_matches} + {tier.star_match ? '1' : '0'}
                  </span>
                  {tier.star_match && (
                    <Star size={11} className="text-amber-500" aria-hidden="true" />
                  )}
                </span>
              </div>

              <div className="vault-prize-card-grid">
                <div className="vault-prize-track-box vault-prize-track-box--gems">
                  <span className="vault-prize-track-label">
                    {t('s3.vault.tracks.loyaltyTitle', { defaultValue: 'Free Loyalty Track' })}
                  </span>
                  <div
                    dir="ltr"
                    className="inline-flex items-center gap-1 text-xs font-black text-emerald-700 dark:text-emerald-300 flex-wrap"
                  >
                    <Gem size={13} aria-hidden="true" />
                    <span>
                      {tierGems.toLocaleString(locale)}{' '}
                      {t('s3.vault.common.gemsUnit', { defaultValue: 'Gems' })}
                    </span>
                  </div>
                  <span className="text-[10px] opacity-80" dir="ltr">
                    {t('s3.vault.reserve.approxUsdValue', {
                      usd: tierUsd.toLocaleString(locale, { maximumFractionDigits: 2 }),
                      defaultValue: `~$${tierUsd.toLocaleString(locale, {
                        maximumFractionDigits: 2,
                      })} USD`,
                    })}
                  </span>
                </div>

                <div className="vault-prize-track-box vault-prize-track-box--coins">
                  <span className="vault-prize-track-label">
                    {t('s3.vault.tracks.premiumTitle', {
                      defaultValue: 'Premium Track (Coins + VIP)',
                    })}
                  </span>
                  <div
                    dir="ltr"
                    className="inline-flex items-center gap-1 text-xs font-black text-amber-700 dark:text-amber-300 flex-wrap"
                  >
                    <Coins size={13} aria-hidden="true" />
                    <span>
                      {tierCoins.toLocaleString(locale)}{' '}
                      {t('s3.vault.common.coinsUnit', { defaultValue: 'Coins' })}
                    </span>
                  </div>
                  {vipDays > 0 && (
                    <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300" dir="ltr">
                      {t('s3.vault.common.vipBadge', {
                        tier: vipTier,
                        days: vipDays,
                        defaultValue: `VIP ${vipTier} · ${vipDays}d`,
                      })}
                    </span>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Desktop 4-column breakdown table (>= 640px) */}
      <div className="vault-table-wrap hidden sm:block">
        <table className="vault-table">
          <thead>
            <tr>
              <th>{t('s3.vault.prizes.tierCol', { defaultValue: 'Tier' })}</th>
              <th>{t('s3.vault.prizes.matchCol', { defaultValue: 'Match' })}</th>
              <th>
                {t('s3.vault.prizes.loyaltyCol', {
                  defaultValue: 'Free Loyalty (Withdrawable Gems)',
                })}
              </th>
              <th>
                {t('s3.vault.prizes.premiumCol', {
                  defaultValue: 'Premium & Gifted (Coins + VIP Only)',
                })}
              </th>
            </tr>
          </thead>
          <tbody>
            {tiers.map((tier) => {
              const tierGems = Number(tier?.loyalty_gems || 0);
              const tierUsd = estimateVaultUsdReserve(tierGems, usdPerGem);
              const tierCoins = Number(tier?.premium_coins || 0);
              const vipTier = Number(tier?.premium_vip_tier || 0);
              const vipDays = Number(tier?.premium_vip_days || 0);
              return (
                <tr key={tier.key}>
                  <td className="font-extrabold">{formatVaultTierLabel(tier, isAr)}</td>
                  <td dir="ltr" className="font-mono font-bold">
                    <span className="inline-flex items-center gap-1">
                      <span>
                        {tier.main_matches} + {tier.star_match ? '1' : '0'}
                      </span>
                      {tier.star_match && (
                        <Star size={12} className="text-amber-500" aria-hidden="true" />
                      )}
                    </span>
                  </td>
                  <td dir="ltr">
                    <div className="inline-flex items-center gap-1.5 font-extrabold text-emerald-700 dark:text-emerald-300">
                      <Gem size={14} aria-hidden="true" />
                      <span>
                        {tierGems.toLocaleString(locale)}{' '}
                        {t('s3.vault.common.gemsUnit', { defaultValue: 'Gems' })}
                      </span>
                    </div>
                    <div className="text-[11px] opacity-75">
                      {t('s3.vault.reserve.approxUsdValue', {
                        usd: tierUsd.toLocaleString(locale, { maximumFractionDigits: 2 }),
                        defaultValue: `~$${tierUsd.toLocaleString(locale, {
                          maximumFractionDigits: 2,
                        })} USD`,
                      })}
                    </div>
                  </td>
                  <td dir="ltr">
                    <div className="inline-flex items-center gap-1.5 font-extrabold text-amber-700 dark:text-amber-300">
                      <Coins size={14} aria-hidden="true" />
                      <span>
                        {tierCoins.toLocaleString(locale)}{' '}
                        {t('s3.vault.common.coinsUnit', { defaultValue: 'Coins' })}
                      </span>
                    </div>
                    {vipDays > 0 && (
                      <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        {t('s3.vault.common.vipBadge', {
                          tier: vipTier,
                          days: vipDays,
                          defaultValue: `VIP ${vipTier} · ${vipDays}d`,
                        })}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="vault-verifier-card">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <strong className="text-sm font-extrabold flex items-center gap-2">
            <ShieldCheck size={16} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>
              {t('s3.vault.prizes.legalRulesTitle', {
                defaultValue: 'Safe Hybrid Dual-Track Rules',
              })}
            </span>
          </strong>
          <Link
            to="/wallet"
            className="vault-wallet-link text-xs"
            onClick={onNavigateClose}
          >
            {t('s3.vault.common.openWallet', { defaultValue: 'Open Wallet' })}
          </Link>
        </div>
        <p className="text-xs leading-relaxed m-0 opacity-90">
          {rulesCopy ||
            t('s3.vault.tracks.withdrawableGemsNotice', {
              defaultValue:
                'Free Loyalty track (0 Coins, 18+, active accounts, staff excluded) awards Withdrawable Gems backed by the official reserve (KYC policy applies to withdrawals). Premium Coins & Prepaid Coupons award Coins + VIP Days only.',
            })}
        </p>
      </div>
    </div>
  );
}

export default function WeeklyVaultPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { user, profile } = useAuth();

  const isAr = i18n.language?.startsWith('ar');
  const dir = i18n.dir() || (isAr ? 'rtl' : 'ltr');
  const locale = i18n.resolvedLanguage || i18n.language || (isAr ? 'ar' : 'en');

  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadErrorKey, setLoadErrorKey] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Main 5+1 Board State
  const [selectedTrack, setSelectedTrack] = useState('loyalty_free');
  const [pickedMain, setPickedMain] = useState([]);
  const [pickedStar, setPickedStar] = useState(null);
  const [dedicationTo, setDedicationTo] = useState('');
  const [submittingEntry, setSubmittingEntry] = useState(false);

  // Coupon Banner & Redeem State
  const [couponPreview, setCouponPreview] = useState(null);
  const [couponPreviewLoading, setCouponPreviewLoading] = useState(false);
  const [couponPickMain, setCouponPickMain] = useState([]);
  const [couponPickStar, setCouponPickStar] = useState(null);
  const [redeemingCoupon, setRedeemingCoupon] = useState(false);
  const [manualCouponInput, setManualCouponInput] = useState('');
  const lastPreviewedCodeRef = useRef('');

  // Gift Modal State
  const [giftModalOpen, setGiftModalOpen] = useState(false);
  const [giftModalTab, setGiftModalTab] = useState('friend');
  const [friendPidInput, setFriendPidInput] = useState('');
  const [lookingUpFriend, setLookingUpFriend] = useState(false);
  const [friendLookupResult, setFriendLookupResult] = useState(null);
  const [friendPickMain, setFriendPickMain] = useState([]);
  const [friendPickStar, setFriendPickStar] = useState(null);
  const [friendDedication, setFriendDedication] = useState('');
  const [friendMessage, setFriendMessage] = useState('');
  const [sendingFriendGift, setSendingFriendGift] = useState(false);

  const [extDedication, setExtDedication] = useState('');
  const [extMessage, setExtMessage] = useState('');
  const [creatingCoupon, setCreatingCoupon] = useState(false);
  const [createdCoupon, setCreatedCoupon] = useState(null);

  // Rules, Demo Draw & Complete User Guide Modals
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [demoPickMain, setDemoPickMain] = useState([]);
  const [demoPickStar, setDemoPickStar] = useState(null);
  const [demoResult, setDemoResult] = useState(null);

  // Tabs & Provably-Fair Verifier State
  const [activeTab, setActiveTab] = useState('myTickets');
  const [verifiedSeeds, setVerifiedSeeds] = useState({});
  const [copiedId, setCopiedId] = useState(null);

  const loadOverview = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setLoadErrorKey(null);
    }
    try {
      const data = await vaultRead.getOverview();
      setOverview(data || null);
      setLoadErrorKey(null);
    } catch (err) {
      if (!silent) {
        setLoadErrorKey(mapVaultErrorKey(err));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, user?.id]);

  // 1-second live countdown ticker
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const config = overview?.config || {};
  const activeRound = overview?.active_round || null;
  const eligibility = overview?.eligibility || {};
  const wallet = overview?.wallet || { coins: 0, gems: 0 };
  const myEntries = useMemo(
    () => (Array.isArray(overview?.my_entries) ? overview.my_entries : []),
    [overview?.my_entries]
  );
  const myGiftCodes = useMemo(
    () => (Array.isArray(overview?.my_gift_codes) ? overview.my_gift_codes : []),
    [overview?.my_gift_codes]
  );
  const recentRounds = useMemo(
    () => (Array.isArray(overview?.recent_rounds) ? overview.recent_rounds : []),
    [overview?.recent_rounds]
  );
  const recentWinners = useMemo(
    () => (Array.isArray(overview?.recent_winners) ? overview.recent_winners : []),
    [overview?.recent_winners]
  );

  const mainMax = Number(
    activeRound?.main_max_number || config?.main_max_number || MAIN_MAX_NUMBER
  );
  const starMax = Number(
    activeRound?.star_max_number || config?.star_max_number || STAR_MAX_NUMBER
  );
  const tiers = useMemo(
    () =>
      Array.isArray(config?.tiers_config) && config.tiers_config.length > 0
        ? config.tiers_config
        : DEFAULT_VAULT_TIERS,
    [config?.tiers_config]
  );
  const grandTier = tiers[0] || DEFAULT_VAULT_TIERS[0];

  const premiumPrice = Number(
    activeRound?.premium_price_coins ?? config?.premium_ticket_price_coins ?? 1000
  );
  const maxPremiumPerRound = Number(
    eligibility?.max_premium_per_round ?? config?.max_premium_tickets_per_round ?? 5
  );
  const premiumUsedCount = Number(eligibility?.premium_count ?? 0);
  const usdPerGem = Number(config?.usd_per_gem_estimate ?? 0.0007);

  const totalGemsReserve =
    Number(activeRound?.gems_pool_allocated ?? config?.weekly_gems_budget ?? 2500000) +
    Number(activeRound?.gems_rollover_in ?? 0);
  const reserveUsd = estimateVaultUsdReserve(totalGemsReserve, usdPerGem);

  const roundParticipants =
    Number(activeRound?.loyalty_entries_count || 0) +
    Number(activeRound?.premium_entries_count || 0);

  const countdown = useMemo(
    () => formatVaultCountdown(activeRound?.draw_at, nowMs),
    [activeRound?.draw_at, nowMs]
  );

  const roundsById = useMemo(() => {
    const map = new Map();
    if (activeRound?.id) map.set(activeRound.id, activeRound);
    recentRounds.forEach((r) => {
      if (r?.id) map.set(r.id, r);
    });
    return map;
  }, [activeRound, recentRounds]);

  // Pre-fill dedication with logged-in user's name
  useEffect(() => {
    const fallbackName = profile?.name || user?.user_metadata?.name || '';
    if (fallbackName) {
      setDedicationTo((prev) => prev || fallbackName);
    }
  }, [profile?.name, user?.user_metadata?.name]);

  // Default to Premium track automatically if user already entered Loyalty or is staff
  const autoTrackAppliedRef = useRef(false);
  useEffect(() => {
    if (!overview || autoTrackAppliedRef.current) return;
    autoTrackAppliedRef.current = true;
    if (
      eligibility?.is_authenticated &&
      !eligibility?.can_enter_loyalty &&
      (eligibility?.is_staff || eligibility?.has_free_loyalty_entry)
    ) {
      setSelectedTrack('premium');
    }
  }, [
    overview,
    eligibility?.is_authenticated,
    eligibility?.can_enter_loyalty,
    eligibility?.is_staff,
    eligibility?.has_free_loyalty_entry,
  ]);

  // Pre-populate friend gift picker once bounds are known
  useEffect(() => {
    setFriendPickMain((prev) => {
      if (prev.length === MAIN_PICK_COUNT) return prev;
      const qp = quickPickCombination(mainMax, starMax);
      setFriendPickStar(qp.pickedStar);
      return qp.pickedMain;
    });
  }, [mainMax, starMax]);

  const loadCouponPreview = useCallback(
    async (rawCode) => {
      const cleaned = normalizeVaultGiftCode(rawCode);
      if (!cleaned) return;
      lastPreviewedCodeRef.current = cleaned;
      setCouponPreviewLoading(true);
      try {
        const res = await vaultRead.previewGiftCode(cleaned);
        setCouponPreview(res || { found: false, valid: false, code: cleaned });
        const qp = quickPickCombination(mainMax, starMax);
        setCouponPickMain(qp.pickedMain);
        setCouponPickStar(qp.pickedStar);
      } catch {
        setCouponPreview({ found: false, valid: false, code: cleaned });
      } finally {
        setCouponPreviewLoading(false);
      }
    },
    [mainMax, starMax]
  );

  // Inspect ?code= query parameter OR pending_vault_gift_code in localStorage on mount
  useEffect(() => {
    const urlCode = normalizeVaultGiftCode(searchParams.get('code') || '');
    const storedCode =
      typeof window !== 'undefined'
        ? normalizeVaultGiftCode(window.localStorage.getItem(PENDING_COUPON_STORAGE_KEY) || '')
        : '';
    const candidate = urlCode || storedCode;
    if (!candidate) return;
    if (lastPreviewedCodeRef.current === candidate && couponPreview) return;
    setManualCouponInput(candidate);
    void loadCouponPreview(candidate);
  }, [searchParams, user?.id, couponPreview, loadCouponPreview]);

  const handleCopy = async (text, idKey) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(idKey);
      toast({
        title: t('s3.vault.gift.copied', { defaultValue: 'Copied!' }),
      });
      setTimeout(() => setCopiedId((curr) => (curr === idKey ? null : curr)), 1800);
    } catch {
      toast({
        title: t('s3.vault.common.actionError', { defaultValue: 'Action could not be completed' }),
        variant: 'destructive',
      });
    }
  };

  const redirectToAuthWithRoute = useCallback(
    (couponCode = '') => {
      const cleanedCode = normalizeVaultGiftCode(couponCode);
      if (typeof window !== 'undefined') {
        if (cleanedCode) {
          window.localStorage.setItem(PENDING_COUPON_STORAGE_KEY, cleanedCode);
          window.sessionStorage.setItem(
            'lastRoute',
            '/weekly-vault?code=' + encodeURIComponent(cleanedCode)
          );
        } else {
          window.sessionStorage.setItem('lastRoute', '/weekly-vault');
        }
      }
      navigate('/auth');
    },
    [navigate]
  );

  const handleDismissCouponBanner = () => {
    setCouponPreview(null);
    setManualCouponInput('');
    lastPreviewedCodeRef.current = '';
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(PENDING_COUPON_STORAGE_KEY);
    }
    if (searchParams.has('code')) {
      const next = new URLSearchParams(searchParams);
      next.delete('code');
      setSearchParams(next, { replace: true });
    }
  };

  const handleMainQuickPick = () => {
    const qp = quickPickCombination(mainMax, starMax);
    setPickedMain(qp.pickedMain);
    setPickedStar(qp.pickedStar);
  };

  const handleClearBoard = () => {
    setPickedMain([]);
    setPickedStar(null);
  };

  const boardValidation = useMemo(
    () => validateCombination(pickedMain, pickedStar, mainMax, starMax),
    [pickedMain, pickedStar, mainMax, starMax]
  );

  const handleOpenDemoDraw = () => {
    const useCurrent = boardValidation.valid;
    const qp = useCurrent
      ? { pickedMain: boardValidation.sortedMain, pickedStar: boardValidation.star }
      : quickPickCombination(mainMax, starMax);
    setDemoPickMain(qp.pickedMain);
    setDemoPickStar(qp.pickedStar);
    setDemoResult(runDemoVaultDraw(qp.pickedMain, qp.pickedStar, mainMax, starMax, tiers));
    setDemoModalOpen(true);
  };

  const handleRunDemoAgain = () => {
    const qp = quickPickCombination(mainMax, starMax);
    setDemoPickMain(qp.pickedMain);
    setDemoPickStar(qp.pickedStar);
    setDemoResult(runDemoVaultDraw(qp.pickedMain, qp.pickedStar, mainMax, starMax, tiers));
  };

  const handleSubmitEntry = async (e) => {
    e.preventDefault();
    if (!user) {
      redirectToAuthWithRoute();
      return;
    }

    if (!boardValidation.valid) {
      toast({
        title: t('s3.vault.common.actionError', { defaultValue: 'Incomplete selection' }),
        description: t(`s3.vault.errors.${boardValidation.reason}`, {
          defaultValue: 'Please pick 5 unique main numbers and 1 star number.',
        }),
        variant: 'destructive',
      });
      return;
    }

    setSubmittingEntry(true);
    try {
      const res =
        selectedTrack === 'loyalty_free'
          ? await vaultAction.enterLoyaltyFree({
              pickedMain: boardValidation.sortedMain,
              pickedStar: boardValidation.star,
              dedicationTo: dedicationTo.trim() || null,
            })
          : await vaultAction.buyPremiumEntry({
              pickedMain: boardValidation.sortedMain,
              pickedStar: boardValidation.star,
              dedicationTo: dedicationTo.trim() || null,
              expectedPriceCoins: premiumPrice,
            });

      toast({
        title: t('s3.vault.picker.ticketSubmittedTitle', {
          defaultValue: 'Vault Entry Confirmed!',
        }),
        description: t('s3.vault.picker.ticketSubmittedBody', {
          serial: res?.entry?.serial_code || '',
          round: activeRound?.round_number || 1,
          defaultValue: `Ticket ${res?.entry?.serial_code || ''} locked for Round #${
            activeRound?.round_number || 1
          }.`,
        }),
      });
      setPickedMain([]);
      setPickedStar(null);
      setActiveTab('myTickets');
      await loadOverview({ silent: true });
    } catch (err) {
      const errKey = mapVaultErrorKey(err);
      if (errKey === 's3.vault.errors.price_changed') {
        await loadOverview({ silent: true });
      }
      toast({
        title: t('s3.vault.common.actionError', { defaultValue: 'Entry could not be submitted' }),
        description: t(errKey, { defaultValue: 'Please check your eligibility and try again.' }),
        variant: 'destructive',
      });
    } finally {
      setSubmittingEntry(false);
    }
  };

  const handleRedeemCoupon = async () => {
    const code = normalizeVaultGiftCode(couponPreview?.code || manualCouponInput);
    if (!code) return;

    if (!user) {
      redirectToAuthWithRoute(code);
      return;
    }

    const check = validateCombination(couponPickMain, couponPickStar, mainMax, starMax);
    if (!check.valid) {
      toast({
        title: t('s3.vault.common.actionError', { defaultValue: 'Incomplete selection' }),
        description: t(`s3.vault.errors.${check.reason}`, {
          defaultValue: 'Pick 5 main numbers and 1 star number to redeem.',
        }),
        variant: 'destructive',
      });
      return;
    }

    setRedeemingCoupon(true);
    try {
      const res = await vaultAction.redeemGiftCode({
        code,
        pickedMain: check.sortedMain,
        pickedStar: check.star,
      });
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(PENDING_COUPON_STORAGE_KEY);
      }
      setCouponPreview(null);
      setManualCouponInput('');
      lastPreviewedCodeRef.current = '';
      if (searchParams.has('code')) {
        const next = new URLSearchParams(searchParams);
        next.delete('code');
        setSearchParams(next, { replace: true });
      }

      toast({
        title: t('s3.vault.gift.redeemedSuccessTitle', {
          defaultValue: 'Prepaid Ticket Redeemed!',
        }),
        description: t('s3.vault.gift.redeemedSuccessBody', {
          serial: res?.entry?.serial_code || '',
          round: activeRound?.round_number || 1,
          defaultValue: `Your gifted 5+1 ticket ${
            res?.entry?.serial_code || ''
          } is active for Round #${activeRound?.round_number || 1}.`,
        }),
      });
      setActiveTab('myTickets');
      await loadOverview({ silent: true });
    } catch (err) {
      toast({
        title: t('s3.vault.common.actionError', { defaultValue: 'Could not redeem coupon' }),
        description: t(mapVaultErrorKey(err), {
          defaultValue: 'Please check the coupon and try again.',
        }),
        variant: 'destructive',
      });
    } finally {
      setRedeemingCoupon(false);
    }
  };

  const handleLookupFriend = async (e) => {
    if (e) e.preventDefault();
    const cleaned = String(friendPidInput || '').replace(/[^\d]/g, '');
    if (!cleaned) return;
    setLookingUpFriend(true);
    setFriendLookupResult(null);
    try {
      const res = await vaultRead.lookupRecipient(cleaned);
      setFriendLookupResult(res || { found: false });
      if (res?.found && !res.is_self && res.name) {
        setFriendDedication((prev) => prev || res.name);
      }
    } catch (err) {
      toast({
        title: t('s3.vault.common.actionError', { defaultValue: 'Lookup failed' }),
        description: t(mapVaultErrorKey(err), { defaultValue: 'Could not look up Profile ID.' }),
        variant: 'destructive',
      });
    } finally {
      setLookingUpFriend(false);
    }
  };

  const handleSendFriendGift = async (e) => {
    e.preventDefault();
    if (!user) {
      redirectToAuthWithRoute();
      return;
    }
    const check = validateCombination(friendPickMain, friendPickStar, mainMax, starMax);
    if (!check.valid) {
      toast({
        title: t('s3.vault.common.actionError', { defaultValue: 'Incomplete selection' }),
        description: t(`s3.vault.errors.${check.reason}`, {
          defaultValue: 'Pick 5 main numbers and 1 star number for your friend.',
        }),
        variant: 'destructive',
      });
      return;
    }

    setSendingFriendGift(true);
    try {
      const res = await vaultAction.giftEntryToFriend({
        recipientProfileId: friendPidInput,
        pickedMain: check.sortedMain,
        pickedStar: check.star,
        dedicationTo: friendDedication.trim() || null,
        giftMessage: friendMessage.trim() || null,
      });
      setGiftModalOpen(false);
      setFriendPidInput('');
      setFriendLookupResult(null);
      setFriendDedication('');
      setFriendMessage('');
      toast({
        title: t('s3.vault.gift.friendSentTitle', { defaultValue: 'Gift Ticket Sent!' }),
        description: t('s3.vault.gift.friendSentBody', {
          serial: res?.entry?.serial_code || '',
          name: res?.recipient_name || `#${res?.recipient_profile_id || ''}`,
          defaultValue: `Sent ticket ${res?.entry?.serial_code || ''} to ${
            res?.recipient_name || 'your friend'
          }.`,
        }),
      });
      await loadOverview({ silent: true });
    } catch (err) {
      toast({
        title: t('s3.vault.common.actionError', { defaultValue: 'Could not send gift' }),
        description: t(mapVaultErrorKey(err), {
          defaultValue: 'Please check recipient ID and Coins balance.',
        }),
        variant: 'destructive',
      });
    } finally {
      setSendingFriendGift(false);
    }
  };

  const handleCreateExternalCoupon = async (e) => {
    e.preventDefault();
    if (!user) {
      redirectToAuthWithRoute();
      return;
    }
    setCreatingCoupon(true);
    try {
      const res = await vaultAction.createGiftCode({
        dedicationTo: extDedication.trim() || null,
        giftMessage: extMessage.trim() || null,
      });
      setCreatedCoupon(res?.gift_code || null);
      setExtDedication('');
      setExtMessage('');
      toast({
        title: t('s3.vault.gift.couponCreatedTitle', {
          defaultValue: 'Prepaid External Coupon Ready!',
        }),
        description: res?.gift_code?.code || '',
      });
      await loadOverview({ silent: true });
    } catch (err) {
      toast({
        title: t('s3.vault.common.actionError', {
          defaultValue: 'Could not create prepaid coupon',
        }),
        description: t(mapVaultErrorKey(err), {
          defaultValue: 'Please check your Coins balance.',
        }),
        variant: 'destructive',
      });
    } finally {
      setCreatingCoupon(false);
    }
  };

  const handleVerifySeed = async (round) => {
    if (!round?.id || !round?.revealed_seed) return;
    try {
      const computedHex = await computeSha256Hex(round.revealed_seed);
      const isMatch =
        computedHex.toLowerCase() === String(round.commit_hash || '').trim().toLowerCase();
      setVerifiedSeeds((prev) => ({
        ...prev,
        [round.id]: {
          computedHex,
          isMatch,
          error: false,
        },
      }));
    } catch {
      setVerifiedSeeds((prev) => ({
        ...prev,
        [round.id]: {
          computedHex: '',
          isMatch: false,
          error: true,
        },
      }));
    }
  };

  const renderEligibilityNotice = () => {
    const reason = eligibility?.loyalty_block_reason;
    if (!eligibility?.is_authenticated) {
      return (
        <div className="vault-eligibility-notice vault-eligibility-notice--warn" role="status">
          <div className="flex items-start gap-2">
            <Lock size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>
              {t('s3.vault.eligibility.adultRequiredBody', {
                defaultValue:
                  'Sign in with a verified 18+ FAMO account to claim your Free Loyalty ticket.',
              })}
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={(ev) => {
              ev.stopPropagation();
              redirectToAuthWithRoute();
            }}
          >
            {t('s3.vault.picker.signInToPlay', { defaultValue: 'Sign in to play' })}
          </Button>
        </div>
      );
    }

    if (eligibility?.is_staff || reason === 'staff_loyalty_ineligible') {
      return (
        <div className="vault-eligibility-notice vault-eligibility-notice--warn" role="status">
          <div className="flex items-start gap-2">
            <ShieldCheck size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <div>
              <strong className="block">
                {t('s3.vault.eligibility.staffExcludedTitle', {
                  defaultValue: 'Staff Fair-Play Exclusion',
                })}
              </strong>
              <span>
                {t('s3.vault.eligibility.staffExcludedBody', {
                  defaultValue:
                    'Staff accounts are excluded from Free Loyalty Gem draws. You can play the Premium Coins track or try Free Demo Draw.',
                })}
              </span>
            </div>
          </div>
        </div>
      );
    }

    if (reason === 'age_restriction_18_plus' || reason === 'age_verification_required') {
      return (
        <div className="vault-eligibility-notice vault-eligibility-notice--warn" role="status">
          <div className="flex items-start gap-2">
            <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>
              {t('s3.vault.eligibility.adultRequiredBody', {
                defaultValue: '18+ age verification is required to participate in Free Loyalty Gems.',
              })}
            </span>
          </div>
        </div>
      );
    }

    if (reason === 'loyalty_activity_requirement_unmet') {
      return (
        <div className="vault-eligibility-notice vault-eligibility-notice--warn" role="status">
          <div className="flex items-start gap-2">
            <Clock size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>
              {t('s3.vault.eligibility.activityRequiredBody', {
                days: eligibility?.account_age_days ?? 0,
                required: eligibility?.min_activity_days ?? config?.loyalty_min_activity_days ?? 7,
                defaultValue: `Account activity requirement: ${
                  eligibility?.account_age_days ?? 0
                }/${
                  eligibility?.min_activity_days ?? config?.loyalty_min_activity_days ?? 7
                } days required for Free Loyalty entry.`,
              })}
            </span>
          </div>
        </div>
      );
    }

    if (reason === 'kyc_verification_required') {
      return (
        <div className="vault-eligibility-notice vault-eligibility-notice--warn" role="status">
          <div className="flex items-start gap-2">
            <ShieldCheck size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>
              {t('s3.vault.eligibility.kycRequiredBody', {
                defaultValue: 'KYC identity verification is required to enter the Free Loyalty track.',
              })}
            </span>
          </div>
          <Link to="/wallet" className="vault-wallet-link">
            {t('s3.vault.common.openWallet', { defaultValue: 'Open Wallet' })}
          </Link>
        </div>
      );
    }

    if (eligibility?.has_free_loyalty_entry || reason === 'already_entered_loyalty_round') {
      return (
        <div className="vault-eligibility-notice vault-eligibility-notice--ok" role="status">
          <div className="flex items-start gap-2">
            <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>
              {t('s3.vault.eligibility.alreadyEnteredLoyalty', {
                defaultValue:
                  'You already claimed your Free Loyalty entry for this round! Check My Tickets or add a Premium Coins entry.',
              })}
            </span>
          </div>
        </div>
      );
    }

    if (reason === 'loyalty_track_disabled') {
      return (
        <div className="vault-eligibility-notice vault-eligibility-notice--warn" role="status">
          <span>
            {t('s3.vault.picker.loyaltyPaused', {
              defaultValue: 'Free Loyalty track is temporarily paused by Admin.',
            })}
          </span>
        </div>
      );
    }

    return (
      <div className="vault-eligibility-notice vault-eligibility-notice--ok">
        <div className="flex items-start gap-2">
          <Gem size={16} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <span>
            {t('s3.vault.tracks.withdrawableGemsNotice', {
              defaultValue:
                '100% Free entry · Awards Withdrawable Gems. 18+ and FAMO KYC policy applies to withdrawals.',
            })}
          </span>
        </div>
        <Link to="/wallet" className="vault-wallet-link">
          {t('s3.vault.common.openWallet', { defaultValue: 'Open Wallet' })}
        </Link>
      </div>
    );
  };

  const drawWeekdayKey =
    WEEKDAY_KEYS[Number(config?.draw_weekday ?? 5)] || WEEKDAY_KEYS[5];
  const drawWeekdayLabel = t(`s3.vault.weekdays.${drawWeekdayKey}`, {
    defaultValue: drawWeekdayKey.toUpperCase(),
  });
  const drawUtcClock = formatUtcClock(config?.draw_hour_utc, config?.draw_minute_utc);

  const isRoundOpen = Boolean(
    config?.is_active !== false && activeRound && activeRound.status === 'open'
  );
  const premiumLimitReached =
    Boolean(eligibility?.is_authenticated) && premiumUsedCount >= maxPremiumPerRound;
  const insufficientCoinsForPremium =
    Boolean(eligibility?.is_authenticated) && Number(wallet?.coins ?? 0) < premiumPrice;

  const canSubmitSelectedTrack =
    !eligibility?.is_authenticated
      ? true
      : selectedTrack === 'loyalty_free'
        ? isRoundOpen && Boolean(eligibility?.can_enter_loyalty) && boardValidation.valid
        : isRoundOpen &&
          !premiumLimitReached &&
          !insufficientCoinsForPremium &&
          boardValidation.valid;

  const mainGridNumbers = useMemo(
    () => Array.from({ length: mainMax }, (_, idx) => idx + 1),
    [mainMax]
  );
  const starGridNumbers = useMemo(
    () => Array.from({ length: starMax }, (_, idx) => idx + 1),
    [starMax]
  );

  return (
    <>
      <AppHeader />
      <main className="vault-page" dir={dir}>
        {/* Top Navigation & Quick Actions */}
        <div className="vault-topbar">
          <nav className="vault-nav-links" aria-label="Vault navigation">
            <Link to="/championships" className="vault-nav-pill">
              <ArrowLeft size={14} className="vault-back-arrow" aria-hidden="true" />
              <span>
                {t('s3.vault.header.backToCompetitions', {
                  defaultValue: 'Championships Hub',
                })}
              </span>
            </Link>
            <Link to="/seasonal" className="vault-nav-pill">
              <Sparkles size={14} className="text-amber-500" aria-hidden="true" />
              <span>
                {t('s3.vault.header.exploreSeasonal', {
                  defaultValue: 'Seasonal Calendars',
                })}
              </span>
            </Link>
          </nav>

          <div className="vault-topbar-actions">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void loadOverview()}
              aria-label={t('s3.vault.common.refresh', { defaultValue: 'Refresh' })}
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setRulesModalOpen(true)}
            >
              <Award size={14} className="me-1.5 text-emerald-500" aria-hidden="true" />
              <span>
                {t('s3.vault.header.openRulesModal', { defaultValue: 'Prizes & Rules' })}
              </span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setGiftModalTab('external');
                setGiftModalOpen(true);
              }}
            >
              <Gift size={14} className="me-1.5 text-amber-500" aria-hidden="true" />
              <span>
                {t('s3.vault.header.openGiftModal', {
                  defaultValue: 'Gift / External Coupon',
                })}
              </span>
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-amber-400 text-slate-950 hover:bg-amber-300 font-extrabold"
              onClick={handleOpenDemoDraw}
            >
              <Play size={14} className="me-1.5" aria-hidden="true" />
              <span>
                {t('s3.vault.header.playDemoDraw', { defaultValue: 'Try Free Demo Draw' })}
              </span>
            </Button>
          </div>
        </div>

        {loading && !overview ? (
          <div className="space-y-4">
            <div className="vault-hero min-h-[260px] animate-pulse" />
            <div className="vault-tracks-grid">
              <div className="vault-track-card min-h-[140px] animate-pulse" />
              <div className="vault-track-card min-h-[140px] animate-pulse" />
            </div>
            <div className="vault-board-card min-h-[300px] animate-pulse" />
          </div>
        ) : loadErrorKey && !overview ? (
          <div className="vault-board-card text-center py-12">
            <AlertTriangle size={32} className="mx-auto text-amber-500" aria-hidden="true" />
            <h1 className="text-lg font-black m-0">
              {t(loadErrorKey, { defaultValue: 'Could not load FAMO Weekly Vault.' })}
            </h1>
            <div className="flex justify-center gap-2">
              <Button type="button" onClick={() => void loadOverview()}>
                <RefreshCw size={14} className="me-1.5" aria-hidden="true" />
                <span>{t('s3.vault.common.refresh', { defaultValue: 'Refresh' })}</span>
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* 1. Hero Vault Showcase */}
            <section className="vault-hero" aria-labelledby="vault-hero-title">
              {config?.cover_image_url && (
                <img
                  src={config.cover_image_url}
                  alt=""
                  className="vault-hero-cover-img"
                />
              )}
              <div className="vault-hero-scrim" aria-hidden="true" />
              <div className="vault-hero-shimmer" aria-hidden="true" />
              <div className="vault-hero-emblem" aria-hidden="true">
                <div className="vault-hero-emblem-inner">
                  <KeyRound size={42} />
                </div>
              </div>

              <div className="vault-hero-top-row">
                <div className="vault-hero-badges">
                  <span className="vault-round-pill">
                    <KeyRound size={14} aria-hidden="true" />
                    <span>
                      {t('s3.vault.header.roundBadge', {
                        round: activeRound?.round_number || 1,
                        defaultValue: `Round #${activeRound?.round_number || 1}`,
                      })}
                    </span>
                  </span>

                  {activeRound?.commit_hash && (
                    <button
                      type="button"
                      className="vault-commit-pill"
                      onClick={() =>
                        void handleCopy(activeRound.commit_hash, 'hero-commit-hash')
                      }
                      title={activeRound.commit_hash}
                    >
                      <ShieldCheck size={14} aria-hidden="true" />
                      <span>
                        {t('s3.vault.header.commitVerified', {
                          defaultValue: 'SHA-256 Commit',
                        })}
                      </span>
                      <span dir="ltr" className="vault-commit-hash">
                        {activeRound.commit_hash.slice(0, 10)}…
                      </span>
                      {copiedId === 'hero-commit-hash' ? (
                        <Check size={12} aria-hidden="true" />
                      ) : (
                        <Copy size={12} aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  className="vault-guide-corner-btn"
                  data-testid="vault-open-guide-btn"
                  onClick={() => setGuideModalOpen(true)}
                >
                  <HelpCircle size={15} aria-hidden="true" />
                  <span>
                    {t('s3.vault.guide.openBtn', { defaultValue: 'How It Works' })}
                  </span>
                </button>
              </div>

              <div className="vault-hero-grid">
                <div>

                  <h1 id="vault-hero-title">
                    {formatVaultTitle(config, isAr) || 'FAMO Weekly Vault'}
                  </h1>
                  <p className="vault-hero-sub">
                    {formatVaultSubtitle(config, isAr) ||
                      'Weekly 5+1 Community Draw — Safe Hybrid Rewards'}
                  </p>

                  <div className="vault-hero-stats">
                    <div className="vault-stat-card vault-stat-card--gems">
                      <span className="vault-stat-label">
                        <Gem size={15} className="text-emerald-300" aria-hidden="true" />
                        <span>
                          {t('s3.vault.reserve.gemsPoolLabel', {
                            defaultValue: 'Weekly Gems Reserve',
                          })}
                        </span>
                      </span>
                      <strong className="vault-stat-value" dir="ltr">
                        {totalGemsReserve.toLocaleString(locale)}{' '}
                        {t('s3.vault.common.gemsUnit', { defaultValue: 'Gems' })}
                      </strong>
                      <span className="vault-stat-sub" dir="ltr">
                        {t('s3.vault.reserve.approxUsdValue', {
                          usd: reserveUsd.toLocaleString(locale, {
                            maximumFractionDigits: 2,
                          }),
                          defaultValue: `~$${reserveUsd.toLocaleString(locale, {
                            maximumFractionDigits: 2,
                          })} USD`,
                        })}
                      </span>
                      <span className="vault-stat-explain">
                        {t('s3.vault.reserve.gemsPoolExplain', {
                          defaultValue:
                            'Weekly Gems cap for Free Loyalty entries (withdrawable)',
                        })}
                      </span>
                    </div>

                    <div className="vault-stat-card vault-stat-card--coins">
                      <span className="vault-stat-label">
                        <Crown size={15} className="text-amber-300" aria-hidden="true" />
                        <span>
                          {t('s3.vault.reserve.grandPrizeLabel', {
                            defaultValue: 'Grand Vault (5+1)',
                          })}
                        </span>
                      </span>
                      <strong className="vault-stat-value" dir="ltr">
                        {Number(grandTier?.premium_coins || 1500000).toLocaleString(locale)}{' '}
                        {t('s3.vault.common.coinsUnit', { defaultValue: 'Coins' })}
                      </strong>
                      <span className="vault-stat-sub" dir="ltr">
                        {t('s3.vault.common.vipBadge', {
                          tier: Number(grandTier?.premium_vip_tier || 5),
                          days: Number(grandTier?.premium_vip_days || 30),
                          defaultValue: `VIP ${Number(grandTier?.premium_vip_tier || 5)} · ${Number(
                            grandTier?.premium_vip_days || 30
                          )}d`,
                        })}
                      </span>
                      <span className="vault-stat-explain">
                        {t('s3.vault.reserve.grandPrizeExplain', {
                          defaultValue:
                            'Top 5+1 prize for Premium & Gift tickets (in-app Coins + VIP only)',
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="vault-hero-meta-row">
                    <span className="vault-meta-chip">
                      <Users size={13} aria-hidden="true" />
                      <span>
                        {t('s3.vault.reserve.participantsLabel', {
                          count: roundParticipants,
                          defaultValue: `${roundParticipants.toLocaleString(locale)} Round Entries`,
                        })}
                      </span>
                    </span>
                    {Number(activeRound?.coins_rollover_in || 0) > 0 && (
                      <span className="vault-meta-chip" dir="ltr">
                        <Coins size={13} className="text-amber-300" aria-hidden="true" />
                        <span>
                          {t('s3.vault.reserve.coinsRolloverLabel', {
                            coins: Number(activeRound.coins_rollover_in).toLocaleString(locale),
                            defaultValue: `+${Number(activeRound.coins_rollover_in).toLocaleString(
                              locale
                            )} Coins Rollover`,
                          })}
                        </span>
                      </span>
                    )}
                    {eligibility?.is_authenticated && (
                      <span className="vault-meta-chip" dir="ltr">
                        <Coins size={13} className="text-amber-300" aria-hidden="true" />
                        <span>
                          {t('s3.vault.reserve.yourCoinsLabel', {
                            defaultValue: 'Your Coins:',
                          })}{' '}
                          {Number(wallet?.coins || 0).toLocaleString(locale)}
                        </span>
                      </span>
                    )}
                  </div>

                  <div className="vault-hero-cta">
                    <Button
                      type="button"
                      size="sm"
                      className="bg-amber-400 text-slate-950 hover:bg-amber-300 font-extrabold"
                      onClick={handleOpenDemoDraw}
                    >
                      <Play size={14} className="me-1.5" aria-hidden="true" />
                      <span>
                        {t('s3.vault.header.playDemoDraw', {
                          defaultValue: 'Try Free Demo Draw',
                        })}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setGiftModalTab('external');
                        setGiftModalOpen(true);
                      }}
                    >
                      <Gift size={14} className="me-1.5" aria-hidden="true" />
                      <span>
                        {t('s3.vault.header.openGiftModal', {
                          defaultValue: 'Gift / External Coupon',
                        })}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="bg-white/10 border-white/25 text-white hover:bg-white/20 hover:text-white"
                      onClick={() => setRulesModalOpen(true)}
                    >
                      <Award size={14} className="me-1.5" aria-hidden="true" />
                      <span>
                        {t('s3.vault.header.openRulesModal', {
                          defaultValue: 'Prizes & Rules',
                        })}
                      </span>
                    </Button>
                  </div>
                </div>

                {/* Live 1-Second Countdown */}
                <div
                  className="vault-countdown-panel"
                  role="region"
                  aria-label={t('s3.vault.header.nextDrawIn', {
                    defaultValue: 'Next Draw Countdown',
                  })}
                >
                  <div className="vault-countdown-head">
                    <span className="inline-flex items-center gap-2">
                      <Clock size={16} aria-hidden="true" />
                      <span>
                        {t('s3.vault.header.nextDrawIn', {
                          defaultValue: 'Next Draw In',
                        })}
                      </span>
                    </span>
                    <span className="text-xs font-bold opacity-85" dir="ltr">
                      {activeRound?.draw_at ? formatShortDate(activeRound.draw_at, locale) : ''}
                    </span>
                  </div>

                  {!isRoundOpen ? (
                    <div className="p-3 rounded-xl bg-white/10 border border-white/20 text-xs font-bold">
                      {t('s3.vault.reserve.pausedNotice', {
                        defaultValue: 'Weekly Vault is currently paused between rounds.',
                      })}
                    </div>
                  ) : (
                    <>
                      <div className="vault-countdown-boxes" dir="ltr">
                        <div className="vault-countdown-box">
                          <strong>{String(countdown.days).padStart(2, '0')}</strong>
                          <span>{t('s3.vault.common.days', { defaultValue: 'Days' })}</span>
                        </div>
                        <div className="vault-countdown-box">
                          <strong>{String(countdown.hours).padStart(2, '0')}</strong>
                          <span>{t('s3.vault.common.hours', { defaultValue: 'Hours' })}</span>
                        </div>
                        <div className="vault-countdown-box">
                          <strong>{String(countdown.minutes).padStart(2, '0')}</strong>
                          <span>{t('s3.vault.common.minutes', { defaultValue: 'Min' })}</span>
                        </div>
                        <div className="vault-countdown-box">
                          <strong>{String(countdown.seconds).padStart(2, '0')}</strong>
                          <span>{t('s3.vault.common.seconds', { defaultValue: 'Sec' })}</span>
                        </div>
                      </div>

                      {countdown.expired && (
                        <div className="text-xs font-bold text-amber-300 flex items-center justify-between gap-2">
                          <span>
                            {t('s3.vault.reserve.drawPending', {
                              defaultValue: 'Draw settling shortly — tap Refresh',
                            })}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs bg-white/10 border-white/25 text-white hover:bg-white/20"
                            onClick={() => void loadOverview()}
                          >
                            <RefreshCw size={12} aria-hidden="true" />
                          </Button>
                        </div>
                      )}
                    </>
                  )}

                  <p className="vault-countdown-note">
                    {t('s3.vault.header.drawTimeNote', {
                      day: drawWeekdayLabel,
                      time: drawUtcClock,
                      defaultValue: `Weekly Draw every ${drawWeekdayLabel} at ${drawUtcClock} UTC · Provably-fair SHA-256 commit-reveal.`,
                    })}
                  </p>
                </div>
              </div>
            </section>

            {/* 2. Prepaid External Coupon Banner (?code= or pending_vault_gift_code) */}
            {(couponPreviewLoading || couponPreview) && (
              <section
                className="vault-coupon-banner"
                role="region"
                aria-label={t('s3.vault.gift.previewBannerTitle', {
                  defaultValue: 'Prepaid External Gift Coupon',
                })}
              >
                {couponPreviewLoading ? (
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <RefreshCw size={16} className="animate-spin text-amber-500" aria-hidden="true" />
                    <span>
                      {t('s3.vault.common.loading', { defaultValue: 'Checking prepaid coupon...' })}
                    </span>
                  </div>
                ) : couponPreview?.valid ? (
                  <>
                    <div className="vault-coupon-banner-head">
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="vault-badge vault-badge--gold">
                            <Gift size={13} aria-hidden="true" />
                            <span>
                              {t('s3.vault.gift.previewBannerTitle', {
                                defaultValue: 'Prepaid Vault Gift Coupon Ready!',
                              })}
                            </span>
                          </span>
                          <span className="vault-badge vault-badge--violet">
                            <Coins size={12} aria-hidden="true" />
                            <span>
                              {t('s3.vault.tracks.coinsAndVipOnly', {
                                defaultValue: 'Coins + VIP Days ONLY',
                              })}
                            </span>
                          </span>
                          <span dir="ltr" className="font-mono text-xs font-extrabold opacity-80">
                            {couponPreview.code}
                          </span>
                        </div>

                        <div className="flex items-center gap-2.5 flex-wrap">
                          <div className="vault-sender-chip">
                            {couponPreview.sender_avatar_url ? (
                              <img
                                src={couponPreview.sender_avatar_url}
                                alt={couponPreview.sender_name || ''}
                                className="vault-avatar-sm"
                              />
                            ) : (
                              <span className="vault-avatar-sm" aria-hidden="true">
                                {String(couponPreview.sender_name || 'F').charAt(0).toUpperCase()}
                              </span>
                            )}
                            <span>
                              {t('s3.vault.gift.previewSender', {
                                name: couponPreview.sender_name || '',
                                id: couponPreview.sender_profile_id || '—',
                                defaultValue: `Sent by ${couponPreview.sender_name || 'Friend'} (#${
                                  couponPreview.sender_profile_id || '—'
                                })`,
                              })}
                            </span>
                          </div>

                          {couponPreview.dedication_to && (
                            <span className="text-xs font-bold">
                              {t('s3.vault.gift.dedicationLabel', { defaultValue: 'Dedication:' })}{' '}
                              <bdi dir="auto">{couponPreview.dedication_to}</bdi>
                            </span>
                          )}
                        </div>

                        {couponPreview.gift_message && (
                          <blockquote className="text-xs italic m-0 px-3 py-2 rounded-xl border border-amber-500/30 bg-white/60 dark:bg-black/25">
                            “{couponPreview.gift_message}”
                          </blockquote>
                        )}
                      </div>

                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={handleDismissCouponBanner}
                        aria-label={t('s3.vault.common.dismiss', { defaultValue: 'Dismiss' })}
                      >
                        <X size={16} aria-hidden="true" />
                      </Button>
                    </div>

                    <div className="vault-coupon-picker-box">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <strong className="text-sm font-black">
                          {t('s3.vault.gift.redeemTitle', {
                            defaultValue: 'Choose Your 5+1 Numbers & Redeem Free',
                          })}
                        </strong>
                        {couponPreview.expires_at && (
                          <span className="text-xs opacity-75">
                            {t('s3.vault.coupons.expiresLabel', {
                              date: formatShortDate(couponPreview.expires_at, locale),
                              defaultValue: `Expires ${formatShortDate(
                                couponPreview.expires_at,
                                locale
                              )}`,
                            })}
                          </span>
                        )}
                      </div>

                      <InlineComboPicker
                        idPrefix="coupon"
                        pickedMain={couponPickMain}
                        pickedStar={couponPickStar}
                        mainMax={mainMax}
                        starMax={starMax}
                        onToggleMain={(num) =>
                          setCouponPickMain((prev) => toggleMainPick(prev, num))
                        }
                        onSelectStar={(sNum) =>
                          setCouponPickStar((prev) => (prev === sNum ? null : sNum))
                        }
                        onQuickPick={() => {
                          const qp = quickPickCombination(mainMax, starMax);
                          setCouponPickMain(qp.pickedMain);
                          setCouponPickStar(qp.pickedStar);
                        }}
                        t={t}
                      />

                      {couponPreview.is_own_gift ? (
                        <div className="vault-eligibility-notice vault-eligibility-notice--warn">
                          <span>
                            {t('s3.vault.gift.ownCouponNotice', {
                              defaultValue:
                                'You created this prepaid coupon and cannot redeem it yourself.',
                            })}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-2 pt-1">
                          {!user ? (
                            <Button
                              type="button"
                              className="bg-amber-400 text-slate-950 hover:bg-amber-300 font-black"
                              onClick={() => redirectToAuthWithRoute(couponPreview.code)}
                            >
                              <Ticket size={15} className="me-1.5" aria-hidden="true" />
                              <span>
                                {t('s3.vault.gift.signInToRedeem', {
                                  defaultValue: 'Redeem Prepaid Ticket',
                                })}
                              </span>
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              disabled={redeemingCoupon || !isRoundOpen}
                              className="bg-amber-400 text-slate-950 hover:bg-amber-300 font-black"
                              onClick={() => void handleRedeemCoupon()}
                            >
                              <Ticket size={15} className="me-1.5" aria-hidden="true" />
                              <span>
                                {redeemingCoupon
                                  ? t('s3.vault.picker.submitting', {
                                      defaultValue: 'Submitting...',
                                    })
                                  : t('s3.vault.gift.redeemBtn', {
                                      defaultValue: 'Redeem Prepaid Ticket',
                                    })}
                              </span>
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2 text-sm font-bold text-amber-700 dark:text-amber-300">
                      <AlertTriangle size={18} aria-hidden="true" />
                      <span>
                        {t('s3.vault.gift.invalidOrExpired', {
                          defaultValue:
                            'This prepaid gift coupon is invalid, expired, or already claimed.',
                        })}
                      </span>
                    </div>
                    <Button type="button" size="sm" variant="outline" onClick={handleDismissCouponBanner}>
                      <X size={14} className="me-1" aria-hidden="true" />
                      <span>{t('s3.vault.common.dismiss', { defaultValue: 'Dismiss' })}</span>
                    </Button>
                  </div>
                )}
              </section>
            )}

            {/* 3. Interactive Dual-Track Selector & 5+1 Number Board */}
            <section className="vault-section" aria-label={t('s3.vault.picker.title', { defaultValue: 'Select Track and 5+1 Numbers' })}>
              <div className="vault-tracks-grid">
                {/* Free Loyalty Track */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedTrack('loyalty_free')}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                      ev.preventDefault();
                      setSelectedTrack('loyalty_free');
                    }
                  }}
                  aria-pressed={selectedTrack === 'loyalty_free'}
                  className={`vault-track-card vault-track-card--loyalty ${
                    selectedTrack === 'loyalty_free' ? 'vault-track-card--active' : ''
                  }`}
                >
                  <div className="vault-track-top">
                    <span className="vault-badge vault-badge--emerald">
                      <Gem size={13} aria-hidden="true" />
                      <span>
                        {t('s3.vault.tracks.loyaltyBadge', {
                          defaultValue: '100% Free · Withdrawable Gems',
                        })}
                      </span>
                    </span>
                    <span className="vault-badge vault-badge--neutral">
                      {t('s3.vault.tracks.freeLabel', { defaultValue: '0 Coins' })}
                    </span>
                  </div>

                  <h3 className="vault-track-title">
                    <span>
                      {t('s3.vault.tracks.loyaltyTitle', {
                        defaultValue: 'Free Loyalty Track',
                      })}
                    </span>
                    {selectedTrack === 'loyalty_free' && (
                      <CheckCircle2 size={16} className="text-emerald-500" aria-hidden="true" />
                    )}
                  </h3>
                  <p className="vault-track-desc">
                    {t('s3.vault.tracks.loyaltyDesc', {
                      days: eligibility?.min_activity_days ?? config?.loyalty_min_activity_days ?? 7,
                      defaultValue:
                        '18+ active FAMO accounts (staff excluded). 1 free entry per weekly round competing for the Withdrawable Gems reserve.',
                    })}
                  </p>

                  {renderEligibilityNotice()}
                </div>

                {/* Premium Coins Track */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedTrack('premium')}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                      ev.preventDefault();
                      setSelectedTrack('premium');
                    }
                  }}
                  aria-pressed={selectedTrack === 'premium'}
                  className={`vault-track-card vault-track-card--premium ${
                    selectedTrack === 'premium' ? 'vault-track-card--active' : ''
                  }`}
                >
                  <div className="vault-track-top">
                    <span className="vault-badge vault-badge--gold">
                      <Coins size={13} aria-hidden="true" />
                      <span>
                        {t('s3.vault.tracks.premiumBadge', {
                          defaultValue: 'Premium Coins Track',
                        })}
                      </span>
                    </span>
                    <span className="vault-badge vault-badge--violet" dir="ltr">
                      {t('s3.vault.tracks.priceCoins', {
                        coins: premiumPrice.toLocaleString(locale),
                        defaultValue: `${premiumPrice.toLocaleString(locale)} Coins`,
                      })}
                    </span>
                  </div>

                  <h3 className="vault-track-title">
                    <span>
                      {t('s3.vault.tracks.premiumTitle', {
                        defaultValue: 'Premium Track (Coins + VIP)',
                      })}
                    </span>
                    {selectedTrack === 'premium' && (
                      <CheckCircle2 size={16} className="text-amber-500" aria-hidden="true" />
                    )}
                  </h3>
                  <p className="vault-track-desc">
                    {t('s3.vault.tracks.premiumDesc', {
                      max: maxPremiumPerRound,
                      defaultValue: `Awards in-app Coins + VIP Days ONLY (zero Gems). Up to ${maxPremiumPerRound} entries per round.`,
                    })}
                  </p>

                  <div className="vault-eligibility-notice">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Crown size={15} className="text-amber-500 shrink-0" aria-hidden="true" />
                      <span>
                        {t('s3.vault.tracks.coinsAndVipOnly', {
                          defaultValue: 'Coins + VIP Days ONLY · Zero Gems',
                        })}
                      </span>
                      {eligibility?.is_authenticated && (
                        <span className="font-bold opacity-80" dir="ltr">
                          ·{' '}
                          {t('s3.vault.picker.premiumRemaining', {
                            used: premiumUsedCount,
                            max: maxPremiumPerRound,
                            defaultValue: `${premiumUsedCount}/${maxPremiumPerRound} used`,
                          })}
                        </span>
                      )}
                    </div>
                    {insufficientCoinsForPremium && (
                      <Link
                        to="/wallet?tab=coins"
                        className="vault-wallet-link"
                        onClick={(ev) => ev.stopPropagation()}
                      >
                        {t('s3.vault.common.openWallet', { defaultValue: 'Open Wallet' })}
                      </Link>
                    )}
                  </div>
                </div>
              </div>

              {/* Interactive 5+1 Number Board */}
              <form className="vault-board-card" onSubmit={handleSubmitEntry}>
                <div className="vault-board-header">
                  <h2>
                    <Ticket size={20} className="text-amber-500" aria-hidden="true" />
                    <span>
                      {t('s3.vault.picker.title', {
                        defaultValue: 'Pick Your 5+1 Vault Combination',
                      })}
                    </span>
                  </h2>

                  <span className="vault-badge vault-badge--neutral" dir="ltr">
                    {t('s3.vault.picker.selectedCount', {
                      main: pickedMain.length,
                      mainTotal: MAIN_PICK_COUNT,
                      star: pickedStar != null ? 1 : 0,
                      defaultValue: `${pickedMain.length}/${MAIN_PICK_COUNT} Main · ${
                        pickedStar != null ? 1 : 0
                      }/1 Star`,
                    })}
                  </span>
                </div>

                {/* Selected Trajectory Bar: 5 glowing main slots + 1 golden Star slot */}
                <div className="vault-trajectory-bar" dir="ltr">
                  {Array.from({ length: MAIN_PICK_COUNT }, (_, idx) => {
                    const num = pickedMain[idx];
                    const filled = num != null;
                    return (
                      <button
                        key={`slot-main-${idx}`}
                        type="button"
                        disabled={!filled}
                        onClick={() =>
                          filled && setPickedMain((prev) => toggleMainPick(prev, num))
                        }
                        aria-label={t('s3.vault.picker.slotMainAria', {
                          index: idx + 1,
                          defaultValue: `Main slot ${idx + 1}`,
                        })}
                        className={`vault-slot-ball ${filled ? 'vault-slot-ball--filled' : ''}`}
                      >
                        {filled ? num : '?'}
                      </button>
                    );
                  })}

                  <span className="vault-slot-plus" aria-hidden="true">
                    +
                  </span>

                  <button
                    type="button"
                    disabled={pickedStar == null}
                    onClick={() => setPickedStar(null)}
                    aria-label={t('s3.vault.picker.slotStarAria', {
                      defaultValue: 'Star slot',
                    })}
                    className={`vault-slot-ball ${
                      pickedStar != null
                        ? 'vault-slot-ball--star-filled'
                        : 'vault-slot-ball--star-empty'
                    }`}
                  >
                    {pickedStar != null ? pickedStar : <Star size={18} aria-hidden="true" />}
                  </button>
                </div>

                {/* Main Numbers Grid */}
                <div className="vault-pool-section">
                  <div className="vault-pool-label">
                    <span>
                      {t('s3.vault.picker.mainPrompt', {
                        count: MAIN_PICK_COUNT,
                        max: mainMax,
                        defaultValue: `Pick ${MAIN_PICK_COUNT} Main Numbers (1-${mainMax})`,
                      })}
                    </span>
                    {pickedMain.length >= MAIN_PICK_COUNT && (
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        {t('s3.vault.picker.maxSelectedHint', {
                          defaultValue: '5 main numbers selected — tap one to deselect',
                        })}
                      </span>
                    )}
                  </div>

                  <div className="vault-main-grid" dir="ltr">
                    {mainGridNumbers.map((num) => {
                      const isSelected = pickedMain.includes(num);
                      const isMaxReached = !isSelected && pickedMain.length >= MAIN_PICK_COUNT;
                      return (
                        <button
                          key={`board-main-${num}`}
                          type="button"
                          aria-pressed={isSelected}
                          aria-disabled={isMaxReached}
                          onClick={() =>
                            setPickedMain((prev) => toggleMainPick(prev, num))
                          }
                          className={[
                            'vault-num-btn',
                            isSelected ? 'vault-num-btn--selected' : '',
                            isMaxReached ? 'vault-num-btn--dimmed' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        >
                          {num}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Star Pool Grid */}
                <div className="vault-pool-section">
                  <div className="vault-pool-label">
                    <span className="inline-flex items-center gap-1.5">
                      <Star size={14} className="text-amber-500" aria-hidden="true" />
                      <span>
                        {t('s3.vault.picker.starPrompt', {
                          max: starMax,
                          defaultValue: `Pick 1 Golden Star (1-${starMax})`,
                        })}
                      </span>
                    </span>
                  </div>

                  <div className="vault-star-grid" dir="ltr">
                    {starGridNumbers.map((sNum) => {
                      const isSelected = pickedStar === sNum;
                      return (
                        <button
                          key={`board-star-${sNum}`}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() =>
                            setPickedStar((prev) => (prev === sNum ? null : sNum))
                          }
                          className={`vault-num-btn vault-num-btn--star ${
                            isSelected ? 'vault-num-btn--star-selected' : ''
                          }`}
                        >
                          <Star size={13} aria-hidden="true" />
                          <span>{sNum}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Toolbar: Quick Pick, Clear, Dedication Name, Demo Draw, Submit */}
                <div className="vault-board-toolbar">
                  <div className="vault-toolbar-buttons">
                    <Button type="button" variant="outline" size="sm" onClick={handleMainQuickPick}>
                      <Shuffle size={14} className="me-1.5" aria-hidden="true" />
                      <span>{t('s3.vault.picker.quickPick', { defaultValue: 'Quick Pick' })}</span>
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={handleClearBoard}>
                      <X size={14} className="me-1.5" aria-hidden="true" />
                      <span>{t('s3.vault.picker.clearPick', { defaultValue: 'Clear' })}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleOpenDemoDraw}
                    >
                      <Play size={14} className="me-1.5 text-amber-500" aria-hidden="true" />
                      <span>
                        {t('s3.vault.header.playDemoDraw', {
                          defaultValue: 'Play Free Demo Draw',
                        })}
                      </span>
                    </Button>
                  </div>

                  <div className="vault-dedication-field">
                    <label htmlFor="vault-dedication-input">
                      {t('s3.vault.picker.dedicationLabel', {
                        defaultValue: 'Dedication Name (Optional)',
                      })}
                    </label>
                    <Input
                      id="vault-dedication-input"
                      value={dedicationTo}
                      maxLength={80}
                      onChange={(e) => setDedicationTo(e.target.value)}
                      placeholder={t('s3.vault.picker.dedicationPlaceholder', {
                        defaultValue: 'Your name or lucky dedication...',
                      })}
                    />
                  </div>
                </div>

                <div className="vault-submit-row">
                  <div className="text-xs font-semibold opacity-80">
                    {selectedTrack === 'loyalty_free'
                      ? t('s3.vault.tracks.withdrawableGemsNotice', {
                          defaultValue:
                            'Free Loyalty Track: 0 Coins · Awards Withdrawable Gems (18+ & KYC withdrawal policy).',
                        })
                      : t('s3.vault.tracks.coinsAndVipOnly', {
                          defaultValue:
                            'Premium Track: Awards Coins + VIP Days ONLY (zero Gems).',
                        })}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setGiftModalTab('friend');
                        setGiftModalOpen(true);
                      }}
                    >
                      <Gift size={15} className="me-1.5 text-amber-500" aria-hidden="true" />
                      <span>
                        {t('s3.vault.header.openGiftModal', {
                          defaultValue: 'Gift / External Coupon',
                        })}
                      </span>
                    </Button>

                    {!eligibility?.is_authenticated ? (
                      <Button
                        type="button"
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold"
                        onClick={() => redirectToAuthWithRoute()}
                      >
                        <Lock size={15} className="me-1.5" aria-hidden="true" />
                        <span>
                          {t('s3.vault.picker.signInToPlay', {
                            defaultValue: 'Sign in to play',
                          })}
                        </span>
                      </Button>
                    ) : selectedTrack === 'loyalty_free' ? (
                      <Button
                        type="submit"
                        disabled={submittingEntry || !canSubmitSelectedTrack}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold"
                      >
                        <Gem size={15} className="me-1.5" aria-hidden="true" />
                        <span>
                          {submittingEntry
                            ? t('s3.vault.picker.submitting', { defaultValue: 'Submitting...' })
                            : t('s3.vault.picker.enterLoyaltyBtn', {
                                defaultValue: 'Enter Free Loyalty Draw',
                              })}
                        </span>
                      </Button>
                    ) : (
                      <Button
                        type="submit"
                        disabled={submittingEntry || !canSubmitSelectedTrack}
                        className="bg-amber-400 text-slate-950 hover:bg-amber-300 font-black"
                      >
                        <Coins size={15} className="me-1.5" aria-hidden="true" />
                        <span>
                          {submittingEntry
                            ? t('s3.vault.picker.submitting', { defaultValue: 'Submitting...' })
                            : premiumLimitReached
                              ? t('s3.vault.picker.limitReached', {
                                  defaultValue: 'Round Limit Reached',
                                })
                              : t('s3.vault.picker.buyPremiumBtn', {
                                  coins: premiumPrice.toLocaleString(locale),
                                  defaultValue: `Buy Premium Ticket (${premiumPrice.toLocaleString(
                                    locale
                                  )} Coins)`,
                                })}
                        </span>
                      </Button>
                    )}
                  </div>
                </div>
              </form>
            </section>

            {/* 4. Tabs Section */}
            <section className="vault-tabs-shell" aria-label="Vault history and rules">
              <Tabs value={activeTab} onValueChange={setActiveTab} dir={dir}>
                <TabsList className="vault-tabs-list">
                  <TabsTrigger value="myTickets" className="gap-1.5">
                    <Ticket size={14} aria-hidden="true" />
                    <span>
                      {t('s3.vault.tabs.myTickets', { defaultValue: 'My Tickets' })}
                    </span>
                    {myEntries.length > 0 && (
                      <span dir="ltr" className="text-[11px] font-extrabold opacity-75">
                        ({myEntries.length})
                      </span>
                    )}
                  </TabsTrigger>

                  <TabsTrigger value="myCoupons" className="gap-1.5">
                    <Gift size={14} aria-hidden="true" />
                    <span>
                      {t('s3.vault.tabs.myCoupons', { defaultValue: 'My Prepaid Coupons' })}
                    </span>
                    {myGiftCodes.length > 0 && (
                      <span dir="ltr" className="text-[11px] font-extrabold opacity-75">
                        ({myGiftCodes.length})
                      </span>
                    )}
                  </TabsTrigger>

                  <TabsTrigger value="prizesOdds" className="gap-1.5">
                    <Award size={14} aria-hidden="true" />
                    <span>
                      {t('s3.vault.tabs.prizesOdds', {
                        defaultValue: 'Prizes, Odds & Safe Hybrid Rules',
                      })}
                    </span>
                  </TabsTrigger>

                  <TabsTrigger value="pastDraws" className="gap-1.5">
                    <ShieldCheck size={14} aria-hidden="true" />
                    <span>
                      {t('s3.vault.tabs.pastDraws', {
                        defaultValue: 'Past Draws & Provably-Fair Verifier',
                      })}
                    </span>
                  </TabsTrigger>
                </TabsList>

                {/* Tab 1: My Tickets */}
                <TabsContent value="myTickets" className="space-y-3">
                  {myEntries.length === 0 ? (
                    <div className="vault-verifier-card text-center py-8 space-y-3">
                      <Ticket size={28} className="mx-auto text-amber-500 opacity-80" aria-hidden="true" />
                      <p className="text-sm font-semibold m-0 opacity-80">
                        {t('s3.vault.tickets.empty', {
                          defaultValue:
                            'You have no Weekly Vault tickets yet. Pick 5+1 numbers above to enter!',
                        })}
                      </p>
                      {!user && (
                        <div className="flex justify-center">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => redirectToAuthWithRoute()}
                          >
                            <Lock size={13} className="me-1.5" aria-hidden="true" />
                            <span>
                              {t('s3.vault.picker.signInToPlay', {
                                defaultValue: 'Sign in to play',
                              })}
                            </span>
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    myEntries.map((entry) => {
                      const entryRound = roundsById.get(entry.round_id);
                      const matchedSet = new Set(
                        Array.isArray(entry.matched_main) ? entry.matched_main.map(Number) : []
                      );
                      const isWinner = Boolean(
                        entry.is_settled &&
                          (entry.matched_tier_key ||
                            Number(entry.gems_won || 0) > 0 ||
                            Number(entry.coins_won || 0) > 0 ||
                            Number(entry.vip_days_won || 0) > 0)
                      );
                      const tierBadgeClass =
                        entry.entry_tier === 'loyalty_free'
                          ? 'vault-badge--emerald'
                          : entry.entry_tier === 'gifted'
                            ? 'vault-badge--violet'
                            : 'vault-badge--gold';
                      const tierBadgeLabel =
                        entry.entry_tier === 'loyalty_free'
                          ? t('s3.vault.tickets.tierLoyalty', {
                              defaultValue: 'Free Loyalty · Gems',
                            })
                          : entry.entry_tier === 'gifted'
                            ? t('s3.vault.tickets.tierGifted', {
                                defaultValue: 'Gifted · Coins + VIP',
                              })
                            : t('s3.vault.tickets.tierPremium', {
                                defaultValue: 'Premium · Coins + VIP',
                              });

                      return (
                        <article
                          key={entry.id}
                          className={`vault-ticket-card ${
                            isWinner ? 'vault-ticket-card--won' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap">
                              {entryRound?.round_number && (
                                <span className="vault-badge vault-badge--neutral">
                                  {t('s3.vault.header.roundBadge', {
                                    round: entryRound.round_number,
                                    defaultValue: `Round #${entryRound.round_number}`,
                                  })}
                                </span>
                              )}
                              <span className={`vault-badge ${tierBadgeClass}`}>
                                {entry.entry_tier === 'loyalty_free' ? (
                                  <Gem size={12} aria-hidden="true" />
                                ) : entry.entry_tier === 'gifted' ? (
                                  <Gift size={12} aria-hidden="true" />
                                ) : (
                                  <Coins size={12} aria-hidden="true" />
                                )}
                                <span>{tierBadgeLabel}</span>
                              </span>

                              {entry.sender_name && (
                                <span className="vault-badge vault-badge--violet">
                                  <UserCheck size={12} aria-hidden="true" />
                                  <span>
                                    {t('s3.vault.tickets.giftedBy', {
                                      name: entry.sender_name,
                                      id: entry.sender_profile_id || '—',
                                      defaultValue: `Gifted by ${entry.sender_name} (#${
                                        entry.sender_profile_id || '—'
                                      })`,
                                    })}
                                  </span>
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                className="vault-badge vault-badge--neutral cursor-pointer"
                                onClick={() => void handleCopy(entry.serial_code, entry.id)}
                              >
                                <span dir="ltr" className="font-mono">
                                  {entry.serial_code}
                                </span>
                                {copiedId === entry.id ? (
                                  <Check size={11} aria-hidden="true" />
                                ) : (
                                  <Copy size={11} aria-hidden="true" />
                                )}
                              </button>

                              {!entry.is_settled ? (
                                <span className="vault-badge vault-badge--neutral">
                                  <Clock size={12} aria-hidden="true" />
                                  <span>
                                    {t('s3.vault.tickets.pendingDraw', {
                                      defaultValue: 'Pending Draw',
                                    })}
                                  </span>
                                </span>
                              ) : isWinner ? (
                                <span className="vault-badge vault-badge--gold">
                                  <Award size={12} aria-hidden="true" />
                                  <span>
                                    {t('s3.vault.tickets.settledWon', {
                                      tier: formatVaultTierLabel(entry, isAr),
                                      defaultValue: `Won: ${
                                        formatVaultTierLabel(entry, isAr) || entry.matched_tier_key
                                      }`,
                                    })}
                                  </span>
                                </span>
                              ) : (
                                <span className="vault-badge vault-badge--neutral">
                                  <span>
                                    {t('s3.vault.tickets.settledNoWin', {
                                      defaultValue: 'Settled — No match',
                                    })}
                                  </span>
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-3 flex-wrap">
                            <div className="vault-ticket-balls" dir="ltr">
                              {(Array.isArray(entry.picked_main) ? entry.picked_main : []).map(
                                (num) => {
                                  const isMatch = entry.is_settled && matchedSet.has(Number(num));
                                  return (
                                    <span
                                      key={`${entry.id}-m-${num}`}
                                      className={`vault-mini-ball ${
                                        isMatch ? 'vault-mini-ball--matched' : ''
                                      }`}
                                    >
                                      {num}
                                    </span>
                                  );
                                }
                              )}
                              <span className="vault-slot-plus">+</span>
                              <span
                                className={`vault-mini-ball ${
                                  entry.is_settled && entry.matched_star
                                    ? 'vault-mini-ball--star-matched'
                                    : 'vault-mini-ball--star'
                                }`}
                              >
                                {entry.picked_star}
                              </span>
                            </div>

                            {isWinner && (
                              <div className="flex items-center gap-2 flex-wrap text-xs font-extrabold" dir="ltr">
                                {Number(entry.gems_won || 0) > 0 && (
                                  <span className="vault-badge vault-badge--emerald">
                                    <Gem size={12} aria-hidden="true" />+
                                    {Number(entry.gems_won).toLocaleString(locale)}{' '}
                                    {t('s3.vault.common.gemsUnit', { defaultValue: 'Gems' })}
                                  </span>
                                )}
                                {Number(entry.coins_won || 0) > 0 && (
                                  <span className="vault-badge vault-badge--gold">
                                    <Coins size={12} aria-hidden="true" />+
                                    {Number(entry.coins_won).toLocaleString(locale)}{' '}
                                    {t('s3.vault.common.coinsUnit', { defaultValue: 'Coins' })}
                                  </span>
                                )}
                                {Number(entry.vip_days_won || 0) > 0 && (
                                  <span className="vault-badge vault-badge--violet">
                                    <Crown size={12} aria-hidden="true" />
                                    {t('s3.vault.common.vipBadge', {
                                      tier: Number(entry.vip_tier_won || 1),
                                      days: Number(entry.vip_days_won),
                                      defaultValue: `VIP ${Number(
                                        entry.vip_tier_won || 1
                                      )} · ${Number(entry.vip_days_won)}d`,
                                    })}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          {(entry.dedication_to || entry.gift_message) && (
                            <div className="text-xs opacity-80 flex items-center gap-2 flex-wrap">
                              {entry.dedication_to && (
                                <span>
                                  {t('s3.vault.gift.dedicationLabel', {
                                    defaultValue: 'Dedication:',
                                  })}{' '}
                                  <bdi dir="auto" className="font-bold">
                                    {entry.dedication_to}
                                  </bdi>
                                </span>
                              )}
                              {entry.gift_message && <em>“{entry.gift_message}”</em>}
                            </div>
                          )}
                        </article>
                      );
                    })
                  )}
                </TabsContent>

                {/* Tab 2: My Prepaid Coupons */}
                <TabsContent value="myCoupons" className="space-y-4">
                  {/* Quick manual code lookup */}
                  <form
                    className="vault-verifier-card"
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      void loadCouponPreview(manualCouponInput);
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <strong className="text-sm font-extrabold flex items-center gap-2">
                        <Ticket size={16} className="text-amber-500" aria-hidden="true" />
                        <span>
                          {t('s3.vault.gift.redeemTitle', {
                            defaultValue: 'Have a Prepaid Coupon Code? Preview & Redeem',
                          })}
                        </span>
                      </strong>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setGiftModalTab('external');
                          setGiftModalOpen(true);
                        }}
                      >
                        <Gift size={13} className="me-1.5" aria-hidden="true" />
                        <span>
                          {t('s3.vault.gift.createCouponBtn', {
                            defaultValue: 'Create Prepaid Coupon',
                          })}
                        </span>
                      </Button>
                    </div>

                    <div className="flex gap-2 flex-wrap">
                      <Input
                        value={manualCouponInput}
                        onChange={(e) =>
                          setManualCouponInput(normalizeVaultGiftCode(e.target.value))
                        }
                        placeholder={t('s3.vault.gift.manualCodePlaceholder', {
                          defaultValue: 'FAMO-VLT-XXXXXXXX',
                        })}
                        dir="ltr"
                        className="font-mono flex-1 min-w-[200px]"
                      />
                      <Button
                        type="submit"
                        variant="secondary"
                        disabled={couponPreviewLoading || !manualCouponInput}
                      >
                        {t('s3.vault.gift.previewBtn', { defaultValue: 'Preview' })}
                      </Button>
                    </div>
                  </form>

                  {myGiftCodes.length === 0 ? (
                    <div className="vault-verifier-card text-center py-8">
                      <Gift size={28} className="mx-auto text-amber-500 opacity-80" aria-hidden="true" />
                      <p className="text-sm font-semibold m-0 opacity-80">
                        {t('s3.vault.coupons.empty', {
                          defaultValue:
                            'You have not created any prepaid external coupons yet.',
                        })}
                      </p>
                    </div>
                  ) : (
                    myGiftCodes.map((gc) => {
                      const statusKey =
                        gc.status === 'claimed'
                          ? 'statusClaimed'
                          : gc.status === 'revoked'
                            ? 'statusRevoked'
                            : gc.status === 'expired'
                              ? 'statusExpired'
                              : 'statusUnclaimed';
                      const statusClass =
                        gc.status === 'unclaimed'
                          ? 'vault-badge--emerald'
                          : gc.status === 'claimed'
                            ? 'vault-badge--gold'
                            : 'vault-badge--neutral';

                      return (
                        <article key={gc.id} className="vault-ticket-card">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap">
                              <strong dir="ltr" className="font-mono text-sm">
                                {gc.code}
                              </strong>
                              <span className={`vault-badge ${statusClass}`}>
                                {t(`s3.vault.coupons.${statusKey}`, {
                                  defaultValue: gc.status,
                                })}
                              </span>
                            </div>

                            <span className="text-xs opacity-75">
                              {t('s3.vault.coupons.expiresLabel', {
                                date: formatShortDate(gc.expires_at, locale),
                                defaultValue: `Expires ${formatShortDate(gc.expires_at, locale)}`,
                              })}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-3 flex-wrap text-xs">
                            <div className="space-y-1">
                              {gc.dedication_to && (
                                <div>
                                  {t('s3.vault.gift.dedicationLabel', {
                                    defaultValue: 'Dedication:',
                                  })}{' '}
                                  <strong>{gc.dedication_to}</strong>
                                </div>
                              )}
                              {gc.gift_message && <em className="block opacity-80">“{gc.gift_message}”</em>}
                              {gc.claimed_by_name && (
                                <div className="text-emerald-600 dark:text-emerald-400 font-bold">
                                  {t('s3.vault.gift.claimedByLabel', {
                                    name: `${gc.claimed_by_name} (#${
                                      gc.claimed_by_profile_id || '—'
                                    })`,
                                    defaultValue: `Claimed by ${gc.claimed_by_name} (#${
                                      gc.claimed_by_profile_id || '—'
                                    })`,
                                  })}
                                </div>
                              )}
                            </div>

                            {gc.status === 'unclaimed' && (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => void handleCopy(gc.code, `gc-code-${gc.id}`)}
                                >
                                  <Copy size={12} className="me-1" aria-hidden="true" />
                                  <span>
                                    {t('s3.vault.gift.copyCode', { defaultValue: 'Copy Code' })}
                                  </span>
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    void handleCopy(buildVaultShareUrl(gc.code), `gc-link-${gc.id}`)
                                  }
                                >
                                  <Copy size={12} className="me-1" aria-hidden="true" />
                                  <span>
                                    {t('s3.vault.gift.copyLink', {
                                      defaultValue: 'Copy Share Link',
                                    })}
                                  </span>
                                </Button>
                                <Button asChild size="sm" variant="secondary">
                                  <a
                                    href={buildVaultWhatsAppUrl({
                                      code: gc.code,
                                      dedication: gc.dedication_to,
                                      topCoins: grandTier?.premium_coins,
                                      topVipDays: grandTier?.premium_vip_days,
                                      isAr,
                                      locale,
                                    })}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    <Share2 size={12} className="me-1" aria-hidden="true" />
                                    <span>
                                      {t('s3.vault.gift.shareWhatsapp', {
                                        defaultValue: 'WhatsApp',
                                      })}
                                    </span>
                                  </a>
                                </Button>
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })
                  )}
                </TabsContent>

                {/* Tab 3: Prizes, Odds & Safe Hybrid Rules */}
                <TabsContent value="prizesOdds">
                  <PrizesAndRulesPanel
                    tiers={tiers}
                    mainMax={mainMax}
                    starMax={starMax}
                    usdPerGem={usdPerGem}
                    config={config}
                    isAr={isAr}
                    locale={locale}
                    t={t}
                  />
                </TabsContent>

                {/* Tab 4: Past Draws & Provably-Fair Verifier */}
                <TabsContent value="pastDraws" className="space-y-6">
                  <div className="space-y-3">
                    <h3 className="text-base font-black m-0 flex items-center gap-2">
                      <ShieldCheck size={18} className="text-emerald-500" aria-hidden="true" />
                      <span>
                        {t('s3.vault.prizes.pastRoundsTitle', {
                          defaultValue: 'Past Draws & Provably-Fair SHA-256 Verifier',
                        })}
                      </span>
                    </h3>

                    {recentRounds.length === 0 ? (
                      <div className="vault-verifier-card text-center py-8">
                        <Clock size={26} className="mx-auto text-amber-500 opacity-80" aria-hidden="true" />
                        <p className="text-sm font-semibold m-0 opacity-80">
                          {t('s3.vault.prizes.pastRoundsEmpty', {
                            defaultValue:
                              'Round #1 is currently open. Past draws and revealed seeds appear here after settlement.',
                          })}
                        </p>
                      </div>
                    ) : (
                      recentRounds.map((round) => {
                        const verification = verifiedSeeds[round.id];
                        return (
                          <article key={round.id} className="vault-verifier-card">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="vault-badge vault-badge--gold">
                                  {t('s3.vault.header.roundBadge', {
                                    round: round.round_number,
                                    defaultValue: `Round #${round.round_number}`,
                                  })}
                                </span>
                                <span className="text-xs opacity-75">
                                  {formatShortDate(round.drawn_at || round.draw_at, locale)}
                                </span>
                              </div>

                              <div className="flex items-center gap-2 flex-wrap text-xs font-bold">
                                <span className="vault-badge vault-badge--neutral">
                                  {t('s3.vault.prizes.winnersCountLabel', {
                                    count: Number(round.winners_count || 0),
                                    defaultValue: `${Number(round.winners_count || 0)} winners`,
                                  })}
                                </span>
                                {Number(round.gems_paid || 0) > 0 && (
                                  <span className="vault-badge vault-badge--emerald" dir="ltr">
                                    {Number(round.gems_paid).toLocaleString(locale)}{' '}
                                    {t('s3.vault.common.gemsUnit', { defaultValue: 'Gems' })}
                                  </span>
                                )}
                                {Number(round.coins_paid || 0) > 0 && (
                                  <span className="vault-badge vault-badge--gold" dir="ltr">
                                    {Number(round.coins_paid).toLocaleString(locale)}{' '}
                                    {t('s3.vault.common.coinsUnit', { defaultValue: 'Coins' })}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Winning 5+1 numbers */}
                            <div className="flex items-center justify-between gap-3 flex-wrap">
                              <span className="text-xs font-bold opacity-80">
                                {t('s3.vault.prizes.winningNumbersLabel', {
                                  defaultValue: 'Winning 5+1',
                                })}
                              </span>
                              <div className="vault-ticket-balls" dir="ltr">
                                {(Array.isArray(round.winning_main) ? round.winning_main : []).map(
                                  (num) => (
                                    <span
                                      key={`${round.id}-w-${num}`}
                                      className="vault-mini-ball vault-mini-ball--matched"
                                    >
                                      {num}
                                    </span>
                                  )
                                )}
                                <span className="vault-slot-plus">+</span>
                                <span className="vault-mini-ball vault-mini-ball--star-matched">
                                  {round.winning_star != null ? (
                                    round.winning_star
                                  ) : (
                                    <Star size={12} aria-hidden="true" />
                                  )}
                                </span>
                              </div>
                            </div>

                            {/* Provably-Fair SHA-256 Commit & Revealed Seed */}
                            <div className="grid gap-2 text-xs">
                              <div>
                                <span className="font-bold opacity-75 block mb-1">
                                  {t('s3.vault.prizes.commitHashLabel', {
                                    defaultValue: 'Commit Hash (SHA-256)',
                                  })}
                                </span>
                                <div className="vault-hash-box" dir="ltr">
                                  {round.commit_hash}
                                </div>
                              </div>

                              {round.revealed_seed && (
                                <div>
                                  <span className="font-bold opacity-75 block mb-1">
                                    {t('s3.vault.prizes.revealedSeedLabel', {
                                      defaultValue: 'Revealed Seed',
                                    })}
                                  </span>
                                  <div className="vault-hash-box" dir="ltr">
                                    {round.revealed_seed}
                                  </div>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={!round.revealed_seed}
                                onClick={() => void handleVerifySeed(round)}
                              >
                                <ShieldCheck size={14} className="me-1.5 text-emerald-500" aria-hidden="true" />
                                <span>
                                  {t('s3.vault.prizes.verifySeedBtn', {
                                    defaultValue: 'Verify Seed',
                                  })}
                                </span>
                              </Button>

                              {verification && (
                                <div className="text-xs font-bold flex items-center gap-1.5">
                                  {verification.error ? (
                                    <span className="text-amber-600 dark:text-amber-300">
                                      {t('s3.vault.common.actionError', {
                                        defaultValue: 'Browser WebCrypto unavailable',
                                      })}
                                    </span>
                                  ) : verification.isMatch ? (
                                    <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
                                      <CheckCircle2 size={15} aria-hidden="true" />
                                      <span>
                                        {t('s3.vault.prizes.verifySeedMatch', {
                                          defaultValue:
                                            'Verified! SHA-256(revealed_seed) matches commit hash.',
                                        })}
                                      </span>
                                    </span>
                                  ) : (
                                    <span className="text-destructive inline-flex items-center gap-1.5">
                                      <AlertTriangle size={15} aria-hidden="true" />
                                      <span>
                                        {t('s3.vault.prizes.verifySeedMismatch', {
                                          defaultValue: 'Hash mismatch detected.',
                                        })}
                                      </span>
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            {verification?.computedHex && (
                              <div className="text-xs">
                                <span className="font-bold opacity-75 block mb-1">
                                  {t('s3.vault.prizes.computedHashLabel', {
                                    defaultValue: 'Computed SHA-256',
                                  })}
                                </span>
                                <div className="vault-hash-box" dir="ltr">
                                  {verification.computedHex}
                                </div>
                              </div>
                            )}
                          </article>
                        );
                      })
                    )}
                  </div>

                  {/* Recent Winners Feed */}
                  <div className="space-y-3">
                    <h3 className="text-base font-black m-0 flex items-center gap-2">
                      <Crown size={18} className="text-amber-500" aria-hidden="true" />
                      <span>
                        {t('s3.vault.prizes.recentWinnersTitle', {
                          defaultValue: 'Recent Vault Winners',
                        })}
                      </span>
                    </h3>

                    {recentWinners.length === 0 ? (
                      <div className="vault-verifier-card text-center py-6">
                        <p className="text-sm font-semibold m-0 opacity-80">
                          {t('s3.vault.prizes.recentWinnersEmpty', {
                            defaultValue: 'No settled winners yet — be among the first!',
                          })}
                        </p>
                      </div>
                    ) : (
                      <div className="grid gap-2.5">
                        {recentWinners.map((winner) => (
                          <div
                            key={winner.id}
                            className="vault-ticket-card flex items-center justify-between gap-3 flex-wrap"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {winner.avatar_url ? (
                                <img
                                  src={winner.avatar_url}
                                  alt={winner.display_name || ''}
                                  className="vault-avatar-sm"
                                />
                              ) : (
                                <span className="vault-avatar-sm" aria-hidden="true">
                                  {String(winner.display_name || 'U').charAt(0).toUpperCase()}
                                </span>
                              )}
                              <div className="min-w-0">
                                <strong className="block text-sm truncate">
                                  {winner.display_name}
                                </strong>
                                <span className="text-xs opacity-75">
                                  {t('s3.vault.header.roundBadge', {
                                    round: winner.round_number,
                                    defaultValue: `Round #${winner.round_number}`,
                                  })}{' '}
                                  · {formatVaultTierLabel(winner, isAr)}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap" dir="ltr">
                              {Number(winner.gems_awarded || 0) > 0 && (
                                <span className="vault-badge vault-badge--emerald">
                                  <Gem size={12} aria-hidden="true" />+
                                  {Number(winner.gems_awarded).toLocaleString(locale)}{' '}
                                  {t('s3.vault.common.gemsUnit', { defaultValue: 'Gems' })}
                                </span>
                              )}
                              {Number(winner.coins_awarded || 0) > 0 && (
                                <span className="vault-badge vault-badge--gold">
                                  <Coins size={12} aria-hidden="true" />+
                                  {Number(winner.coins_awarded).toLocaleString(locale)}{' '}
                                  {t('s3.vault.common.coinsUnit', { defaultValue: 'Coins' })}
                                </span>
                              )}
                              {Number(winner.vip_days_awarded || 0) > 0 && (
                                <span className="vault-badge vault-badge--violet">
                                  <Crown size={12} aria-hidden="true" />
                                  {t('s3.vault.common.vipBadge', {
                                    tier: Number(winner.vip_tier_awarded || 1),
                                    days: Number(winner.vip_days_awarded),
                                    defaultValue: `VIP ${Number(
                                      winner.vip_tier_awarded || 1
                                    )} · ${Number(winner.vip_days_awarded)}d`,
                                  })}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </TabsContent>
              </Tabs>
            </section>
          </>
        )}

        {/* MODAL 1: Gift Friend & Prepaid External Coupon */}
        <Dialog open={giftModalOpen} onOpenChange={setGiftModalOpen}>
          <DialogContent dir={dir} className="vault-dialog-content sm:max-w-xl">
            <DialogHeader className="text-start ps-6 pe-6 sm:ps-0 sm:pe-8">
              <DialogTitle className="flex items-center gap-2">
                <Gift size={18} className="text-amber-500" aria-hidden="true" />
                <span>
                  {t('s3.vault.gift.modalTitle', {
                    defaultValue: 'Gift a Ticket or Create Prepaid Coupon',
                  })}
                </span>
              </DialogTitle>
              <DialogDescription>
                {t('s3.vault.tracks.coinsAndVipOnly', {
                  defaultValue: 'All gifted tickets award Coins + VIP Days ONLY (zero Gems).',
                })}
              </DialogDescription>
            </DialogHeader>

            <div className="flex gap-2 flex-wrap">
              <Button
                type="button"
                size="sm"
                variant={giftModalTab === 'friend' ? 'default' : 'outline'}
                onClick={() => setGiftModalTab('friend')}
              >
                <Send size={13} className="me-1.5" aria-hidden="true" />
                <span>
                  {t('s3.vault.gift.tabFriend', { defaultValue: 'Friend in FAMO' })}
                </span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant={giftModalTab === 'external' ? 'default' : 'outline'}
                onClick={() => setGiftModalTab('external')}
              >
                <Share2 size={13} className="me-1.5" aria-hidden="true" />
                <span>
                  {t('s3.vault.gift.tabExternal', {
                    defaultValue: 'Prepaid External Coupon',
                  })}
                </span>
              </Button>
            </div>

            {giftModalTab === 'friend' ? (
              <div className="space-y-4">
                <form onSubmit={handleLookupFriend} className="space-y-1.5">
                  <label htmlFor="gift-friend-pid" className="block text-xs font-bold">
                    {t('s3.vault.gift.friendProfileIdLabel', {
                      defaultValue: 'Friend FAMO Profile ID',
                    })}
                  </label>
                  <div className="flex gap-2">
                    <Input
                      id="gift-friend-pid"
                      value={friendPidInput}
                      onChange={(e) => setFriendPidInput(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder={t('s3.vault.gift.friendProfileIdPlaceholder', {
                        defaultValue: 'Friend Profile ID (e.g. 10025)',
                      })}
                      dir="ltr"
                    />
                    <Button
                      type="submit"
                      variant="outline"
                      disabled={lookingUpFriend || !friendPidInput}
                    >
                      {lookingUpFriend
                        ? t('s3.vault.picker.submitting', { defaultValue: 'Checking...' })
                        : t('s3.vault.gift.lookupBtn', { defaultValue: 'Find' })}
                    </Button>
                  </div>
                </form>

                {friendLookupResult && (
                  <div className="p-3 rounded-xl border border-border bg-muted/40 text-xs">
                    {friendLookupResult.found ? (
                      friendLookupResult.is_self ? (
                        <span className="text-destructive font-bold">
                          {t('s3.vault.gift.cannotGiftSelf', {
                            defaultValue: 'You cannot send a gift ticket to your own account.',
                          })}
                        </span>
                      ) : (
                        <div className="flex items-center gap-2.5">
                          {friendLookupResult.avatar_url ? (
                            <img
                              src={friendLookupResult.avatar_url}
                              alt={friendLookupResult.name || ''}
                              className="vault-avatar-sm"
                            />
                          ) : (
                            <span className="vault-avatar-sm" aria-hidden="true">
                              {String(friendLookupResult.name || 'F').charAt(0).toUpperCase()}
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-extrabold">
                              <span>{friendLookupResult.name}</span>
                              {friendLookupResult.verified && (
                                <ShieldCheck
                                  size={14}
                                  className="text-emerald-500"
                                  aria-label={t('s3.vault.gift.verifiedProfile', {
                                    defaultValue: 'Verified FAMO Profile',
                                  })}
                                />
                              )}
                            </div>
                            <span dir="ltr" className="opacity-75">
                              #{friendLookupResult.profile_id}
                            </span>
                          </div>
                        </div>
                      )
                    ) : (
                      <span className="text-destructive font-bold">
                        {t('s3.vault.errors.recipient_not_found', {
                          defaultValue: 'No active FAMO profile found with that ID.',
                        })}
                      </span>
                    )}
                  </div>
                )}

                <form onSubmit={handleSendFriendGift} className="space-y-3">
                  <div className="p-3 rounded-xl border border-border bg-muted/25">
                    <InlineComboPicker
                      idPrefix="friend-gift"
                      pickedMain={friendPickMain}
                      pickedStar={friendPickStar}
                      mainMax={mainMax}
                      starMax={starMax}
                      onToggleMain={(num) =>
                        setFriendPickMain((prev) => toggleMainPick(prev, num))
                      }
                      onSelectStar={(sNum) =>
                        setFriendPickStar((prev) => (prev === sNum ? null : sNum))
                      }
                      onQuickPick={() => {
                        const qp = quickPickCombination(mainMax, starMax);
                        setFriendPickMain(qp.pickedMain);
                        setFriendPickStar(qp.pickedStar);
                      }}
                      t={t}
                    />
                  </div>

                  <div>
                    <label htmlFor="friend-dedication" className="block text-xs font-bold mb-1">
                      {t('s3.vault.gift.dedicationLabel', { defaultValue: 'Dedication Name' })}
                    </label>
                    <Input
                      id="friend-dedication"
                      value={friendDedication}
                      maxLength={80}
                      onChange={(e) => setFriendDedication(e.target.value)}
                      placeholder={friendLookupResult?.name || ''}
                    />
                  </div>

                  <div>
                    <label htmlFor="friend-message" className="block text-xs font-bold mb-1">
                      {t('s3.vault.gift.messageLabel', {
                        defaultValue: 'Personal Message (Optional)',
                      })}
                    </label>
                    <Input
                      id="friend-message"
                      value={friendMessage}
                      maxLength={200}
                      onChange={(e) => setFriendMessage(e.target.value)}
                      placeholder={t('s3.vault.gift.messagePlaceholder', {
                        defaultValue: 'Good luck in this week’s FAMO Vault!',
                      })}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                    <span className="text-xs font-bold" dir="ltr">
                      {t('s3.vault.tracks.priceCoins', {
                        coins: premiumPrice.toLocaleString(locale),
                        defaultValue: `${premiumPrice.toLocaleString(locale)} Coins`,
                      })}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setGiftModalOpen(false)}
                      >
                        {t('s3.vault.common.cancel', { defaultValue: 'Cancel' })}
                      </Button>
                      <Button
                        type="submit"
                        disabled={
                          sendingFriendGift ||
                          !isRoundOpen ||
                          !friendLookupResult?.found ||
                          Boolean(friendLookupResult?.is_self)
                        }
                      >
                        {sendingFriendGift
                          ? t('s3.vault.picker.submitting', { defaultValue: 'Sending...' })
                          : t('s3.vault.gift.sendFriendBtn', {
                              defaultValue: 'Send Gift Ticket',
                            })}
                      </Button>
                    </div>
                  </div>
                </form>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs leading-relaxed">
                  {t('s3.vault.gift.externalExplain', {
                    defaultValue:
                      'Create a prepaid FAMO-VLT coupon for friends outside FAMO. Prepaid coupons award Coins + VIP Days ONLY (safe legal gifting outside FAMO and a great invite flow for new friends).',
                  })}
                </div>

                <form onSubmit={handleCreateExternalCoupon} className="space-y-3">
                  <div>
                    <label htmlFor="ext-dedication" className="block text-xs font-bold mb-1">
                      {t('s3.vault.gift.dedicationLabel', { defaultValue: 'Dedication Name' })}
                    </label>
                    <Input
                      id="ext-dedication"
                      value={extDedication}
                      maxLength={80}
                      onChange={(e) => setExtDedication(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="ext-message" className="block text-xs font-bold mb-1">
                      {t('s3.vault.gift.messageLabel', {
                        defaultValue: 'Personal Message (Optional)',
                      })}
                    </label>
                    <Input
                      id="ext-message"
                      value={extMessage}
                      maxLength={200}
                      onChange={(e) => setExtMessage(e.target.value)}
                      placeholder={t('s3.vault.gift.messagePlaceholder', {
                        defaultValue: 'Good luck in this week’s FAMO Vault!',
                      })}
                    />
                  </div>

                  {!user ? (
                    <Button
                      type="button"
                      className="w-full"
                      onClick={() => redirectToAuthWithRoute()}
                    >
                      {t('s3.vault.picker.signInToPlay', { defaultValue: 'Sign in to create' })}
                    </Button>
                  ) : (
                    <Button
                      type="submit"
                      className="w-full bg-amber-400 text-slate-950 hover:bg-amber-300 font-black"
                      disabled={creatingCoupon || !isRoundOpen}
                    >
                      <Gift size={15} className="me-1.5" aria-hidden="true" />
                      <span>
                        {creatingCoupon
                          ? t('s3.vault.picker.submitting', { defaultValue: 'Creating...' })
                          : `${t('s3.vault.gift.createCouponBtn', {
                              defaultValue: 'Create Prepaid Coupon',
                            })} (${premiumPrice.toLocaleString(locale)} ${t(
                              's3.vault.common.coinsUnit',
                              { defaultValue: 'Coins' }
                            )})`}
                      </span>
                    </Button>
                  )}
                </form>

                {createdCoupon?.code && (
                  <div className="p-3.5 rounded-2xl border border-amber-500/45 bg-amber-500/10 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-amber-700 dark:text-amber-300">
                        {t('s3.vault.gift.couponCreatedTitle', {
                          defaultValue: 'Prepaid External Coupon Created!',
                        })}
                      </span>
                      <strong dir="ltr" className="font-mono text-sm">
                        {createdCoupon.code}
                      </strong>
                    </div>

                    <div className="flex gap-2 flex-wrap">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleCopy(createdCoupon.code, 'ext-code')}
                      >
                        {copiedId === 'ext-code' ? (
                          <Check size={13} className="me-1" aria-hidden="true" />
                        ) : (
                          <Copy size={13} className="me-1" aria-hidden="true" />
                        )}
                        <span>{t('s3.vault.gift.copyCode', { defaultValue: 'Copy Code' })}</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void handleCopy(buildVaultShareUrl(createdCoupon.code), 'ext-link')
                        }
                      >
                        {copiedId === 'ext-link' ? (
                          <Check size={13} className="me-1" aria-hidden="true" />
                        ) : (
                          <Copy size={13} className="me-1" aria-hidden="true" />
                        )}
                        <span>
                          {t('s3.vault.gift.copyLink', { defaultValue: 'Copy Share Link' })}
                        </span>
                      </Button>

                      <Button asChild size="sm" variant="secondary" className="flex-1">
                        <a
                          href={buildVaultWhatsAppUrl({
                            code: createdCoupon.code,
                            dedication: createdCoupon.dedication_to,
                            topCoins: grandTier?.premium_coins,
                            topVipDays: grandTier?.premium_vip_days,
                            isAr,
                            locale,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Share2 size={13} className="me-1.5" aria-hidden="true" />
                          <span>
                            {t('s3.vault.gift.shareWhatsapp', {
                              defaultValue: 'Share on WhatsApp',
                            })}
                          </span>
                        </a>
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* MODAL 2: Prizes, Odds & Safe Hybrid Rules */}
        <Dialog open={rulesModalOpen} onOpenChange={setRulesModalOpen}>
          <DialogContent dir={dir} className="vault-dialog-content sm:max-w-3xl">
            <DialogHeader className="text-start ps-6 pe-6 sm:ps-0 sm:pe-8">
              <DialogTitle className="flex items-center gap-2">
                <Award size={18} className="text-emerald-500" aria-hidden="true" />
                <span>
                  {t('s3.vault.tabs.prizesOdds', {
                    defaultValue: 'Prizes, Odds & Safe Hybrid Rules',
                  })}
                </span>
              </DialogTitle>
              <DialogDescription>
                {t('s3.vault.prizes.legalRulesTitle', {
                  defaultValue: 'Safe Hybrid Dual-Track Breakdown',
                })}
              </DialogDescription>
            </DialogHeader>

            <PrizesAndRulesPanel
              tiers={tiers}
              mainMax={mainMax}
              starMax={starMax}
              usdPerGem={usdPerGem}
              config={config}
              isAr={isAr}
              locale={locale}
              t={t}
              onNavigateClose={() => setRulesModalOpen(false)}
            />
          </DialogContent>
        </Dialog>

        {/* MODAL 3: Free Interactive Demo Draw */}
        <Dialog open={demoModalOpen} onOpenChange={setDemoModalOpen}>
          <DialogContent dir={dir} className="vault-dialog-content sm:max-w-lg">
            <DialogHeader className="text-start ps-6 pe-6 sm:ps-0 sm:pe-8">
              <DialogTitle className="flex items-center gap-2">
                <Sparkles size={18} className="text-amber-500" aria-hidden="true" />
                <span>
                  {t('s3.vault.demo.title', {
                    defaultValue: 'Free Interactive 5+1 Demo Draw',
                  })}
                </span>
              </DialogTitle>
              <DialogDescription>
                {t('s3.vault.demo.subtitle', {
                  defaultValue:
                    'Instant simulated draw for preview — 0 Coins spent and no database entries written.',
                })}
              </DialogDescription>
            </DialogHeader>

            {demoResult && (
              <div className="space-y-4">
                <div className="vault-verifier-card">
                  <span className="text-xs font-extrabold opacity-75">
                    {t('s3.vault.demo.yourPickLabel', { defaultValue: 'Your 5+1 Numbers' })}
                  </span>
                  <div className="vault-ticket-balls" dir="ltr">
                    {demoPickMain.map((num) => {
                      const isMatch = demoResult.evaluation?.matchedMain?.includes(num);
                      return (
                        <span
                          key={`demo-pick-${num}`}
                          className={`vault-mini-ball ${
                            isMatch ? 'vault-mini-ball--matched' : ''
                          }`}
                        >
                          {num}
                        </span>
                      );
                    })}
                    <span className="vault-slot-plus">+</span>
                    <span
                      className={`vault-mini-ball ${
                        demoResult.evaluation?.matchedStar
                          ? 'vault-mini-ball--star-matched'
                          : 'vault-mini-ball--star'
                      }`}
                    >
                      {demoPickStar}
                    </span>
                  </div>
                </div>

                <div className="vault-verifier-card">
                  <span className="text-xs font-extrabold opacity-75">
                    {t('s3.vault.demo.winningDrawLabel', {
                      defaultValue: 'Simulated Draw Result',
                    })}
                  </span>
                  <div className="vault-ticket-balls" dir="ltr">
                    {demoResult.winningMain.map((num) => (
                      <span
                        key={`demo-win-${num}`}
                        className="vault-mini-ball vault-mini-ball--matched"
                      >
                        {num}
                      </span>
                    ))}
                    <span className="vault-slot-plus">+</span>
                    <span className="vault-mini-ball vault-mini-ball--star-matched">
                      {demoResult.winningStar}
                    </span>
                  </div>
                </div>

                {demoResult.evaluation?.tier ? (
                  <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-1.5">
                    <div className="text-sm font-black flex items-center gap-2 text-amber-700 dark:text-amber-300">
                      <Crown size={16} aria-hidden="true" />
                      <span>
                        {t('s3.vault.demo.matchedTierLabel', {
                          tier: formatVaultTierLabel(demoResult.evaluation.tier, isAr),
                          defaultValue: `Matched ${formatVaultTierLabel(
                            demoResult.evaluation.tier,
                            isAr
                          )}!`,
                        })}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap text-xs font-bold" dir="ltr">
                      <span className="vault-badge vault-badge--emerald">
                        <Gem size={12} aria-hidden="true" />
                        {Number(demoResult.evaluation.tier.loyalty_gems || 0).toLocaleString(
                          locale
                        )}{' '}
                        {t('s3.vault.common.gemsUnit', { defaultValue: 'Gems' })}
                      </span>
                      <span className="vault-badge vault-badge--gold">
                        <Coins size={12} aria-hidden="true" />
                        {Number(demoResult.evaluation.tier.premium_coins || 0).toLocaleString(
                          locale
                        )}{' '}
                        {t('s3.vault.common.coinsUnit', { defaultValue: 'Coins' })}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl border border-border bg-muted/40 text-xs font-semibold">
                    {t('s3.vault.demo.noMatchLabel', {
                      matches: `${demoResult.evaluation?.matchedMainCount || 0}+${
                        demoResult.evaluation?.matchedStar ? 1 : 0
                      }`,
                      defaultValue: `Matched ${demoResult.evaluation?.matchedMainCount || 0}+${
                        demoResult.evaluation?.matchedStar ? 1 : 0
                      } — no prize tier this time. Try another draw!`,
                    })}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setDemoModalOpen(false)}>
                    {t('s3.vault.demo.close', { defaultValue: 'Close' })}
                  </Button>
                  <Button type="button" onClick={handleRunDemoAgain}>
                    <RefreshCw size={14} className="me-1.5" aria-hidden="true" />
                    <span>{t('s3.vault.demo.runAgain', { defaultValue: 'Run Again' })}</span>
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* MODAL 4: Complete User Guide (How It Works) */}
        <Dialog open={guideModalOpen} onOpenChange={setGuideModalOpen}>
          <DialogContent
            dir={dir}
            className="vault-dialog-content sm:max-w-2xl"
            data-testid="vault-guide-modal"
          >
            <DialogHeader className="text-start ps-6 pe-6 sm:ps-0 sm:pe-8">
              <DialogTitle className="flex items-center gap-2">
                <HelpCircle size={18} className="text-amber-500" aria-hidden="true" />
                <span>
                  {t('s3.vault.guide.modalTitle', {
                    defaultValue: 'How FAMO Weekly Vault Works',
                  })}
                </span>
              </DialogTitle>
              <DialogDescription>
                {t('s3.vault.guide.modalSubtitle', {
                  defaultValue:
                    'Everything you need to play, send prepaid gift coupons, and verify every weekly draw in 1 minute.',
                })}
              </DialogDescription>
            </DialogHeader>

            <div className="vault-guide-list">
              <article className="vault-guide-item">
                <span className="vault-guide-icon bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                  <Sparkles size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-sm font-black m-0">
                    {t('s3.vault.guide.stepPlayTitle', {
                      defaultValue: '1. Pick Your 5 + 1 Numbers (or Quick Pick)',
                    })}
                  </h3>
                  <p className="text-xs leading-relaxed m-0 opacity-90">
                    {t('s3.vault.guide.stepPlayBody', {
                      mainMax,
                      starMax,
                      defaultValue: `Choose 5 numbers from 1–${mainMax} and 1 Golden Star from 1–${starMax}, or tap Quick Pick. You can also test the free interactive Demo Draw anytime with zero cost.`,
                    })}
                  </p>
                </div>
              </article>

              <article className="vault-guide-item">
                <span className="vault-guide-icon bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                  <Gem size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-sm font-black m-0">
                    {t('s3.vault.guide.stepTracksTitle', {
                      defaultValue: '2. Understanding the Two Reward Tracks',
                    })}
                  </h3>
                  <p className="text-xs leading-relaxed m-0 opacity-90">
                    {t('s3.vault.guide.stepTracksBody', {
                      defaultValue:
                        'Weekly Gems Reserve is the total withdrawable Gems budget for Free Loyalty entries (0 Coins, 18+, eligible active accounts). Grand Vault (5+1) shows the top prize for Premium & Prepaid Gift tickets — paying in-app Coins + VIP Days only for global legal compliance.',
                    })}
                  </p>
                </div>
              </article>

              <article className="vault-guide-item">
                <span className="vault-guide-icon bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30">
                  <Gift size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-sm font-black m-0">
                    {t('s3.vault.guide.stepGiftsTitle', {
                      defaultValue: '3. Gifting Friends Inside or Outside FAMO',
                    })}
                  </h3>
                  <p className="text-xs leading-relaxed m-0 opacity-90">
                    {t('s3.vault.guide.stepGiftsBody', {
                      defaultValue:
                        'Send a ticket directly by FAMO ID, or generate a Prepaid External Coupon to share via WhatsApp or link with friends outside FAMO. Invited friends redeem their Coins + VIP ticket and can also enter the Free Loyalty Gems track once eligible.',
                    })}
                  </p>
                </div>
              </article>

              <article className="vault-guide-item">
                <span className="vault-guide-icon bg-violet-500/15 text-violet-600 dark:text-violet-300 border border-violet-500/30">
                  <Ticket size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-sm font-black m-0">
                    {t('s3.vault.guide.stepCouponsTrackTitle', {
                      defaultValue: '4. Your Purchased Coupons Are Always Saved',
                    })}
                  </h3>
                  <p className="text-xs leading-relaxed m-0 opacity-90">
                    {t('s3.vault.guide.stepCouponsTrackBody', {
                      defaultValue:
                        'If your phone shuts down before sharing, open the My Prepaid Coupons tab below. You will find every code ready to copy or share on WhatsApp, with live status (Unclaimed / Claimed), redeemer name & ID, plus an automatic notification once claimed.',
                    })}
                  </p>
                </div>
              </article>

              <article className="vault-guide-item">
                <span className="vault-guide-icon bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                  <ShieldCheck size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-sm font-black m-0">
                    {t('s3.vault.guide.stepCommitTitle', {
                      defaultValue: '5. What Is the SHA-256 Commit Hash?',
                    })}
                  </h3>
                  <p className="text-xs leading-relaxed m-0 opacity-90">
                    {t('s3.vault.guide.stepCommitBody', {
                      defaultValue:
                        'Think of it as a locked cryptographic wax seal published when the round opens. Because the winning seed is hashed in advance, nobody — not even admins — can alter the draw numbers. Once drawn, the secret seed is revealed under Past Draws so you can verify it matches.',
                    })}
                  </p>
                </div>
              </article>

              <article className="vault-guide-item">
                <span className="vault-guide-icon bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                  <Clock size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-sm font-black m-0">
                    {t('s3.vault.guide.stepPayoutsTitle', {
                      defaultValue: '6. Weekly Settlement & Instant Rewards',
                    })}
                  </h3>
                  <p className="text-xs leading-relaxed m-0 opacity-90">
                    {t('s3.vault.guide.stepPayoutsBody', {
                      defaultValue:
                        'When the countdown reaches zero, prizes (Coins, VIP Days, or Loyalty Gems) credit automatically to winners with an official system alert, and matched numbers light up in My Tickets.',
                    })}
                  </p>
                </div>
              </article>
            </div>

            <div className="flex items-center justify-end gap-2 flex-wrap pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setGuideModalOpen(false);
                  setRulesModalOpen(true);
                }}
              >
                <Award size={14} className="me-1.5 text-emerald-500" aria-hidden="true" />
                <span>
                  {t('s3.vault.header.openRulesModal', { defaultValue: 'Prizes & Rules' })}
                </span>
              </Button>
              <Button type="button" size="sm" onClick={() => setGuideModalOpen(false)}>
                {t('s3.vault.guide.gotItBtn', { defaultValue: 'Got it' })}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </main>
    </>
  );
}
