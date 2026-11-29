import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, Eye, EyeOff, Upload, Trash2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useCompetition } from './CompetitionContext';
import { createIdentityOwnerAPI } from './identity-owner-api';

export default function CompetitionIdentitySettings({ onUpdated = null }) {
  const { session } = useAuth();
  const { arabic: ar, adapter } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const [open, setOpen] = useState(false);

  if (!session?.access_token || !adapter.liveIdentities) return null;

  return (
    <details className="champ-info" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>
        {t('s3.competitions.identity.summaryTitle', langOpts)}
        <span aria-hidden="true">+</span>
      </summary>
      {open && <IdentitySession session={session} ar={ar} onUpdated={onUpdated} />}
    </details>
  );
}

function IdentitySession({ session, ar, onUpdated }) {
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const token = session.access_token;
  const userId = session.user.id;
  const owner = useMemo(() => ({ token, userId }), [token, userId]);
  const book = useRef({ owner: null, session: null, draft: null, lease: null });

  if (book.current.owner !== owner) {
    if (book.current.owner?.userId !== userId) {
      book.current.session = null;
      book.current.draft = null;
    }
    book.current.owner = owner;
    book.current.lease = null;
  }

  const [state, setState] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    const denied = () => {
      if (book.current.owner === owner) {
        book.current.draft = null;
        book.current.lease = null;
        setState({ owner, error: true });
      }
    };
    const api = createIdentityOwnerAPI({ accessToken: token, viewerId: userId, onDenied: denied });
    api.read({ signal: controller.signal }).then(status => {
      if (!alive || book.current.owner !== owner) return;
      if (book.current.session !== status.session_id) book.current.draft = null;
      book.current.session = status.session_id;
      const lease = {
        active: () => book.current.owner === owner && book.current.lease === lease,
        read: () => book.current.draft,
        write: value => { if (lease.active()) book.current.draft = value; },
      };
      book.current.lease = lease;
      setState({ owner, api, status, lease });
    }).catch(e => {
      if (alive && book.current.owner === owner && e.name !== 'AbortError') setState({ owner, error: true });
    });
    return () => { alive = false; controller.abort(); };
  }, [owner, token, userId, attempt]);

  if (state?.owner !== owner || !state.api) {
    return (
      <div className="champ-info-body" role="status">
        {state?.owner === owner && state.error ? (
          <>
            {t('s3.competitions.identity.verifyFailed', langOpts)}{' '}
            <button type="button" className="underline min-h-11" onClick={() => setAttempt(n => n + 1)}>
              {t('s3.competitions.identity.tryAgain', langOpts)}
            </button>
          </>
        ) : (
          t('s3.competitions.identity.verifying', langOpts)
        )}
      </div>
    );
  }

  return <IdentityForm key={token} {...state} ar={ar} onUpdated={onUpdated} />;
}

function IdentityForm({ api, status, lease, ar, onUpdated }) {
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const saved = lease.read();
  const [draft, setDraft] = useState(() => saved || {
    audience: status.settings.audience || 'everyone',
    display: status.settings.display || 'full',
    aliasEnabled: Boolean(status.settings.alias_enabled),
    aliasName: status.settings.alias_name || '',
    file: null,
    command: null,
  });
  const [head, setHead] = useState(status.avatar);
  const [preview, setPreview] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const operation = useRef(null);
  const alive = useRef(true);
  const valid = () => alive.current && lease.active();
  const write = next => {
    if (valid()) {
      lease.write(next);
      setDraft(next);
      setNotice('');
    }
  };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      operation.current?.abort();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let url;
    setPreview('');
    if (draft.file) {
      url = URL.createObjectURL(draft.file);
      setPreview(url);
    } else if (head.asset_id) {
      api.image(head.asset_id, { signal: controller.signal }).then(blob => {
        if (valid() && !controller.signal.aborted) {
          url = URL.createObjectURL(blob);
          setPreview(url);
        }
      }).catch(() => {});
    }
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [draft.file, head.asset_id, api, lease]);

  const hasPhoto = Boolean(draft.file || head.asset_id);
  const trimmedAlias = (draft.aliasName || '').trim();
  const hasValidName = trimmedAlias.length >= 2 && trimmedAlias.length <= 40;
  const canEnableAlias = hasPhoto && hasValidName;

  async function run(kind) {
    if (operation.current || !valid()) return;

    if (kind === 'save' && draft.aliasEnabled && !canEnableAlias) {
      setError(t('s3.competitions.identity.aliasRequirementsError', langOpts));
      return;
    }
    if (kind === 'save' && trimmedAlias && !hasValidName) {
      setError(t('s3.competitions.identity.aliasRequirementsError', langOpts));
      return;
    }

    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError('');
    setNotice('');
    let next = draft;

    try {
      if (kind === 'delete' || (kind === 'save' && draft.file)) {
        const mutation = kind === 'delete' ? 'delete' : 'upload';
        const command = draft.command?.kind === mutation
          ? draft.command
          : {
              kind: mutation,
              file: mutation === 'upload' ? draft.file : null,
              key: crypto.randomUUID(),
              revision: head.revision,
            };
        next = { ...draft, command };
        write(next);
        await api.mutate(command, { signal: controller.signal });
        if (!valid()) return;
        next = {
          ...next,
          file: null,
          command: null,
          ...(kind === 'delete' ? { aliasEnabled: false } : {}),
        };
        write(next);
      }

      if (kind === 'save') {
        await api.privacy(
          {
            audience: next.audience || 'everyone',
            display: next.display || 'full',
            alias_enabled: Boolean(next.aliasEnabled),
            alias_name: (next.aliasName || '').trim(),
          },
          { signal: controller.signal }
        );
        if (!valid()) return;
      }

      const fresh = await api.read({ signal: controller.signal });
      if (!valid()) return;
      setHead(fresh.avatar);
      const syncedDraft = {
        audience: fresh.settings.audience || 'everyone',
        display: fresh.settings.display || 'full',
        aliasEnabled: Boolean(fresh.settings.alias_enabled),
        aliasName: fresh.settings.alias_name || '',
        file: null,
        command: null,
      };
      lease.write(syncedDraft);
      setDraft(syncedDraft);
      setNotice(
        kind === 'delete'
          ? t('s3.competitions.identity.aliasRemovedNotice', langOpts)
          : t('s3.competitions.identity.savedNotice', langOpts)
      );
      onUpdated?.();
    } catch (e) {
      if (!valid() || controller.signal.aborted) return;
      if (e.status === 409) {
        write({ ...next, command: null });
        try {
          const fresh = await api.read({ signal: controller.signal });
          if (valid()) setHead(fresh.avatar);
        } catch {}
      }
      if (valid()) {
        setError(
          e.status === 409
            ? t('s3.competitions.identity.photoConflictError', langOpts)
            : t('s3.competitions.identity.saveFailedError', langOpts)
        );
      }
    } finally {
      if (valid()) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  const isHiddenProfile = !draft.aliasEnabled && (draft.display === 'hidden' || draft.audience === 'nobody');

  return (
    <div className="champ-info-body">
      <div className="flex flex-col items-start gap-3 self-start min-w-0">
        <p className="leading-relaxed">{t('s3.competitions.identity.intro', langOpts)}</p>
        <div
          className={`inline-flex items-center gap-2 w-fit max-w-full leading-snug px-3.5 py-1.5 rounded-full text-xs font-bold ${
            draft.aliasEnabled
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
              : isHiddenProfile
                ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                : 'bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300'
          }`}
        >
          {draft.aliasEnabled ? (
            <ShieldCheck size={15} className="shrink-0" aria-hidden="true" />
          ) : isHiddenProfile ? (
            <EyeOff size={15} className="shrink-0" aria-hidden="true" />
          ) : (
            <Eye size={15} className="shrink-0" aria-hidden="true" />
          )}
          <span>
            {draft.aliasEnabled
              ? t('s3.competitions.identity.aliasStatusActive', langOpts)
              : isHiddenProfile
                ? t('s3.competitions.identity.visibilityHiddenStatus', {
                    defaultValue: t('s3.competitions.identity.profileHiddenBadge', langOpts),
                    ...langOpts,
                  })
                : t('s3.competitions.identity.aliasStatusOff', langOpts)}
          </span>
        </div>
      </div>

      <form onSubmit={e => { e.preventDefault(); run('save'); }} className="grid gap-4 mt-4 min-w-0">
        <div className="grid gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-zinc-900/60 min-w-0">
          <label className="flex items-center gap-3 min-h-11 font-semibold text-sm cursor-pointer">
            <input
              type="checkbox"
              disabled={busy}
              checked={draft.display === 'full'}
              className="w-4 h-4 shrink-0"
              onChange={e => {
                setError('');
                write({ ...draft, display: e.target.checked ? 'full' : 'hidden' });
              }}
            />
            <span>{t('s3.competitions.identity.showNamePhoto', langOpts)}</span>
          </label>
          <label className="grid gap-2 text-sm font-semibold">
            <span>{t('s3.competitions.identity.whoCanSeeLabel', langOpts)}</span>
            <select
              disabled={busy || draft.display === 'hidden'}
              value={draft.audience}
              className="w-full min-h-12 rounded-xl border px-3.5 py-2.5 bg-white dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100 disabled:opacity-60"
              onChange={e => {
                setError('');
                write({ ...draft, audience: e.target.value });
              }}
            >
              {['everyone', 'friends', 'mutual', 'nobody'].map(value => (
                <option key={value} value={value}>
                  {t(`s3.competitions.identity.audience_${value}`, langOpts)}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {t('s3.competitions.identity.friendsNote', langOpts)}
          </p>
        </div>
        <label className="grid gap-2 text-sm font-semibold">
          <span>{t('s3.competitions.identity.aliasNameLabel', langOpts)}</span>
          <input
            type="text"
            maxLength={40}
            disabled={busy}
            value={draft.aliasName}
            placeholder={t('s3.competitions.identity.aliasNamePlaceholder', langOpts)}
            className="w-full min-h-12 rounded-xl border px-3.5 py-2.5 bg-white dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100"
            onChange={e => {
              const aliasName = e.target.value;
              const nextValidName = aliasName.trim().length >= 2 && aliasName.trim().length <= 40;
              setError('');
              write({
                ...draft,
                aliasName,
                ...(draft.aliasEnabled && !nextValidName ? { aliasEnabled: false } : {}),
              });
            }}
          />
        </label>

        <div className="grid gap-3 p-4 border border-dashed rounded-2xl dark:border-zinc-700">
          <div className="flex items-center gap-4 flex-wrap">
            {preview ? (
              <img
                src={preview}
                alt={t('s3.competitions.identity.privatePhotoAlt', langOpts)}
                className="w-20 h-20 rounded-full object-cover ring-2 ring-amber-400/70 shadow-md"
              />
            ) : (
              <div className="w-20 h-20 rounded-full grid place-items-center bg-slate-100 dark:bg-zinc-800 text-slate-400">
                <Upload size={22} aria-hidden="true" />
              </div>
            )}
            <div className="flex flex-col items-start gap-2 min-w-0 flex-1">
              <span className="text-sm font-semibold">{t('s3.competitions.identity.aliasPhotoLabel', langOpts)}</span>
              <label
                className={`inline-flex items-center gap-2 min-h-10 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 text-xs sm:text-sm font-semibold transition ${
                  busy ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                }`}
              >
                <Upload size={15} aria-hidden="true" />
                <span>{t('s3.competitions.identity.choosePhotoAria', langOpts)}</span>
                <input
                  aria-label={t('s3.competitions.identity.choosePhotoAria', langOpts)}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={busy}
                  className="sr-only"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2097152) {
                      setError(t('s3.competitions.identity.fileValidationError', langOpts));
                      return;
                    }
                    setError('');
                    write({ ...draft, file, command: null });
                  }}
                />
              </label>
              {draft.file?.name && (
                <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-full">{draft.file.name}</span>
              )}
            </div>
          </div>
          {draft.file && <p role="status" className="text-xs text-amber-700 dark:text-amber-300">{t('s3.competitions.identity.photoPendingSave', langOpts)}</p>}
          <div className="flex flex-wrap gap-3">
            {draft.file && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError('');
                  write({
                    ...draft,
                    file: null,
                    command: null,
                    ...(!head.asset_id ? { aliasEnabled: false } : {}),
                  });
                }}
                className="underline text-sm min-h-10"
              >
                {t('s3.competitions.identity.cancelSelection', langOpts)}
              </button>
            )}
            {head.asset_id && (
              <button
                type="button"
                disabled={busy}
                onClick={() => run('delete')}
                className="inline-flex items-center gap-1.5 underline text-sm text-rose-700 dark:text-rose-400 min-h-10"
              >
                <Trash2 size={14} aria-hidden="true" />
                {t('s3.competitions.identity.removePrivatePhoto', langOpts)}
              </button>
            )}
          </div>
        </div>

        <label className="grid gap-1.5 p-3.5 rounded-2xl border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-zinc-900/60 cursor-pointer">
          <span className="flex items-center gap-3 font-semibold text-sm">
            <input
              type="checkbox"
              disabled={busy}
              checked={Boolean(draft.aliasEnabled)}
              className="w-4 h-4 shrink-0"
              onChange={e => {
                const nextEnabled = e.target.checked;
                if (nextEnabled && !canEnableAlias) {
                  setError(t('s3.competitions.identity.aliasRequirementsError', langOpts));
                  return;
                }
                setError('');
                write({ ...draft, aliasEnabled: nextEnabled });
              }}
            />
            <span>{t('s3.competitions.identity.aliasToggleLabel', langOpts)}</span>
          </span>
          <span className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {t('s3.competitions.identity.aliasToggleHint', langOpts)}
          </span>
          {!canEnableAlias && (
            <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
              {t('s3.competitions.identity.aliasPhotoRequiredHint', langOpts)}
            </span>
          )}
        </label>

        {error && <p role="alert" className="text-sm font-medium text-rose-700 dark:text-rose-400">{error}</p>}
        {notice && <p role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-400">{notice}</p>}

        <button
          type="submit"
          disabled={busy}
          className="min-h-12 rounded-xl bg-violet-700 hover:bg-violet-600 px-4 py-3 text-white font-semibold disabled:opacity-60 transition"
        >
          {busy ? t('s3.competitions.identity.saving', langOpts) : t('s3.competitions.identity.saveButton', langOpts)}
        </button>
      </form>
    </div>
  );
}
