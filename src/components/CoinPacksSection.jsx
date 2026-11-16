import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Coins, CreditCard, Globe2, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import RecipientGiftPicker from '@/components/economy/RecipientGiftPicker';
import PayPalCheckoutModal from '@/components/economy/PayPalCheckoutModal';
import { fetchCoinPackages } from '@/lib/economyService';
import { useCoins } from '@/contexts/CoinsContext';

const FALLBACK_PACKS = [
  { pack_key: 'pack_1', name_en: 'Starter Pack', price_usd: 1.0, base_coins: 1000, bonus_coins: 0, badge_text: null, is_popular: false },
  { pack_key: 'pack_5', name_en: 'Spark Pack', price_usd: 5.0, base_coins: 5000, bonus_coins: 250, badge_text: '+5% Bonus', is_popular: false },
  { pack_key: 'pack_10', name_en: 'Popular Pack', price_usd: 10.0, base_coins: 10000, bonus_coins: 800, badge_text: '+8% Popular', is_popular: true },
  { pack_key: 'pack_25', name_en: 'Creator Pack', price_usd: 25.0, base_coins: 25000, bonus_coins: 2500, badge_text: '+10% Bonus', is_popular: false },
  { pack_key: 'pack_50', name_en: 'Royal Pack', price_usd: 50.0, base_coins: 50000, bonus_coins: 6000, badge_text: '+12% Bonus', is_popular: false },
  { pack_key: 'pack_100', name_en: 'Sovereign Chest', price_usd: 100.0, base_coins: 100000, bonus_coins: 15000, badge_text: 'Best Value', is_popular: false },
];

export default function CoinPacksSection({
  isGiftMode: externalGiftMode,
  onToggleGiftMode: externalToggleGiftMode,
  recipient: externalRecipient,
  onSelectRecipient: externalSelectRecipient,
  giftMessage: externalGiftMessage,
  onGiftMessageChange: externalGiftMessageChange,
  hideGiftPicker = false,
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const { refreshBalance } = useCoins();

  const [packs, setPacks] = useState(FALLBACK_PACKS);
  const [loading, setLoading] = useState(true);
  const [internalGiftMode, setInternalGiftMode] = useState(false);
  const [internalRecipient, setInternalRecipient] = useState(null);
  const [internalGiftMessage, setInternalGiftMessage] = useState('');
  const [checkoutPack, setCheckoutPack] = useState(null);

  const isGiftMode = externalGiftMode !== undefined ? externalGiftMode : internalGiftMode;
  const setGiftMode = externalToggleGiftMode || setInternalGiftMode;
  const recipient = externalRecipient !== undefined ? externalRecipient : internalRecipient;
  const setRecipient = externalSelectRecipient || setInternalRecipient;
  const giftMessage = externalGiftMessage !== undefined ? externalGiftMessage : internalGiftMessage;
  const setGiftMessage = externalGiftMessageChange || setInternalGiftMessage;

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const data = await fetchCoinPackages();
        if (mounted && Array.isArray(data) && data.length > 0) {
          setPacks(data);
        }
      } catch {
        /* fallback keeps UI crisp */
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleBuyPack = (pack) => {
    if (isGiftMode && !recipient) return;
    setCheckoutPack(pack);
  };

  return (
    <div dir={i18n.dir()} className="space-y-6 animate-in fade-in duration-500">
      <div className="text-center max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 text-amber-800 px-3 py-1 text-xs font-bold mb-2">
          <Sparkles className="w-3.5 h-3.5 text-amber-600" />
          1,000 {t('phase7.common.coins')} = $1.00 USD
        </div>
        <h2 className="text-2xl sm:text-3xl font-black text-slate-900">
          {t('s4.economy.coinPacks.title')}
        </h2>
        <p className="text-sm text-slate-600 mt-1">{t('phase7.wallet.calibrated_subtitle')}</p>
      </div>

      {!hideGiftPicker && (
        <div className="max-w-2xl mx-auto">
          <RecipientGiftPicker
            isGiftMode={isGiftMode}
            onToggleGiftMode={(val) => {
              setGiftMode(val);
              if (!val) setRecipient(null);
            }}
            recipient={recipient}
            onSelectRecipient={setRecipient}
            giftMessage={giftMessage}
            onGiftMessageChange={setGiftMessage}
          />
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 max-w-5xl mx-auto">
          {packs.map((pack) => {
            const baseCoins = Number(pack.base_coins || 0);
            const bonusCoins = Number(pack.bonus_coins || 0);
            const totalCoins = baseCoins + bonusCoins;
            const bonusPct =
              baseCoins > 0 && bonusCoins > 0 ? Math.round((bonusCoins / baseCoins) * 100) : 0;
            const disabledGift = isGiftMode && !recipient;

            return (
              <div
                key={pack.pack_key}
                className={`relative rounded-3xl overflow-hidden flex flex-col justify-between transition-all ${
                  pack.is_popular
                    ? 'bg-gradient-to-b from-[#0b1021] via-[#131b35] to-[#0f172a] text-white border-2 border-amber-400 shadow-2xl'
                    : 'bg-white text-slate-900 border border-slate-200 hover:border-amber-300 hover:shadow-lg'
                }`}
              >
                {pack.is_popular && (
                  <div className="bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-500 text-slate-950 text-center py-1 text-[11px] font-black uppercase tracking-widest">
                    {t('s4.economy.coinPacks.mostPopular')}
                  </div>
                )}

                <div className="p-6 flex-1 flex flex-col justify-between space-y-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                          pack.is_popular
                            ? 'bg-amber-400/20 border border-amber-400/35 text-amber-300'
                            : 'bg-amber-100 text-amber-600'
                        }`}
                      >
                        <Coins className="w-6 h-6" />
                      </div>
                      <div>
                        <div
                          className={`text-xs font-bold uppercase tracking-wider ${
                            pack.is_popular ? 'text-amber-300' : 'text-slate-500'
                          }`}
                        >
                          {pack.name_en}
                        </div>
                        <div className="text-2xl sm:text-3xl font-black tracking-tight" dir="ltr">
                          {totalCoins.toLocaleString(locale)}
                        </div>
                      </div>
                    </div>

                    {bonusPct > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-500 px-2.5 py-0.5 text-[11px] font-black shrink-0">
                        +{bonusPct}%
                      </span>
                    )}
                  </div>

                  <div
                    className={`rounded-2xl p-3 text-xs space-y-1.5 ${
                      pack.is_popular ? 'bg-white/5 border border-white/10' : 'bg-slate-50 border border-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={pack.is_popular ? 'text-slate-300' : 'text-slate-500'}>
                        {t('s4.agency.pricingPackages.baseCoins')}
                      </span>
                      <span className="font-bold" dir="ltr">
                        {baseCoins.toLocaleString(locale)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className={pack.is_popular ? 'text-emerald-300' : 'text-emerald-600'}>
                        {t('phase7.wallet.bonus_label')}
                      </span>
                      <span
                        className={`font-bold ${pack.is_popular ? 'text-emerald-300' : 'text-emerald-600'}`}
                        dir="ltr"
                      >
                        +{bonusCoins.toLocaleString(locale)}
                      </span>
                    </div>
                  </div>

                  <Button
                    type="button"
                    disabled={disabledGift}
                    onClick={() => handleBuyPack(pack)}
                    className={`w-full h-12 rounded-2xl font-black text-sm shadow-sm transition-all ${
                      pack.is_popular
                        ? 'bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-slate-950'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    <CreditCard className="w-4 h-4 me-2" />
                    {disabledGift
                      ? t('phase7.gift.select_friend_first')
                      : isGiftMode
                        ? `${t('phase7.gift.send_gift_btn')} — $${Number(pack.price_usd).toFixed(2)}`
                        : `${t('phase7.checkout.pay_usd_btn', {
                            usd: Number(pack.price_usd).toFixed(2),
                          })}`}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-5 max-w-4xl mx-auto flex flex-wrap gap-4 items-center justify-between shadow-lg">
        <div className="flex gap-3 items-start">
          <div className="bg-emerald-500/20 border border-emerald-400/30 p-2.5 rounded-xl shrink-0">
            <ShieldCheck className="w-5 h-5 text-emerald-300" />
          </div>
          <div>
            <p className="text-sm font-bold text-white">{t('s4.economy.coinPacks.valueTipTitle')}</p>
            <p className="text-xs text-slate-300 mt-0.5">{t('phase7.wallet.agents_banner_desc')}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => navigate('/wallet?tab=agents')}
          className="bg-white/10 border-white/25 text-white hover:bg-white/20 hover:text-white"
        >
          <Globe2 className="w-4 h-4 me-1.5 text-amber-300" />
          {t('phase7.wallet.view_country_agents')}
        </Button>
      </div>

      {checkoutPack && (
        <PayPalCheckoutModal
          open={Boolean(checkoutPack)}
          onOpenChange={(open) => {
            if (!open) setCheckoutPack(null);
          }}
          paymentMode="electronic"
          orderKind="coin_pack"
          itemKey={checkoutPack.pack_key}
          title={`${checkoutPack.name_en} (${(
            Number(checkoutPack.base_coins) + Number(checkoutPack.bonus_coins || 0)
          ).toLocaleString(locale)} Coins)`}
          subtitle={t('phase7.paypal.instant_coin_delivery')}
          amountUsd={checkoutPack.price_usd}
          recipient={isGiftMode ? recipient : null}
          giftMessage={isGiftMode ? giftMessage : ''}
          onSuccess={() => {
            refreshBalance?.();
          }}
        />
      )}
    </div>
  );
}
