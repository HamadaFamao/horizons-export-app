import React, { useCallback, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRightLeft,
  Award,
  Backpack,
  Banknote,
  Bookmark,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  Crown,
  Gem,
  Gift,
  Globe2,
  History,
  Landmark,
  Loader2,
  Send,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { useCoins } from '@/contexts/CoinsContext';
import { useToast } from '@/components/ui/use-toast';
import CoinPacksSection from '@/components/CoinPacksSection';
import RechargeEscrowAgentsPanel from '@/components/recharge/RechargeEscrowAgentsPanel';
import CreatorMonetizationPanel from '@/components/monetization/CreatorMonetizationPanel';
import RecipientGiftPicker from '@/components/economy/RecipientGiftPicker';
import WithdrawalModal from '@/components/agency/WithdrawalModal';
import MemberGemsLedgerDialog, { GemsLedgerMovementsList } from '@/components/family/MemberGemsLedgerDialog';
import { getMyGemsWalletLedger, syncMyLeaderCommissionToWallet } from '@/lib/familyHubService';
import { useWithdrawalCycleStatus, WithdrawalWindowNotice } from '@/hooks/useWithdrawalCycleStatus';
import {
  convertGemsToCoins,
  fetchEconomyConfig,
  fetchMyVipVouchers,
  giftWalletCoins,
  preloadPayPalSdk,
} from '@/lib/economyService';
import {
  fetchMyWithdrawalRequests,
  fetchPayoutMethodsConfig,
  fetchSavedPayoutMethods,
} from '@/lib/payoutMethodsService';
import { getVipInfo, getVipStyle } from '@/utils/vip';

function getPayoutMethodIcon(code) {
  switch (code) {
    case 'paypal':
      return CreditCard;
    case 'bank_transfer':
      return Landmark;
    case 'local_wallet':
      return Smartphone;
    case 'crypto':
      return Coins;
    default:
      return Globe2;
  }
}

export default function WalletPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = locale.toLowerCase().startsWith('ar');
  const { user, profile, refreshUserProfile } = useAuth();
  const { balance, gems, transactions, loading: walletLoading, fetchWalletData } = useCoins();
  const { toast } = useToast();

  const rawInitialTab = searchParams.get('tab') || 'coins';
  const normalizedInitialTab = rawInitialTab === 'withdraw' ? 'convert' : rawInitialTab;
  const [activeTab, setActiveTab] = useState(
    ['coins', 'agents', 'convert', 'activity'].includes(normalizedInitialTab) ? normalizedInitialTab : 'coins'
  );

  const [econConfig, setEconConfig] = useState({
    gems_to_coins_per_1000: 600,
    min_gems_conversion: 1000,
    coin_gift_fee_percent: 5,
  });

  const [isGiftMode, setIsGiftMode] = useState(false);
  const [recipient, setRecipient] = useState(null);
  const [giftMessage, setGiftMessage] = useState('');

  const [sendCoinsAmount, setSendCoinsAmount] = useState('1000');
  const [confirmCoinTransfer, setConfirmCoinTransfer] = useState(false);
  const [sendingCoins, setSendingCoins] = useState(false);

  const [gemsInput, setGemsInput] = useState('1000');
  const [converting, setConverting] = useState(false);

  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false);
  const [gemsLedgerModalOpen, setGemsLedgerModalOpen] = useState(false);
  const [ledgerCycleMonth, setLedgerCycleMonth] = useState('');
  const [gemLedgerLoading, setGemLedgerLoading] = useState(false);
  const [gemLedger, setGemLedger] = useState(null);

  const availableCycles = React.useMemo(() => {
    const out = [];
    const now = new Date();
    for (let i = 0; i < 6; i += 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`);
    }
    return out;
  }, []);

  const loadGemLedger = useCallback(
    async ({ syncFirst = false } = {}) => {
      if (!user?.id) return;
      setGemLedgerLoading(true);
      try {
        if (syncFirst) {
          await syncMyLeaderCommissionToWallet().catch(() => null);
        }
        const res = await getMyGemsWalletLedger({
          cycleMonth: ledgerCycleMonth || null,
          limit: 80,
        });
        setGemLedger(res);
      } catch {
        setGemLedger(null);
      } finally {
        setGemLedgerLoading(false);
      }
    },
    [user?.id, ledgerCycleMonth]
  );

  useEffect(() => {
    if (!user?.id) return;
    if (activeTab === 'convert' || activeTab === 'activity') {
      loadGemLedger({ syncFirst: true });
    }
  }, [user?.id, activeTab, loadGemLedger]);
  const { cycleStatus, refresh: refreshCycleStatus } = useWithdrawalCycleStatus();
  const [payoutMethods, setPayoutMethods] = useState([]);
  const [savedPayoutMethods, setSavedPayoutMethods] = useState([]);
  const [myWithdrawals, setMyWithdrawals] = useState([]);
  const [availableVipVouchers, setAvailableVipVouchers] = useState(0);
  const [loadingPayoutMethods, setLoadingPayoutMethods] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      const cfg = await fetchEconomyConfig();
      if (cfg) setEconConfig(cfg);
    } catch {
      /* ignore fallback */
    }
  }, []);

  const loadPayoutMeta = useCallback(async () => {
    setLoadingPayoutMethods(true);
    try {
      const [cfg, saved, reqs, vouchers] = await Promise.all([
        fetchPayoutMethodsConfig(false),
        fetchSavedPayoutMethods().catch(() => []),
        fetchMyWithdrawalRequests(12).catch(() => []),
        fetchMyVipVouchers().catch(() => []),
      ]);
      setPayoutMethods(Array.isArray(cfg) ? cfg : []);
      setSavedPayoutMethods(Array.isArray(saved) ? saved : []);
      setMyWithdrawals(Array.isArray(reqs) ? reqs : []);
      setAvailableVipVouchers(
        (Array.isArray(vouchers) ? vouchers : []).filter((v) => v.status === 'available').length
      );
    } catch {
      setPayoutMethods([]);
    } finally {
      setLoadingPayoutMethods(false);
    }
  }, []);

  useEffect(() => {
    fetchWalletData({ includeActivity: true });
    loadConfig();
    loadPayoutMeta();
    preloadPayPalSdk();
  }, [fetchWalletData, loadConfig, loadPayoutMeta]);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const mappedTab = tabParam === 'withdraw' ? 'convert' : tabParam;
    if (mappedTab && ['coins', 'agents', 'convert', 'activity'].includes(mappedTab)) {
      setActiveTab(mappedTab);
    }
  }, [searchParams]);

  const handleTabChange = (nextTab) => {
    setActiveTab(nextTab);
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  const vipInfo = getVipInfo(profile);
  const vipStyle = getVipStyle(vipInfo.tier);

  const per1000 = Math.min(750, Math.max(100, Number(econConfig.gems_to_coins_per_1000 || 600)));
  const minGems = Math.max(100, Number(econConfig.min_gems_conversion || 1000));
  const parsedGems = parseInt(gemsInput || '0', 10);
  const previewConvertedCoins =
    Number.isFinite(parsedGems) && parsedGems >= minGems && parsedGems % 10 === 0
      ? Math.floor((parsedGems * per1000) / 1000)
      : 0;

  const feePct = Number(econConfig.coin_gift_fee_percent ?? 5);
  const parsedTransferCoins = parseInt(sendCoinsAmount || '0', 10);
  const transferFeeCoins =
    Number.isFinite(parsedTransferCoins) && parsedTransferCoins >= 500
      ? Math.ceil((parsedTransferCoins * feePct) / 100)
      : 0;
  const totalTransferDebit =
    Number.isFinite(parsedTransferCoins) && parsedTransferCoins >= 500
      ? parsedTransferCoins + transferFeeCoins
      : 0;

  const handleConvertGems = async () => {
    if (!Number.isFinite(parsedGems) || parsedGems < minGems || parsedGems % 10 !== 0) {
      toast({
        title: t('phase7.wallet.convert_invalid_title'),
        description: t('phase7.wallet.convert_invalid_desc', { min: minGems }),
        variant: 'destructive',
      });
      return;
    }

    setConverting(true);
    try {
      const res = await convertGemsToCoins(parsedGems);
      await Promise.all([
        fetchWalletData(),
        loadGemLedger(),
        user?.id ? refreshUserProfile(user.id) : Promise.resolve(),
      ]);
      toast({
        title: t('phase7.wallet.convert_success_title'),
        description: t('phase7.wallet.convert_success_desc', {
          gems: Number(res.gems_spent).toLocaleString(locale),
          coins: Number(res.coins_added).toLocaleString(locale),
        }),
      });
    } catch (err) {
      toast({
        title: t('phase7.wallet.convert_failed_title'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setConverting(false);
    }
  };

  const handleGiftWalletCoins = async () => {
    if (!recipient?.profile_id || !confirmCoinTransfer) {
      toast({ title: t('phase7.gift.select_friend_first'), variant: 'destructive' });
      return;
    }
    if (!Number.isFinite(parsedTransferCoins) || parsedTransferCoins < 500) {
      toast({ title: t('phase7.wallet.transfer_min_error'), variant: 'destructive' });
      return;
    }

    setSendingCoins(true);
    try {
      await giftWalletCoins({
        recipientProfileId: recipient.profile_id,
        coins: parsedTransferCoins,
        message: giftMessage,
      });
      await fetchWalletData();
      toast({
        title: t('phase7.wallet.transfer_success_title'),
        description: t('phase7.wallet.transfer_success_desc', {
          coins: parsedTransferCoins.toLocaleString(locale),
          name: recipient.name,
        }),
      });
      setGiftMessage('');
      setConfirmCoinTransfer(false);
    } catch (err) {
      toast({
        title: t('phase7.wallet.transfer_failed_title'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSendingCoins(false);
    }
  };

  const TABS = [
    { id: 'coins', label: t('phase7.wallet.tabs.coins'), Icon: ShoppingCart },
    { id: 'agents', label: t('phase7.wallet.tabs.agents'), Icon: Globe2 },
    { id: 'convert', label: isAr ? 'تحويل وسحب الجواهر' : 'Convert & Withdraw Gems', Icon: ArrowRightLeft },
    { id: 'activity', label: t('phase7.wallet.tabs.activity'), Icon: History },
  ];

  return (
    <>
      <Helmet>
        <title>{t('s4.economy.wallet.metaTitle')}</title>
        <meta name="description" content={t('s4.economy.wallet.metaDesc')} />
      </Helmet>

      <div dir={i18n.dir()} className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20">
        {/* Luxury Obsidian Vault Header */}
        <header className="relative overflow-hidden bg-gradient-to-br from-[#070b14] via-[#111936] to-[#1e1238] text-white border-b border-white/10">
          <div className="pointer-events-none absolute -top-24 -end-20 w-72 h-72 rounded-full bg-amber-500/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -start-20 w-72 h-72 rounded-full bg-cyan-500/10 blur-3xl" />
          <div className="relative container mx-auto px-4 py-4 max-w-6xl space-y-6">
            <div className="flex items-center justify-between gap-3">
              <Button
                variant="ghost"
                onClick={() => navigate(-1)}
                className="text-white hover:bg-white/10 hover:text-white"
              >
                <ArrowLeft className="w-5 h-5 me-2 rtl:rotate-180" /> {t('s4.economy.wallet.back')}
              </Button>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <h1 className="text-lg sm:text-2xl font-black tracking-tight">
                  {t('s4.economy.wallet.title')}
                </h1>
              </div>
              <Button
                size="sm"
                onClick={() => navigate('/plans')}
                className="bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-slate-950 font-black rounded-xl"
              >
                <Crown className="w-4 h-4 me-1.5" />
                {t('phase7.wallet.vip_plans_btn')}
              </Button>
            </div>

            {/* 3-Card Vault Balances Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pb-2">
              <div className="rounded-3xl border border-amber-400/25 bg-white/[0.06] backdrop-blur-md p-5">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-amber-300">
                  <span>{t('phase7.wallet.coins_balance')}</span>
                  <Coins className="w-5 h-5 text-amber-400" />
                </div>
                <div className="mt-2 text-3xl sm:text-4xl font-black text-white" dir="ltr">
                  {walletLoading ? '...' : balance.toLocaleString(locale)}
                </div>
                <p className="text-xs text-slate-300 mt-1.5">{t('phase7.wallet.coins_usage_hint')}</p>
              </div>

              <div className="rounded-3xl border border-cyan-400/25 bg-white/[0.06] backdrop-blur-md p-5 flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-cyan-300">
                    <span>{t('phase7.wallet.gems_balance')}</span>
                    <Gem className="w-5 h-5 text-cyan-400" />
                  </div>
                  <div className="mt-2 text-3xl sm:text-4xl font-black text-white" dir="ltr">
                    {walletLoading ? '...' : gems.toLocaleString(locale)}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleTabChange('convert')}
                    className="text-xs font-bold text-cyan-300 hover:text-cyan-200 hover:underline"
                  >
                    {t('phase7.wallet.convert_rate_short', { coins: per1000 })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWithdrawModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30 transition"
                  >
                    <Banknote className="w-3.5 h-3.5" />
                    {isAr ? 'سحب الأرباح' : 'Withdraw'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGemsLedgerModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-full bg-cyan-500/20 border border-cyan-400/40 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/30 transition"
                  >
                    <History className="w-3.5 h-3.5" />
                    {isAr ? 'سجل الجواهر والمصدر' : 'Gems Ledger'}
                  </button>
                </div>
              </div>

              <div className="rounded-3xl border border-fuchsia-400/25 bg-white/[0.06] backdrop-blur-md p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-fuchsia-300">
                  <span>{t('phase7.wallet.vip_status')}</span>
                  <Crown className="w-5 h-5 text-fuchsia-300" />
                </div>
                {vipInfo.isVip ? (
                  <div className="mt-2 space-y-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black ${
                        vipStyle.badgeClassName || 'bg-amber-400 text-slate-950'
                      }`}
                    >
                      <Crown className="w-3.5 h-3.5" />
                      {vipInfo.label}
                    </span>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-slate-300">{vipInfo.expiresLabel}</p>
                      {availableVipVouchers > 0 && (
                        <button
                          type="button"
                          onClick={() => navigate('/inventory')}
                          className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-400/40 px-2.5 py-0.5 text-[11px] font-black text-amber-200 hover:bg-amber-400/30 transition"
                        >
                          <Backpack className="w-3 h-3" />
                          {isAr ? `حقيبة VIP (${availableVipVouchers})` : `VIP Bag (${availableVipVouchers})`}
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-slate-300">
                      {t('phase7.wallet.standard_tier')}
                    </span>
                    <div className="flex items-center gap-2">
                      {availableVipVouchers > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate('/inventory')}
                          className="border-amber-400/50 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25 font-bold rounded-xl"
                        >
                          <Backpack className="w-3.5 h-3.5 me-1" />
                          {isAr ? `تفعيل (${availableVipVouchers})` : `Activate (${availableVipVouchers})`}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        onClick={() => navigate('/plans')}
                        className="bg-white text-slate-950 hover:bg-slate-100 font-bold rounded-xl"
                      >
                        {t('phase7.wallet.upgrade_vip')}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <div className="container mx-auto px-4 py-7 max-w-6xl space-y-6">
          {/* Pill Sub-Navigation */}
          <div className="flex flex-wrap gap-2 bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm w-fit">
            {TABS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => handleTabChange(id)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all ${
                  activeTab === id
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-md'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
          </div>

          {/* TAB 1: BUY & GIFT COIN PACKS + WALLET COIN TRANSFER */}
          {activeTab === 'coins' && (
            <div className="space-y-8">
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-8 shadow-sm space-y-6">
                <RecipientGiftPicker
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

                <CoinPacksSection
                  hideGiftPicker
                  isGiftMode={isGiftMode}
                  onToggleGiftMode={setIsGiftMode}
                  recipient={recipient}
                  onSelectRecipient={setRecipient}
                  giftMessage={giftMessage}
                  onGiftMessageChange={setGiftMessage}
                  onOpenAgentsTab={() => handleTabChange('agents')}
                />
              </div>

              {/* Transfer Coins from Wallet Balance to Friend */}
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/60 p-5 sm:p-7 shadow-sm space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                    <Gift className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-900 dark:text-slate-100">
                      {t('phase7.wallet.transfer_title')}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {t('phase7.wallet.transfer_subtitle', { fee: feePct })}
                    </p>
                  </div>
                </div>

                {!isGiftMode && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsGiftMode(true)}
                  >
                    {t('phase7.wallet.pick_friend_btn')}
                  </Button>
                )}

                {isGiftMode && (
                  <div className="space-y-3 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">
                          {t('phase7.wallet.transfer_amount_label')}
                        </label>
                        <Input
                          type="number"
                          min={500}
                          step={100}
                          value={sendCoinsAmount}
                          onChange={(e) => {
                            setSendCoinsAmount(e.target.value);
                            setConfirmCoinTransfer(false);
                          }}
                        />
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
                        <div>
                          {t('phase7.wallet.transfer_fee_line', {
                            feeCoins: transferFeeCoins.toLocaleString(locale),
                            pct: feePct,
                          })}
                        </div>
                        <div className="font-black text-slate-900 dark:text-slate-100 mt-0.5">
                          {t('phase7.wallet.transfer_total_line', {
                            total: totalTransferDebit.toLocaleString(locale),
                          })}
                        </div>
                      </div>
                    </div>

                    <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={confirmCoinTransfer}
                        onChange={(e) => setConfirmCoinTransfer(e.target.checked)}
                        className="h-4 w-4 accent-rose-600"
                      />
                      <span>
                        {t('phase7.checkout.confirm_wallet_checkbox', {
                          amount: totalTransferDebit.toLocaleString(locale),
                        })}
                      </span>
                    </label>

                    <Button
                      type="button"
                      disabled={
                        sendingCoins ||
                        !confirmCoinTransfer ||
                        !recipient ||
                        totalTransferDebit > balance ||
                        parsedTransferCoins < 500
                      }
                      onClick={handleGiftWalletCoins}
                      className="btn-gradient text-white font-bold h-11 px-6 rounded-xl"
                    >
                      {sendingCoins ? (
                        <Loader2 className="w-4 h-4 animate-spin me-2" />
                      ) : (
                        <Send className="w-4 h-4 me-2" />
                      )}
                      {t('phase7.wallet.transfer_send_btn')}
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: AUTHORIZED COUNTRY RECHARGE AGENTS (20-MIN ESCROW TRUST SHIELD) */}
          {activeTab === 'agents' && (
            <RechargeEscrowAgentsPanel onBalanceChanged={fetchWalletData} />
          )}

          {/* TAB 3: GEMS TO COINS CONVERTER & CASH WITHDRAWAL METHODS */}
          {activeTab === 'convert' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              {/* Card A: Gems to Coins Converter */}
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800/60 p-6 sm:p-7 shadow-sm space-y-5">
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <Sparkles className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-xl font-black text-slate-900 dark:text-slate-100">
                      {t('phase7.wallet.convert_title')}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                      {t('phase7.wallet.convert_desc', {
                        min: minGems.toLocaleString(locale),
                        coins: per1000.toLocaleString(locale),
                      })}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-4 flex items-center justify-between text-sm">
                  <span className="text-slate-600 dark:text-slate-300">{t('feed_moments.profile_owner.available_gems')}</span>
                  <span className="font-black text-indigo-700 dark:text-indigo-300 text-lg" dir="ltr">
                    {gems.toLocaleString(locale)} <Gem className="inline w-4 h-4" />
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[1000, 5000, 10000, Math.floor(gems / 10) * 10]
                    .filter((val, idx, arr) => val >= minGems && arr.indexOf(val) === idx)
                    .map((preset) => (
                      <Button
                        key={preset}
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setGemsInput(String(preset))}
                      >
                        {preset === Math.floor(gems / 10) * 10 && preset > 10000
                          ? t('phase7.wallet.max_amount')
                          : preset.toLocaleString(locale)}
                      </Button>
                    ))}
                </div>

                <div className="space-y-2">
                  <Input
                    type="number"
                    min={minGems}
                    step={10}
                    value={gemsInput}
                    onChange={(e) => setGemsInput(e.target.value)}
                    className="text-lg font-bold h-12"
                  />
                  <div className="flex items-center justify-between text-sm bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-2xl px-4 py-3.5">
                    <span className="font-bold text-amber-900 dark:text-amber-200">
                      {t('feed_moments.profile_owner.will_receive')}
                    </span>
                    <span className="text-xl font-black text-amber-600 dark:text-amber-400 flex items-center gap-1.5" dir="ltr">
                      +{previewConvertedCoins.toLocaleString(locale)} <Coins className="w-5 h-5" />
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  disabled={converting || previewConvertedCoins <= 0 || parsedGems > gems}
                  onClick={handleConvertGems}
                  className="w-full h-12 rounded-2xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white font-bold text-base"
                >
                  {converting ? (
                    <Loader2 className="w-5 h-5 animate-spin me-2" />
                  ) : (
                    <ArrowRightLeft className="w-5 h-5 me-2" />
                  )}
                  {t('feed_moments.profile_owner.convert_now')}
                </Button>
              </div>

              {/* Card B: Withdraw Gems Earnings (Dynamic Global & Local Payout Methods) */}
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/60 p-6 sm:p-7 shadow-sm space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Banknote className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="text-xl font-black text-slate-900 dark:text-slate-100">
                        {isAr ? 'سحب أرباح الجواهر نقداً' : 'Withdraw Gems Earnings'}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                        {isAr
                          ? 'اسحب جواهرك مباشرة عبر وكيل الشحن أو وسائل السحب العالمية والمحلية المعتمدة، كبديل نقدي عن التحويل لعملات.'
                          : 'Withdraw your Gems directly via Recharge Agent or approved global & local payout methods.'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-4 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div>
                    <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 block">
                      {isAr ? 'الحد الأدنى للسحب النقدي' : 'Minimum Cash Payout'}
                    </span>
                    <span className="font-black text-emerald-900 dark:text-emerald-100 text-base">
                      {isAr
                        ? 'حسب وسيلة السحب (فئات ثابتة بدءاً من 10,000 جوهرة)'
                        : 'By payout method (fixed tiers from 10,000 Gems)'}
                    </span>
                  </div>
                  {savedPayoutMethods.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-700 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      <Bookmark className="w-3.5 h-3.5" />
                      {isAr
                        ? `${savedPayoutMethods.length} وسيلة محفوظة`
                        : `${savedPayoutMethods.length} saved`}
                    </span>
                  )}
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    <span>{isAr ? 'وسائل السحب المتاحة الآن' : 'Available Payout Methods'}</span>
                    <span>{payoutMethods.length}</span>
                  </div>

                  {loadingPayoutMethods ? (
                    <div className="flex items-center justify-center py-8 text-slate-500">
                      <Loader2 className="w-5 h-5 animate-spin me-2" />
                      <span className="text-xs">{isAr ? 'جاري تحميل وسائل السحب...' : 'Loading payout methods...'}</span>
                    </div>
                  ) : payoutMethods.length === 0 ? (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 dark:border-amber-800/60 dark:bg-amber-950/30 p-4 text-xs text-amber-800 dark:text-amber-200">
                      {isAr
                        ? 'لا توجد وسائل سحب مفعّلة حالياً من الإدارة. يمكنك التحويل إلى عملات أو المحاولة لاحقاً.'
                        : 'No payout methods are currently enabled. You can convert Gems to Coins or check back later.'}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {payoutMethods.map((method) => {
                        const IconComp = getPayoutMethodIcon(method.method_code);
                        const subs = Array.isArray(method.sub_providers)
                          ? method.sub_providers.filter((sp) => sp.is_visible !== false)
                          : [];
                        const eta = isAr ? method.processing_eta_ar : method.processing_eta_en;
                        const minUsdMethod = Number(method.min_usd || 100);
                        const feePctMethod = Number(method.fee_percent || 0);
                        const feeFixedMethod = Number(method.fee_fixed_usd || 0);
                        const feeLabel =
                          feePctMethod > 0 && feeFixedMethod > 0
                            ? `${feePctMethod}% + $${feeFixedMethod.toFixed(2)}`
                            : feePctMethod > 0
                              ? `${feePctMethod}%`
                              : feeFixedMethod > 0
                                ? `$${feeFixedMethod.toFixed(2)}`
                                : isAr
                                  ? 'بدون رسوم'
                                  : 'No fee';
                        return (
                          <div
                            key={method.method_code}
                            className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 p-3.5"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                <IconComp className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="font-bold text-sm text-slate-900 dark:text-slate-100">
                                    {isAr ? method.title_ar : method.title_en}
                                  </p>
                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                    <CheckCircle2 className="w-3 h-3" />
                                    {isAr ? 'متاح' : 'Active'}
                                  </span>
                                  <span className="inline-flex items-center rounded-full bg-slate-200/70 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:text-slate-200" dir="ltr">
                                    {isAr ? `الحد الأدنى $${minUsdMethod}` : `Min $${minUsdMethod}`}
                                  </span>
                                </div>
                                {subs.length > 0 ? (
                                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                                    {subs
                                      .slice(0, 5)
                                      .map((sp) =>
                                        isAr
                                          ? sp.name_ar || sp.label_ar || sp.name_en || sp.label_en
                                          : sp.name_en || sp.label_en || sp.name_ar || sp.label_ar
                                      )
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </p>
                                ) : (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {isAr
                                      ? method.subtitle_ar || method.description_ar
                                      : method.subtitle_en || method.description_en}
                                  </p>
                                )}
                                <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                  {eta && (
                                    <span className="inline-flex items-center gap-1">
                                      <Clock className="w-3 h-3" />
                                      {eta}
                                    </span>
                                  )}
                                  <span dir="ltr">
                                    {isAr ? 'الرسوم:' : 'Fee:'} {feeLabel}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <WithdrawalWindowNotice cycleStatus={cycleStatus} isAr={isAr} />

                <Button
                  type="button"
                  disabled={payoutMethods.length === 0 || !cycleStatus.can_submit_now}
                  onClick={() => setWithdrawModalOpen(true)}
                  className="w-full h-12 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-base shadow-sm disabled:opacity-60"
                >
                  <Banknote className="w-5 h-5 me-2" />
                  {!cycleStatus.is_open
                    ? isAr
                      ? 'طلب سحب الأرباح (مغلق حالياً — أيام 1–7)'
                      : 'Request Cash Withdrawal (Closed — Days 1–7)'
                    : cycleStatus.user_requests_this_cycle >= 1
                      ? isAr
                        ? 'تم إرسال طلبك لهذه الدورة'
                        : 'Already Submitted This Cycle'
                      : isAr
                        ? 'طلب سحب الأرباح الآن'
                        : 'Request Cash Withdrawal'}
                </Button>

                {/* My Withdrawal Requests Tracker */}
                <div
                  data-testid="my-withdrawal-requests"
                  className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    <span>{isAr ? 'سجل طلبات السحب الخاصة بي' : 'My Withdrawal Requests'}</span>
                    <span>{myWithdrawals.length}</span>
                  </div>
                  {myWithdrawals.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                      {isAr ? 'لا توجد طلبات سحب مسجّلة حتى الآن.' : 'No withdrawal requests submitted yet.'}
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto pe-1">
                      {myWithdrawals.map((req) => {
                        const statusMap = {
                          pending: {
                            label: isAr ? 'قيد المراجعة' : 'Pending',
                            cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
                          },
                          approved: {
                            label: isAr ? 'معتمد (جاري الصرف)' : 'Approved',
                            cls: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
                          },
                          paid: {
                            label: isAr ? 'تم الصرف' : 'Paid',
                            cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
                          },
                          rejected: {
                            label: isAr ? 'مرفوض' : 'Rejected',
                            cls: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
                          },
                        };
                        const st = statusMap[String(req.status || 'pending').toLowerCase()] || statusMap.pending;
                        return (
                          <div
                            key={req.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-extrabold text-slate-900 dark:text-slate-100" dir="ltr">
                                #{req.id} · ${Number(req.payout_usd || 0).toFixed(2)} USD
                              </span>
                              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>
                                {st.label}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                              <span>
                                {Number(req.gems_requested || 0).toLocaleString(locale)} {isAr ? 'جوهرة' : 'Gems'}
                                {Array.isArray(req.splits) && req.splits.length > 0
                                  ? ` · ${req.splits.map((s) => s.provider_label || s.payout_method).join(', ')}`
                                  : ''}
                              </span>
                              <span>
                                {req.created_at ? new Date(req.created_at).toLocaleDateString(locale) : ''}
                              </span>
                            </div>
                            {(req.direct_payout_batch_id || req.paid_proof_note) && (
                              <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold truncate" dir="ltr">
                                {req.direct_payout_batch_id
                                  ? `Batch: ${req.direct_payout_batch_id}`
                                  : req.paid_proof_note}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Full Gems Movements & Sources Ledger on Convert/Withdraw Tab */}
              <div className="lg:col-span-2 rounded-3xl bg-white dark:bg-slate-900 border border-cyan-200 dark:border-cyan-900/60 p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Gem className="w-5 h-5 text-cyan-500" />
                    {isAr ? 'سجل حركات الجواهر والمصدر' : 'Gems Movements & Sources'}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={ledgerCycleMonth}
                      onChange={(e) => setLedgerCycleMonth(e.target.value)}
                      className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="">{isAr ? 'كل الفترات' : 'All Time'}</option>
                      {availableCycles.map((ym) => (
                        <option key={ym} value={ym}>
                          {new Date(`${ym}T00:00:00Z`).toLocaleDateString(locale, {
                            month: 'long',
                            year: 'numeric',
                          })}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setGemsLedgerModalOpen(true)}
                      className="text-xs h-9"
                    >
                      <History className="w-3.5 h-3.5 me-1" />
                      {isAr ? 'عرض مفصّل' : 'Full View'}
                    </Button>
                  </div>
                </div>
                {gemLedgerLoading && !gemLedger ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {isAr ? 'جاري تحميل سجل الجواهر...' : 'Loading gems ledger...'}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                        <div className="text-[10px] text-slate-500">{isAr ? 'متبقي الدورة السابقة' : 'Prev. Cycle Left'}</div>
                        <div className="text-base font-extrabold mt-0.5" dir="ltr">
                          {Number(gemLedger?.summary?.opening_balance_gems || 0).toLocaleString('en-US')}
                        </div>
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                        <div className="text-[10px] text-emerald-700 dark:text-emerald-300">{isAr ? 'زيادة الدورة (+)' : 'Cycle In (+)'}</div>
                        <div className="text-base font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5" dir="ltr">
                          +{Number(gemLedger?.summary?.cycle_in_gems || 0).toLocaleString('en-US')}
                        </div>
                      </div>
                      <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-900 dark:bg-rose-950/30">
                        <div className="text-[10px] text-rose-700 dark:text-rose-300">{isAr ? 'نقص / سحب / تحويل (-)' : 'Cycle Out (-)'}</div>
                        <div className="text-base font-extrabold text-rose-700 dark:text-rose-300 mt-0.5" dir="ltr">
                          -{Number(gemLedger?.summary?.cycle_out_gems || 0).toLocaleString('en-US')}
                        </div>
                      </div>
                      <div className="rounded-xl border border-cyan-200 bg-cyan-50/80 p-3 dark:border-cyan-900 dark:bg-cyan-950/30">
                        <div className="text-[10px] text-cyan-800 dark:text-cyan-300">{isAr ? 'إجمالي المحفظة الآن' : 'Total Wallet Now'}</div>
                        <div className="text-base font-extrabold text-cyan-800 dark:text-cyan-200 mt-0.5" dir="ltr">
                          {Number(gemLedger?.summary?.current_gems ?? gems ?? 0).toLocaleString('en-US')}
                        </div>
                      </div>
                    </div>
                    <div className="max-h-[420px] overflow-y-auto pe-1">
                      <GemsLedgerMovementsList
                        events={gemLedger?.events || []}
                        locale={locale}
                        isAr={isAr}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: CREATOR EARNINGS & UNIFIED FINANCIAL LEDGER */}
          {activeTab === 'activity' && (
            <div className="space-y-6">
              <CreatorMonetizationPanel compact />

              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-cyan-200 dark:border-cyan-900/60 p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Gem className="w-5 h-5 text-cyan-500" />
                    {isAr ? 'سجل محفظة الجواهر والمصادر' : 'Gems Wallet Ledger & Sources'}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                      value={ledgerCycleMonth}
                      onChange={(e) => setLedgerCycleMonth(e.target.value)}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="">{isAr ? 'كل الفترات' : 'All Time'}</option>
                      {availableCycles.map((ym) => (
                        <option key={ym} value={ym}>
                          {new Date(`${ym}T00:00:00Z`).toLocaleDateString(locale, {
                            month: 'long',
                            year: 'numeric',
                          })}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setGemsLedgerModalOpen(true)}
                      className="text-xs h-8"
                    >
                      <History className="w-3.5 h-3.5 me-1" />
                      {isAr ? 'عرض مفصّل' : 'Full View'}
                    </Button>
                  </div>
                </div>
                {gemLedgerLoading && !gemLedger ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {isAr ? 'جاري تحميل سجل الجواهر...' : 'Loading gems ledger...'}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                        <div className="text-[10px] text-slate-500">{isAr ? 'متبقي الدورة السابقة' : 'Prev. Cycle Left'}</div>
                        <div className="text-base font-extrabold mt-0.5" dir="ltr">
                          {Number(gemLedger?.summary?.opening_balance_gems || 0).toLocaleString('en-US')}
                        </div>
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                        <div className="text-[10px] text-emerald-700 dark:text-emerald-300">{isAr ? 'زيادة الدورة (+)' : 'Cycle In (+)'}</div>
                        <div className="text-base font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5" dir="ltr">
                          +{Number(gemLedger?.summary?.cycle_in_gems || 0).toLocaleString('en-US')}
                        </div>
                      </div>
                      <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-900 dark:bg-rose-950/30">
                        <div className="text-[10px] text-rose-700 dark:text-rose-300">{isAr ? 'نقص / سحب / تحويل (-)' : 'Cycle Out (-)'}</div>
                        <div className="text-base font-extrabold text-rose-700 dark:text-rose-300 mt-0.5" dir="ltr">
                          -{Number(gemLedger?.summary?.cycle_out_gems || 0).toLocaleString('en-US')}
                        </div>
                      </div>
                      <div className="rounded-xl border border-cyan-200 bg-cyan-50/80 p-3 dark:border-cyan-900 dark:bg-cyan-950/30">
                        <div className="text-[10px] text-cyan-800 dark:text-cyan-300">{isAr ? 'إجمالي المحفظة الآن' : 'Total Wallet Now'}</div>
                        <div className="text-base font-extrabold text-cyan-800 dark:text-cyan-200 mt-0.5" dir="ltr">
                          {Number(gemLedger?.summary?.current_gems ?? gems ?? 0).toLocaleString('en-US')}
                        </div>
                      </div>
                    </div>
                    <div className="max-h-[420px] overflow-y-auto pe-1">
                      <GemsLedgerMovementsList
                        events={gemLedger?.events || []}
                        locale={locale}
                        isAr={isAr}
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
                <h2 className="text-xl font-black mb-4 text-slate-900 dark:text-slate-100">
                  {t('s4.economy.wallet.transactionHistory')}
                </h2>
                <div className="space-y-2.5 max-h-[500px] overflow-y-auto pe-1">
                  {transactions.length > 0 ? (
                    transactions.map((tx, idx) => {
                      const coinsDelta = Number(tx.coins_change || 0);
                      const gemsDelta = Number(tx.gems_change || 0);
                      return (
                        <div
                          key={`${tx.created_at}-${idx}`}
                          className="flex items-center justify-between gap-3 p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-2xl"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                              <Award className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                                {tx.description || tx.activity_type}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {tx.created_at ? new Date(tx.created_at).toLocaleString(locale) : ''}
                              </p>
                            </div>
                          </div>
                          <div className="text-end shrink-0 space-y-0.5 text-sm font-black" dir="ltr">
                            {coinsDelta !== 0 && (
                              <div className={coinsDelta > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                                {coinsDelta > 0
                                  ? `+${coinsDelta.toLocaleString(locale)}`
                                  : coinsDelta.toLocaleString(locale)}{' '}
                                Coins
                              </div>
                            )}
                            {gemsDelta !== 0 && (
                              <div className={gemsDelta > 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-rose-600 dark:text-rose-400'}>
                                {gemsDelta > 0
                                  ? `+${gemsDelta.toLocaleString(locale)}`
                                  : gemsDelta.toLocaleString(locale)}{' '}
                                Gems
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-center text-slate-500 dark:text-slate-400 py-8">
                      {t('s4.economy.wallet.noTransactions')}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <WithdrawalModal
        isOpen={withdrawModalOpen}
        onClose={() => setWithdrawModalOpen(false)}
        onSuccess={() => {
          fetchWalletData();
          loadPayoutMeta();
          loadGemLedger();
          refreshCycleStatus();
        }}
      />

      <MemberGemsLedgerDialog
        open={gemsLedgerModalOpen}
        onOpenChange={setGemsLedgerModalOpen}
        selfMode={true}
        memberPreview={profile || user}
        availableCycles={availableCycles}
      />
    </>
  );
}
