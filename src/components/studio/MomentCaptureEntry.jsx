import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, Film, ImagePlus, Play, RotateCcw, Sparkles, Upload } from 'lucide-react';
import MusicRecorder from './MusicRecorder';
import DeviceCompositionEditor from './DeviceCompositionEditor';
import AiVideoGeneratorModal, { VipDiamondAiBadge } from './AiVideoGeneratorModal';
import TemplateStudioModal from './TemplateStudioModal';
import { cn } from '@/lib/utils';

export default function MomentCaptureEntry({
  editorState,
  draftSaved = true,
  onChange,
  onRecorded,
  onOpenDeviceUpload,
  onAiGenerated,
  onTemplateApplied = null,
  initialTemplateId = null,
  initialPrompt = '',
  defaultOpenAi = false,
  sourceVideoPost = null,
  compositionConfig = null,
  onCompositionChange,
  replyToComment = null,
  replyStickerPos = null,
  onReplyStickerPosChange,
  onResetProject = null,
  onBusyChange = null,
}) {
  const { t, i18n } = useTranslation();
  const isArabic = String(i18n.language || '').startsWith('ar');
  const [mode, setMode] = useState(() => {
    if (sourceVideoPost || replyToComment) return 'record';
    return 'none';
  });
  const [aiOpen, setAiOpen] = useState(Boolean(defaultOpenAi));
  const [templatesOpen, setTemplatesOpen] = useState(Boolean(initialTemplateId));
  const [busy, setBusy] = useState(false);

  const handleChildBusy = (nextBusy) => {
    setBusy(nextBusy);
    onBusyChange?.(nextBusy);
  };

  const hasPendingComposition = Boolean(
    editorState?.composition?.photos?.length ||
      editorState?.composition?.sound ||
      editorState?.composition?.textOverlays?.length ||
      editorState?.composition?.imageLayers?.length ||
      editorState?.composition?.customVideoOverlay
  );
  const hasPendingCameraSound = Boolean(editorState?.sound);
  const showPendingBanner = mode === 'none' && (hasPendingComposition || hasPendingCameraSound);

  return (
    <div className="famo-studio-modern mb-2.5 space-y-2">
      {showPendingBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-950 shadow-sm">
          <span className="font-bold">
            ⏳{' '}
            {t('studio_ai.uploader.pending_project_notice', {
              defaultValue: 'لديك مشروع غير مكتمل من جلسة سابقة',
            })}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setMode(hasPendingComposition ? 'photos' : 'record')}
              className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-amber-500 disabled:opacity-50"
            >
              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>
                {t('studio_ai.uploader.resume_pending_draft', {
                  defaultValue: 'استكمال المشروع',
                })}
              </span>
            </button>
            {onResetProject && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onResetProject()}
                className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>
                  {t('studio_ai.uploader.clear_pending_draft', {
                    defaultValue: 'مسح المشروع والبدء من جديد',
                  })}
                </span>
              </button>
            )}
          </div>
        </div>
      )}
      {/* Compact 3-Column Source Dock (Fits Side-by-Side on Mobile — Zero Long Scrolling) */}
      <div
        role="group"
        aria-label={t('studio_ai.moment_entry.source_group_aria')}
        className="grid grid-cols-3 gap-1.5 sm:gap-2.5"
      >
        <button
          type="button"
          disabled={busy}
          aria-pressed={mode === 'record'}
          onClick={() => setMode((m) => (m === 'record' ? 'none' : 'record'))}
          className={cn(
            'flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center transition cursor-pointer',
            mode === 'record'
              ? 'border-purple-600 bg-purple-600 text-white shadow-sm'
              : 'border-purple-200 bg-purple-50/80 text-purple-900 hover:bg-purple-100'
          )}
        >
          <Camera className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
          <span className="line-clamp-1 text-[11px] font-bold sm:text-xs">
            {t('studio_ai.moment_entry.record_camera_btn')}
          </span>
          <span
            className={cn(
              'text-[10px] font-semibold',
              mode === 'record' ? 'text-purple-100' : 'text-purple-700'
            )}
          >
            9:16 · Fullscreen
          </span>
        </button>

        <button
          type="button"
          disabled={busy || !draftSaved}
          onClick={() => {
            setMode('none');
            onOpenDeviceUpload?.();
          }}
          className="flex flex-col items-center justify-center gap-1 rounded-xl border border-sky-200 bg-sky-50/80 px-2 py-2.5 text-center text-sky-900 transition hover:bg-sky-100 disabled:opacity-50 cursor-pointer"
        >
          <Upload className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
          <span className="line-clamp-1 text-[11px] font-bold sm:text-xs">
            {t('studio_ai.moment_entry.upload_device_btn')}
          </span>
          <span className="line-clamp-1 text-[10px] text-sky-700/90">
            {t('studio_ai.moment_entry.upload_device_hint')}
          </span>
        </button>

        <button
          type="button"
          disabled={busy || !draftSaved}
          onClick={() => setAiOpen(true)}
          className="flex flex-col items-center justify-center gap-1 rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-600 via-purple-600 to-fuchsia-600 px-2 py-2 text-center text-white shadow-sm transition hover:opacity-95 disabled:opacity-50 cursor-pointer"
        >
          <Sparkles className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
          <span className="line-clamp-1 text-[11px] font-bold sm:text-xs">
            {t('studio_ai.moment_entry.ai_studio_btn')}
          </span>
          <VipDiamondAiBadge compact className="max-w-full truncate" />
        </button>
      </div>

      {/* Slim Photo Slideshow + Video Templates Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-500">9:16 · ≤ 3m</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy || !draftSaved}
            onClick={() => setTemplatesOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-300 bg-gradient-to-r from-fuchsia-50 via-purple-50 to-indigo-50 px-3 py-1 text-[11px] font-extrabold text-purple-800 shadow-sm transition hover:from-fuchsia-100 hover:to-indigo-100 disabled:opacity-50 cursor-pointer"
          >
            <Film className="h-3.5 w-3.5 text-fuchsia-600" aria-hidden="true" />
            <span>{isArabic ? '🎬 قوالب الفيديو' : '🎬 Video Templates'}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={mode === 'photos'}
            onClick={() => setMode((m) => (m === 'photos' ? 'none' : 'photos'))}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer',
              mode === 'photos'
                ? 'border-amber-600 bg-amber-600 text-white'
                : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
            )}
          >
            <ImagePlus className="h-3 w-3" aria-hidden="true" />
            {t('studio_ai.moment_entry.photos_slideshow_btn')}
          </button>
        </div>
      </div>

      {mode === 'record' && (
        <MusicRecorder
          editorState={editorState}
          draftSaved={draftSaved}
          onChange={onChange}
          onRecorded={onRecorded}
          onCancel={() => setMode('none')}
          reviewTools={false}
          mixOnDevice
          autoOpenCamera={!sourceVideoPost && !replyToComment}
          compact
          lockAspectRatio
          maxDurationSec={180}
          defaultAspectRatio="9:16"
          onBusyChange={handleChildBusy}
          sourceVideoPost={sourceVideoPost}
          compositionConfig={compositionConfig}
          onCompositionChange={onCompositionChange}
          replyToComment={replyToComment}
          replyStickerPos={replyStickerPos}
          onReplyStickerPosChange={onReplyStickerPosChange}
        />
      )}

      {mode === 'photos' && (
        <DeviceCompositionEditor
          initialEditorState={editorState}
          commitEditorState={onChange}
          onCancel={() => setMode('none')}
          onCommit={async (file, meta) => {
            setMode('none');
            await onRecorded?.(file, meta);
          }}
          draftSaved={draftSaved}
          onBusyChange={handleChildBusy}
        />
      )}

      <AiVideoGeneratorModal
        open={aiOpen}
        onOpenChange={setAiOpen}
        defaultAspectRatio="9:16"
        lockAspectRatio
        initialPrompt={initialPrompt}
        onGenerated={async (gen) => {
          if (onAiGenerated) {
            await onAiGenerated(gen);
          } else if (gen?.file) {
            await onRecorded?.(gen.file, { embeddedAudio: true });
          }
        }}
      />

      <TemplateStudioModal
        open={templatesOpen}
        onOpenChange={setTemplatesOpen}
        initialTemplateId={initialTemplateId}
        onApply={async (payload) => {
          if (onTemplateApplied) {
            await onTemplateApplied(payload);
          } else if (payload?.file) {
            await onRecorded?.(payload.file, {
              embeddedAudio: Boolean(payload.audioTrack?.audio_url),
              templateId: payload.template?.id || null,
            });
          }
        }}
      />
    </div>
  );
}
