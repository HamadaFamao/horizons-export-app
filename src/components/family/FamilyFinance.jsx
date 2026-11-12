import React from 'react';
import { Link } from 'react-router-dom';
import { payoutProgress, reportTotals } from '@/lib/familyFinance';
import './family-management.css';
const gems = value => Number(value || 0).toLocaleString();
const usd = value => value == null ? '—' : `$${Number(value).toFixed(2)}`;

export function FamilyPayoutTiers({ tiers, balance }) {
  const p = payoutProgress(tiers, balance);
  return <section className="rounded-2xl border bg-white p-4" aria-labelledby="family-payout-title">
    <h3 id="family-payout-title" className="font-semibold mb-3">Payout Tiers</h3>
    {!p.ordered.length ? <p>Tiers are currently unavailable.</p> : <>
      <div className="family-finance-grid">
        <article className="family-finance-card"><h4>Current Tier</h4><p className="text-2xl font-bold">{usd(p.current?.payout_usd)}</p><p className="text-sm mt-2">{p.current ? `${gems(p.current.min_gems)} gems required` : 'Working toward your first tier'}</p><p className="text-sm mt-1">Current balance: <strong>{gems(p.amount)} gems</strong></p></article>
        <article className="family-finance-card"><h4>{p.next ? 'Next Tier' : 'Highest Tier'}</h4><p className="text-2xl font-bold">{usd((p.next || p.current)?.payout_usd)}</p><p className="text-sm mt-2">{p.next ? `${gems(p.next.min_gems)} gems required` : 'You have reached the highest reward.'}</p><progress max="100" value={p.percent} aria-label="Progress to next payout tier" /><p className="text-sm">{p.next ? `${gems(p.remaining)} more gems to unlock` : 'Highest tier reached'}</p></article>
      </div>
      <details className="mt-4"><summary className="text-sm cursor-pointer text-stone-600">View all payout tiers</summary><div className="family-finance-grid mt-3">{p.ordered.map(tier => <div className="family-finance-card" key={tier.id || tier.min_gems}><strong>{usd(tier.payout_usd)}</strong><p className="text-sm">From {gems(tier.min_gems)} gems</p></div>)}</div></details>
      <p className="text-xs text-slate-500 mt-3">Based on your locked withdrawal balance. Unused gems carry over.</p>
    </>}
  </section>;
}

export function FamilyEarningsReport({ rows, cycle, familyName }) {
  const totals = reportTotals(rows);
  const cycleLabel = cycle?.cycle_month ? new Date(cycle.cycle_month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : 'No open cycle';
  return <>
    <p className="text-sm text-slate-500 mb-3">Live member balances · {cycleLabel}. Commission uses eligible earnings after joining.</p>
    <div className="family-report-totals" aria-label="Report totals">
      {[['Total earnings', totals.total], ['Total commission', totals.commission], ['Total withdrawable', totals.withdrawable]].map(([label, value]) => <div className="family-finance-card" key={label}><p className="text-xs text-slate-500">{label}</p><strong>{gems(value)} gems</strong></div>)}
    </div>
    {!rows.length && <p>No member earnings to show yet.</p>}
    <div className="family-report-grid">{rows.map(row => <article className="family-report-card" key={row.user_id}>
      <header><Link className="font-semibold" to={`/user/${row.profile_id || row.user_id}`}>{row.name}</Link><p className="text-xs text-slate-500">#{row.profile_id || '—'} · {row.method === 'self' ? 'Self withdrawal' : `Through ${familyName}`}</p></header>
      <dl><div><dt>Current Earnings</dt><dd>{gems(row.total)} gems</dd></div><div><dt>Commission</dt><dd>{gems(row.agentShare)} gems</dd><small>Priced at the family tier</small></div><div><dt>Withdrawable</dt><dd>{gems(row.withdrawable)} gems</dd><small>{usd(row.memberUsd)}</small></div><div><dt>Status</dt><dd>{row.withdrawable > 0 ? 'Balance available' : 'Below payout threshold'}</dd></div><div><dt>Cycle</dt><dd>{cycleLabel}</dd></div><div><dt>Total</dt><dd>{gems(row.total)} gems</dd></div></dl>
      <details><summary>Earnings breakdown</summary><dl><div><dt>Before joining</dt><dd>{gems(row.before)}</dd></div><div><dt>Carried over</dt><dd>{gems(row.carried)}</dd></div><div><dt>After joining</dt><dd>{gems(row.after)}</dd></div></dl></details>
    </article>)}</div>
  </>;
}
