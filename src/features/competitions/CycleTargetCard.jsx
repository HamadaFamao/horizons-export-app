import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Target,
  Coins,
  Gift,
  Mic,
  Radio,
  Film,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Crown,
  TrendingUp,
} from 'lucide-react';
import { useCompetition } from './CompetitionContext';
import { parseEconomics } from './cycle-target';
import { getSeriesHorizonKind, isBroadcaster, isCoinScored, isVideoCreator, isVoiceRooms, safeArtwork } from './model';
import './competition-admin-details.css';

const CIRCULATED_COINS_KEY_BY_HORIZON = {
  daily: 's3.competitions.target.dailyCirculatedCoins',
  weekly: 's3.competitions.target.weeklyCirculatedCoins',
  monthly: 's3.competitions.target.monthlyCirculatedCoins',
  yearly: 's3.competitions.target.yearlyCirculatedCoins',
};

export default function CycleTargetCard({ cycle, savedCycle, giftCatalog = [] }) {
  const { arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const isAr = arabic || i18n.language?.startsWith('ar');
  const locale = i18n.resolvedLanguage || i18n.language || (isAr ? 'ar' : 'en');

  const eco = parseEconomics(savedCycle, cycle);
  const q = eco.q;
  const fmt = v => (v == null ? '—' : BigInt(v).toLocaleString(locale));
  const usd = (v, d = 4) =>
    v == null || !Number.isFinite(Number(v))
      ? '—'
      : new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: 'USD',
          minimumFractionDigits: d,
          maximumFractionDigits: d,
        }).format(Number(v));

  const grandMode = isCoinScored(cycle);
  const voiceRoomsMode = isVoiceRooms(cycle);
  const broadcasterMode = isBroadcaster(cycle);
  const creatorMode = isVideoCreator(cycle);
  const honorsTrackMode = broadcasterMode || creatorMode;
  const horizonKind = getSeriesHorizonKind(cycle?.competition_type);
  const circulatedCoinsKey = voiceRoomsMode
    ? 's3.competitions.target.dailyCirculatedCoins'
    : (CIRCULATED_COINS_KEY_BY_HORIZON[horizonKind] || 's3.competitions.target.weeklyCirculatedCoins');
  const trackCoinsOn = honorsTrackMode && (eco.livePrizeCoins > 0n || (eco.unchanged && eco.coinsEnabled));
  const trackHonorsOnly = honorsTrackMode && !trackCoinsOn;
  const qualifiedCount = eco.qualifiedRoomsCount ?? 0;
  const qualifiedTrackParticipants = creatorMode
    ? (eco.qualifiedCreatorsCount ?? 0)
    : (eco.qualifiedBroadcastersCount ?? 0);
  const activeTrackParticipants = creatorMode
    ? (eco.activeCreatorsCount ?? 0)
    : (eco.activeBroadcastersCount ?? 0);
  const gift = cycle.gift_snapshot || giftCatalog.find(g => String(g.id) === String(cycle.featured_gift_id)) || {};
  const giftName = isAr ? (gift.name_ar || gift.name_en) : (gift.name_en || gift.name_ar);
  const art = safeArtwork(gift.icon_url);
  const title = t('s3.competitions.target.title', langOpts);
  const coinsUnit = t('s3.competitions.target.coinsUnit', langOpts);

  const ready = eco.unchanged && (eco.isV2 || eco.isV1) && q?.status === 'ready' && eco.target != null;

  const profitBadgeMap = {
    covered_profit: {
      cls: 'is-profit',
      Icon: CheckCircle2,
      text: t('s3.competitions.target.statusProfitCovered', langOpts),
    },
    expense_gap: {
      cls: 'is-gap',
      Icon: TrendingUp,
      text: t('s3.competitions.target.statusExpenseGap', langOpts),
    },
    zero_coin_prizes: {
      cls: 'is-zero',
      Icon: Sparkles,
      text: t('s3.competitions.target.statusZeroCoinPrizes', langOpts),
    },
    negative_margin_expense: {
      cls: 'is-expense',
      Icon: AlertTriangle,
      text: t('s3.competitions.target.statusNegativeExpense', langOpts),
    },
  };
  const profitBadge = eco.profitStatus ? profitBadgeMap[eco.profitStatus] : null;

  const unavailableNote = !eco.unchanged
    ? t('s3.competitions.target.saveAndRefresh', langOpts)
    : q?.status === 'non_positive_margin'
      ? t('s3.competitions.target.nonPositiveMargin', langOpts)
      : q?.status === 'no_coin_prizes'
        ? t('s3.competitions.target.noCoinPrizes', langOpts)
        : t('s3.competitions.target.pricingIncomplete', langOpts);

  return (
    <section className="champ-cycle-target" aria-label={title} data-testid="cycle-target">
      <header>
        <span className="champ-cycle-target-icon">
          {grandMode ? <Crown size={22} /> : voiceRoomsMode ? <Mic size={22} /> : creatorMode ? <Film size={22} /> : broadcasterMode ? <Radio size={22} /> : <Target size={23} />}
        </span>
        <div>
          <h3>{title}</h3>
          <p>
            {grandMode
              ? t('s3.competitions.target.grandSubtitle', langOpts)
              : voiceRoomsMode
                ? t('s3.competitions.target.voiceRoomsSubtitle', langOpts)
                : creatorMode
                  ? t('s3.competitions.target.creatorsSubtitle', langOpts)
                  : broadcasterMode
                    ? t('s3.competitions.target.broadcastersSubtitle', langOpts)
                    : t('s3.competitions.target.subtitle', langOpts)}
          </p>
        </div>
      </header>

      <p className="champ-cycle-target-title">{cycle.title}</p>

      {honorsTrackMode ? (
        <>
          <div
            className={`champ-target-status-pill ${trackHonorsOnly ? 'is-honors' : 'is-coins-on'}`}
            data-broadcaster-economy={broadcasterMode ? (trackHonorsOnly ? 'honors_only' : 'coins_enabled') : undefined}
            data-creator-economy={creatorMode ? (trackHonorsOnly ? 'honors_only' : 'coins_enabled') : undefined}
          >
            {trackHonorsOnly ? <Sparkles size={15} aria-hidden="true" /> : <Coins size={15} aria-hidden="true" />}
            <span>
              {trackHonorsOnly
                ? t('s3.competitions.target.honorsOnlyBadge', langOpts)
                : t('s3.competitions.target.coinsEnabledBadge', langOpts)}
            </span>
          </div>
          {trackCoinsOn && eco.unchanged && profitBadge && eco.profitStatus !== 'zero_coin_prizes' && (
            <div className={`champ-target-status-pill ${profitBadge.cls}`} data-profit-status={eco.profitStatus}>
              <profitBadge.Icon size={15} aria-hidden="true" />
              <span>{profitBadge.text}</span>
            </div>
          )}
        </>
      ) : profitBadge && (
        <div className={`champ-target-status-pill ${profitBadge.cls}`} data-profit-status={eco.profitStatus}>
          <profitBadge.Icon size={15} aria-hidden="true" />
          <span>{profitBadge.text}</span>
        </div>
      )}

      {grandMode ? (
        <>
          <div className="champ-target-stats">
            <div>
              <Coins size={20} />
              <span>{t(circulatedCoinsKey, langOpts)}</span>
              <strong data-testid="target-circulated-coins">
                <bdi>{fmt(eco.circulatedCoins ?? 0n)}</bdi> <small>{coinsUnit}</small>
              </strong>
              {q?.sent_gross_usd != null && (
                <small>{t('s3.competitions.target.referenceValueAmount', { amount: usd(q.sent_gross_usd, 2), ...langOpts })}</small>
              )}
            </div>
            <div>
              <Gift size={20} />
              <span>{t('s3.competitions.target.paidGiftsAccepted', langOpts)}</span>
              <strong data-testid="target-sent-gifts">
                <bdi>{fmt(eco.sent ?? 0n)}</bdi> <small>{t('s3.competitions.target.giftsUnit', langOpts)}</small>
              </strong>
              <small>{t('s3.competitions.target.allPaidGiftsBadge', langOpts)}</small>
            </div>
          </div>

          {q && q.sent_net_profit_usd != null && (
            <div className="champ-target-cost-breakdown">
              <div>
                <span>{t('s3.competitions.target.sentGrossRevenue', langOpts)}</span>
                <strong dir="ltr">{usd(q.sent_gross_usd, 2)}</strong>
              </div>
              <div>
                <span>{t('s3.competitions.target.hostWithdrawalsLabel', langOpts)}</span>
                <strong dir="ltr">− {usd(q.sent_withdrawal_usd, 2)}</strong>
              </div>
              <div>
                <span>{t('s3.competitions.target.agencyShareLabel', langOpts)}</span>
                <strong dir="ltr">− {usd(q.sent_agency_usd, 2)}</strong>
              </div>
              <div className="champ-target-net">
                <span>{t('s3.competitions.target.netPlatformMargin', langOpts)}</span>
                <strong data-testid="target-net" dir="ltr">{usd(q.sent_net_profit_usd, 2)}</strong>
              </div>
            </div>
          )}

          <p className="champ-cycle-target-note" role="status">
            {t('s3.competitions.target.grandZeroLossNote', langOpts)}
          </p>
        </>
      ) : voiceRoomsMode ? (
        <>
          <div className="champ-target-stats">
            <div>
              <Coins size={20} />
              <span>{t('s3.competitions.target.totalCoinPrizes', langOpts)}</span>
              <strong data-testid="target-prizes">
                <bdi>{fmt(eco.livePrizeCoins)}</bdi> <small>{coinsUnit}</small>
              </strong>
              {eco.unchanged && q?.prize_value_usd != null && (
                <small>{t('s3.competitions.target.referenceValueAmount', { amount: usd(q.prize_value_usd, 2), ...langOpts })}</small>
              )}
            </div>
            <div>
              <Mic size={20} />
              <span>{t('s3.competitions.target.qualifiedRoomsLabel', langOpts)}</span>
              <strong data-testid="target-qualified-rooms">
                <bdi>{qualifiedCount.toLocaleString(locale)}</bdi>
              </strong>
              <small>{t('s3.competitions.target.qualifiedRoomsHint', { count: qualifiedCount.toLocaleString(locale), ...langOpts })}</small>
            </div>
          </div>

          {q && q.sent_net_profit_usd != null && (
            <div className="champ-target-cost-breakdown">
              <div>
                <span>{t(circulatedCoinsKey, langOpts)}</span>
                <strong data-testid="target-circulated-coins">
                  <bdi>{fmt(eco.circulatedCoins ?? 0n)}</bdi> <small>{coinsUnit}</small>
                </strong>
              </div>
              <div>
                <span>{t('s3.competitions.target.sentGrossRevenue', langOpts)}</span>
                <strong dir="ltr">{usd(q.sent_gross_usd, 2)}</strong>
              </div>
              <div>
                <span>{t('s3.competitions.target.hostWithdrawalsLabel', langOpts)}</span>
                <strong dir="ltr">− {usd(q.sent_withdrawal_usd, 2)}</strong>
              </div>
              <div>
                <span>{t('s3.competitions.target.agencyShareLabel', langOpts)}</span>
                <strong dir="ltr">− {usd(q.sent_agency_usd, 2)}</strong>
              </div>
              <div className="champ-target-net">
                <span>{t('s3.competitions.target.netPlatformMargin', langOpts)}</span>
                <strong data-testid="target-net" dir="ltr">{usd(q.sent_net_profit_usd, 2)}</strong>
              </div>
            </div>
          )}

          {eco.sentNetProfitUsd != null && eco.prizeValueUsd != null && eco.livePrizeCoins > 0n && (
            <div className={`champ-target-balance ${eco.netBalanceUsd >= 0 ? 'is-profit' : 'is-expense'}`}>
              <div>
                <span>{t('s3.competitions.target.currentNetRevenueLabel', langOpts)}</span>
                <strong dir="ltr">{usd(eco.sentNetProfitUsd, 2)}</strong>
              </div>
              <div>
                <span>{t('s3.competitions.target.vsPrizeCostLabel', langOpts)}</span>
                <strong dir="ltr">{usd(eco.netBalanceUsd, 2)}</strong>
              </div>
            </div>
          )}

          {(!eco.unchanged || q?.status === 'unavailable') && (
            <p className="champ-cycle-target-note" role="status">
              {!eco.unchanged
                ? t('s3.competitions.target.saveAndRefresh', langOpts)
                : t('s3.competitions.target.pricingIncomplete', langOpts)}
            </p>
          )}
        </>
      ) : honorsTrackMode ? (
        <>
          <div className="champ-target-stats">
            <div>
              <Coins size={20} />
              <span>{t('s3.competitions.target.totalCoinPrizes', langOpts)}</span>
              <strong data-testid="target-prizes">
                <bdi>{fmt(eco.livePrizeCoins)}</bdi> <small>{coinsUnit}</small>
              </strong>
              {trackHonorsOnly ? (
                <small>{t('s3.competitions.target.statusZeroCoinPrizes', langOpts)}</small>
              ) : (
                eco.unchanged && q?.prize_value_usd != null && (
                  <small>{t('s3.competitions.target.referenceValueAmount', { amount: usd(q.prize_value_usd, 2), ...langOpts })}</small>
                )
              )}
            </div>
            <div>
              {creatorMode ? <Film size={20} /> : <Radio size={20} />}
              <span>
                {t(
                  creatorMode
                    ? 's3.competitions.target.qualifiedCreatorsLabel'
                    : 's3.competitions.target.qualifiedBroadcastersLabel',
                  langOpts
                )}
              </span>
              <strong data-testid={creatorMode ? 'target-qualified-creators' : 'target-qualified-broadcasters'}>
                <bdi>{qualifiedTrackParticipants.toLocaleString(locale)}</bdi>
              </strong>
              <small>
                {t(
                  creatorMode
                    ? 's3.competitions.target.qualifiedCreatorsHint'
                    : 's3.competitions.target.qualifiedBroadcastersHint',
                  {
                    qualified: qualifiedTrackParticipants.toLocaleString(locale),
                    active: activeTrackParticipants.toLocaleString(locale),
                    ...langOpts,
                  }
                )}
              </small>
            </div>
          </div>

          {q && q.sent_net_profit_usd != null && (
            <div className="champ-target-cost-breakdown">
              <div>
                <span>{t('s3.competitions.admin.ops.metricCoinsCirculated', langOpts)}</span>
                <strong data-testid="target-circulated-coins">
                  <bdi>{fmt(eco.circulatedCoins ?? 0n)}</bdi> <small>{coinsUnit}</small>
                </strong>
              </div>
              <div>
                <span>{t('s3.competitions.target.sentGrossRevenue', langOpts)}</span>
                <strong dir="ltr">{usd(q.sent_gross_usd, 2)}</strong>
              </div>
              <div>
                <span>{t('s3.competitions.target.hostWithdrawalsLabel', langOpts)}</span>
                <strong dir="ltr">− {usd(q.sent_withdrawal_usd, 2)}</strong>
              </div>
              <div>
                <span>{t('s3.competitions.target.agencyShareLabel', langOpts)}</span>
                <strong dir="ltr">− {usd(q.sent_agency_usd, 2)}</strong>
              </div>
              <div className="champ-target-net">
                <span>{t('s3.competitions.target.netPlatformMargin', langOpts)}</span>
                <strong data-testid="target-net" dir="ltr">{usd(q.sent_net_profit_usd, 2)}</strong>
              </div>
            </div>
          )}

          {trackCoinsOn && eco.sentNetProfitUsd != null && eco.prizeValueUsd != null && eco.livePrizeCoins > 0n && (
            <div className={`champ-target-balance ${eco.netBalanceUsd >= 0 ? 'is-profit' : 'is-expense'}`}>
              <div>
                <span>{t('s3.competitions.target.currentNetRevenueLabel', langOpts)}</span>
                <strong dir="ltr">{usd(eco.sentNetProfitUsd, 2)}</strong>
              </div>
              <div>
                <span>{t('s3.competitions.target.vsPrizeCostLabel', langOpts)}</span>
                <strong dir="ltr">{usd(eco.netBalanceUsd, 2)}</strong>
              </div>
            </div>
          )}

          {trackHonorsOnly && (
            <p className="champ-cycle-target-note" role="status">
              {t(
                creatorMode
                  ? 's3.competitions.creators.optionalCoinsDisabledHint'
                  : 's3.competitions.broadcasters.optionalCoinsDisabledHint',
                langOpts
              )}
            </p>
          )}

          {(!eco.unchanged || q?.status === 'unavailable') && (
            <p className="champ-cycle-target-note" role="status">
              {!eco.unchanged
                ? t('s3.competitions.target.saveAndRefresh', langOpts)
                : t('s3.competitions.target.pricingIncomplete', langOpts)}
            </p>
          )}
        </>
      ) : (
        <>
          <div className="champ-target-stats">
            <div>
              <Coins size={20} />
              <span>{t('s3.competitions.target.totalCoinPrizes', langOpts)}</span>
              <strong data-testid="target-prizes">
                <bdi>{fmt(eco.livePrizeCoins)}</bdi> <small>{coinsUnit}</small>
              </strong>
              {eco.unchanged && q?.prize_value_usd != null && (
                <small>{t('s3.competitions.target.referenceValueAmount', { amount: usd(q.prize_value_usd, 2), ...langOpts })}</small>
              )}
            </div>
            <div>
              {art ? <img src={art} alt="" /> : <Gift size={20} />}
              <span>{t('s3.competitions.target.giftPrice', langOpts)}</span>
              <strong data-testid="target-price">
                <bdi>{fmt(gift.cost)}</bdi> <small>{coinsUnit}</small>
              </strong>
              <small>{giftName}</small>
            </div>
          </div>

          {eco.unchanged && q?.gross_usd_per_gift != null && (
            <div className="champ-target-cost-breakdown">
              <div>
                <span>{t('s3.competitions.target.giftReferenceValue', langOpts)}</span>
                <strong dir="ltr">{usd(q.gross_usd_per_gift)}</strong>
              </div>
              {q.host_withdrawal_usd_per_gift != null && (
                <div>
                  <span>{t('s3.competitions.target.hostWithdrawalPerGift', langOpts)}</span>
                  <strong dir="ltr">− {usd(q.host_withdrawal_usd_per_gift)}</strong>
                </div>
              )}
              {q.agency_reserve_usd_per_gift != null ? (
                <div>
                  <span>{t('s3.competitions.target.agencySharePerGift', langOpts)}</span>
                  <strong dir="ltr">− {usd(q.agency_reserve_usd_per_gift)}</strong>
                </div>
              ) : (
                <div>
                  <span>{t('s3.competitions.target.withdrawalReserve', langOpts)}</span>
                  <strong dir="ltr">− {usd(q.withdrawal_reserve_usd_per_gift)}</strong>
                </div>
              )}
              <div className="champ-target-net">
                <span>{t('s3.competitions.target.estimatedNetPerGift', langOpts)}</span>
                <strong data-testid="target-net" dir="ltr">{usd(q.net_usd_per_gift)}</strong>
              </div>
            </div>
          )}

          {ready ? (
            <>
              <div className="champ-target-goal">
                <span>{t('s3.competitions.target.conservativeTarget', langOpts)}</span>
                <strong data-testid="target-goal">
                  <bdi>{fmt(eco.target)}</bdi> <small>{t('s3.competitions.target.giftsUnit', langOpts)}</small>
                </strong>
                <p>{t('s3.competitions.target.formulaHint', langOpts)}</p>
                {eco.standardTarget != null && eco.standardTarget !== eco.target && (
                  <small className="champ-target-standard-note">
                    {t('s3.competitions.target.directHostBreakEvenHint', {
                      count: fmt(eco.standardTarget),
                      ...langOpts,
                    })}
                  </small>
                )}
              </div>

              <div className="champ-target-progress">
                <span>{t('s3.competitions.target.acceptedGifts', langOpts)}</span>
                <strong className="champ-target-ratio" data-testid="target-ratio" dir="ltr">
                  {fmt(eco.sent)} <small>/ {fmt(eco.target)}</small>
                </strong>
                {eco.sent != null ? (
                  <>
                    <span className="champ-target-percent" dir="ltr">{eco.percent.toFixed(1)}%</span>
                    <div
                      className="champ-cycle-target-track"
                      role="progressbar"
                      aria-label={t('s3.competitions.target.progressAria', langOpts)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={eco.percent}
                    >
                      <span style={{ width: `${eco.percent}%` }} />
                    </div>
                    <div className="champ-target-remaining" role="status">
                      <strong data-testid="target-remaining">{fmt(eco.remaining)}</strong>
                      <span>
                        {eco.remaining === 0n
                          ? t('s3.competitions.target.targetReached', langOpts)
                          : t('s3.competitions.target.giftsRemaining', langOpts)}
                      </span>
                    </div>
                  </>
                ) : (
                  <p role="status">{t('s3.competitions.target.verifiedTotalUnavailable', langOpts)}</p>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="champ-target-progress champ-target-progress--compact">
                <span>{t('s3.competitions.target.sentSoFarOnly', langOpts)}</span>
                <strong className="champ-target-ratio" data-testid="target-sent-only" dir="ltr">
                  {fmt(eco.sent ?? 0n)} <small>{t('s3.competitions.target.giftsUnit', langOpts)}</small>
                </strong>
              </div>
              <p className="champ-cycle-target-note" role="status">{unavailableNote}</p>
            </>
          )}

          {eco.sentNetProfitUsd != null && eco.prizeValueUsd != null && eco.livePrizeCoins > 0n && (
            <div className={`champ-target-balance ${eco.netBalanceUsd >= 0 ? 'is-profit' : 'is-expense'}`}>
              <div>
                <span>{t('s3.competitions.target.currentNetRevenueLabel', langOpts)}</span>
                <strong dir="ltr">{usd(eco.sentNetProfitUsd, 2)}</strong>
              </div>
              <div>
                <span>{t('s3.competitions.target.vsPrizeCostLabel', langOpts)}</span>
                <strong dir="ltr">{usd(eco.netBalanceUsd, 2)}</strong>
              </div>
            </div>
          )}

          {eco.unchanged && q?.gift_gems != null && (
            <details className="champ-target-assumptions">
              <summary>{t('s3.competitions.target.assumptionsSummary', langOpts)}</summary>
              <p>
                {t('s3.competitions.target.assumptionsPerGift', {
                  giftGems: fmt(q.gift_gems),
                  familyGems: fmt(q.family_reserve_gems),
                  ...langOpts,
                })}
              </p>
              <p>
                {t('s3.competitions.target.conversionPrefix', langOpts)}{' '}
                <bdi>{t('s3.competitions.target.coinConversion', { rate: usd(q.usd_per_coin, 6), ...langOpts })}</bdi> ·{' '}
                <bdi>{t('s3.competitions.target.gemConversion', { rate: usd(q.max_usd_per_gem, 6), ...langOpts })}</bdi>
              </p>
              <p>{t('s3.competitions.target.assumptionsCatalogNote', langOpts)}</p>
            </details>
          )}
        </>
      )}

      <footer>{t('s3.competitions.target.footer', langOpts)}</footer>
    </section>
  );
}
