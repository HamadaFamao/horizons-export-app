import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Film, Home, Sparkles, User } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { createPublicationReceiptAdapter } from '@/lib/audioStudio/publicationReceipt.mjs';
import { resolvedDraftOwner } from '@/lib/audioStudio/launchPolicy.mjs';
import { createDeviceAudioAdapter } from '@/lib/audioStudio/deviceAdapter.mjs';
import { createDraftSession } from '@/lib/audioStudio/draftSession.mjs';
import { readDraft, writeDraft } from '@/lib/audioStudio/draftStore.mjs';
import { useAuth } from '@/contexts/AuthContext';
import PostUploader from '@/components/PostUploader';
import MomentCaptureEntry from './MomentCaptureEntry';
import DeviceCompositionEditor from './DeviceCompositionEditor';
import RecordedVideoResult from './RecordedVideoResult';
import { cn } from '@/lib/utils';
import './compact-studio.css';

const defaultMomentReceiptAdapter =
  import.meta.env?.VITE_MOMENTS_CLASSIFICATION === '1'
    ? createPublicationReceiptAdapter(supabase, { moments: true })
    : null;

const db = 'famo-account-studio-drafts-v1';
const store = {
  read: (key) => readDraft(db, key),
  write: (key, data, revision) => writeDraft(data, revision, db, key),
};

function Workspace({
  owner,
  studioMode = 'moment',
  onModeChange,
  publishEnabled,
  publicationAdapter,
  initialAiVideo = null,
  initialAiPrompt = '',
  defaultOpenAi = false,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');

  const [initial, setInitial] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState({ saved: false });
  const [publishedResult, setPublishedResult] = useState(null);
  const [injectedFile, setInjectedFile] = useState(initialAiVideo?.file || null);
  const [injectedCaption, setInjectedCaption] = useState(initialAiVideo?.suggestedCaption || '');

  const session = useRef(null);
  const triggerDeviceUploadRef = useRef(null);
  const [adapter] = useState(createDeviceAudioAdapter);

  const draftId = studioMode === 'story' ? 'launch-story' : 'launch-video';

  useEffect(() => {
    setLoaded(false);
    let alive = true;
    const s = createDraftSession({
      accountId: owner,
      draftId,
      store,
      onState: setStatus,
    });
    session.current = s;
    s.load()
      .then((d) => {
        if (alive) {
          setInitial(d);
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (alive) setStatus({ saved: false, error: e.message });
      });

    const warn = (e) => {
      if (s.dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      alive = false;
      window.removeEventListener('beforeunload', warn);
      void s.close().catch(() => {});
      adapter.dispose();
    };
  }, [owner, draftId, adapter]);

  const change = useCallback((data) => session.current?.change(data), []);

  const effectiveAdapter = studioMode === 'story' ? null : publicationAdapter;

  return (
    <section
      className="compact-studio moment-editor"
      aria-label={t('studio_ai.moment_draft.section_aria')}
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <header className="studio-draft-heading space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="studio-eyebrow">{t('studio_ai.moment_draft.eyebrow')}</span>
            <h2 className="text-xl font-bold text-slate-900">
              {studioMode === 'story'
                ? t('studio_ai.moment_draft.heading_story')
                : t('studio_ai.moment_draft.heading_moment')}
            </h2>
          </div>
        </div>

        {/* Clear Top Mode Switcher Pill: Moment vs Story */}
        <div
          role="tablist"
          aria-label={t('studio_ai.moment_draft.mode_switcher_aria')}
          className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'moment'}
            onClick={() => {
              setPublishedResult(null);
              onModeChange?.('moment');
            }}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-2.5 text-center transition',
              studioMode === 'moment'
                ? 'bg-white text-purple-700 shadow-sm ring-1 ring-purple-200'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-bold">
              <Film className="h-4 w-4" aria-hidden="true" />
              {t('studio_ai.moment_draft.mode_moment_label')}
            </span>
            <span className="text-[11px] text-slate-500">
              {t('studio_ai.moment_draft.mode_moment_sub')}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'story'}
            onClick={() => {
              setPublishedResult(null);
              onModeChange?.('story');
            }}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-2.5 text-center transition',
              studioMode === 'story'
                ? 'bg-white text-rose-600 shadow-sm ring-1 ring-rose-200'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-bold">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {t('studio_ai.moment_draft.mode_story_label')}
            </span>
            <span className="text-[11px] text-slate-500">
              {t('studio_ai.moment_draft.mode_story_sub')}
            </span>
          </button>
        </div>
      </header>

      {publishedResult && (
        <div
          role="status"
          className="my-4 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-emerald-950 shadow-sm"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-2">
              <h3 className="text-sm font-bold">
                {publishedResult.contentKind === 'story'
                  ? t('studio_ai.moment_draft.story_published_title')
                  : t('studio_ai.moment_draft.moment_published_title')}
              </h3>
              <p className="text-xs text-emerald-800">
                {publishedResult.contentKind === 'story'
                  ? t('studio_ai.moment_draft.story_published_desc')
                  : t('studio_ai.moment_draft.moment_published_desc')}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  to="/"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                >
                  <Home className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('studio_ai.moment_draft.view_home_btn')}
                </Link>
                <Link
                  to={publishedResult.contentKind === 'story' ? '/profile?tab=stories' : '/profile'}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                >
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  {publishedResult.contentKind === 'story'
                    ? t('studio_ai.moment_draft.view_profile_stories_btn')
                    : t('studio_ai.moment_draft.view_profile_btn')}
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      <details className="my-2 text-xs text-slate-600">
        <summary className="cursor-pointer font-semibold text-slate-700">
          {t('studio_ai.moment_draft.about_draft_summary')}
        </summary>
        <p className="mt-1">{t('studio_ai.moment_draft.about_draft_p1')}</p>
        <p className="mt-1">{t('studio_ai.moment_draft.about_draft_p2')}</p>
      </details>

      <div className="moment-save-row mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <p role="status" className="text-slate-600">
          {status.error
            ? t('studio_ai.moment_draft.status_not_saved')
            : status.saved
              ? t('studio_ai.moment_draft.status_saved')
              : t('studio_ai.moment_draft.status_loading')}
        </p>
        {status.error && (
          <p role="alert" className="text-red-600">
            {status.error}
          </p>
        )}
        <button
          type="button"
          disabled={!loaded}
          onClick={() => void session.current?.retry().catch(() => {})}
          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <span aria-hidden="true">💾</span> {t('studio_ai.moment_draft.save_draft_btn')}
        </button>
      </div>

      {loaded && (
        <PostUploader
          momentLayout
          contentKind={studioMode}
          publicationAdapter={effectiveAdapter}
          localReview={!publishEnabled}
          initialType="video"
          localDraft={initial}
          onLocalDraftChange={change}
          localDraftSaved={status.saved}
          initialFile={injectedFile}
          initialCaption={injectedCaption}
          initialAiPrompt={initialAiPrompt}
          externalTriggerUploadRef={triggerDeviceUploadRef}
          onPostCreated={(info) => {
            setPublishedResult(info || { contentKind: studioMode });
          }}
          renderRecorder={(p) => (
            <MomentCaptureEntry
              {...p}
              initialPrompt={initialAiPrompt}
              defaultOpenAi={defaultOpenAi}
              onOpenDeviceUpload={() => triggerDeviceUploadRef.current?.()}
              onAiGenerated={async (gen) => {
                if (!gen?.file) return;
                if (gen.suggestedCaption) {
                  setInjectedCaption(gen.suggestedCaption);
                }
                setInjectedFile(gen.file);
                await p.onRecorded?.(gen.file, { embeddedAudio: true, aiGenerated: true });
              }}
            />
          )}
          renderMediaEditor={(p) => {
            if (p.initialEditorState?.embeddedAudio) {
              return (
                <RecordedVideoResult
                  streamlined
                  {...p}
                  previewOnly={!publishEnabled}
                  file={p.sourceFile}
                />
              );
            }
            if (p.initialEditorState?.composition?.sound) {
              return (
                <DeviceCompositionEditor
                  key={`${p.sourceFile.name}:${p.sourceFile.size}`}
                  {...p}
                />
              );
            }
            return (
              <details className="mb-3 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs">
                <summary className="cursor-pointer font-semibold text-slate-700">
                  {t('studio_ai.moment_draft.device_audio_mix_summary')}
                </summary>
                <div className="mt-2">
                  <DeviceCompositionEditor
                    key={`${p.sourceFile.name}:${p.sourceFile.size}`}
                    {...p}
                  />
                </div>
              </details>
            );
          }}
        />
      )}
    </section>
  );
}

export default function AccountStudioDraft({
  mode: controlledMode,
  onModeChange,
  publishEnabled = import.meta.env?.VITE_STUDIO_PUBLISH !== '0',
  publicationAdapter = defaultMomentReceiptAdapter,
  initialAiVideo = null,
  initialAiPrompt = '',
  defaultOpenAi = false,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');
  const [internalMode, setInternalMode] = useState(controlledMode === 'story' ? 'story' : 'moment');

  useEffect(() => {
    if (controlledMode === 'story' || controlledMode === 'moment') {
      setInternalMode(controlledMode);
    }
  }, [controlledMode]);

  const activeMode = controlledMode || internalMode;
  const handleModeSwitch = useCallback(
    (nextMode) => {
      setInternalMode(nextMode);
      onModeChange?.(nextMode);
    },
    [onModeChange]
  );

  const auth = useAuth();
  const owner = resolvedDraftOwner(auth);

  if (auth.loading || auth.isHydrating) {
    return (
      <p role="status" dir={isRtl ? 'rtl' : 'ltr'} className="p-4 text-sm text-slate-600">
        {t('studio_ai.moment_draft.account_loading')}
      </p>
    );
  }
  if (!owner) {
    return (
      <p dir={isRtl ? 'rtl' : 'ltr'} className="p-4 text-sm text-slate-700">
        <Link to="/auth" className="font-semibold text-indigo-600 underline">
          {t('studio_ai.moment_draft.sign_in_link')}
        </Link>{' '}
        {t('studio_ai.moment_draft.sign_in_suffix')}
      </p>
    );
  }

  return (
    <Workspace
      key={`${owner}:${activeMode}`}
      owner={owner}
      studioMode={activeMode}
      onModeChange={handleModeSwitch}
      publishEnabled={publishEnabled}
      publicationAdapter={publicationAdapter}
      initialAiVideo={initialAiVideo}
      initialAiPrompt={initialAiPrompt}
      defaultOpenAi={defaultOpenAi}
    />
  );
}
