import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCompetition } from './CompetitionContext';
import AdminGiftIdentity, { giftOption } from './AdminGiftIdentity';
import AdminTrialStopChoice from './AdminTrialStopChoice';
import { RewardsView } from './CompetitionViews';
import { getSeriesHorizonKind } from './model';

export default function AdminTrialControls({ workspace, onChanged }) {
  const { adapter, arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const isAr = ar || i18n.language?.startsWith('ar');
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const cfg = workspace.weekly_settings?.configuration;

  const current = workspace.competitions.find(
    c => c.is_trial && !c.cancellation_reason && ['active', 'scheduled', 'settlement_pending'].includes(c.state)
  );
  const horizonKind = getSeriesHorizonKind(current?.competition_type || workspace?.series?.competition_type);
  const [giftId, setGiftId] = useState(() => adapter.draftContinuity?.read()?.trialGiftId || '');
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const active = useRef(true);
  const intent = useRef(adapter.draftContinuity?.read()?.trialIntent || null);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const gift = workspace.gift_catalog.find(g => g.id === Number(giftId));
  const maximum = (cfg?.reward_tiers || []).reduce(
    (sum, tier) => sum + (tier.rank_to - tier.rank_from + 1) * tier.rewards.reduce((n, r) => n + (r.kind === 'coins' ? r.amount : 0), 0),
    0
  );

  const start = async () => {
    if (busy || !cfg || !gift || !review) return;
    const body = { giftId: gift.id, expectedRevision: workspace.weekly_settings.revision, coinsBudget: maximum };
    if (!window.confirm(t('s3.competitions.admin.trial.confirmStart', langOpts))) return;
    if (!intent.current || JSON.stringify(intent.current.body) !== JSON.stringify(body)) {
      intent.current = { body, requestId: crypto.randomUUID() };
    }
    adapter.draftContinuity?.write({ ...adapter.draftContinuity?.read(), trialIntent: intent.current, trialGiftId: giftId });
    setBusy(true);
    setError('');
    try {
      await adapter.startTrial({ ...body, requestId: intent.current.requestId });
      if (!active.current) return;
      setReview(false);
      onChanged();
    } catch (e) {
      if (active.current) {
        setError(e.message);
        onChanged();
      }
    } finally {
      if (active.current) setBusy(false);
    }
  };

  return (
    <section className="champ-form-section champ-trial-controls" aria-label={t('s3.competitions.admin.trial.ariaLabel', langOpts)}>
      <h2>{t('s3.competitions.admin.trial.title', langOpts)}</h2>
      <p>{t(`s3.competitions.horizonAudit.trialDescription_${horizonKind}`, langOpts)}</p>
      {current ? (
        <>
          <strong>{current.title}</strong>
          <p>{t('s3.competitions.admin.trial.publishedFrozen', langOpts)}</p>
          <AdminTrialStopChoice key={current.id} cycle={current} canAward={workspace.trial_awards_available} onChanged={onChanged} />
        </>
      ) : !cfg ? (
        <p className="champ-warning">{t('s3.competitions.admin.trial.saveDefaultsFirst', langOpts)}</p>
      ) : (
        <>
          <label>
            {t('s3.competitions.admin.trial.trialGiftLabel', langOpts)}
            <select
              aria-label="Trial Gift"
              disabled={busy}
              value={giftId}
              onChange={e => { setGiftId(e.target.value); setReview(false); }}
            >
              <option value="">{t('s3.competitions.admin.chooseGift', langOpts)}</option>
              {workspace.gift_catalog
                .filter(g => g.is_active && workspace.gift_pool.some(p => p.enabled && p.gift_id === g.id))
                .map(g => (
                  <option key={g.id} value={g.id}>
                    {giftOption(g, isAr)}
                  </option>
                ))}
            </select>
          </label>
          {gift && (
            <div className="champ-selected-gift">
              <AdminGiftIdentity gift={gift} />
            </div>
          )}
          <details>
            <summary>{t('s3.competitions.admin.trial.reviewSummary', langOpts)}</summary>
            <h3>{cfg.title}</h3>
            <p>{cfg.eligibility_text}</p>
            <RewardsView cycle={{ ...cfg, is_trial: true }} mode="sender" />
            <RewardsView cycle={{ ...cfg, is_trial: true }} mode="receiver" />
          </details>
          <p>
            <strong>
              {t('s3.competitions.admin.trial.budgetLabel', { amount: maximum.toLocaleString(locale), ...langOpts })}
            </strong>
          </p>
          <label className="champ-trial-review">
            <input type="checkbox" checked={review} disabled={busy} onChange={e => setReview(e.target.checked)} />
            {t('s3.competitions.admin.trial.reviewCheckbox', langOpts)}
          </label>
          <button type="button" className="champ-button" disabled={busy || !gift || !review} onClick={start}>
            {t('s3.competitions.admin.trial.publishStartBtn', langOpts)}
          </button>
        </>
      )}
      {error && <p className="champ-error" role="alert">{error}</p>}
    </section>
  );
}
