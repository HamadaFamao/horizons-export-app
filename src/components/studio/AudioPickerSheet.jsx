import React, { useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, FolderOpen, Music, ShieldCheck, User, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import MusicLibraryManager from '@/components/audio/MusicLibraryManager';
import {
  AUDIO_FILE_ACCEPT,
  licenseLabel,
  trackDisplayTitle,
} from '@/lib/audioLibraryClient';

export const LicenseBadge = ({ track, isAr }) => (
  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
    {licenseLabel(track?.license_type, isAr)}
  </span>
);

export const CopyrightNotice = ({ className = '' }) => {
  const { t } = useTranslation();
  return (
    <p
      className={`rounded-lg border border-amber-300/70 bg-amber-50 p-2.5 text-xs leading-relaxed text-amber-900 ${className}`}
    >
      <AlertTriangle
        className="me-1 inline h-3.5 w-3.5 align-text-bottom text-amber-600"
        aria-hidden="true"
      />
      {t('music_lib.picker.copyright_notice', {
        defaultValue:
          'Choose from Famo Global Library, your Personal Library, or upload audio you own or have rights to share.',
      })}{' '}
      <Link
        to="/terms"
        target="_blank"
        rel="noopener noreferrer"
        className="font-semibold underline"
      >
        {t('music_lib.picker.terms_link', { defaultValue: 'Terms' })}
      </Link>
    </p>
  );
};

const AudioPickerContent = ({
  selectedTrack,
  onSelect,
  onSelectTrack,
  onLocalFileSelect,
  volume = 0.85,
  onVolume,
  mixOriginal = true,
  onMixOriginal,
  hasVideo = false,
  isBusiness = false,
  hideMixControls = false,
  autoCloseOnSelect = false,
  onClose,
}) => {
  const { t, i18n } = useTranslation();
  const localAudioInputRef = useRef(null);

  const emitSelect = useCallback(
    (track) => {
      if (typeof onSelect === 'function') {
        onSelect(track);
      } else if (typeof onSelectTrack === 'function') {
        onSelectTrack(track);
      }
    },
    [onSelect, onSelectTrack]
  );

  const handleTrackChosen = useCallback(
    (track) => {
      emitSelect(track);
      if (autoCloseOnSelect) {
        onClose?.();
      }
    },
    [emitSelect, autoCloseOnSelect, onClose]
  );

  const handleLocalFileChange = useCallback(
    async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || typeof onLocalFileSelect !== 'function') return;
      await onLocalFileSelect(file);
      onClose?.();
    },
    [onLocalFileSelect, onClose]
  );

  const selectedSource =
    selectedTrack?.original_source || selectedTrack?.artist_name || '';
  const selectedHasPublisher = Boolean(
    selectedTrack?.publisher_name || selectedTrack?.publisher_username
  );

  return (
    <div
      className="space-y-3"
      onClick={(e) => e.stopPropagation()}
    >
      <DialogHeader className="text-start">
        <DialogTitle className="flex items-center gap-2 text-gray-900">
          <Music className="h-5 w-5 text-rose-500" aria-hidden="true" />
          {t('music_lib.picker.title', {
            defaultValue: 'Famo Music & Sound Library',
          })}
        </DialogTitle>
        <DialogDescription className="text-gray-500">
          {t('music_lib.picker.description', {
            defaultValue:
              'Pick from My Library, explore Global Library, or upload your own sound for Posts, Moments & Stories.',
          })}
        </DialogDescription>
      </DialogHeader>

      {typeof onLocalFileSelect === 'function' && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-indigo-950">
              {t('music_lib.picker.device_audio_label', {
                defaultValue: 'Import audio file from your device',
              })}
            </p>
            <p className="text-[11px] text-indigo-700/80">
              MP3, M4A, WAV, AAC, OGG, FLAC, WebM
            </p>
          </div>
          <input
            ref={localAudioInputRef}
            type="file"
            hidden
            accept={AUDIO_FILE_ACCEPT}
            onClick={(e) => e.stopPropagation()}
            onChange={handleLocalFileChange}
          />
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              localAudioInputRef.current?.click();
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {t('music_lib.picker.choose_audio_btn', {
                defaultValue: 'Import Audio',
              })}
            </span>
          </button>
        </div>
      )}

      <CopyrightNotice />

      {isBusiness && (
        <p className="text-xs text-sky-700">
          {t('music_lib.picker.business_note', {
            defaultValue:
              'Showing commercially cleared tracks and your own uploads for business accounts.',
          })}
        </p>
      )}

      {selectedTrack && !hideMixControls && (
        <div className="space-y-2.5 rounded-xl border border-rose-200 bg-rose-50/70 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="truncate text-sm font-semibold text-gray-900">
                {trackDisplayTitle(selectedTrack, i18n.language)}
                {selectedSource ? ` — ${selectedSource}` : ''}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <LicenseBadge track={selectedTrack} />
                {selectedHasPublisher && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-gray-600">
                    {selectedTrack.publisher_avatar ? (
                      <img
                        src={selectedTrack.publisher_avatar}
                        alt=""
                        className="h-3.5 w-3.5 rounded-full object-cover"
                      />
                    ) : (
                      <User className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span className="font-medium">
                      {selectedTrack.publisher_name ||
                        t('music_lib.attribution.famo_creator', {
                          defaultValue: 'Famo Member',
                        })}
                    </span>
                    {selectedTrack.publisher_username && (
                      <span className="text-gray-500" dir="ltr">
                        @{String(selectedTrack.publisher_username).replace(/^@/, '')}
                      </span>
                    )}
                  </span>
                )}
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => emitSelect(null)}
              aria-label={t('music_lib.picker.remove_selected', {
                defaultValue: 'Remove selected track',
              })}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          {onVolume && (
            <div className="space-y-1">
              <label
                htmlFor="studio-audio-volume"
                className="flex justify-between text-xs font-medium text-gray-700"
              >
                <span>
                  {t('music_lib.picker.volume_label', {
                    defaultValue: 'Music volume',
                  })}
                </span>
                <span>{Math.round(volume * 100)}%</span>
              </label>
              <input
                id="studio-audio-volume"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(event) => onVolume(Number(event.target.value))}
                className="w-full accent-rose-500"
              />
            </div>
          )}

          {hasVideo && onMixOriginal && (
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="studio-audio-mix"
                className="text-xs font-medium text-gray-700"
              >
                {t('music_lib.picker.keep_original', {
                  defaultValue: 'Keep original video audio',
                })}
              </label>
              <Switch
                id="studio-audio-mix"
                checked={mixOriginal}
                onCheckedChange={onMixOriginal}
              />
            </div>
          )}
        </div>
      )}

      <div className="rounded-2xl border border-gray-200 bg-white flex flex-col min-h-[340px] max-h-[54vh] overflow-hidden">
        <MusicLibraryManager
          surface="posts"
          variant="light"
          isBusiness={isBusiness}
          canUsePrimaryAction={true}
          primaryActionLabel={t('music_lib.actions.use_sound', {
            defaultValue: 'Use',
          })}
          primaryActiveLabel={t('music_lib.actions.selected', {
            defaultValue: 'Selected',
          })}
          activeTrackId={selectedTrack?.id || null}
          activeTrackUrl={selectedTrack?.audio_url || selectedTrack?.file_url || null}
          onPrimaryAction={handleTrackChosen}
          onTrackUploaded={handleTrackChosen}
          previewVolume={volume}
        />
      </div>

      <Button type="button" className="w-full" onClick={onClose}>
        {t('music_lib.picker.done_btn', { defaultValue: 'Done' })}
      </Button>
    </div>
  );
};

const AudioPickerSheet = ({ open, onOpenChange, ...props }) => {
  const { i18n } = useTranslation();
  const isRtl =
    typeof i18n.dir === 'function'
      ? i18n.dir() === 'rtl'
      : /^(ar|ur|fa)\b/i.test(i18n.language || '');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88vh] overflow-y-auto bg-white text-gray-900 sm:max-w-lg"
      >
        {open && <AudioPickerContent {...props} onClose={() => onOpenChange?.(false)} />}
      </DialogContent>
    </Dialog>
  );
};

export default AudioPickerSheet;
