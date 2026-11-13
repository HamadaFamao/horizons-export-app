import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { ArrowLeft, History, Coins, Gem, ArrowRightLeft, Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

function formatRelativeTimestamp(dateInput, locale) {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000);
  const absSeconds = Math.abs(diffSeconds);

  try {
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    if (absSeconds < 60) return rtf.format(diffSeconds, 'second');
    const diffMinutes = Math.round(diffSeconds / 60);
    if (Math.abs(diffMinutes) < 60) return rtf.format(diffMinutes, 'minute');
    const diffHours = Math.round(diffMinutes / 60);
    if (Math.abs(diffHours) < 24) return rtf.format(diffHours, 'hour');
    const diffDays = Math.round(diffHours / 24);
    if (Math.abs(diffDays) < 30) return rtf.format(diffDays, 'day');
    const diffMonths = Math.round(diffDays / 30);
    if (Math.abs(diffMonths) < 12) return rtf.format(diffMonths, 'month');
    return rtf.format(Math.round(diffDays / 365), 'year');
  } catch {
    return date.toLocaleDateString(locale);
  }
}

export default function WalletActivityPage() {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const { user } = useAuth();
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const fetchActivity = async () => {
      if (!user?.id) return;

      try {
        setLoading(true);
        setHasError(false);
        const { data, error } = await supabase.rpc('get_wallet_activity', {
          p_user_id: user.id,
        });

        if (error) throw error;
        setActivities(data || []);
      } catch (err) {
        console.error('Error fetching wallet activity:', err);
        setHasError(true);
      } finally {
        setLoading(false);
      }
    };

    fetchActivity();
  }, [user?.id]);

  const getActivityIcon = (type) => {
    switch (type) {
      case 'conversion':
        return <ArrowRightLeft className="w-5 h-5 text-purple-600" />;
      case 'withdrawal':
        return <Download className="w-5 h-5 text-orange-600" />;
      case 'topup':
        return <Coins className="w-5 h-5 text-amber-600" />;
      default:
        return <History className="w-5 h-5 text-gray-600" />;
    }
  };

  const getActivityTitle = (type) => {
    switch (type) {
      case 'conversion':
        return t('s4.economy.walletActivity.types.conversion');
      case 'withdrawal':
        return t('s4.economy.walletActivity.types.withdrawal');
      case 'topup':
        return t('s4.economy.walletActivity.types.topup');
      default:
        return t('s4.economy.walletActivity.types.default');
    }
  };

  return (
    <div dir={i18n.dir()} className="min-h-screen bg-gray-50 pb-20">
      <div className="bg-white border-b sticky top-0 z-10 px-4 py-3 flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => navigate('/profile')}
          aria-label={t('s4.economy.walletActivity.backAria')}
          className="-ms-2"
        >
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <h1 className="text-xl font-bold text-gray-900">
          {t('s4.economy.walletActivity.title')}
        </h1>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-gray-400 mb-2" />
            <p className="text-gray-500">{t('s4.economy.walletActivity.loading')}</p>
          </div>
        ) : hasError ? (
          <div className="text-center py-12">
            <p className="text-red-500 font-medium mb-2">
              {t('s4.economy.walletActivity.loadError')}
            </p>
            <Button variant="outline" onClick={() => window.location.reload()}>
              {t('s4.economy.walletActivity.retry')}
            </Button>
          </div>
        ) : activities.length === 0 ? (
          <div className="text-center py-12">
            <div className="bg-gray-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
              <History className="w-8 h-8 text-gray-400" />
            </div>
            <h3 className="text-lg font-medium text-gray-900">
              {t('s4.economy.walletActivity.emptyTitle')}
            </h3>
            <p className="text-gray-500 mt-1">{t('s4.economy.walletActivity.emptyDesc')}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {activities.map((item, idx) => (
              <div
                key={idx}
                className="bg-white rounded-xl p-4 shadow-sm border border-gray-100 flex items-start gap-4"
              >
                <div
                  className={`p-2.5 rounded-full shrink-0 ${
                    item.activity_type === 'conversion'
                      ? 'bg-purple-100'
                      : item.activity_type === 'withdrawal'
                        ? 'bg-orange-100'
                        : 'bg-gray-100'
                  }`}
                >
                  {getActivityIcon(item.activity_type)}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-start mb-1">
                    <h3 className="font-semibold text-gray-900 truncate pe-2">
                      {getActivityTitle(item.activity_type)}
                    </h3>
                    <span className="text-xs text-gray-500 whitespace-nowrap mt-1">
                      {formatRelativeTimestamp(item.created_at, locale)}
                    </span>
                  </div>

                  <p className="text-sm text-gray-600 mb-2">{item.description}</p>

                  <div className="flex flex-wrap gap-2">
                    {item.coins_change !== 0 && (
                      <span
                        className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full ${
                          item.coins_change > 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        <Coins className="w-3 h-3 me-1" />
                        {t('s4.economy.walletActivity.coinsDelta', {
                          sign: item.coins_change > 0 ? '+' : '−',
                          amount: Math.abs(item.coins_change).toLocaleString(locale),
                        })}
                      </span>
                    )}

                    {item.gems_change !== 0 && (
                      <span
                        className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full ${
                          item.gems_change > 0
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-red-50 text-red-600'
                        }`}
                      >
                        <Gem className="w-3 h-3 me-1" />
                        {t('s4.economy.walletActivity.gemsDelta', {
                          sign: item.gems_change > 0 ? '+' : '−',
                          amount: Math.abs(item.gems_change).toLocaleString(locale),
                        })}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
