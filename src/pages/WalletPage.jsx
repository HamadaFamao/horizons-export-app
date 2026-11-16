import React, { useCallback, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRightLeft,
  Award,
  BadgeCheck,
  Coins,
  Crown,
  Gem,
  Gift,
  Globe2,
  History,
  Loader2,
  MessageCircle,
  Send,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useAuth } from '@/contexts/AuthContext';
import { useCoins } from '@/contexts/CoinsContext';
import { useToast } from '@/components/ui/use-toast';
import CoinPacksSection from '@/components/CoinPacksSection';
import CreatorMonetizationPanel from '@/components/monetization/CreatorMonetizationPanel';
import RecipientGiftPicker from '@/components/economy/RecipientGiftPicker';
import {
  convertGemsToCoins,
  fetchEconomyConfig,
  giftWalletCoins,
  listPublicRechargeAgents,
  preloadPayPalSdk,
} from '@/lib/economyService';
import { getVipInfo, getVipStyle } from '@/utils/vip';

export default function WalletPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const { user, profile, refreshUserProfile } = useAuth();
  const { balance, gems, transactions, loading: walletLoading, fetchWalletData } = useCoins();
  const { toast } = useToast();

  const initialTab = searchParams.get('tab') || 'coins';
  const [activeTab, setActiveTab] = useState(
    ['coins', 'agents', 'convert', 'activity'].includes(initialTab) ? initialTab : 'coins'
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

  const [agents, setAgents] = useState([]);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [agentCountryFilter, setAgentCountryFilter] = useState('');

  const [gemsInput, setGemsInput] = useState('1000');
  const [converting, setConverting] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      const cfg = await fetchEconomyConfig();
      if (cfg) setEconConfig(cfg);
    } catch {
      /* ignore fallback */
    }
  }, []);

  const loadAgents = useCallback(async () => {
    setAgentsLoading(true);
    try {
      const list = await listPublicRechargeAgents();
      setAgents(Array.isArray(list) ? list : []);
    } catch {
      setAgents([]);
    } finally {
      setAgentsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
    loadAgents();
    preloadPayPalSdk();
  }, [loadConfig, loadAgents]);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam && ['coins', 'agents', 'convert', 'activity'].includes(tabParam)) {
      setActiveTab(tabParam);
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

  const countryOptions = Array.from(
    new Map(
      agents
        .filter((a) => a.country_code)
        .map((a) => [a.country_code, a.country_name || a.country_code])
    ).entries()
  );

  const visibleAgents = agents.filter(
    (a) => !agentCountryFilter || a.country_code === agentCountryFilter
  );

  const TABS = [
    { id: 'coins', label: t('phase7.wallet.tabs.coins'), Icon: ShoppingCart },
    { id: 'agents', label: t('phase7.wallet.tabs.agents'), Icon: Globe2 },
    { id: 'convert', label: t('phase7.wallet.tabs.convert'), Icon: ArrowRightLeft },
    { id: 'activity', label: t('phase7.wallet.tabs.activity'), Icon: History },
  ];

  return (
    <>
      <Helmet>
        <title>{t('s4.economy.wallet.metaTitle')}</title>
        <meta name="description" content={t('s4.economy.wallet.metaDesc')} />
      </Helmet>

      <div dir={i18n.dir()} className="min-h-screen bg-slate-50 pb-20">
        {/* Luxury Obsidian Vault Header */}
        <header className="bg-gradient-to-br from-[#090d16] via-[#11192f] to-[#1e1238] text-white border-b border-white/10">
          <div className="container mx-auto px-4 py-4 max-w-6xl space-y-6">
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

              <div className="rounded-3xl border border-cyan-400/25 bg-white/[0.06] backdrop-blur-md p-5">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-cyan-300">
                  <span>{t('phase7.wallet.gems_balance')}</span>
                  <Gem className="w-5 h-5 text-cyan-400" />
                </div>
                <div className="mt-2 text-3xl sm:text-4xl font-black text-white" dir="ltr">
                  {walletLoading ? '...' : gems.toLocaleString(locale)}
                </div>
                <button
                  type="button"
                  onClick={() => handleTabChange('convert')}
                  className="text-xs font-bold text-cyan-300 hover:text-cyan-200 hover:underline mt-1.5"
                >
                  {t('phase7.wallet.convert_rate_short', { coins: per1000 })}
                </button>
              </div>

              <div className="rounded-3xl border border-fuchsia-400/25 bg-white/[0.06] backdrop-blur-md p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-fuchsia-300">
                  <span>{t('phase7.wallet.vip_status')}</span>
                  <Crown className="w-5 h-5 text-fuchsia-300" />
                </div>
                {vipInfo.isVip ? (
                  <div className="mt-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black ${
                        vipStyle.badgeClassName || 'bg-amber-400 text-slate-950'
                      }`}
                    >
                      <Crown className="w-3.5 h-3.5" />
                      {vipInfo.label}
                    </span>
                    <p className="text-xs text-slate-300 mt-1.5">{vipInfo.expiresLabel}</p>
                  </div>
                ) : (
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-300">
                      {t('phase7.wallet.standard_tier')}
                    </span>
                    <Button
                      size="sm"
                      onClick={() => navigate('/plans')}
                      className="bg-white text-slate-950 hover:bg-slate-100 font-bold rounded-xl"
                    >
                      {t('phase7.wallet.upgrade_vip')}
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <div className="container mx-auto px-4 py-7 max-w-6xl space-y-6">
          {/* Pill Sub-Navigation */}
          <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm w-fit">
            {TABS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => handleTabChange(id)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all ${
                  activeTab === id
                    ? 'bg-slate-900 text-white shadow-md'
                    : 'text-slate-600 hover:bg-slate-100'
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
              <div className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-8 shadow-sm space-y-6">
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
                />
              </div>

              {/* Transfer Coins from Wallet Balance to Friend */}
              <div className="rounded-3xl bg-white border border-rose-200 p-5 sm:p-7 shadow-sm space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                    <Gift className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-900">
                      {t('phase7.wallet.transfer_title')}
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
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
                      <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3">
                        <div>
                          {t('phase7.wallet.transfer_fee_line', {
                            feeCoins: transferFeeCoins.toLocaleString(locale),
                            pct: feePct,
                          })}
                        </div>
                        <div className="font-black text-slate-900 mt-0.5">
                          {t('phase7.wallet.transfer_total_line', {
                            total: totalTransferDebit.toLocaleString(locale),
                          })}
                        </div>
                      </div>
                    </div>

                    <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 cursor-pointer text-xs font-semibold text-slate-700">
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

          {/* TAB 2: AUTHORIZED COUNTRY RECHARGE AGENTS */}
          {activeTab === 'agents' && (
            <div className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-7 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
                    <Globe2 className="w-5 h-5 text-indigo-600" />
                    {t('phase7.wallet.agents_title')}
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">{t('phase7.wallet.agents_desc')}</p>
                </div>

                {countryOptions.length > 0 && (
                  <select
                    value={agentCountryFilter}
                    onChange={(e) => setAgentCountryFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium"
                  >
                    <option value="">{t('phase7.wallet.all_countries')}</option>
                    {countryOptions.map(([code, name]) => (
                      <option key={code} value={code}>
                        {name} ({code})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {agentsLoading ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
                </div>
              ) : visibleAgents.length === 0 ? (
                <p className="text-center text-sm text-slate-500 py-8">
                  {t('phase7.wallet.no_agents_found')}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {visibleAgents.map((agent) => (
                    <div
                      key={agent.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex items-center justify-between gap-3 hover:border-indigo-300 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar className="h-12 w-12 border border-white shadow-sm">
                          <AvatarImage src={agent.avatar_url || ''} alt={agent.name} />
                          <AvatarFallback>{(agent.name || 'A').slice(0, 1).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-bold text-slate-900 truncate">
                            <span className="truncate">{agent.name}</span>
                            {agent.verified && <BadgeCheck className="w-4 h-4 text-sky-500 shrink-0" />}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-600 mt-0.5">
                            {agent.country_code && (
                              <img
                                src={`https://flagcdn.com/w40/${String(agent.country_code).toLowerCase()}.png`}
                                alt={agent.country_code}
                                className="w-4 h-3 rounded-[2px] object-cover"
                              />
                            )}
                            <span>{agent.country_name || agent.country_code}</span>
                            {agent.profile_id && <span dir="ltr">• #{agent.profile_id}</span>}
                          </div>
                          {agent.contact_info && (
                            <p className="text-[11px] text-slate-500 truncate mt-1" dir="ltr">
                              {agent.contact_info}
                            </p>
                          )}
                        </div>
                      </div>

                      {agent.user_id && agent.user_id !== user?.id && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => navigate(`/inbox?partner=${agent.user_id}`)}
                          className="shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl"
                        >
                          <MessageCircle className="w-4 h-4 me-1.5" />
                          {t('phase7.wallet.message_agent')}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: GEMS TO COINS CONVERTER (60%) */}
          {activeTab === 'convert' && (
            <div className="rounded-3xl bg-white border border-indigo-200 p-6 sm:p-8 shadow-sm max-w-2xl mx-auto space-y-5">
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-black text-slate-900">
                    {t('phase7.wallet.convert_title')}
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {t('phase7.wallet.convert_desc', {
                      min: minGems.toLocaleString(locale),
                      coins: per1000.toLocaleString(locale),
                    })}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex items-center justify-between text-sm">
                <span className="text-slate-600">{t('feed_moments.profile_owner.available_gems')}</span>
                <span className="font-black text-indigo-700 text-lg" dir="ltr">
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
                <div className="flex items-center justify-between text-sm bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3.5">
                  <span className="font-bold text-amber-900">
                    {t('feed_moments.profile_owner.will_receive')}
                  </span>
                  <span className="text-xl font-black text-amber-600 flex items-center gap-1.5" dir="ltr">
                    +{previewConvertedCoins.toLocaleString(locale)} <Coins className="w-5 h-5" />
                  </span>
                </div>
              </div>

              <Button
                type="button"
                disabled={converting || previewConvertedCoins <= 0 || parsedGems > gems}
                onClick={handleConvertGems}
                className="w-full h-12 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-base"
              >
                {converting ? (
                  <Loader2 className="w-5 h-5 animate-spin me-2" />
                ) : (
                  <ArrowRightLeft className="w-5 h-5 me-2" />
                )}
                {t('feed_moments.profile_owner.convert_now')}
              </Button>
            </div>
          )}

          {/* TAB 4: CREATOR EARNINGS & UNIFIED FINANCIAL LEDGER */}
          {activeTab === 'activity' && (
            <div className="space-y-6">
              <CreatorMonetizationPanel compact />

              <div className="rounded-3xl bg-white border border-slate-200 p-6 shadow-sm">
                <h2 className="text-xl font-black mb-4 text-slate-900">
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
                          className="flex items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-100 rounded-2xl"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                              <Award className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-sm text-slate-900 truncate">
                                {tx.description || tx.activity_type}
                              </p>
                              <p className="text-xs text-slate-500">
                                {tx.created_at ? new Date(tx.created_at).toLocaleString(locale) : ''}
                              </p>
                            </div>
                          </div>
                          <div className="text-end shrink-0 space-y-0.5 text-sm font-black" dir="ltr">
                            {coinsDelta !== 0 && (
                              <div className={coinsDelta > 0 ? 'text-emerald-600' : 'text-rose-600'}>
                                {coinsDelta > 0
                                  ? `+${coinsDelta.toLocaleString(locale)}`
                                  : coinsDelta.toLocaleString(locale)}{' '}
                                Coins
                              </div>
                            )}
                            {gemsDelta !== 0 && (
                              <div className={gemsDelta > 0 ? 'text-indigo-600' : 'text-rose-600'}>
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
                    <p className="text-center text-slate-500 py-8">
                      {t('s4.economy.wallet.noTransactions')}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
