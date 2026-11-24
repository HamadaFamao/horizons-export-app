import RewardCatalogPicker from './RewardCatalogPicker';
import AdminTrialControls from './AdminTrialControls';
import AdminGiftIdentity, { giftOption } from './AdminGiftIdentity';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AdminChampionshipsHub, { championshipAdminLink } from './AdminChampionshipsHub';
import WeeklyDefaultsEditor from './WeeklyDefaultsEditor';
import { periodText } from './model';
import {
  Eye,
  Plus,
  Save,
  Trash2,
  Trophy,
  LockKeyhole,
  Zap,
  RefreshCw,
  Power,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { useCompetition, useCompetitionQuery } from './CompetitionContext';
import { CycleStatus, GiftArtwork, ModeTabs, PreviewNotice, QueryState, RewardsView, RulesView } from './CompetitionViews';
import CompetitionLeaderboard from './CompetitionLeaderboard';
import AdminOperations from './AdminOperations';
import CycleTargetCard from './CycleTargetCard';
import { restoreAdminWorkspace } from './admin-continuity';
import { CompetitionAdminAccessStatus, useCompetitionAdminAccess, canShowCompetitionAdmin } from './CompetitionAdminSession';
import { clone, MODES, newDraft, REWARD_KINDS, rewardName, safeArtwork, validateDraft, winnerCount } from './model';

function RewardEditor({ reward, onChange, onRemove, catalog, disabled, label }) {
  const { arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const number = event => (event.target.value === '' ? null : Number(event.target.value));
  const set = (field, value) => onChange({ ...reward, [field]: value });

  return (
    <div className="champ-reward-editor">
      <div className="champ-reward-editor-heading">
        <strong>{rewardName(reward, ar)}</strong>
        <button
          type="button"
          className="champ-icon-button"
          disabled={disabled}
          aria-label={t('s3.competitions.admin.removeAria', { label, ...langOpts })}
          onClick={onRemove}
        >
          <Trash2 size={16} />
        </button>
      </div>
      {reward.kind === 'coins' ? (
        <label>
          {t('s3.competitions.admin.coinAmountLabel', langOpts)}
          <input
            aria-label={'Coin amount ' + label}
            type="number"
            min="1"
            max="999999999"
            step="1"
            value={reward.amount ?? ''}
            onChange={e => set('amount', number(e))}
          />
        </label>
      ) : reward.kind === 'vip' ? (
        <div className="champ-form-grid">
          <label>
            {t('s3.competitions.admin.vipLevelLabel', langOpts)}
            <select aria-label={'VIP level ' + label} value={reward.tier ?? ''} onChange={e => set('tier', number(e))}>
              <option value="">{t('s3.competitions.admin.chooseLevel', langOpts)}</option>
              {[1, 2, 3, 4].map(n => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            {t('s3.competitions.admin.durationDaysLabel', langOpts)}
            <input aria-label={'VIP days ' + label} type="number" min="1" max="999" value={reward.days ?? ''} onChange={e => set('days', number(e))} />
          </label>
        </div>
      ) : (
        <div className="champ-form-grid">
          <RewardCatalogPicker
            catalog={catalog}
            kind={reward.kind}
            value={reward.item_id}
            label={label}
            ar={ar}
            disabled={disabled}
            onChange={item => onChange({ ...reward, item_id: item?.id || '', revision: item?.revision ?? null })}
          />
          <label>
            {t('s3.competitions.admin.optionalDurationDays', langOpts)}
            <input
              aria-label={'Duration days ' + label}
              type="number"
              min="1"
              max="9999"
              value={reward.duration_days ?? ''}
              onChange={e => {
                const next = { ...reward };
                if (!e.target.value) delete next.duration_days;
                else next.duration_days = number(e);
                onChange(next);
              }}
            />
          </label>
        </div>
      )}
    </div>
  );
}

export function TierEditor({ tier, index, onChange, onRemove, catalog, disabled, kind, onKindChange }) {
  const { arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const label = tier.mode + ' tier ' + (index + 1);
  const changeReward = (i, reward) => onChange({ ...tier, rewards: tier.rewards.map((r, at) => (at === i ? reward : r)) });
  const add = () =>
    onChange({
      ...tier,
      rewards: [
        ...tier.rewards,
        kind === 'coins' ? { kind, amount: null } : kind === 'vip' ? { kind, tier: null, days: 7 } : { kind, item_id: '', revision: null },
      ],
    });

  return (
    <fieldset className="champ-tier-editor" disabled={disabled}>
      <legend>
        <span className="champ-tier-number">{t('s3.competitions.admin.tierNumber', { index: index + 1, ...langOpts })}</span>
      </legend>
      <div className="champ-tier-context">
        <strong className="champ-tier-position">
          {t('s3.competitions.rewards.rankHeading', {
            rank: tier.rank_from === tier.rank_to ? tier.rank_from : `${tier.rank_from}–${tier.rank_to}`,
            ...langOpts,
          })}
        </strong>
        <span className="champ-tier-mode">
          {tier.mode === 'sender'
            ? t('s3.competitions.rewards.senderRewards', langOpts)
            : t('s3.competitions.rewards.receiverRewards', langOpts)}
        </span>
      </div>
      <p className="champ-tier-help">{t('s3.competitions.admin.tierHelp', langOpts)}</p>
      <div className="champ-tier-range">
        <label>
          {t('s3.competitions.admin.fromRank', langOpts)}
          <input aria-label={'From rank ' + label} type="number" min="1" max="10000" value={tier.rank_from} onChange={e => onChange({ ...tier, rank_from: Number(e.target.value) })} />
        </label>
        <label>
          {t('s3.competitions.admin.throughRank', langOpts)}
          <input aria-label={'Through rank ' + label} type="number" min="1" max="10000" value={tier.rank_to} onChange={e => onChange({ ...tier, rank_to: Number(e.target.value) })} />
        </label>
        <button className="champ-icon-button" type="button" aria-label={t('s3.competitions.admin.removeAria', { label, ...langOpts })} onClick={onRemove}>
          <Trash2 size={17} />
        </button>
      </div>
      {tier.rewards.map((reward, i) => (
        <RewardEditor
          key={i}
          reward={reward}
          label={label + ' reward ' + (i + 1)}
          catalog={catalog}
          disabled={disabled}
          onChange={r => changeReward(i, r)}
          onRemove={() => onChange({ ...tier, rewards: tier.rewards.filter((_, n) => i !== n) })}
        />
      ))}
      {tier.rewards.some(r => catalog.some(item => item.id === r.item_id && item.grant_available === false)) && (
        <p className="champ-warning">{t('s3.competitions.admin.grantAdapterAwaiting', langOpts)}</p>
      )}
      {!tier.rewards.length && <p className="champ-muted">{t('s3.competitions.admin.tierEmpty', langOpts)}</p>}
      <div className="champ-add-reward">
        <select aria-label={'Reward type ' + label} value={kind} onChange={e => onKindChange(e.target.value)}>
          {REWARD_KINDS.map(k => (
            <option key={k} value={k} disabled={!['coins', 'vip'].includes(k) && !catalog.some(item => item.kind === k)}>
              {rewardName({ kind: k }, ar)}
            </option>
          ))}
        </select>
        <button type="button" className="champ-button champ-button--quiet" onClick={add} disabled={disabled || tier.rewards.length >= 32}>
          <Plus size={16} />
          {t('s3.competitions.admin.addRewardBtn', langOpts)}
        </button>
      </div>
    </fieldset>
  );
}

export default function AdminCompetitions() {
  const { search } = useLocation();
  const { adapter } = useCompetition();
  const access = useCompetitionAdminAccess();

  if (adapter.kind !== 'local-preview' && !canShowCompetitionAdmin(access)) {
    return (
      <main className="champ-page">
        <CompetitionAdminAccessStatus />
      </main>
    );
  }
  const param = new URLSearchParams(search).get('competition');
  if (param === 'weekly-gift') {
    return <WeeklyAdmin key="weekly_gift" seriesCode="weekly_gift" />;
  }
  if (param === 'grand-gifts') {
    return <WeeklyAdmin key="weekly_all_gifts" seriesCode="weekly_all_gifts" />;
  }
  return <AdminChampionshipsHub />;
}

function WeeklyAdmin({ seriesCode = 'weekly_gift' }) {
  const { search } = useLocation();
  const { adapter, arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const dir = ar ? 'rtl' : i18n.dir();

  const load = useCallback(signal => adapter.getDraftWorkspace({ signal, seriesCode }), [adapter, seriesCode]);
  const query = useCompetitionQuery(load, `admin-workspace:${seriesCode}`, { poll: true });

  return (
    <main className="champ-page champ-admin" dir={dir}>
      <Link className="champ-back" to={championshipAdminLink(search, null)}>
        {t('s3.competitions.admin.backToHub', langOpts)}
      </Link>
      <PreviewNotice />
      {adapter.kind !== 'local-preview' && <CompetitionAdminAccessStatus />}
      <QueryState query={query} admin>
        {query.data?.available && (
          <AdminWorkspace
            key={`${seriesCode}:${String(query.data.can_edit_drafts)}`}
            seriesCode={seriesCode}
            workspace={query.data}
            refreshWorkspace={query.refresh}
          />
        )}
      </QueryState>
    </main>
  );
}

function AdminWorkspace({ seriesCode = 'weekly_gift', workspace, refreshWorkspace }) {
  const { adapter, arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const isAr = ar || i18n.language?.startsWith('ar');
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const drafts = adapter.draftContinuity;

  const [restored] = useState(() => {
    const saved = workspace.can_edit_drafts ? drafts?.read() : null;
    return restoreAdminWorkspace(saved, workspace);
  });

  const mounted = useRef(true);
  const saveInFlight = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const [results, setResults] = useState(false);
  const [operationBusy, setOperationBusy] = useState(false);
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoBanner, setAutoBanner] = useState('');
  const [creating, setCreating] = useState(restored?.creating ?? false);
  const [createDate, setCreateDate] = useState(restored?.createDate ?? '');
  const [createOverride, setCreateOverride] = useState(restored?.createOverride ?? '');
  const [draft, setDraft] = useState(restored?.draft ?? null);
  const [original, setOriginal] = useState(restored?.original ?? '');
  const [expectedPool, setExpectedPool] = useState(restored?.expectedPool ?? []);
  const [mode, setMode] = useState(restored?.mode ?? 'sender');
  const [preview, setPreview] = useState(restored?.preview ?? false);
  const [rewardKinds, setRewardKinds] = useState(restored?.rewardKinds ?? {});

  const isGrandGifts = seriesCode === 'weekly_all_gifts' || workspace?.series?.competition_type === 'weekly_all_gifts';

  useLayoutEffect(() => {
    if (!workspace.can_edit_drafts) {
      drafts?.discard();
      return;
    }
    drafts?.write({
      ...drafts?.read(),
      seriesCode,
      draft,
      original,
      expectedPool,
      mode,
      preview,
      rewardKinds,
      creating,
      createDate,
      createOverride,
    });
  }, [drafts, seriesCode, workspace.can_edit_drafts, draft, original, expectedPool, mode, preview, rewardKinds, creating, createDate, createOverride]);

  const [errors, setErrors] = useState([]);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const dirty = draft && JSON.stringify(draft) !== original;
  const editable = Boolean(workspace?.can_edit_drafts && draft?.state === 'draft');
  const rewardsEditable = Boolean(
    workspace?.can_edit_drafts &&
    ['draft', 'scheduled', 'active'].includes(draft?.state) &&
    !draft?.cancellation_reason &&
    !draft?.settled_summary
  );
  const originalTiersJson = (() => {
    try { return original ? JSON.stringify(JSON.parse(original)?.reward_tiers || []) : ''; } catch { return ''; }
  })();
  const rewardsDirty = Boolean(draft && originalTiersJson && JSON.stringify(draft.reward_tiers || []) !== originalTiersJson);

  const open = useCallback(cycle => {
    const next = { ...clone(cycle), gift_pool: clone(workspace?.gift_pool || []) };
    setDraft(next);
    setOriginal(JSON.stringify(next));
    setExpectedPool(clone(workspace?.gift_pool || []));
    setErrors([]);
    setNotice('');
    setPreview(false);
    setResults(false);
  }, [workspace]);

  useEffect(() => {
    if (!draft && workspace?.competitions?.length) {
      open(
        workspace.competitions.find(c => c.state === 'active') ||
        workspace.competitions.find(c => c.state === 'scheduled') ||
        workspace.competitions.find(c => c.state === 'draft') ||
        workspace.competitions[0]
      );
    }
  }, [draft, workspace, open]);

  useEffect(() => {
    const before = e => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, [dirty]);

  useEffect(() => {
    const current = workspace.competitions.find(c => c.id === draft?.id);
    if (current && !dirty && !operationBusy && current.revision > draft.revision) {
      open(current);
    }
  }, [workspace, draft, dirty, operationBusy, open]);

  const canLeave = () =>
    !operationBusy &&
    !saveInFlight.current &&
    (!dirty || window.confirm(t('s3.competitions.admin.confirmDiscardUnsaved', langOpts)));

  const patch = fields => {
    setDraft(old => ({ ...old, ...fields }));
    setNotice('');
    setErrors([]);
  };

  const handleToggleLaunch = async () => {
    if (autoBusy || !adapter.toggleLaunch) return;
    const nextEnabled = !(workspace.weekly_settings?.launch_enabled === true);
    if (
      nextEnabled &&
      !window.confirm(t('s3.competitions.admin.automation.confirmEnable', langOpts))
    ) {
      return;
    }
    setAutoBusy(true);
    setErrors([]);
    setAutoBanner('');
    try {
      await adapter.toggleLaunch(nextEnabled, seriesCode);
      if (nextEnabled && adapter.runAutomation) {
        const res = await adapter.runAutomation();
        const a = res?.automation || {};
        setAutoBanner(
          t('s3.competitions.admin.automation.enabledAndSynced', {
            created: a.created || 0,
            published: a.published || 0,
            activated: a.activated || 0,
            settled: a.settled || 0,
            ...langOpts,
          })
        );
      } else {
        setAutoBanner(
          nextEnabled
            ? t('s3.competitions.admin.automation.enabledNotice', langOpts)
            : t('s3.competitions.admin.automation.pausedNotice', langOpts)
        );
      }
      refreshWorkspace();
    } catch (e) {
      if (mounted.current) setErrors([e.message || t('s3.competitions.admin.automation.actionFailed', langOpts)]);
    } finally {
      if (mounted.current) setAutoBusy(false);
    }
  };

  const handleSyncGeneralPool = async () => {
    if (autoBusy || !adapter.syncGeneralPool) return;
    setAutoBusy(true);
    setErrors([]);
    setAutoBanner('');
    try {
      const res = await adapter.syncGeneralPool(999);
      const count = (res?.gift_pool || []).filter(p => p.enabled).length;
      setAutoBanner(t('s3.competitions.admin.automation.poolSyncedNotice', { count, ...langOpts }));
      refreshWorkspace();
    } catch (e) {
      if (mounted.current) setErrors([e.message || t('s3.competitions.admin.automation.actionFailed', langOpts)]);
    } finally {
      if (mounted.current) setAutoBusy(false);
    }
  };

  const handleRunAutomationNow = async () => {
    if (autoBusy || !adapter.runAutomation) return;
    setAutoBusy(true);
    setErrors([]);
    setAutoBanner('');
    try {
      const res = await adapter.runAutomation();
      const a = res?.automation || {};
      setAutoBanner(
        t('s3.competitions.admin.automation.tickSuccess', {
          created: a.created || 0,
          published: a.published || 0,
          activated: a.activated || 0,
          settled: a.settled || 0,
          ...langOpts,
        })
      );
      refreshWorkspace();
    } catch (e) {
      if (mounted.current) setErrors([e.message || t('s3.competitions.admin.automation.actionFailed', langOpts)]);
    } finally {
      if (mounted.current) setAutoBusy(false);
    }
  };

  const create = () => {
    if (!canLeave()) return;
    if (adapter.createWeeklyDraft) {
      setCreating(true);
      setErrors([]);
      return;
    }
    const next = newDraft(workspace.server_time, workspace.gift_catalog, ar, seriesCode);
    if (workspace.contract_version != null) next.contract_version = workspace.contract_version;
    next.gift_pool = clone(workspace.gift_pool || []);
    next.featured_gift_id = isGrandGifts
      ? null
      : (workspace.gift_pool.find(
          p => p.enabled && workspace.gift_catalog.some(g => g.id === p.gift_id && g.is_active)
        )?.gift_id ?? null);
    setDraft(next);
    setOriginal('');
    setExpectedPool(clone(workspace.gift_pool));
    setPreview(false);
    setResults(false);
    setErrors([]);
    setNotice('');
  };

  const save = async () => {
    if (!editable || operationBusy || saveInFlight.current) return;
    const issues = validateDraft(draft, workspace.gift_catalog, ar);
    if (issues.length) {
      setErrors(issues);
      return;
    }
    saveInFlight.current = true;
    setSaving(true);
    setErrors([]);
    try {
      const result = await adapter.saveDraft(clone(draft), {
        seriesCode,
        expectedRevision: draft.revision,
        expectedPool: clone(expectedPool),
      });
      if (!mounted.current) return;
      setDraft(result.draft);
      setOriginal(JSON.stringify(result.draft));
      setExpectedPool(clone(result.draft.gift_pool));
      setNotice(
        adapter.kind === 'local-preview'
          ? t('s3.competitions.admin.savedLocalPreview', langOpts)
          : t('s3.competitions.admin.savedDraft', langOpts)
      );
      refreshWorkspace();
    } catch (error) {
      if (mounted.current) setErrors([error.message || t('s3.competitions.admin.saveFailed', langOpts)]);
    } finally {
      saveInFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const saveRewards = async (applyToUpcomingAndDefaults = false) => {
    if (!rewardsEditable || operationBusy || saveInFlight.current || !adapter.updateCycleRewards) return;
    const rewardIssues = validateDraft({ ...newDraft(workspace.server_time, []), ...draft, reward_tiers: draft.reward_tiers }, workspace.gift_catalog, ar)
      .filter(msg => ![
        t('s3.competitions.validation.titleLength', langOpts),
        t('s3.competitions.validation.draftOnly', langOpts),
        t('s3.competitions.validation.weeklyGiftOnly', langOpts),
        t('s3.competitions.validation.endAfterStart', langOpts),
        t('s3.competitions.validation.validTimezone', langOpts),
        t('s3.competitions.validation.displayLimitRange', langOpts),
        t('s3.competitions.validation.selectActiveGift', langOpts),
        t('s3.competitions.validation.featuredGiftInPool', langOpts),
        t('s3.competitions.validation.overrideInPool', langOpts),
        t('s3.competitions.validation.validBannerUrl', langOpts),
      ].includes(msg));
    if (rewardIssues.length) {
      setErrors(rewardIssues);
      return;
    }
    saveInFlight.current = true;
    setSaving(true);
    setErrors([]);
    setNotice('');
    try {
      const result = await adapter.updateCycleRewards({
        seriesCode,
        competitionId: draft.id,
        expectedRevision: draft.revision,
        reward_tiers: clone(draft.reward_tiers),
        applyToUpcomingAndDefaults: Boolean(applyToUpcomingAndDefaults),
      });
      if (!mounted.current) return;
      const updated = { ...clone(result.draft), gift_pool: clone(result.draft.gift_pool || draft.gift_pool) };
      setDraft(updated);
      setOriginal(JSON.stringify(updated));
      setExpectedPool(clone(updated.gift_pool));
      setNotice(
        applyToUpcomingAndDefaults
          ? t('s3.competitions.admin.rewardsSavedAndSyncedNotice', { count: result.synced_upcoming || 0, ...langOpts })
          : t('s3.competitions.admin.rewardsSavedNotice', langOpts)
      );
      refreshWorkspace();
    } catch (error) {
      if (mounted.current) setErrors([error.message || t('s3.competitions.admin.saveFailed', langOpts)]);
    } finally {
      saveInFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const createOnServer = async event => {
    event.preventDefault();
    if (!workspace.can_edit_drafts || saveInFlight.current) return;
    saveInFlight.current = true;
    setSaving(true);
    setErrors([]);
    try {
      const result = await adapter.createWeeklyDraft({
        seriesCode,
        cycleDate: createDate,
        overrideId: !isGrandGifts && createOverride ? Number(createOverride) : null,
      });
      if (!mounted.current) return;
      open(result.draft);
      setCreating(false);
      refreshWorkspace();
    } catch (error) {
      if (mounted.current) setErrors([error.message]);
    } finally {
      saveInFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const gift =
    draft?.state === 'draft'
      ? workspace?.gift_catalog?.find(g => g.id === draft?.featured_gift_id)
      : draft?.gift_snapshot;
  const previewCycle = draft ? { ...draft, gift_snapshot: gift || { name_en: 'Gift not selected' } } : null;

  const launchEnabled = workspace.weekly_settings?.launch_enabled === true;
  const enabledPoolCount = (workspace.gift_pool || []).filter(p => p.enabled).length;
  const activeCount = (workspace.competitions || []).filter(c => c.state === 'active' && !c.cancellation_reason).length;
  const scheduledCount = (workspace.competitions || []).filter(c => c.state === 'scheduled' && !c.cancellation_reason).length;
  const settledCount = (workspace.competitions || []).filter(c => ['settled', 'archived'].includes(c.state) && !c.cancellation_reason).length;
  const lastRunAt = typeof workspace.last_automation_run === 'string'
    ? workspace.last_automation_run
    : (workspace.last_automation_run?.ran_at || null);
  const weekdays = [0, 1, 2, 3, 4, 5, 6].map(d => t(`s3.competitions.admin.weekdays.${d}`, langOpts));

  return (
    <>
      <header className="champ-admin-heading">
        <div>
          <small className="champ-eyebrow">FAMO / {t('s3.competitions.admin.eyebrow', langOpts)}</small>
          <h1>{isGrandGifts ? t('s3.competitions.grand.adminTitle', langOpts) : t('s3.competitions.admin.weeklyTitle', langOpts)}</h1>
          <p>{isGrandGifts ? t('s3.competitions.grand.adminSubtitle', langOpts) : t('s3.competitions.admin.weeklySubtitle', langOpts)}</p>
        </div>
        {workspace?.can_edit_drafts && (
          <button type="button" className="champ-button" onClick={create} disabled={saving || autoBusy}>
            <Plus size={18} />
            {t('s3.competitions.admin.newDraftBtn', langOpts)}
          </button>
        )}
      </header>

      {/* Production Automation & KPI Command Panel */}
      {adapter.toggleLaunch && (
        <section className="champ-form-section champ-auto-panel" aria-label={t('s3.competitions.admin.automation.title', langOpts)}>
          <div className="champ-auto-head">
            <div>
              <small className="champ-eyebrow">
                <Zap size={13} aria-hidden="true" />
                {t('s3.competitions.admin.automation.eyebrow', langOpts)}
              </small>
              <h2>{t('s3.competitions.admin.automation.title', langOpts)}</h2>
            </div>
            <div className="champ-auto-actions">
              <button
                type="button"
                className={launchEnabled ? 'champ-button' : 'champ-button champ-button--quiet'}
                disabled={autoBusy || !workspace.can_edit_drafts}
                onClick={handleToggleLaunch}
              >
                <Power size={15} />
                {launchEnabled
                  ? t('s3.competitions.admin.automation.disableSwitch', langOpts)
                  : t('s3.competitions.admin.automation.enableSwitch', langOpts)}
              </button>
              {!isGrandGifts && (
                <button
                  type="button"
                  className="champ-button champ-button--quiet"
                  disabled={autoBusy || !workspace.can_edit_drafts}
                  onClick={handleSyncGeneralPool}
                >
                  <Sparkles size={15} />
                  {t('s3.competitions.admin.automation.syncPoolBtn', langOpts)}
                </button>
              )}
              <button
                type="button"
                className="champ-button champ-button--quiet"
                disabled={autoBusy || !workspace.operations_available}
                onClick={handleRunAutomationNow}
              >
                <RefreshCw size={15} />
                {t('s3.competitions.admin.automation.runNowBtn', langOpts)}
              </button>
            </div>
          </div>

          <div className="champ-operations-metrics">
            <div>
              <span>{t('s3.competitions.admin.automation.kpiModeLabel', langOpts)}</span>
              <strong>
                {launchEnabled
                  ? t('s3.competitions.admin.automation.kpiModeActive', langOpts)
                  : t('s3.competitions.admin.automation.kpiModePaused', langOpts)}
              </strong>
            </div>
            <div>
              <span>{isGrandGifts ? t('s3.competitions.grand.kpiScopeLabel', langOpts) : t('s3.competitions.admin.automation.kpiPoolLabel', langOpts)}</span>
              <strong dir={isGrandGifts ? (ar ? 'rtl' : i18n.dir()) : 'ltr'}>
                {isGrandGifts ? t('s3.competitions.grand.kpiScopeAllPaid', langOpts) : enabledPoolCount}
              </strong>
            </div>
            <div>
              <span>{t('s3.competitions.admin.automation.kpiCyclesLabel', langOpts)}</span>
              <strong dir="ltr">
                {activeCount} / {scheduledCount} / {settledCount}
              </strong>
            </div>
            <div>
              <span>{t('s3.competitions.admin.automation.kpiLastRunLabel', langOpts)}</span>
              <strong>
                {lastRunAt && Number.isFinite(Date.parse(lastRunAt))
                  ? new Date(lastRunAt).toLocaleString(locale)
                  : '—'}
              </strong>
            </div>
          </div>

          {autoBanner && (
            <p className="champ-success" role="status">
              <CheckCircle2 size={15} style={{ display: 'inline', marginInlineEnd: 6 }} />
              {autoBanner}
            </p>
          )}
        </section>
      )}

      {workspace.trial_operations_available && (
        <details className="champ-recurring">
          <summary>{t('s3.competitions.admin.trial.sectionSummary', langOpts)}</summary>
          <AdminTrialControls workspace={workspace} onChanged={refreshWorkspace} />
        </details>
      )}

      {workspace.weekly_settings && (
        <WeeklyDefaultsEditor seriesCode={seriesCode} workspace={workspace} sourceDraft={draft} sourceDirty={dirty} onSaved={refreshWorkspace} />
      )}

      {creating && (
        <form className="champ-form-section" onSubmit={createOnServer} aria-label="Create weekly draft">
          <h2>{t('s3.competitions.admin.createFormTitle', langOpts)}</h2>
          <p className="champ-muted">
            {t('s3.competitions.admin.weekStartsOn', {
              day: weekdays[workspace.series?.week_day] || '',
              tz: workspace.series?.timezone || 'Europe/Oslo',
              ...langOpts,
            })}
          </p>
          <div className="champ-form-grid">
            <label>
              {t('s3.competitions.admin.weekStartDateLabel', langOpts)}
              <input
                type="date"
                aria-label="Week start date"
                required
                value={createDate}
                disabled={saving}
                onChange={e => setCreateDate(e.target.value)}
              />
            </label>
            {!isGrandGifts && (
              <label>
                {t('s3.competitions.admin.weeklyGiftOverrideLabel', langOpts)}
                <select
                  aria-label="Creation Gift override"
                  disabled={saving}
                  value={createOverride}
                  onChange={e => setCreateOverride(e.target.value)}
                >
                  <option value="">{t('s3.competitions.admin.useWeeklyRotation', langOpts)}</option>
                  {workspace.gift_catalog
                    .filter(g => g.is_active && workspace.gift_pool.some(p => p.enabled && p.gift_id === g.id))
                    .map(g => (
                      <option key={g.id} value={g.id}>
                        {giftOption(g, isAr)}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>
          {!isGrandGifts && createOverride && (
            <div className="champ-selected-gift">
              <AdminGiftIdentity gift={workspace.gift_catalog.find(g => g.id === Number(createOverride))} />
            </div>
          )}
          {!draft && errors.length > 0 && <p role="alert">{errors.join(' ')}</p>}
          <button type="submit" className="champ-button" disabled={saving}>
            {t('s3.competitions.admin.createDraftSubmit', langOpts)}
          </button>{' '}
          <button type="button" className="champ-button champ-button--quiet" disabled={saving} onClick={() => setCreating(false)}>
            {t('s3.competitions.admin.cancelBtn', langOpts)}
          </button>
        </form>
      )}

      <div className="champ-admin-layout">
        <aside className="champ-admin-sidebar">
          <h2>{t('s3.competitions.admin.cyclesSidebarTitle', langOpts)}</h2>
          <nav aria-label={t('s3.competitions.admin.cyclesSidebarTitle', langOpts)}>
            {workspace?.competitions?.map(c => (
              <button
                type="button"
                key={c.id}
                disabled={saving}
                aria-current={draft?.id === c.id ? 'page' : undefined}
                onClick={() => { if (canLeave()) open(c); }}
              >
                <strong>{c.title}</strong>
                <CycleStatus cycle={c} />
              </button>
            ))}
          </nav>

          {draft && (
            <CycleTargetCard
              key={draft.id}
              cycle={draft}
              savedCycle={workspace.competitions.find(c => c.id === draft.id)}
              giftCatalog={workspace.gift_catalog}
            />
          )}

          <div className="champ-authority-note">
            <LockKeyhole size={20} />
            <strong>
              {workspace.operations_available
                ? t('s3.competitions.admin.authorityProductionTitle', langOpts)
                : workspace.trial_operations_available
                  ? t('s3.competitions.admin.authorityTrialTitle', langOpts)
                  : t('s3.competitions.admin.authorityUnavailableTitle', langOpts)}
            </strong>
            <p>
              {workspace.operations_available
                ? t('s3.competitions.admin.authorityProductionBody', langOpts)
                : workspace.trial_operations_available
                  ? t('s3.competitions.admin.authorityTrialBody', langOpts)
                  : workspace.settings_only
                    ? t('s3.competitions.admin.authoritySettingsOnlyBody', langOpts)
                    : t('s3.competitions.admin.authorityPreviewBody', langOpts)}
            </p>
          </div>
        </aside>

        {draft && (
          <section className="champ-admin-editor" aria-label={t('s3.competitions.admin.draftEditorAria', langOpts)}>
            <div className="champ-editor-top">
              <CycleStatus cycle={draft} />
              <span>
                {t('s3.competitions.admin.revisionLabel', { revision: draft.revision, ...langOpts })}
                {dirty ? ` · ${t('s3.competitions.admin.unsavedSuffix', langOpts)}` : ''}
              </span>
              <button
                type="button"
                className="champ-button champ-button--quiet"
                disabled={saving}
                aria-pressed={preview}
                onClick={() => { setResults(false); setPreview(p => !p); }}
              >
                <Eye size={16} />
                {preview
                  ? t('s3.competitions.admin.backToEditor', langOpts)
                  : t('s3.competitions.admin.previewRulesRewards', langOpts)}
              </button>
              {draft.state !== 'draft' && (
                <button
                  type="button"
                  className="champ-button champ-button--quiet"
                  aria-pressed={results}
                  onClick={() => { setPreview(false); setResults(r => !r); }}
                >
                  <Trophy size={16} />
                  {results
                    ? t('s3.competitions.admin.backToConfiguration', langOpts)
                    : t('s3.competitions.admin.viewLeaderboardBtn', langOpts)}
                </button>
              )}
            </div>

            {workspace.operations_available && (
              <AdminOperations
                launchPaused={workspace.weekly_settings?.launch_enabled === false}
                key={draft.id + ':' + draft.revision}
                cycle={draft}
                dirty={dirty}
                disabled={saving}
                onBusy={setOperationBusy}
                onChanged={refreshWorkspace}
              />
            )}

            {!editable && (
              <p className={rewardsEditable ? 'champ-explainer-note' : 'champ-warning'}>
                {draft.state === 'draft'
                  ? t('s3.competitions.admin.draftReadOnlyPermission', langOpts)
                  : rewardsEditable
                    ? t('s3.competitions.admin.rewardsEditableNotice', langOpts)
                    : t('s3.competitions.admin.cycleFrozenNotice', langOpts)}
              </p>
            )}

            {errors.length > 0 && (
              <div className="champ-error" role="alert">
                <strong>{t('s3.competitions.admin.checkDraftTitle', langOpts)}</strong>
                <ul>{errors.map(e => <li key={e}>{e}</li>)}</ul>
              </div>
            )}
            {notice && <p className="champ-success" role="status">{notice}</p>}

            {results ? (
              <div className="champ-admin-results">
                <h2>{draft.title}</h2>
                <p className="champ-muted">{t('s3.competitions.admin.resultsReadOnlyNote', langOpts)}</p>
                <ModeTabs mode={mode} onChange={setMode} />
                <section id="champ-leaderboard-panel" role="tabpanel" aria-labelledby={'champ-tab-' + mode} tabIndex={0}>
                  <CompetitionLeaderboard cycle={draft} mode={mode} />
                </section>
                {!draft.cancellation_reason && draft.state !== 'cancelled' && (
                  <RewardsView cycle={draft} mode={mode} catalog={workspace.reward_catalog} />
                )}
              </div>
            ) : preview ? (
              <div className="champ-admin-preview">
                <div className="champ-preview-title">
                  {isGrandGifts ? <Trophy size={34} /> : <GiftArtwork gift={previewCycle.gift_snapshot} small />}
                  <div>
                    <h2>{draft.title}</h2>
                    <p>{isGrandGifts ? t('s3.competitions.grand.scoringHint', langOpts) : (isAr ? gift?.name_ar || gift?.name_en : gift?.name_en)}</p>
                  </div>
                </div>
                <RulesView cycle={previewCycle} />
                {MODES.map(m => (
                  <RewardsView key={m} cycle={previewCycle} mode={m} catalog={workspace.reward_catalog} />
                ))}
              </div>
            ) : (
              <form onSubmit={e => { e.preventDefault(); save(); }}>
                <fieldset disabled={!editable || saving || operationBusy} className="champ-form-body">
                  <section className="champ-form-section">
                    <h2>{t('s3.competitions.admin.detailsScheduleTitle', langOpts)}</h2>
                    <div className="champ-form-grid">
                      <label>
                        {t('s3.competitions.admin.competitionTitleLabel', langOpts)}
                        <input name="title" maxLength={160} value={draft.title} onChange={e => patch({ title: e.target.value })} />
                      </label>
                      <label>
                        {t('s3.competitions.admin.competitionTypeLabel', langOpts)}
                        <select value={isGrandGifts ? 'weekly_all_gifts' : 'weekly_gift'} disabled>
                          <option value="weekly_gift">{t('s3.competitions.admin.weeklyTitle', langOpts)}</option>
                          <option value="weekly_all_gifts">{t('s3.competitions.grand.adminTitle', langOpts)}</option>
                        </select>
                      </label>
                      {draft.is_trial ? (
                        <div className="champ-wide champ-weekly-schedule">
                          <strong>{t('s3.competitions.admin.trialImmediateStart', langOpts)}</strong>
                          <p>{periodText(draft, ar)}</p>
                        </div>
                      ) : workspace.weekly_settings ? (
                        <div className="champ-wide champ-weekly-schedule">
                          <strong>{t('s3.competitions.admin.everyMondayOslo', langOpts)}</strong>
                          <p>{periodText(draft, ar)}</p>
                          <small>{t('s3.competitions.admin.weeklyCountdownNote', langOpts)}</small>
                        </div>
                      ) : (
                        <>
                          <label>
                            Starts at (UTC)
                            <input
                              type="datetime-local"
                              value={draft.starts_at?.slice(0, 16) || ''}
                              onChange={e => patch({ starts_at: e.target.value ? e.target.value + ':00.000Z' : '' })}
                            />
                          </label>
                          <label>
                            Ends at (UTC)
                            <input
                              type="datetime-local"
                              value={draft.ends_at?.slice(0, 16) || ''}
                              onChange={e => patch({ ends_at: e.target.value ? e.target.value + ':00.000Z' : '' })}
                            />
                          </label>
                          <label>
                            Display timezone
                            <input value={draft.timezone} onChange={e => patch({ timezone: e.target.value })} />
                          </label>
                        </>
                      )}
                      <label>
                        {t('s3.competitions.admin.leaderboardLimitLabel', langOpts)}
                        <input
                          type="number"
                          min="50"
                          max="200"
                          value={draft.leaderboard_display_limit}
                          onChange={e => patch({ leaderboard_display_limit: Number(e.target.value) })}
                        />
                      </label>
                      <label className="champ-wide">
                        {t('s3.competitions.admin.eligibilityNotesLabel', langOpts)}
                        <textarea rows={3} value={draft.eligibility_text || ''} onChange={e => patch({ eligibility_text: e.target.value })} />
                      </label>
                    </div>
                  </section>

                  <section className="champ-form-section">
                    <h2>{t('s3.competitions.admin.bannerArtworkTitle', langOpts)}</h2>
                    <p className="champ-muted">{t('s3.competitions.admin.bannerArtworkHint', langOpts)}</p>
                    <div className="champ-form-grid">
                      <label>
                        {t('s3.competitions.admin.bannerImageUrlLabel', langOpts)}
                        <input
                          type="text"
                          value={draft.banner?.image_url || ''}
                          placeholder="/approved-artwork.webp"
                          onChange={e => patch({ banner: { ...draft.banner, image_url: e.target.value } })}
                        />
                      </label>
                      <label>
                        {t('s3.competitions.admin.bannerDescriptionLabel', langOpts)}
                        <input
                          value={draft.banner?.alt || ''}
                          onChange={e => patch({ banner: { ...draft.banner, alt: e.target.value } })}
                        />
                      </label>
                    </div>
                    {safeArtwork(draft.banner?.image_url) && (
                      <img className="champ-banner-preview" src={draft.banner.image_url} alt={draft.banner.alt || ''} />
                    )}
                  </section>

                  {isGrandGifts ? (
                    <section className="champ-form-section">
                      <div className="champ-grand-info-box">
                        <Trophy size={20} aria-hidden="true" />
                        <div>
                          <strong>{t('s3.competitions.grand.allPaidScopeTitle', langOpts)}</strong>
                          <p>{t('s3.competitions.grand.allPaidScopeBody', langOpts)}</p>
                        </div>
                      </div>
                    </section>
                  ) : (
                    <section className="champ-form-section">
                      <h2>{t('s3.competitions.admin.weeklyGiftPoolTitle', langOpts)}</h2>
                      <p className="champ-muted">{t('s3.competitions.admin.weeklyGiftPoolHint', langOpts)}</p>
                      <div className="champ-gift-pool">
                        {workspace.gift_catalog.map(g => {
                          const member = draft.gift_pool.find(p => p.gift_id === g.id);
                          return (
                            <label className="champ-pool-item" key={g.id}>
                              <input
                                type="checkbox"
                                checked={Boolean(member?.enabled)}
                                disabled={!g.is_active}
                                onChange={e =>
                                  patch({
                                    gift_pool: member
                                      ? draft.gift_pool.map(p => (p.gift_id === g.id ? { ...p, enabled: e.target.checked } : p))
                                      : [...draft.gift_pool, { gift_id: g.id, enabled: true, rotation_order: draft.gift_pool.length }],
                                  })
                                }
                              />
                              <AdminGiftIdentity gift={g} />
                            </label>
                          );
                        })}
                      </div>
                      <label>
                        {t('s3.competitions.admin.featuredGiftLabel', langOpts)}
                        <select
                          aria-label={t('s3.competitions.admin.featuredGiftLabel', langOpts)}
                          value={draft.featured_gift_id ?? ''}
                          onChange={e => patch({ featured_gift_id: Number(e.target.value), gift_override_id: Number(e.target.value) })}
                        >
                          <option value="">{t('s3.competitions.admin.selectGift', langOpts)}</option>
                          {workspace.gift_catalog
                            .filter(g => g.is_active)
                            .map(g => (
                              <option key={g.id} value={g.id}>
                                {giftOption(g, isAr)}
                              </option>
                            ))}
                        </select>
                      </label>
                      <div className="champ-selected-gift">
                        <AdminGiftIdentity gift={workspace.gift_catalog.find(g => g.id === draft.featured_gift_id)} />
                      </div>
                      <label>
                        {t('s3.competitions.admin.overrideGiftLabel', langOpts)}
                        <select
                          aria-label={t('s3.competitions.admin.overrideGiftLabel', langOpts)}
                          value={draft.gift_override_id ?? ''}
                          onChange={e => {
                            const id = e.target.value ? Number(e.target.value) : null;
                            patch({ gift_override_id: id, ...(id ? { featured_gift_id: id } : {}) });
                          }}
                        >
                          <option value="">{t('s3.competitions.admin.noOverrideOption', langOpts)}</option>
                          {workspace.gift_catalog
                            .filter(g => g.is_active && draft.gift_pool.some(p => p.gift_id === g.id && p.enabled))
                            .map(g => (
                              <option key={g.id} value={g.id}>
                                {giftOption(g, isAr)}
                              </option>
                            ))}
                        </select>
                      </label>
                    </section>
                  )}
                </fieldset>

                <fieldset disabled={!rewardsEditable || saving || operationBusy} className="champ-form-body">
                  <section className="champ-form-section">
                    <h2>{t('s3.competitions.admin.winnerPositionsTitle', langOpts)}</h2>
                    <div className="champ-mode-buttons">
                      {MODES.map(m => (
                        <button
                          type="button"
                          key={m}
                          className={'champ-button ' + (mode === m ? '' : 'champ-button--quiet')}
                          aria-pressed={mode === m}
                          onClick={() => setMode(m)}
                        >
                          {m === 'sender'
                            ? t('s3.competitions.rewards.senderRewards', langOpts)
                            : t('s3.competitions.rewards.receiverRewards', langOpts)}
                        </button>
                      ))}
                    </div>
                    <p className="champ-muted">
                      {t('s3.competitions.admin.tiersSummaryLine', {
                        count: winnerCount(draft.reward_tiers, mode),
                        limit: draft.leaderboard_display_limit,
                        ...langOpts,
                      })}{' '}
                      {mode === 'receiver' && t('s3.competitions.admin.receiverCoinsNotRequired', langOpts)}
                    </p>
                    {draft.reward_tiers
                      .filter(tItem => tItem.mode === mode)
                      .map((tItem, i) => (
                        <TierEditor
                          key={tItem.id}
                          tier={tItem}
                          index={i}
                          kind={rewardKinds[tItem.id] || (isGrandGifts ? 'vehicle' : 'coins')}
                          onKindChange={kind => setRewardKinds(old => ({ ...old, [tItem.id]: kind }))}
                          disabled={!rewardsEditable || saving || operationBusy}
                          catalog={workspace.reward_catalog}
                          onChange={next => patch({ reward_tiers: draft.reward_tiers.map(x => (x.id === tItem.id ? next : x)) })}
                          onRemove={() => patch({ reward_tiers: draft.reward_tiers.filter(x => x.id !== tItem.id) })}
                        />
                      ))}
                    <button
                      type="button"
                      className="champ-button champ-button--quiet"
                      onClick={() => {
                        const end = Math.max(0, ...draft.reward_tiers.filter(tItem => tItem.mode === mode).map(tItem => tItem.rank_to));
                        patch({
                          reward_tiers: [...draft.reward_tiers, { id: crypto.randomUUID(), mode, rank_from: end + 1, rank_to: end + 1, rewards: [] }],
                        });
                      }}
                    >
                      <Plus size={16} />
                      {t('s3.competitions.admin.addWinnerTierBtn', langOpts)}
                    </button>
                    <p className="champ-vip-contract">
                      <Trophy size={17} />
                      {t('s3.competitions.admin.vipContractNote', langOpts)}
                    </p>
                    {draft.state !== 'draft' && rewardsEditable && adapter.updateCycleRewards && (
                      <div className="champ-default-actions">
                        <button
                          type="button"
                          className="champ-button"
                          disabled={saving || operationBusy || !rewardsDirty}
                          onClick={() => saveRewards(false)}
                        >
                          <Save size={17} />
                          {saving ? t('s3.competitions.admin.saving', langOpts) : t('s3.competitions.admin.saveCycleRewardsBtn', langOpts)}
                        </button>
                        <button
                          type="button"
                          className="champ-button champ-button--quiet"
                          disabled={saving || operationBusy || !rewardsDirty}
                          onClick={() => saveRewards(true)}
                        >
                          <Sparkles size={16} />
                          {t('s3.competitions.admin.saveAndApplyAllRewardsBtn', langOpts)}
                        </button>
                      </div>
                    )}
                  </section>
                </fieldset>
                <div className="champ-editor-actions">
                  <span>{t('s3.competitions.admin.draftDoesNotPublishNote', langOpts)}</span>
                  <button className="champ-button" type="submit" disabled={!editable || saving || operationBusy || !dirty}>
                    <Save size={17} />
                    {saving ? t('s3.competitions.admin.saving', langOpts) : t('s3.competitions.admin.saveDraftBtn', langOpts)}
                  </button>
                </div>
              </form>
            )}
          </section>
        )}
      </div>
    </>
  );
}
