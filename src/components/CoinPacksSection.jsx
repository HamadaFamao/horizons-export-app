import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, Coins, Globe2, Loader2, Sparkles } from 'lucide-react';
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
        <h2 className="text-3xl font-bold text-gray-900 mb-2">
          {t('s4.economy.coinPacks.title')}
        </h2>
        <p className="text-gray-600">{t('phase7.wallet.calibrated_subtitle')}</p>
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
            const totalCoins = Number(pack.base_coins || 0) + Number(pack.bonus_coins || 0);
            const bonusPct =
              pack.base_coins > 0 && pack.bonus_coins > 0
                ? Math.round((pack.bonus_coins / pack.base_coins) * 100)
                : 0;
            const disabledGift = isGiftMode && !recipient;

            return (
              <div
                key={pack.pack_key}
                className={`relative rounded-2xl border-2 transition-all overflow-hidden flex flex-col justify-between bg-white ${
                  pack.is_popular
                    ? 'border-amber-400 shadow-lg ring-2 ring-amber-200/70'
                    : 'border-slate-200 hover:border-amber-300 hover:shadow-md'
                }`}
              >
                {pack.is_popular && (
                  <div className="bg-gradient-to-r from-amber-500 to-orange-500 text-white text-center py-1 text-xs font-bold uppercase tracking-wider">
                    {t('s4.economy.coinPacks.mostPopular')}
                  </div>
                )}

                <div className="p-5 flex-1 flex flex-col items-center text-center">
                  {bonusPct > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-700 px-2.5 py-0.5 text-xs font-bold mb-3">
                      <Sparkles className="w-3 h-3" />
                      +{bonusPct}% (+{Number(pack.bonus_coins).toLocaleString(locale)})
                    </span>
                  )}

                  <div className="text-sm font-bold text-slate-500 mb-1">{pack.name_en}</div>
                  <div className="text-3xl font-black text-amber-500 flex items-center justify-center gap-2 my-1">
                    <Coins className="w-7 h-7 text-amber-500" />
                    <span dir="ltr">{totalCoins.toLocaleString(locale)}</span>
                  </div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">
                    {t('s4.economy.coinPacks.coinsLabel')}
                  </p>

                  <div className="bg-slate-50 border border-slate-100 px-5 py-2 rounded-full mb-5">
                    <span className="text-2xl font-black text-slate-900" dir="ltr">
                      ${Number(pack.price_usd).toFixed(2)}
                    </span>
                  </div>

                  <Button
                    type="button"
                    disabled={disabledGift}
                    onClick={() => handleBuyPack(pack)}
                    className={`w-full py-5 rounded-xl font-bold transition-all ${
                      pack.is_popular
                        ? 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    {disabledGift
                      ? t('phase7.gift.select_friend_first')
                      : isGiftMode
                        ? t('phase7.gift.send_gift_btn')
                        : t('s4.economy.coinPacks.buyNow')}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4 max-w-4xl mx-auto flex flex-wrap gap-3 items-center justify-between">
        <div className="flex gap-3 items-start">
          <div className="bg-blue-100 p-2 rounded-full shrink-0">
            <Check className="w-4 h-4 text-blue-600" />
          </div>
          <div>
            <p className="text-sm text-blue-900 font-bold">
              {t('s4.economy.coinPacks.valueTipTitle')}
            </p>
            <p className="text-xs text-blue-700 mt-0.5">
              {t('phase7.wallet.agents_banner_desc')}
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => navigate('/wallet?tab=agents')}
          className="bg-white"
        >
          <Globe2 className="w-4 h-4 me-1.5 text-blue-600" />
          {t('phase7.wallet.view_country_agents')}
        </Button>
      </div>

      {checkoutPack && (
        <PayPalCheckoutModal
          open={Boolean(checkoutPack)}
          onOpenChange={(open) => {
            if (!open) setCheckoutPack(null);
          }}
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
