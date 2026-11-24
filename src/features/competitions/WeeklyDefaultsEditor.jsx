import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Save, LockKeyhole, CheckCircle2, Mic } from 'lucide-react';
import AdminGiftIdentity from './AdminGiftIdentity';
import { useCompetition } from './CompetitionContext';
import { TierEditor } from './AdminCompetitions';
import { isVoiceRooms, MODES, clone, newDraft, validateDraft } from './model';
import { recurringConfiguration } from './weekly-calendar';
import './competition-admin-details.css';

const DEFAULT_ROOM_RULES = {
  min_qualified_speakers: 6,
  min_unmuted_seconds: 600,
  visitor_points: 15,
  visitor_cap: 40,
  speaker_points: 25,
  speaker_cap: 20,
  chatter_points: 5,
  chatter_cap: 60,
};

const canonical = v =>
  JSON.stringify(v, (_, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]]))
      : x
  );
const poolKey = p => canonical([...(p || [])].sort((a, b) => a.gift_id - b.gift_id));
const withIds = c => ({
  ...clone(c),
  reward_tiers: (c?.reward_tiers || []).map(t => ({ ...t, id: crypto.randomUUID() })),
});

export default function WeeklyDefaultsEditor({ seriesCode = 'weekly_gift', workspace, sourceDraft, sourceDirty, onSaved }) {
  const { adapter, arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const normalizedSeriesCode = seriesCode === 'voice-rooms'
    ? 'daily_voice_rooms'
    : seriesCode === 'grand-gifts'
      ? 'weekly_all_gifts'
      : seriesCode === 'weekly-gift'
        ? 'weekly_gift'
        : seriesCode;
  const settings = workspace.weekly_settings;
  const isGrandGifts = normalizedSeriesCode === 'weekly_all_gifts' || workspace?.series?.competition_type === 'weekly_all_gifts';
  const isVoiceRoomsSeries = isVoiceRooms({ competition_type: normalizedSeriesCode }) || isVoiceRooms(workspace?.series);
  const isNoGiftPool = isGrandGifts || isVoiceRoomsSeries;
  const effectiveModes = isVoiceRoomsSeries ? ['room'] : MODES;
  const continuityKey = `weeklyDefaults_${normalizedSeriesCode}`;

  const blank = () => recurringConfiguration(newDraft(workspace.server_time, [], ar, normalizedSeriesCode));
  const init = () => {
    const configuration = withIds(settings.configuration || blank());
    if (isVoiceRoomsSeries && !configuration.room_rules) {
      configuration.room_rules = clone(DEFAULT_ROOM_RULES);
    }
    return {
      configuration,
      pool: clone(workspace.gift_pool || []),
      revision: settings.revision,
      expectedPool: clone(workspace.gift_pool || []),
    };
  };

  const [state, setState] = useState(() => adapter.draftContinuity?.read()?.[continuityKey] || init());
  const [changed, setChanged] = useState(() => Boolean(adapter.draftContinuity?.read()?.[continuityKey]?.changed));
  const [mode, setMode] = useState(() => (isVoiceRoomsSeries ? 'room' : 'sender'));
  const activeMode = effectiveModes.includes(mode) ? mode : effectiveModes[0];
  const [kinds, setKinds] = useState({});
  const [busy, setBusy] = useState(false);
  const [syncLiveCycles, setSyncLiveCycles] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const active = useRef(true);
  const inFlight = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const enabled = workspace.can_edit_drafts && !busy;
  const c = state.configuration;

  useEffect(() => {
    if (!changed) {
      setState(init());
      return;
    }
    if (
      settings.revision === state.revision + 1 &&
      canonical(settings.configuration) === canonical(recurringConfiguration(state.configuration)) &&
      (isNoGiftPool || poolKey(workspace.gift_pool) === poolKey(state.pool))
    ) {
      setState(init());
      setChanged(false);
      setNotice(t('s3.competitions.admin.defaults.savedNotice', langOpts));
    }
  }, [settings.revision, JSON.stringify(workspace.gift_pool)]);

  useEffect(() => {
    if (workspace.can_edit_drafts) {
      adapter.draftContinuity?.write({
        ...adapter.draftContinuity?.read(),
        [continuityKey]: { ...state, changed },
      });
    }
  }, [adapter, continuityKey, state, changed, workspace.can_edit_drafts]);

  useEffect(() => {
    const warn = e => { if (changed) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed]);

  const patch = fields => {
    setState(s => ({ ...s, configuration: { ...s.configuration, ...fields } }));
    setChanged(true);
    setError('');
    setNotice('');
  };

  const roomRules = { ...DEFAULT_ROOM_RULES, ...(c.room_rules || {}) };
  const patchRoomRules = fields => patch({ room_rules: { ...roomRules, ...fields } });

  const save = async () => {
    if (!enabled || (!changed && !syncLiveCycles) || inFlight.current) return;
    const configToSave = isVoiceRoomsSeries ? { ...c, room_rules: roomRules } : c;
    const sample = {
      ...newDraft(workspace.server_time, [], ar, normalizedSeriesCode),
      ...configToSave,
      competition_type: normalizedSeriesCode,
      gift_pool: isNoGiftPool ? [] : state.pool,
      featured_gift_id: isNoGiftPool
        ? null
        : state.pool.find(p => p.enabled && workspace.gift_catalog.some(g => g.id === p.gift_id && g.is_active))?.gift_id,
    };
    const issues = validateDraft(sample, workspace.gift_catalog, ar);
    if (issues.length) {
      setError(issues.join(' '));
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const value = await adapter.saveWeeklyDefaults({
        seriesCode: normalizedSeriesCode,
        configuration: recurringConfiguration(configToSave),
        gift_pool: isNoGiftPool ? [] : clone(state.pool),
        expectedRevision: state.revision,
        expectedPool: isNoGiftPool ? [] : clone(state.expectedPool),
        syncLiveCycles,
      });
      if (!active.current) return;
      const savedConfig = withIds(value.configuration);
      if (isVoiceRoomsSeries && !savedConfig.room_rules) {
        savedConfig.room_rules = clone(DEFAULT_ROOM_RULES);
      }
      setState({
        configuration: savedConfig,
        pool: clone(value.gift_pool || []),
        expectedPool: clone(value.gift_pool || []),
        revision: value.revision,
      });
      setChanged(false);
      setSyncLiveCycles(false);
      setNotice(t('s3.competitions.admin.defaults.savedNotice', langOpts));
      onSaved();
    } catch (e) {
      if (active.current) {
        setError(
          e.reason === 'competition_busy_retry'
            ? t('s3.competitions.admin.defaults.busyRetry', langOpts)
            : (e.message || t('s3.competitions.admin.defaults.saveError', langOpts))
        );
      }
    } finally {
      inFlight.current = false;
      if (active.current) setBusy(false);
    }
  };

  const launchEnabled = settings.launch_enabled === true;

  return (
    <>
      <p className={launchEnabled ? 'champ-launch-active' : 'champ-launch-paused'}>
        {launchEnabled ? <CheckCircle2 size={20} /> : <LockKeyhole size={20} />}
        {launchEnabled
          ? t('s3.competitions.admin.defaults.launchActiveBanner', langOpts)
          : t('s3.competitions.admin.defaults.launchPausedBanner', langOpts)}
      </p>

      <details className="champ-recurring" open={!settings.configuration || undefined}>
        <summary>
          {t('s3.competitions.admin.defaults.summaryTitle', langOpts)} · {t('s3.competitions.admin.versionLabel', { version: settings.revision, ...langOpts })}
          {changed ? ` · ${t('s3.competitions.admin.unsavedSuffix', langOpts)}` : ''}
        </summary>
        <p className="champ-muted">
          {isVoiceRoomsSeries
            ? t('s3.competitions.voiceRooms.everyDayOslo', langOpts)
            : t('s3.competitions.admin.defaults.scheduleNote', langOpts)}
        </p>
        <fieldset className="champ-form-body" disabled={!enabled}>
          <section className="champ-form-section">
            <div className="champ-form-grid">
              <label>
                {t('s3.competitions.admin.defaults.defaultTitleLabel', langOpts)}
                <input
                  aria-label="Default title"
                  maxLength={160}
                  value={c.title}
                  onChange={e => patch({ title: e.target.value })}
                />
              </label>
              <label>
                {t('s3.competitions.admin.defaults.displayLimitLabel', langOpts)}
                <input
                  aria-label="Default display limit"
                  type="number"
                  min="50"
                  max="200"
                  value={c.leaderboard_display_limit}
                  onChange={e => patch({ leaderboard_display_limit: Number(e.target.value) })}
                />
              </label>
              <label className="champ-wide">
                {t('s3.competitions.admin.defaults.policyLabel', langOpts)}
                <textarea
                  aria-label="Default competition policy"
                  rows={3}
                  value={c.eligibility_text}
                  onChange={e => patch({ eligibility_text: e.target.value })}
                />
              </label>
              <label>
                {t('s3.competitions.admin.defaults.bannerUrlLabel', langOpts)}
                <input
                  aria-label="Default banner URL"
                  value={c.banner?.image_url || ''}
                  onChange={e => patch({ banner: { ...c.banner, image_url: e.target.value } })}
                />
              </label>
              <label>
                {t('s3.competitions.admin.defaults.bannerAltLabel', langOpts)}
                <input
                  value={c.banner?.alt || ''}
                  onChange={e => patch({ banner: { ...c.banner, alt: e.target.value } })}
                />
              </label>
            </div>
          </section>

          {isVoiceRoomsSeries ? (
            <section className="champ-form-section">
              <div className="champ-voice-info-box">
                <Mic size={20} aria-hidden="true" />
                <div>
                  <strong>{t('s3.competitions.voiceRooms.rulesScopeTitle', langOpts)}</strong>
                  <p>{t('s3.competitions.voiceRooms.rulesScopeBody', langOpts)}</p>
                </div>
              </div>
              <div className="champ-voice-rules-card">
                <h3>{t('s3.competitions.voiceRooms.rulesSettingsTitle', langOpts)}</h3>
                <div className="champ-form-grid">
                  <label>
                    {t('s3.competitions.voiceRooms.minSpeakersLabel', langOpts)}
                    <input
                      aria-label={t('s3.competitions.voiceRooms.minSpeakersLabel', langOpts)}
                      type="number"
                      min="1"
                      max="50"
                      step="1"
                      value={roomRules.min_qualified_speakers === '' ? '' : roomRules.min_qualified_speakers}
                      onChange={e => {
                        const raw = e.target.value;
                        patchRoomRules({ min_qualified_speakers: raw === '' ? '' : Number(raw) });
                      }}
                    />
                  </label>
                  <label>
                    {t('s3.competitions.voiceRooms.minMinutesLabel', langOpts)}
                    <input
                      aria-label={t('s3.competitions.voiceRooms.minMinutesLabel', langOpts)}
                      type="number"
                      min="1"
                      max="120"
                      step="1"
                      value={roomRules.min_unmuted_seconds === '' ? '' : Math.round(Number(roomRules.min_unmuted_seconds) / 60)}
                      onChange={e => {
                        const raw = e.target.value;
                        patchRoomRules({ min_unmuted_seconds: raw === '' ? '' : Math.round(Number(raw) * 60) });
                      }}
                    />
                    <small className="champ-muted">{t('s3.competitions.voiceRooms.minMinutesHint', langOpts)}</small>
                  </label>
                </div>
              </div>
            </section>
          ) : !isNoGiftPool && (
            <section className="champ-form-section">
              <h2>{t('s3.competitions.admin.defaults.giftCatalogTitle', langOpts)}</h2>
              <p className="champ-muted">{t('s3.competitions.admin.defaults.giftCatalogHint', langOpts)}</p>
              <div className="champ-gift-pool">
                {workspace.gift_catalog.map(g => (
                  <label className="champ-pool-item" key={g.id}>
                    <input
                      type="checkbox"
                      aria-label={'Default Gift ' + g.name_en}
                      disabled={!g.is_active}
                      checked={state.pool.some(p => p.gift_id === g.id && p.enabled)}
                      onChange={e => {
                        const selected = e.target.checked;
                        setState(s => ({
                          ...s,
                          pool: s.pool.some(p => p.gift_id === g.id)
                            ? s.pool.map(p => (p.gift_id === g.id ? { ...p, enabled: selected } : p))
                            : [...s.pool, { gift_id: g.id, enabled: selected, rotation_order: s.pool.length }],
                        }));
                        setChanged(true);
                      }}
                    />
                    <AdminGiftIdentity gift={g} />
                  </label>
                ))}
              </div>
            </section>
          )}

          <section className="champ-form-section">
            <h2>{t('s3.competitions.admin.defaults.rewardsPositionsTitle', langOpts)}</h2>
            <div className="champ-mode-buttons">
              {effectiveModes.map(m => (
                <button
                  key={m}
                  type="button"
                  className="champ-button champ-button--quiet"
                  aria-pressed={activeMode === m}
                  onClick={() => setMode(m)}
                >
                  {m === 'room'
                    ? t('s3.competitions.voiceRooms.defaultRoomRewards', langOpts)
                    : m === 'sender'
                      ? t('s3.competitions.admin.defaults.defaultSenderRewards', langOpts)
                      : t('s3.competitions.admin.defaults.defaultReceiverRewards', langOpts)}
                </button>
              ))}
            </div>
            {activeMode === 'receiver' && (
              <p className="champ-muted">{t('s3.competitions.admin.receiverCoinsNotRequired', langOpts)}</p>
            )}
            {c.reward_tiers
              .filter(tItem => tItem.mode === activeMode)
              .map((tItem, i) => (
                <TierEditor
                  key={tItem.id}
                  tier={tItem}
                  index={i}
                  kind={kinds[tItem.id] || (isGrandGifts ? 'vehicle' : 'coins')}
                  onKindChange={k => setKinds(v => ({ ...v, [tItem.id]: k }))}
                  catalog={workspace.reward_catalog}
                  disabled={!enabled}
                  onChange={next => patch({ reward_tiers: c.reward_tiers.map(x => (x.id === tItem.id ? next : x)) })}
                  onRemove={() => patch({ reward_tiers: c.reward_tiers.filter(x => x.id !== tItem.id) })}
                />
              ))}
            <button
              type="button"
              className="champ-button champ-button--quiet"
              onClick={() => {
                const rank = 1 + Math.max(0, ...c.reward_tiers.filter(tItem => tItem.mode === activeMode).map(tItem => tItem.rank_to));
                patch({
                  reward_tiers: [...c.reward_tiers, { id: crypto.randomUUID(), mode: activeMode, rank_from: rank, rank_to: rank, rewards: [] }],
                });
              }}
            >
              {t('s3.competitions.admin.defaults.addDefaultTier', langOpts)}
            </button>
          </section>
        </fieldset>

        {error && <p className="champ-error" role="alert">{error}</p>}
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginTop: 14, fontSize: '0.84rem', fontWeight: 650, cursor: enabled ? 'pointer' : 'not-allowed' }}>
          <input
            type="checkbox"
            disabled={!enabled}
            checked={syncLiveCycles}
            onChange={e => setSyncLiveCycles(e.target.checked)}
          />
          <span>{t('s3.competitions.admin.defaults.syncLiveCyclesLabel', langOpts)}</span>
        </label>
        <div className="champ-default-actions">
          <button type="button" className="champ-button" disabled={!enabled || (!changed && !syncLiveCycles)} onClick={save}>
            <Save size={17} />
            {busy ? t('s3.competitions.admin.saving', langOpts) : t('s3.competitions.admin.defaults.saveButton', langOpts)}
          </button>
          <button
            type="button"
            className="champ-button champ-button--quiet"
            disabled={!enabled || !sourceDraft || sourceDirty}
            onClick={() => patch(withIds(recurringConfiguration(sourceDraft)))}
          >
            {t('s3.competitions.admin.defaults.copyFromCycle', langOpts)}
          </button>
        </div>
        <p className="champ-muted">{t('s3.competitions.admin.defaults.copyNote', langOpts)}</p>
      </details>
      {notice && <p className="champ-success" role="status">{notice}</p>}
    </>
  );
}
