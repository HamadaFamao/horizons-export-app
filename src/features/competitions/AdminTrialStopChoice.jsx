import React, { useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useTranslation } from 'react-i18next';
import { useCompetition } from './CompetitionContext';

export default function AdminTrialStopChoice({ cycle, canAward, onChanged }) {
  const { adapter, arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const dir = ar ? 'rtl' : i18n.dir();

  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const intent = useRef(adapter.draftContinuity?.read()?.stopIntent || null);
  const alive = useRef(true);
  React.useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const stop = async () => {
    if (!choice || busy) return;
    const context = { competitionId: cycle.id, expectedRevision: cycle.revision, decision: choice };
    if (!intent.current || JSON.stringify(intent.current.context) !== JSON.stringify(context)) {
      intent.current = { context, requestId: crypto.randomUUID() };
    }
    adapter.draftContinuity?.write({ ...adapter.draftContinuity?.read(), stopIntent: intent.current });
    setBusy(true);
    setError('');
    try {
      await adapter.stopTrial({ ...context, requestId: intent.current.requestId });
      if (alive.current) {
        setOpen(false);
        onChanged();
      }
    } catch (e) {
      if (alive.current) {
        setError(
          e.status === 409
            ? t('s3.competitions.admin.trialStop.conflictError', langOpts)
            : e.message
        );
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={v => {
        if (!busy) {
          setOpen(v);
          if (v) {
            setChoice('');
            setError('');
          }
        }
      }}
    >
      <Dialog.Trigger asChild>
        <button type="button" className="champ-button champ-button--quiet">
          {t('s3.competitions.admin.trialStop.trigger', langOpts)}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="champ-dialog-overlay" />
        <Dialog.Content className="champ-explainer champ-stop-dialog" dir={dir}>
          <Dialog.Title className="champ-explainer-title">
            {t('s3.competitions.admin.trialStop.title', langOpts)}
          </Dialog.Title>
          <Dialog.Description className="champ-explainer-description">
            {cycle.title}
            <br />
            {t('s3.competitions.admin.trialStop.description', langOpts)}
          </Dialog.Description>
          <fieldset className="champ-stop-options" disabled={busy}>
            <legend>{t('s3.competitions.admin.trialStop.decisionLegend', langOpts)}</legend>
            <label>
              <input
                type="radio"
                name="stop-choice"
                value="award"
                checked={choice === 'award'}
                disabled={!canAward}
                onChange={() => setChoice('award')}
              />
              <span>
                <strong>{t('s3.competitions.admin.trialStop.awardTitle', langOpts)}</strong>
                <small>{t('s3.competitions.admin.trialStop.awardDesc', langOpts)}</small>
              </span>
            </label>
            <label>
              <input
                type="radio"
                name="stop-choice"
                value="cancel"
                checked={choice === 'cancel'}
                onChange={() => setChoice('cancel')}
              />
              <span>
                <strong>{t('s3.competitions.admin.trialStop.cancelTitle', langOpts)}</strong>
                <small>{t('s3.competitions.admin.trialStop.cancelDesc', langOpts)}</small>
              </span>
            </label>
          </fieldset>
          {!canAward && <p className="champ-warning">{t('s3.competitions.admin.trialStop.awardPermissionNote', langOpts)}</p>}
          {error && <p className="champ-error" role="alert">{error}</p>}
          <div className="champ-stop-actions">
            <button className="champ-button" disabled={busy || !choice} onClick={stop}>
              {busy
                ? t('s3.competitions.admin.trialStop.working', langOpts)
                : choice === 'award'
                  ? t('s3.competitions.admin.trialStop.confirmAward', langOpts)
                  : choice === 'cancel'
                    ? t('s3.competitions.admin.trialStop.confirmCancel', langOpts)
                    : t('s3.competitions.admin.trialStop.chooseOption', langOpts)}
            </button>
            <Dialog.Close asChild>
              <button className="champ-button champ-button--quiet" disabled={busy}>
                {t('s3.competitions.admin.trialStop.back', langOpts)}
              </button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
