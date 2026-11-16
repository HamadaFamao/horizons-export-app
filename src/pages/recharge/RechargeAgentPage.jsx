import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Wallet, AlertCircle, Loader2 } from 'lucide-react';
import PricingPackages from '@/components/recharge/PricingPackages';
import PayPalCheckoutModal from '@/components/economy/PayPalCheckoutModal';
import { calculatePackageDetails, formatCoins } from '@/lib/pricingUtils';

export default function RechargeAgentPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [packages, setPackages] = useState([]);
  const [agentBalance, setAgentBalance] = useState(0);
  const [checkoutPkg, setCheckoutPkg] = useState(null);
  const [errorCode, setErrorCode] = useState(null);

  const fetchBalance = async () => {
    const { data } = await supabase.rpc('get_recharge_agent_balance_for_current_user');
    setAgentBalance(data || 0);
  };

  useEffect(() => {
    const initPage = async () => {
      if (!user) return;
      setLoading(true);
      try {
        const { data: agentData, error: agentError } = await supabase
          .from('recharge_agents')
          .select('id')
          .eq('user_id', user.id)
          .eq('is_active', true)
          .single();

        if (agentError || !agentData) {
          setErrorCode('notActiveAgent');
          setLoading(false);
          return;
        }

        const { data: pkgData, error: pkgError } = await supabase
          .from('recharge_packages')
          .select('*')
          .eq('is_active', true)
          .order('price_usd', { ascending: true });

        if (pkgError) throw pkgError;
        setPackages(pkgData || []);

        await fetchBalance();
      } catch (err) {
        console.error('Error loading recharge page:', err);
        setErrorCode('loadFailed');
      } finally {
        setLoading(false);
      }
    };

    initPage();
  }, [user]);

  const handlePurchase = (pkg) => {
    if (!pkg) return;
    setCheckoutPkg(pkg);
  };

  if (loading) {
    return (
      <div dir={i18n.dir()} className="min-h-screen flex flex-col items-center justify-center bg-gray-50">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-600 mb-4" />
        <p className="text-gray-500 font-medium">
          {t('s4.agency.rechargePage.loadingPackages')}
        </p>
      </div>
    );
  }

  if (errorCode) {
    return (
      <div dir={i18n.dir()} className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-red-100 text-center max-w-md w-full">
          <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-8 h-8 text-red-500" />
          </div>
          <h2 className="text-xl font-bold text-gray-900 mb-2">
            {t('s4.agency.rechargePage.accessRestricted')}
          </h2>
          <p className="text-gray-600 mb-6">
            {t(`s4.agency.rechargePage.errors.${errorCode}`)}
          </p>
          <Button onClick={() => navigate('/profile')} className="w-full">
            {t('s4.agency.rechargePage.returnToProfile')}
          </Button>
        </div>
      </div>
    );
  }

  const checkoutDetails = checkoutPkg
    ? calculatePackageDetails(checkoutPkg.base_coins, checkoutPkg.bonus_percentage)
    : null;

  return (
    <div dir={i18n.dir()} className="min-h-screen bg-gray-50 pb-20">
      <div className="bg-white border-b sticky top-0 z-10 px-4 py-3 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate('/recharge-agent')}
            aria-label={t('s4.agency.rechargePage.backAria')}
            className="-ms-2 hover:bg-gray-100 rounded-full"
          >
            <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
          </Button>
          <h1 className="text-xl font-bold text-gray-900">
            {t('s4.agency.rechargePage.buyCoins')}
          </h1>
        </div>

        <div className="flex items-center gap-2 bg-indigo-50 px-3 py-1.5 rounded-full border border-indigo-100">
          <Wallet className="w-4 h-4 text-indigo-600" />
          <span className="text-sm font-bold text-indigo-900">{formatCoins(agentBalance)}</span>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-8">
        <div className="text-center mb-10 space-y-2">
          <h2 className="text-3xl font-black text-slate-900 tracking-tight">
            {t('s4.agency.rechargePage.rechargePackagesTitle')}
          </h2>
          <p className="text-lg text-slate-600 max-w-2xl mx-auto">
            {t('s4.agency.rechargePage.rechargePackagesSubtitle')}
          </p>
        </div>

        <PricingPackages
          packages={packages}
          onPurchase={handlePurchase}
          isProcessing={false}
        />

        <div className="mt-8 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-2xl p-5 max-w-4xl mx-auto">
          <h3 className="text-base font-bold text-amber-950 mb-2">
            {t('phase6.recharge.bulk_tiers_title', {
              defaultValue: 'Recharge Agent Bulk Bonus & Tier Schedule (Extra Coins)',
            })}
          </h3>
          <p className="text-xs text-amber-800 mb-3">
            {t('phase6.recharge.bulk_tiers_subtitle', {
              defaultValue: 'Every 1,000 base Coins = $1 USD. Instant bonus Coins are granted based on package volume:',
            })}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            {[
              { range: '$1,000 – $4,999', bonus: '+10%', example: '1,000,000 + 100,000' },
              { range: '$5,000 – $9,999', bonus: '+15%', example: '5,000,000 + 750,000' },
              { range: '$10,000 – $19,999', bonus: '+20%', example: '10,000,000 + 2,000,000' },
              { range: '$20,000+', bonus: '+25%', example: '20,000,000 + 5,000,000' },
            ].map((tier) => (
              <div key={tier.range} className="rounded-xl bg-white/90 border border-amber-200/80 p-3 text-center">
                <div className="text-base font-black text-amber-600">{tier.bonus}</div>
                <div className="font-bold text-slate-900 mt-0.5" dir="ltr">{tier.range}</div>
                <div className="text-[11px] text-slate-500 mt-1" dir="ltr">{tier.example} Coins</div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-8 bg-blue-50 border border-blue-100 rounded-xl p-6 text-center max-w-3xl mx-auto">
          <h3 className="text-lg font-bold text-blue-900 mb-2">
            {t('s4.agency.rechargePage.howItWorksTitle')}
          </h3>
          <p className="text-blue-700/80">
            {t('s4.agency.rechargePage.step1')} <br />
            {t('s4.agency.rechargePage.step2')} <br />
            {t('s4.agency.rechargePage.step3')} <br />
            {t('s4.agency.rechargePage.step4')}
          </p>
        </div>
      </div>

      {checkoutPkg && (
        <PayPalCheckoutModal
          open={Boolean(checkoutPkg)}
          onOpenChange={(open) => {
            if (!open) setCheckoutPkg(null);
          }}
          paymentMode="electronic"
          orderKind="agent_package"
          itemKey={String(checkoutPkg.id)}
          title={`${checkoutPkg.name} Wholesale Package`}
          subtitle={`${formatCoins(checkoutDetails?.totalCoins || 0)} Coins (${formatCoins(
            checkoutPkg.base_coins
          )} base + ${checkoutPkg.bonus_percentage}% bonus)`}
          amountUsd={checkoutPkg.price_usd}
          onSuccess={async () => {
            await fetchBalance();
            toast({
              title: t('phase7.paypal.success_title'),
              description: t('phase7.paypal.agent_credited_desc', {
                coins: formatCoins(checkoutDetails?.totalCoins || 0),
              }),
            });
          }}
        />
      )}
    </div>
  );
}
