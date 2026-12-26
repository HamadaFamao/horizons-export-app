import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { payoutProgress, reportTotals } from '@/lib/familyFinance';
import './family-management.css';

const formatGemsValue = (value, locale) => Number(value || 0).toLocaleString(locale);
const usd = value => value == null ? '—' : `$${Number(value).toFixed(2)}`;

export function FamilyPayoutTiers({ tiers, balance }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const gems = value => formatGemsValue(value, locale);
  const p = payoutProgress(tiers, balance);
  return (
    <section className="rounded-2xl border bg-white p-4" aria-labelledby="family-payout-title" dir={i18n.dir()}>
      <h3 id="family-payout-title" className="font-semibold mb-3">{t('s4.familyCore.finance.payoutTiersTitle')}</h3>
      {!p.ordered.length ? <p>{t('s4.familyCore.finance.tiersUnavailable')}</p> : (
        <>
          <div className="family-finance-grid">
            <article className="family-finance-card">
              <h4>{t('s4.familyCore.finance.currentTier')}</h4>
              <p className="text-2xl font-bold">{usd(p.current?.payout_usd)}</p>
              <p className="text-sm mt-2">
                {p.current
                  ? t('s4.familyCore.finance.gemsRequired', { gems: gems(p.current.min_gems) })
                  : t('s4.familyCore.finance.workingTowardFirstTier')}
              </p>
              <p className="text-sm mt-1">
                {t('s4.familyCore.finance.currentBalanceLabel')}{' '}
                <strong>{t('s4.familyCore.finance.gemsAmount', { gems: gems(p.amount) })}</strong>
              </p>
            </article>
            <article className="family-finance-card">
              <h4>{p.next ? t('s4.familyCore.finance.nextTier') : t('s4.familyCore.finance.highestTier')}</h4>
              <p className="text-2xl font-bold">{usd((p.next || p.current)?.payout_usd)}</p>
              <p className="text-sm mt-2">
                {p.next
                  ? t('s4.familyCore.finance.gemsRequired', { gems: gems(p.next.min_gems) })
                  : t('s4.familyCore.finance.highestRewardReached')}
              </p>
              <progress max="100" value={p.percent} aria-label={t('s4.familyCore.finance.progressAria')} />
              <p className="text-sm">
                {p.next
                  ? t('s4.familyCore.finance.moreGemsToUnlock', { gems: gems(p.remaining) })
                  : t('s4.familyCore.finance.highestTierReached')}
              </p>
            </article>
          </div>
          <details className="mt-4">
            <summary className="text-sm cursor-pointer text-stone-600">{t('s4.familyCore.finance.viewAllTiers')}</summary>
            <div className="family-finance-grid mt-3">
              {p.ordered.map(tier => (
                <div className="family-finance-card" key={tier.id || tier.min_gems}>
                  <strong>{usd(tier.payout_usd)}</strong>
                  <p className="text-sm">{t('s4.familyCore.finance.fromGems', { gems: gems(tier.min_gems) })}</p>
                </div>
              ))}
            </div>
          </details>
          <p className="text-xs text-slate-500 mt-3">{t('s4.familyCore.finance.lockedBalanceNote')}</p>
        </>
      )}
    </section>
  );
}

export function FamilyEarningsReport({ rows, cycle, onOpenLedger = null }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const gems = value => formatGemsValue(value, 'en-US');
  const totals = reportTotals(rows);
  const cycleLabel = cycle?.cycle_month
    ? new Date(cycle.cycle_month).toLocaleDateString(locale, { month: 'long', year: 'numeric' })
    : t('s4.familyCore.finance.noOpenCycle');
  const summaryCards = [
    ['total', t('s4.familyCore.finance.totalEarnings'), totals.total],
    ['commission', t('s4.familyCore.finance.totalCommission'), totals.commission],
    ['withdrawable', t('s4.familyCore.finance.totalWithdrawable'), totals.withdrawable],
  ];
  return (
    <>
      <p className="text-sm text-slate-500 mb-3">
        {t('s4.familyCore.finance.liveBalancesSummary', { cycle: cycleLabel })}
      </p>
      <div className="family-report-totals" aria-label={t('s4.familyCore.finance.reportTotalsAria')} dir={i18n.dir()}>
        {summaryCards.map(([key, label, value]) => (
          <div className="family-finance-card" key={key}>
            <p className="text-xs text-slate-500">{label}</p>
            <strong>{t('s4.familyCore.finance.gemsAmount', { gems: gems(value) })}</strong>
          </div>
        ))}
      </div>
      {!rows.length && <p>{t('s4.familyCore.finance.noMemberEarnings')}</p>}
      <div className="family-report-grid" dir={i18n.dir()}>
        {rows.map(row => (
          <article className="family-report-card" key={row.user_id}>
            <header className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <Link className="font-semibold" to={`/user/${row.profile_id || row.user_id}`}>{row.name}</Link>
                <p className="text-xs text-slate-500">
                  #{row.profile_id || '—'} ·{' '}
                  {t('phase21.withdrawals.independent_member_status', {
                    defaultValue: 'Independent Member Withdrawal',
                  })}
                </p>
              </div>
              {onOpenLedger && (
                <button
                  type="button"
                  onClick={() => onOpenLedger(row)}
                  className="shrink-0 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200"
                >
                  {isAr ? 'سجل المحفظة' : 'Wallet Ledger'}
                </button>
              )}
            </header>
            <dl>
              <div>
                <dt>{t('s4.familyCore.finance.currentEarnings')}</dt>
                <dd>{t('s4.familyCore.finance.gemsAmount', { gems: gems(row.total) })}</dd>
              </div>
              <div>
                <dt>{t('s4.familyCore.finance.commission')}</dt>
                <dd>{t('s4.familyCore.finance.gemsAmount', { gems: gems(row.agentShare) })}</dd>
                <small>{t('s4.familyCore.finance.pricedAtFamilyTier')}</small>
              </div>
              <div>
                <dt>{t('s4.familyCore.finance.withdrawable')}</dt>
                <dd>{t('s4.familyCore.finance.gemsAmount', { gems: gems(row.withdrawable) })}</dd>
                <small>{usd(row.memberUsd)}</small>
              </div>
              <div>
                <dt>{t('s4.familyCore.finance.status')}</dt>
                <dd>
                  {row.withdrawable > 0
                    ? t('s4.familyCore.finance.balanceAvailable')
                    : t('s4.familyCore.finance.belowPayoutThreshold')}
                </dd>
              </div>
              <div>
                <dt>{t('s4.familyCore.finance.cycle')}</dt>
                <dd>{cycleLabel}</dd>
              </div>
              <div>
                <dt>{t('s4.familyCore.finance.total')}</dt>
                <dd>{t('s4.familyCore.finance.gemsAmount', { gems: gems(row.total) })}</dd>
              </div>
            </dl>
            <details>
              <summary>{t('s4.familyCore.finance.earningsBreakdown')}</summary>
              <dl>
                <div><dt>{t('s4.familyCore.finance.beforeJoining')}</dt><dd>{gems(row.before)}</dd></div>
                <div><dt>{t('s4.familyCore.finance.carriedOver')}</dt><dd>{gems(row.carried)}</dd></div>
                <div><dt>{t('s4.familyCore.finance.afterJoining')}</dt><dd>{gems(row.after)}</dd></div>
              </dl>
            </details>
          </article>
        ))}
      </div>
    </>
  );
}
