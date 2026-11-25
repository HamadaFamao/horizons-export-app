import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Coins,
  Gem,
  Gift,
  KeyRound,
  Moon,
  RefreshCw,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Ticket,
} from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { mapSeasonalErrorKey, seasonalAction, seasonalRead } from './seasonal-api';
import { SeasonalCoverArt } from './symbols';
import {
  formatCountdownParts,
  formatSeasonSubtitle,
  formatSeasonTitle,
  normalizeGiftCode,
} from './model';
import './seasonal-calendar.css';

function SeasonStatusPill({ status, t, langOpts }) {
  const safeStatus = ['active', 'scheduled', 'ended'].includes(status) ? status : 'scheduled';
  return (
    <span className={`seasonal-status-pill seasonal-status-pill--${safeStatus}`}>
      {safeStatus === 'active' ? (
        <Sparkles size={12} aria-hidden="true" />
      ) : (
        <Clock size={12} aria-hidden="true" />
      )}
      <span>
        {t(`s3.seasonal.status.${safeStatus}`, {
          ...langOpts,
          defaultValue:
            safeStatus === 'active'
              ? 'Active'
              : safeStatus === 'scheduled'
                ? 'Upcoming'
                : 'Ended',
        })}
      </span>
    </span>
  );
}

export default function SeasonalCalendarsHub() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const isAr = i18n.language?.startsWith('ar');
  const dir = i18n.dir() || (isAr ? 'rtl' : 'ltr');
  const locale = i18n.resolvedLanguage || i18n.language || (isAr ? 'ar' : 'en');
  const langOpts = undefined;

  const [seasons, setSeasons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorKey, setErrorKey] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [giftCodeInput, setGiftCodeInput] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [redeeming, setRedeeming] = useState(false);

  const loadSeasons = useCallback(async () => {
    setLoading(true);
    setErrorKey(null);
    try {
      const res = await seasonalRead.listSeasons();
      setSeasons(Array.isArray(res?.seasons) ? res.seasons : []);
      if (res?.server_now) {
        const parsed = Date.parse(res.server_now);
        if (Number.isFinite(parsed)) setNowMs(parsed);
      }
    } catch (err) {
      setErrorKey(mapSeasonalErrorKey(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSeasons();
  }, [loadSeasons, user?.id]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const primarySeason = useMemo(
    () => seasons.find((s) => s.status === 'active') || seasons[0] || null,
    [seasons]
  );

  const handlePreviewCode = async (e) => {
    if (e) e.preventDefault();
    const cleaned = normalizeGiftCode(giftCodeInput);
    setGiftCodeInput(cleaned);
    if (!cleaned) {
      setPreviewData({ valid: false, error: 'empty_gift_code' });
      return;
    }
    setPreviewLoading(true);
    try {
      const res = await seasonalRead.previewGiftCode(cleaned);
      setPreviewData(res);
    } catch (err) {
      toast({
        title: t('s3.seasonal.hub.redeemErrorTitle', { defaultValue: 'Could not check gift code' }),
        description: t(mapSeasonalErrorKey(err), { defaultValue: 'Please try again.' }),
        variant: 'destructive',
      });
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleRedeemCode = async () => {
    const cleaned = normalizeGiftCode(giftCodeInput);
    if (!cleaned) return;
    if (!user) {
      toast({
        title: t('s3.seasonal.errors.authentication_required', {
          defaultValue: 'Please sign in first to claim your gift card.',
        }),
      });
      navigate('/auth');
      return;
    }

    setRedeeming(true);
    try {
      const res = await seasonalAction.redeemGiftCode(cleaned);
      toast({
        title: t('s3.seasonal.gift.redeemSuccessTitle', {
          defaultValue: 'Gift Calendar Unlocked!',
        }),
        description: t('s3.seasonal.gift.redeemSuccessBody', {
          defaultValue: 'Your gifted scratch calendar card is ready.',
        }),
      });
      setGiftCodeInput('');
      setPreviewData(null);
      await loadSeasons();
      if (res?.season_slug) {
        navigate(`/seasonal/${res.season_slug}`);
      }
    } catch (err) {
      toast({
        title: t('s3.seasonal.hub.redeemErrorTitle', { defaultValue: 'Could not claim gift code' }),
        description: t(mapSeasonalErrorKey(err), { defaultValue: 'Please check the code and try again.' }),
        variant: 'destructive',
      });
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <>
      <AppHeader />
      <main
        className="seasonal-page"
        dir={dir}
        data-theme={primarySeason?.theme_preset || 'winter_advent'}
      >
        <div className="seasonal-topbar">
          <Link to="/championships" className="seasonal-back-link">
            <ArrowLeft size={14} className="seasonal-back-arrow" aria-hidden="true" />
            <span>{t('s3.seasonal.common.backToChampionships', { defaultValue: 'Championships' })}</span>
          </Link>
          <div className="seasonal-topbar-actions">
            <Link
              to="/weekly-vault"
              className="seasonal-back-link hover:!border-amber-400 dark:hover:!border-amber-400"
            >
              <KeyRound size={14} aria-hidden="true" />
              <span>{t('s3.vault.hubBanner.crossLink', { defaultValue: 'Weekly Vault' })}</span>
            </Link>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadSeasons()}
              disabled={loading}
            >
              <RefreshCw size={14} className={loading ? 'animate-spin me-1.5' : 'me-1.5'} />
              <span>{t('s3.seasonal.common.refresh', { defaultValue: 'Refresh' })}</span>
            </Button>
          </div>
        </div>

        {/* Festive Hero */}
        <section className="seasonal-hero" aria-labelledby="seasonal-hub-title">
          <SeasonalCoverArt
            themePreset={primarySeason?.theme_preset || 'winter_advent'}
            coverImageUrl={primarySeason?.cover_image_url || ''}
          />
          <div className="seasonal-hero-grid">
            <div>
              <span className="seasonal-eyebrow">
                <Sparkles size={14} aria-hidden="true" />
                <span>
                  {t('s3.seasonal.hub.eyebrow', {
                    defaultValue: 'FAMO Seasonal Scratch Calendars',
                  })}
                </span>
              </span>
              <h1 id="seasonal-hub-title">
                {t('s3.seasonal.hub.title', {
                  defaultValue: 'Scratch Daily Windows, Collect Symbols & Gift Friends',
                })}
              </h1>
              <p className="seasonal-hero-sub">
                {t('s3.seasonal.hub.subtitle', {
                  defaultValue:
                    'Two ways to win inside every calendar: instant 3-of-4 matching corners plus cumulative 10-symbol seasonal collections.',
                })}
              </p>
              <div className="seasonal-hero-badges">
                <span className="seasonal-hero-pill">
                  <Gem size={14} aria-hidden="true" />
                  {t('s3.seasonal.hub.pillFreeLoyalty', {
                    defaultValue: '100% Free Loyalty Card · Withdrawable Gems',
                  })}
                </span>
                <span className="seasonal-hero-pill">
                  <Coins size={14} aria-hidden="true" />
                  {t('s3.seasonal.hub.pillCoinsVip', {
                    defaultValue: 'Coins Cards · Gift Coins + VIP Days',
                  })}
                </span>
                <span className="seasonal-hero-pill">
                  <Gift size={14} aria-hidden="true" />
                  {t('s3.seasonal.hub.pillShareable', {
                    defaultValue: 'Shareable Gift Codes',
                  })}
                </span>
              </div>
              <div className="seasonal-hero-cta">
                {primarySeason && (
                  <Button asChild size="lg" className="bg-amber-400 text-slate-950 hover:bg-amber-300 font-bold">
                    <Link to={`/seasonal/${primarySeason.slug}`}>
                      <Sparkles size={16} className="me-2" aria-hidden="true" />
                      <span>
                        {t('s3.seasonal.hub.openFeaturedCta', {
                          title: formatSeasonTitle(primarySeason, isAr),
                          defaultValue: `Open ${formatSeasonTitle(primarySeason, isAr)}`,
                        })}
                      </span>
                    </Link>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  onClick={() => {
                    document.getElementById('seasonal-gift-code-input')?.focus();
                  }}
                >
                  <Ticket size={16} className="me-2" aria-hidden="true" />
                  <span>
                    {t('s3.seasonal.hub.jumpRedeemCta', {
                      defaultValue: 'Redeem Gift Code',
                    })}
                  </span>
                </Button>
              </div>
            </div>

            <div className="seasonal-countdown-panel">
              <div className="seasonal-countdown-head">
                <ShieldCheck size={16} aria-hidden="true" />
                <span>
                  {t('s3.seasonal.hub.safeHybridTitle', {
                    defaultValue: 'Safe Hybrid Dual-Track Clarity',
                  })}
                </span>
              </div>
              <p className="seasonal-countdown-note">
                {t('s3.seasonal.hub.safeHybridBody', {
                  defaultValue:
                    'Free Loyalty cards never cost Coins and reward Withdrawable Gems. Purchased and gifted cards cost Coins and reward Gift Coins plus VIP Days only.',
                })}
              </p>
              <div className="flex flex-wrap gap-2 text-xs text-amber-100/90">
                <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15">
                  {t('s3.seasonal.compliance.ageBadge', { defaultValue: '18+ Only' })}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15">
                  {t('s3.seasonal.compliance.kycShort', { defaultValue: 'KYC for Gem Withdrawals' })}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Safe Hybrid Dual-Track Comparison */}
        <section className="seasonal-section" aria-labelledby="seasonal-tracks-heading">
          <div className="seasonal-section-head">
            <div>
              <h2 id="seasonal-tracks-heading">
                {t('s3.seasonal.tracks.sectionTitle', {
                  defaultValue: 'Two Clear Tracks — Choose Your Card',
                })}
              </h2>
              <p>
                {t('s3.seasonal.tracks.sectionSubtitle', {
                  defaultValue:
                    'Compare Free Loyalty Gem cards and Coins + VIP giftable cards side by side.',
                })}
              </p>
            </div>
          </div>

          <div className="seasonal-tracks-grid">
            <article className="seasonal-track-card seasonal-track-card--loyalty">
              <div className="seasonal-track-top">
                <span className="seasonal-track-badge seasonal-track-badge--loyalty">
                  <Gem size={14} aria-hidden="true" />
                  {t('s3.seasonal.tracks.loyaltyBadge', { defaultValue: '100% Free Entry' })}
                </span>
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  {t('s3.seasonal.tracks.zeroCoins', { defaultValue: '0 Coins' })}
                </span>
              </div>
              <h3>
                {t('s3.seasonal.tracks.loyaltyTitle', {
                  defaultValue: 'Loyalty Free Card · Withdrawable Gems',
                })}
              </h3>
              <ul className="seasonal-track-list">
                <li>
                  <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {t('s3.seasonal.tracks.loyaltyPoint1', {
                      defaultValue: '100% Free to claim — 1 Loyalty card per eligible account each season.',
                    })}
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {t('s3.seasonal.tracks.loyaltyPoint2', {
                      defaultValue:
                        'Awards Withdrawable Gems for 3-of-4 corner matches and cumulative 10-symbol milestones.',
                    })}
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {t('s3.seasonal.tracks.loyaltyPoint3', {
                      defaultValue:
                        'Staff accounts are automatically excluded from Free Loyalty Gem entries for fair play.',
                    })}
                  </span>
                </li>
              </ul>
              <div className="seasonal-kyc-note">
                <span>
                  {t('s3.seasonal.compliance.kycNotice', {
                    defaultValue: '18+ only. Identity verification (KYC) applies before withdrawing Gems.',
                  })}
                </span>
                <Link to="/wallet" className="seasonal-wallet-link">
                  {t('s3.seasonal.compliance.walletLink', { defaultValue: 'Open Wallet' })}
                </Link>
              </div>
            </article>

            <article className="seasonal-track-card seasonal-track-card--premium">
              <div className="seasonal-track-top">
                <span className="seasonal-track-badge seasonal-track-badge--premium">
                  <Coins size={14} aria-hidden="true" />
                  {t('s3.seasonal.tracks.premiumBadge', { defaultValue: 'Coins & VIP Track' })}
                </span>
                <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                  {t('s3.seasonal.tracks.noGemsLabel', { defaultValue: 'Coins + VIP Only' })}
                </span>
              </div>
              <h3>
                {t('s3.seasonal.tracks.premiumTitle', {
                  defaultValue: 'Premium & Gifted Cards · Coins + VIP Days',
                })}
              </h3>
              <ul className="seasonal-track-list">
                <li>
                  <CheckCircle2 size={15} className="text-amber-600 dark:text-amber-400" />
                  <span>
                    {t('s3.seasonal.tracks.premiumPoint1', {
                      defaultValue: 'Unlock with Coins for yourself or send as a personalized gift card.',
                    })}
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={15} className="text-amber-600 dark:text-amber-400" />
                  <span>
                    {t('s3.seasonal.tracks.premiumPoint2', {
                      defaultValue:
                        'Awards Gift Coins and VIP Days ONLY (never Withdrawable Gems).',
                    })}
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={15} className="text-amber-600 dark:text-amber-400" />
                  <span>
                    {t('s3.seasonal.tracks.premiumPoint3External', {
                      coins: Number(1000000).toLocaleString(locale),
                      defaultValue:
                        'Send directly inside FAMO OR create prepaid Gift Coupons for friends outside FAMO — worth up to 1,000,000 Coins + VIP plus a 100% Free Loyalty bonus on joining!',
                    })}
                  </span>
                </li>
              </ul>
              <div className="seasonal-kyc-note">
                <span>
                  {t('s3.seasonal.tracks.walletCoinsHint', {
                    defaultValue: 'Need more Coins to unlock or gift extra seasonal cards?',
                  })}
                </span>
                <Link to="/wallet?tab=coins" className="seasonal-wallet-link">
                  {t('s3.seasonal.tracks.topUpCoinsLink', { defaultValue: 'View Coins in Wallet' })}
                </Link>
              </div>
            </article>
          </div>
        </section>

        {/* Instant Redeem Gift Code Bar */}
        <section className="seasonal-section" aria-labelledby="seasonal-redeem-heading">
          <div className="seasonal-redeem-bar">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 id="seasonal-redeem-heading" className="text-base font-extrabold m-0 flex items-center gap-2">
                  <Ticket size={18} className="text-amber-500" aria-hidden="true" />
                  <span>
                    {t('s3.seasonal.gift.redeemBarTitle', {
                      defaultValue: 'Have a Seasonal Gift Code? (e.g. FAMO-WIN-...)',
                    })}
                  </span>
                </h2>
                <p className="text-xs text-muted-foreground mt-1 mb-0">
                  {t('s3.seasonal.gift.redeemBarSubtitle', {
                    defaultValue:
                      'Preview the sender dedication and redeem your gifted Coins + VIP scratch calendar instantly.',
                  })}
                </p>
              </div>
            </div>

            <form className="seasonal-redeem-form" onSubmit={handlePreviewCode}>
              <Input
                id="seasonal-gift-code-input"
                value={giftCodeInput}
                onChange={(e) => setGiftCodeInput(normalizeGiftCode(e.target.value))}
                placeholder="FAMO-WIN-XXXX-XXXX"
                dir="ltr"
                className="seasonal-redeem-input"
                aria-label={t('s3.seasonal.gift.codeInputAria', {
                  defaultValue: 'Enter seasonal gift code',
                })}
              />
              <Button type="submit" variant="outline" disabled={previewLoading || !giftCodeInput}>
                {previewLoading
                  ? t('s3.seasonal.common.checking', { defaultValue: 'Checking...' })
                  : t('s3.seasonal.gift.previewBtn', { defaultValue: 'Preview Code' })}
              </Button>
              <Button
                type="button"
                disabled={redeeming || !giftCodeInput}
                onClick={() => void handleRedeemCode()}
              >
                {redeeming
                  ? t('s3.seasonal.gift.redeemingBtn', { defaultValue: 'Claiming...' })
                  : t('s3.seasonal.gift.redeemBtn', { defaultValue: 'Redeem Gift Card' })}
              </Button>
            </form>

            {previewData && (
              <div className="seasonal-code-preview" role="status">
                {previewData.valid ? (
                  <>
                    <div className="seasonal-code-preview-meta">
                      <strong className="text-sm flex items-center gap-1.5">
                        <Gift size={15} className="text-amber-600 dark:text-amber-400" />
                        <span>
                          {isAr
                            ? previewData.season_title_ar || previewData.season_title_en
                            : previewData.season_title_en || previewData.season_title_ar}
                        </span>
                      </strong>
                      <span className="text-xs text-muted-foreground">
                        {t('s3.seasonal.gift.fromSenderLabel', {
                          name: previewData.sender_name || '',
                          id: previewData.sender_profile_id || '',
                          defaultValue: `From ${previewData.sender_name || 'Friend'} (#${previewData.sender_profile_id || '—'})`,
                        })}
                        {previewData.dedication_to
                          ? ` · ${t('s3.seasonal.card.dedicationPrefix', {
                              defaultValue: 'To / إلى:',
                            })} ${previewData.dedication_to}`
                          : ''}
                      </span>
                      {previewData.gift_message && (
                        <em className="text-xs">“{previewData.gift_message}”</em>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={redeeming}
                      onClick={() => void handleRedeemCode()}
                    >
                      {t('s3.seasonal.gift.claimNowBtn', { defaultValue: 'Claim Gift Card' })}
                    </Button>
                  </>
                ) : (
                  <div className="flex items-center gap-2 text-xs font-semibold text-destructive">
                    <AlertTriangle size={15} aria-hidden="true" />
                    <span>
                      {t(
                        mapSeasonalErrorKey(
                          previewData.error ||
                            (previewData.status && previewData.status !== 'active'
                              ? `gift_code_${previewData.status}`
                              : 'invalid_gift_code')
                        ),
                        { defaultValue: 'This gift code is unavailable or invalid.' }
                      )}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Calendars Grid */}
        <section className="seasonal-section" aria-labelledby="seasonal-list-heading">
          <div className="seasonal-section-head">
            <div>
              <h2 id="seasonal-list-heading">
                {t('s3.seasonal.hub.calendarsListTitle', {
                  defaultValue: 'Seasonal Scratch Calendars',
                })}
              </h2>
              <p>
                {t('s3.seasonal.hub.calendarsListSubtitle', {
                  defaultValue: 'Select a season to claim your free loyalty card, buy or gift cards, and try the interactive scratch demo.',
                })}
              </p>
            </div>
          </div>

          {loading ? (
            <div className="seasonal-cards-grid">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="seasonal-season-card animate-pulse min-h-[240px]"
                  aria-hidden="true"
                />
              ))}
            </div>
          ) : errorKey ? (
            <div className="seasonal-redeem-bar text-center py-8">
              <p className="text-sm text-destructive font-semibold m-0">
                {t(errorKey, { defaultValue: 'Could not load seasonal calendars.' })}
              </p>
              <div className="flex justify-center">
                <Button type="button" variant="outline" onClick={() => void loadSeasons()}>
                  {t('s3.seasonal.common.retry', { defaultValue: 'Try Again' })}
                </Button>
              </div>
            </div>
          ) : seasons.length === 0 ? (
            <div className="seasonal-redeem-bar text-center py-10">
              <Sparkles size={28} className="mx-auto text-amber-500" aria-hidden="true" />
              <h3 className="text-base font-bold mt-2 mb-1">
                {t('s3.seasonal.hub.emptyTitle', {
                  defaultValue: 'New Seasonal Calendars Coming Soon',
                })}
              </h3>
              <p className="text-sm text-muted-foreground m-0">
                {t('s3.seasonal.hub.emptyBody', {
                  defaultValue: 'Check back soon for upcoming Winter and Ramadan scratch events.',
                })}
              </p>
            </div>
          ) : (
            <div className="seasonal-cards-grid">
              {seasons.map((season) => {
                const isRamadan = season.theme_preset === 'ramadan_lanterns';
                const countdown = formatCountdownParts(
                  season.starts_on,
                  season.today_in_tz,
                  nowMs
                );
                const title = formatSeasonTitle(season, isAr);
                const subtitle = formatSeasonSubtitle(season, isAr);
                return (
                  <article
                    key={season.id}
                    className={`seasonal-season-card ${
                      isRamadan
                        ? 'seasonal-season-card--ramadan'
                        : 'seasonal-season-card--winter'
                    }`}
                  >
                    <div className="seasonal-season-card-head">
                      <div className="flex items-center gap-2 flex-wrap">
                        <SeasonStatusPill status={season.status} t={t} langOpts={langOpts} />
                        <span className="seasonal-status-pill">
                          {isRamadan ? (
                            <Moon size={12} aria-hidden="true" />
                          ) : (
                            <Snowflake size={12} aria-hidden="true" />
                          )}
                          <span>
                            {t('s3.seasonal.hub.daysCountPill', {
                              count: season.days_count,
                              defaultValue: `${season.days_count} Windows`,
                            })}
                          </span>
                        </span>
                      </div>
                      {Number(season.my_cards_count || 0) > 0 && (
                        <span className="seasonal-track-badge seasonal-track-badge--loyalty">
                          {t('s3.seasonal.hub.myCardsCount', {
                            count: season.my_cards_count,
                            defaultValue: `${season.my_cards_count} Card(s)`,
                          })}
                        </span>
                      )}
                    </div>

                    <div>
                      <h3>{title}</h3>
                      {subtitle && <p className="mt-1.5">{subtitle}</p>}
                    </div>

                    <div className="seasonal-season-stats">
                      <div className="seasonal-season-stat">
                        <span>
                          {t('s3.seasonal.tracks.loyaltyShortLabel', {
                            defaultValue: 'Free Loyalty',
                          })}
                        </span>
                        <strong>
                          {season.loyalty_enabled
                            ? t('s3.seasonal.tracks.freeGemsValue', {
                                defaultValue: '0 Coins · Gems',
                              })
                            : t('s3.seasonal.status.unavailable', { defaultValue: 'Paused' })}
                        </strong>
                      </div>
                      <div className="seasonal-season-stat">
                        <span>
                          {t('s3.seasonal.tracks.premiumShortLabel', {
                            defaultValue: 'Coins & VIP Card',
                          })}
                        </span>
                        <strong dir="ltr">
                          {Number(season.premium_price_coins || 0).toLocaleString(locale)}{' '}
                          {t('s3.seasonal.common.coinsUnit', { defaultValue: 'Coins' })}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-muted-foreground pt-1 border-t border-border/60">
                      <span dir="ltr">
                        {season.starts_on} → {season.ends_on}
                      </span>
                      {!countdown.started && (
                        <span className="font-bold text-amber-600 dark:text-amber-400">
                          {t('s3.seasonal.hub.startsInShort', {
                            days: countdown.days,
                            hours: countdown.hours,
                            defaultValue: `Starts in ${countdown.days}d ${countdown.hours}h`,
                          })}
                        </span>
                      )}
                    </div>

                    <Button asChild className="w-full mt-auto">
                      <Link to={`/seasonal/${season.slug}`}>
                        <span>
                          {t('s3.seasonal.hub.openCalendarBtn', {
                            defaultValue: 'Open Calendar & Demo',
                          })}
                        </span>
                      </Link>
                    </Button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </>
  );
}
