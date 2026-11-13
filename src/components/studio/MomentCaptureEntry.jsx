import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, ImagePlus, Sparkles, Upload } from 'lucide-react';
import MusicRecorder from './MusicRecorder';
import DeviceCompositionEditor from './DeviceCompositionEditor';
import AiVideoGeneratorModal from './AiVideoGeneratorModal';
import { cn } from '@/lib/utils';

export default function MomentCaptureEntry({
  editorState,
  draftSaved = true,
  onChange,
  onRecorded,
  onOpenDeviceUpload,
  onAiGenerated,
  initialPrompt = '',
  defaultOpenAi = false,
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState(editorState?.composition ? 'photos' : 'none'); // 'none' | 'record' | 'photos'
  const [aiOpen, setAiOpen] = useState(Boolean(defaultOpenAi));
  const [busy, setBusy] = useState(false);

  return (
    <div className="mb-4 space-y-3">
      {/* 3 Primary Clear Source Entry Cards */}
      <div
        role="group"
        aria-label={t('studio_ai.moment_entry.source_group_aria')}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
      >
        <button
          type="button"
          disabled={busy}
          aria-pressed={mode === 'record'}
          onClick={() => setMode((m) => (m === 'record' ? 'none' : 'record'))}
          className={cn(
            'flex flex-col items-center justify-center gap-1.5 rounded-2xl border p-4 text-center transition',
            mode === 'record'
              ? 'border-purple-600 bg-purple-600 text-white shadow-md'
              : 'border-purple-200 bg-purple-50/70 text-purple-900 hover:bg-purple-100'
          )}
        >
          <Camera className="h-6 w-6" aria-hidden="true" />
          <span className="text-sm font-bold">{t('studio_ai.moment_entry.record_camera_btn')}</span>
          <span className={cn('text-[11px]', mode === 'record' ? 'text-purple-100' : 'text-purple-700/80')}>
            {t('studio_ai.moment_entry.record_camera_hint')}
          </span>
        </button>

        <button
          type="button"
          disabled={busy || !draftSaved}
          onClick={() => {
            setMode('none');
            onOpenDeviceUpload?.();
          }}
          className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-center text-sky-900 transition hover:bg-sky-100 disabled:opacity-50"
        >
          <Upload className="h-6 w-6" aria-hidden="true" />
          <span className="text-sm font-bold">{t('studio_ai.moment_entry.upload_device_btn')}</span>
          <span className="text-[11px] text-sky-700/80">{t('studio_ai.moment_entry.upload_device_hint')}</span>
        </button>

        <button
          type="button"
          disabled={busy || !draftSaved}
          onClick={() => setAiOpen(true)}
          className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-600 via-purple-600 to-fuchsia-600 p-4 text-center text-white shadow-md transition hover:opacity-95 disabled:opacity-50"
        >
          <Sparkles className="h-6 w-6" aria-hidden="true" />
          <span className="text-sm font-bold">{t('studio_ai.moment_entry.ai_studio_btn')}</span>
          <span className="text-[11px] text-indigo-100">{t('studio_ai.moment_entry.ai_studio_hint')}</span>
        </button>
      </div>

      {/* Secondary Photo Slideshow Composer Toggle */}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={busy}
          aria-pressed={mode === 'photos'}
          onClick={() => setMode((m) => (m === 'photos' ? 'none' : 'photos'))}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition',
            mode === 'photos'
              ? 'border-amber-600 bg-amber-600 text-white'
              : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
          )}
        >
          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
          {t('studio_ai.moment_entry.photos_slideshow_btn')}
        </button>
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
          autoOpenCamera
          maxDurationSec={180}
          defaultAspectRatio="9:16"
          onBusyChange={setBusy}
        />
      )}

      {mode === 'photos' && (
        <DeviceCompositionEditor
          initialEditorState={editorState}
          commitEditorState={onChange}
          onCommit={onRecorded}
          draftSaved={draftSaved}
          onBusyChange={setBusy}
        />
      )}

      <AiVideoGeneratorModal
        open={aiOpen}
        onOpenChange={setAiOpen}
        defaultAspectRatio="9:16"
        initialPrompt={initialPrompt}
        onGenerated={async (gen) => {
          if (onAiGenerated) {
            await onAiGenerated(gen);
          } else if (gen?.file) {
            await onRecorded?.(gen.file, { embeddedAudio: true });
          }
        }}
      />
    </div>
  );
}
