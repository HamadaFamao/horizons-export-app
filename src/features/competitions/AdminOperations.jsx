import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Play, ShieldAlert, Archive, RefreshCw } from 'lucide-react';
import { useCompetition, useCompetitionQuery } from './CompetitionContext';
import {
  broadcasterHorizon,
  creatorHorizon,
  isBroadcaster,
  isCoinScored,
  isHonorOnlySeries,
  isVideoCreator,
  isVoiceRooms,
  rewardDetail,
  rewardName,
} from './model';
import './competition-admin-details.css';

const CREATOR_TITLE_KEYS = {
  daily: 's3.competitions.creators.dailyTitle',
  weekly: 's3.competitions.creators.weeklyTitle',
  monthly: 's3.competitions.creators.monthlyTitle',
  yearly: 's3.competitions.creators.yearlyTitle',
};

const BROADCASTER_TITLE_KEYS = {
  daily: 's3.competitions.broadcasters.dailyTitle',
  weekly: 's3.competitions.broadcasters.weeklyTitle',
  monthly: 's3.competitions.broadcasters.monthlyTitle',
  yearly: 's3.competitions.broadcasters.yearlyTitle',
};

function resolveSeriesLabel(statusData, cycle, t, langOpts) {
  const source = statusData?.competition_type ? statusData : cycle;
  if (isVideoCreator(source)) {
    const h = creatorHorizon(source);
    return t(CREATOR_TITLE_KEYS[h] || 's3.competitions.common.videoCreatorsChampionship', langOpts);
  }
  if (isBroadcaster(source)) {
    const h = broadcasterHorizon(source);
    return t(BROADCASTER_TITLE_KEYS[h] || 's3.competitions.common.liveBroadcastersChampionship', langOpts);
  }
  if (isVoiceRooms(source)) {
    return t('s3.competitions.common.dailyVoiceRoomsChampionship', langOpts);
  }
  if (isCoinScored(source)) {
    return t('s3.competitions.grand.adminTitle', langOpts);
  }
  if (source?.competition_type === 'weekly_gift') {
    return t('s3.competitions.admin.weeklyTitle', langOpts);
  }
  return '';
}

export default function AdminOperations({ cycle, dirty, disabled, onChanged, onBusy, launchPaused = false, onStatusLoaded = null }) {
  const { adapter, arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const isAr = ar || i18n.language?.startsWith('ar');
  const locale = i18n.resolvedLanguage || i18n.language || 'en';

  const load = useCallback(signal => adapter.getOperations(cycle.id, { signal }), [adapter, cycle.id, cycle.revision]);
  const query = useCompetitionQuery(load, 'operations:' + cycle.id);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const active = useRef(true);
  const inFlight = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const s = query.data;
  const voiceRooms = isVoiceRooms(s) || isVoiceRooms(cycle);
  const broadcasterMode = isBroadcaster(s) || isBroadcaster(cycle);
  const creatorMode = isVideoCreator(s) || isVideoCreator(cycle);
  const honorOnlyTrack = isHonorOnlySeries(s?.competition_type ? s : cycle) || broadcasterMode || creatorMode;
  const seriesLabel = resolveSeriesLabel(s, cycle, t, langOpts);
  const stale = !s || s.revision !== cycle.revision || s.state !== cycle.state;
  const blocked = busy || disabled || dirty || stale || !!query.error || query.refreshing;

  useEffect(() => {
    if (s && onStatusLoaded) onStatusLoaded(s);
  }, [s, onStatusLoaded]);

  const execute = async (operation) => {
    if (blocked || inFlight.current) return;

    if (
      operation === 'settle' &&
      !window.confirm(
        t(
          honorOnlyTrack
            ? 's3.competitions.admin.ops.confirmSettleHonorTrack'
            : 's3.competitions.admin.ops.confirmSettle',
          langOpts
        )
      )
    ) {
      return;
    }
    if (operation === 'cancel' && !window.confirm(t('s3.competitions.admin.ops.confirmCancel', langOpts))) {
      return;
    }

    inFlight.current = true;
    setBusy(true);
    onBusy(true);
    setError('');
    setNotice('');

    try {
      await adapter.executeOperation(operation, {
        competitionId: cycle.id,
        ...(operation === 'publish' ? { expectedRevision: cycle.revision } : {}),
        ...(operation === 'cancel' ? { reason: 'admin_cancelled' } : {}),
      });
      if (!active.current) return;
      setNotice(t('s3.competitions.admin.ops.confirmedSuccess', langOpts));
      onChanged();
    } catch (e) {
      if (active.current) {
        const failureKey = e.reason ? `s3.competitions.admin.ops.failures.${e.reason}` : null;
        const translatedFailure = failureKey ? t(failureKey, { defaultValue: '', ...langOpts }) : '';
        setError(translatedFailure || e.message || t('s3.competitions.admin.ops.genericFailure', langOpts));
      }
    } finally {
      inFlight.current = false;
      if (active.current) {
        setBusy(false);
        onBusy(false);
        query.refresh();
      }
    }
  };

  const awards = s?.awards || s?.grants || [];
  const events = s?.events || [];

  return (
    <section className="champ-form-section champ-operations" aria-label={t('s3.competitions.admin.ops.ariaLabel', langOpts)}>
      <div className="champ-operations-heading">
        <div>
          <small className="champ-eyebrow">
            {t('s3.competitions.admin.ops.eyebrow', langOpts)}
            {seriesLabel ? ` · ${seriesLabel}` : ''}
          </small>
          <h2>{t('s3.competitions.admin.ops.title', langOpts)}</h2>
        </div>
        <button
          type="button"
          className="champ-button champ-button--quiet"
          disabled={busy}
          onClick={() => { query.refresh(); onChanged(); }}
        >
          <RefreshCw size={15} />
          {t('s3.competitions.admin.ops.refreshStatus', langOpts)}
        </button>
      </div>

      <p className="champ-muted">{t('s3.competitions.admin.ops.subtitle', langOpts)}</p>
      {launchPaused && ['draft', 'scheduled'].includes(cycle.state) && (
        <p className="champ-warning">{t('s3.competitions.admin.ops.launchPausedHint', langOpts)}</p>
      )}
      {dirty && <p className="champ-warning">{t('s3.competitions.admin.ops.saveChangesFirst', langOpts)}</p>}
      {query.loading && <p role="status">{t('s3.competitions.admin.ops.loadingStatus', langOpts)}</p>}
      {query.error && <p role="alert">{t('s3.competitions.admin.ops.statusLoadError', langOpts)}</p>}

      {s && (
        <>
          <div className="champ-operations-metrics">
            <div>
              <span>{t('s3.competitions.admin.ops.metricState', langOpts)}</span>
              <strong data-testid="operation-state">{s.state}</strong>
            </div>
            {(broadcasterMode || creatorMode) ? (
              <>
                <div>
                  <span>
                    {t(
                      creatorMode
                        ? 's3.competitions.admin.ops.metricActiveCreators'
                        : 's3.competitions.admin.ops.metricActiveBroadcasters',
                      langOpts
                    )}
                  </span>
                  <strong data-testid={creatorMode ? 'operation-active-creators' : 'operation-active-broadcasters'}>
                    {Number(s.unique_senders || 0).toLocaleString(locale)}
                  </strong>
                </div>
                <div>
                  <span>
                    {t(
                      creatorMode
                        ? 's3.competitions.admin.ops.metricQualifiedCreators'
                        : 's3.competitions.admin.ops.metricQualifiedBroadcasters',
                      langOpts
                    )}
                  </span>
                  <strong data-testid={creatorMode ? 'operation-qualified-creators' : 'operation-qualified-broadcasters'}>
                    {Number(s.unique_receivers || 0).toLocaleString(locale)}
                  </strong>
                </div>
                <div>
                  <span>{t('s3.competitions.admin.ops.metricMaxCoins', langOpts)}</span>
                  <strong dir="ltr">{Number(s.configured_maximum || 0).toLocaleString(locale)}</strong>
                </div>
                <div>
                  <span>{t('s3.competitions.admin.ops.metricGiftsAccepted', langOpts)}</span>
                  <strong>{Number(s.accepted_gift_quantity || 0).toLocaleString(locale)}</strong>
                </div>
                <div>
                  <span>{t('s3.competitions.admin.ops.metricCoinsCirculated', langOpts)}</span>
                  <strong dir="ltr">{Number(s.accepted_coin_volume || 0).toLocaleString(locale)}</strong>
                </div>
              </>
            ) : voiceRooms ? (
              <>
                <div>
                  <span>{t('s3.competitions.admin.ops.metricActiveRooms', langOpts)}</span>
                  <strong data-testid="operation-active-rooms">{Number(s.unique_senders || 0).toLocaleString(locale)}</strong>
                </div>
                <div>
                  <span>{t('s3.competitions.admin.ops.metricQualifiedRooms', langOpts)}</span>
                  <strong data-testid="operation-qualified-rooms">{Number(s.unique_receivers || 0).toLocaleString(locale)}</strong>
                </div>
                <div>
                  <span>{t('s3.competitions.admin.ops.metricMaxCoins', langOpts)}</span>
                  <strong dir="ltr">{Number(s.configured_maximum || 0).toLocaleString(locale)}</strong>
                </div>
                <div>
                  <span>{t('s3.competitions.admin.ops.metricGiftsAccepted', langOpts)}</span>
                  <strong>{Number(s.accepted_gift_quantity || 0).toLocaleString(locale)}</strong>
                </div>
                <div>
                  <span>{t('s3.competitions.admin.ops.metricCoinsCirculated', langOpts)}</span>
                  <strong dir="ltr">{Number(s.accepted_coin_volume || 0).toLocaleString(locale)}</strong>
                </div>
              </>
            ) : (
              <>
                <div>
                  <span>{t('s3.competitions.admin.ops.metricGiftsAccepted', langOpts)}</span>
                  <strong>{Number(s.accepted_gift_quantity || 0).toLocaleString(locale)}</strong>
                </div>
                {isCoinScored(s) ? (
                  <div>
                    <span>{t('s3.competitions.admin.ops.metricCoinsCirculated', langOpts)}</span>
                    <strong dir="ltr">{Number(s.accepted_coin_volume || 0).toLocaleString(locale)}</strong>
                  </div>
                ) : (
                  <div>
                    <span>{t('s3.competitions.admin.ops.metricMaxCoins', langOpts)}</span>
                    <strong>{Number(s.configured_maximum || 0).toLocaleString(locale)}</strong>
                  </div>
                )}
                <div>
                  <span>{t('s3.competitions.admin.ops.metricParticipants', langOpts)}</span>
                  <strong dir="ltr">
                    {Number(s.unique_senders || 0)} / {Number(s.unique_receivers || 0)}
                  </strong>
                </div>
              </>
            )}
          </div>

          {stale && <p className="champ-warning">{t('s3.competitions.admin.ops.staleWarning', langOpts)}</p>}

          <div className="champ-operations-actions">
            {s.can_publish && (
              <button
                type="button"
                className="champ-button"
                disabled={blocked}
                onClick={() => execute('publish')}
              >
                <Play size={15} />
                {t('s3.competitions.admin.ops.btnPublish', langOpts)}
              </button>
            )}
            {s.can_settle && (
              <button
                type="button"
                className="champ-button"
                disabled={blocked}
                onClick={() => execute('settle')}
              >
                <CheckCircle2 size={15} />
                {t('s3.competitions.admin.ops.btnSettle', langOpts)}
              </button>
            )}
            {s.can_cancel && (
              <button
                type="button"
                className="champ-button champ-button--quiet"
                disabled={blocked}
                onClick={() => execute('cancel')}
              >
                <ShieldAlert size={15} />
                {t('s3.competitions.admin.ops.btnCancel', langOpts)}
              </button>
            )}
            {s.can_archive && (
              <button
                type="button"
                className="champ-button champ-button--quiet"
                disabled={blocked}
                onClick={() => execute('archive')}
              >
                <Archive size={15} />
                {t('s3.competitions.admin.ops.btnArchive', langOpts)}
              </button>
            )}
          </div>

          {awards.length > 0 && (
            <div className="champ-grant-status">
              <h3>{t('s3.competitions.admin.ops.awardsTitle', langOpts)}</h3>
              <p>
                {t('s3.competitions.admin.ops.awardsCountLabel', langOpts)}{' '}
                <strong data-testid="grant-count">
                  {awards.filter(g => g.state === 'granted').length} / {awards.length}
                </strong>
              </p>
              <ul>
                {awards.map(g => (
                  <li key={g.grant_id} data-grant-id={g.grant_id}>
                    <div>
                      <strong>
                        {g.mode === 'creator'
                          ? t('s3.competitions.creators.rewardsTab', langOpts)
                          : g.mode === 'broadcaster'
                            ? t('s3.competitions.broadcasters.rewardsTab', langOpts)
                            : g.mode === 'room'
                              ? t('s3.competitions.voiceRooms.roomRewardsTab', langOpts)
                              : g.mode === 'sender'
                                ? t('s3.competitions.tabs.senders', langOpts)
                                : t('s3.competitions.tabs.receivers', langOpts)} · #{g.rank}
                        {g.user_name ? ` · ${g.user_name}` : ''}
                      </strong>
                      <span>
                        {rewardName(g.reward, isAr)} · {rewardDetail(g.reward, isAr)}
                      </span>
                    </div>
                    <span className={g.state === 'granted' ? 'champ-success' : 'champ-muted'}>
                      {g.state === 'granted'
                        ? t('s3.competitions.admin.ops.stateGranted', langOpts)
                        : t('s3.competitions.admin.ops.statePending', langOpts)}
                    </span>
                    {g.granted_at && (
                      <time dateTime={g.granted_at}>
                        {new Date(g.granted_at).toLocaleString(locale)}
                      </time>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {events.length > 0 && (
            <details>
              <summary>{t('s3.competitions.admin.ops.lifecycleHistory', langOpts)}</summary>
              <ol>
                {events.map((e, idx) => (
                  <li key={`${e.operation}-${idx}`}>
                    {e.operation} ·{' '}
                    <time dateTime={e.occurred_at}>{new Date(e.occurred_at).toLocaleString(locale)}</time>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </>
      )}

      {notice && <p className="champ-success" role="status">{notice}</p>}
      {error && <p className="champ-error" role="alert">{error}</p>}
    </section>
  );
}
