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
      className="flex flex-col flex-1 min-h-0 max-h-[88dvh] w-full overflow-hidden"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Compact Mobile-First Header + Optional Device Audio Import */}
      <div className="px-3.5 pt-3 pb-2 pr-10 border-b border-gray-100 shrink-0 space-y-1.5">
        <DialogHeader className="text-start space-y-0.5">
          <DialogTitle className="flex items-center gap-1.5 text-sm sm:text-base font-bold text-gray-900">
            <Music className="h-4 w-4 text-rose-500 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {t('music_lib.picker.title', {
                defaultValue: 'Famo Music & Sound Library',
              })}
            </span>
          </DialogTitle>
          <DialogDescription className="text-[11px] text-gray-500 line-clamp-1">
            {t('music_lib.picker.description', {
              defaultValue:
                'Pick from My Library, explore Global Library, or upload your own sound.',
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200/70 rounded-lg px-2 py-1 flex-1 min-w-0 truncate">
            <AlertTriangle
              className="me-1 inline h-3 w-3 align-text-bottom text-amber-600 shrink-0"
              aria-hidden="true"
            />
            {t('music_lib.picker.copyright_notice_short', {
              defaultValue: 'Use licensed library audio or tracks you hold rights to.',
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

          {typeof onLocalFileSelect === 'function' && (
            <>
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
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm transition hover:bg-indigo-700 cursor-pointer"
              >
                <FolderOpen className="h-3 w-3" aria-hidden="true" />
                <span>
                  {t('music_lib.picker.choose_audio_btn', {
                    defaultValue: 'Import Audio',
                  })}
                </span>
              </button>
            </>
          )}
        </div>

        {isBusiness && (
          <p className="text-[10px] text-sky-700 truncate">
            {t('music_lib.picker.business_note', {
              defaultValue:
                'Showing commercially cleared tracks and your own uploads for business accounts.',
            })}
          </p>
        )}
      </div>

      {/* Scrollable Library Body */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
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

      {/* Pinned Mobile Footer: Selected Track Mix + Always-Visible Done Button */}
      <div className="px-3.5 py-2.5 border-t border-gray-200 bg-gray-50/95 shrink-0 space-y-2">
        {selectedTrack && !hideMixControls && (
          <div className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50/80 px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1 flex items-center gap-1.5">
                <span className="truncate text-xs font-bold text-gray-900">
                  {trackDisplayTitle(selectedTrack, i18n.language)}
                  {selectedSource ? ` — ${selectedSource}` : ''}
                </span>
                {selectedHasPublisher && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[10px] text-gray-600 shrink-0">
                    <User className="h-2.5 w-2.5" aria-hidden="true" />
                    <span className="truncate max-w-[90px]">
                      {selectedTrack.publisher_name ||
                        t('music_lib.attribution.famo_creator', {
                          defaultValue: 'Famo Member',
                        })}
                    </span>
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => emitSelect(null)}
                aria-label={t('music_lib.picker.remove_selected', {
                  defaultValue: 'Remove selected track',
                })}
                className="h-6 w-6 rounded-full bg-white/80 hover:bg-rose-100 flex items-center justify-center text-gray-600 hover:text-rose-600 shrink-0"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {onVolume && (
                <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                  <label
                    htmlFor="studio-audio-volume"
                    className="text-[11px] font-medium text-gray-700 whitespace-nowrap"
                  >
                    {t('music_lib.picker.volume_label', {
                      defaultValue: 'Music volume',
                    })}{' '}
                    ({Math.round(volume * 100)}%)
                  </label>
                  <input
                    id="studio-audio-volume"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(event) => onVolume(Number(event.target.value))}
                    className="flex-1 h-1.5 accent-rose-500 cursor-pointer"
                  />
                </div>
              )}

              {hasVideo && onMixOriginal && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <label
                    htmlFor="studio-audio-mix"
                    className="text-[11px] font-medium text-gray-700 whitespace-nowrap"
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
          </div>
        )}

        <Button
          type="button"
          className="w-full h-10 rounded-xl font-bold text-sm bg-rose-500 hover:bg-rose-600 text-white shadow-sm"
          onClick={onClose}
        >
          {t('music_lib.picker.done_btn', { defaultValue: 'Done' })}
        </Button>
      </div>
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
        className="w-[calc(100vw-1rem)] max-w-lg max-h-[88dvh] p-0 gap-0 overflow-hidden flex flex-col rounded-2xl bg-white text-gray-900"
      >
        {open && <AudioPickerContent {...props} onClose={() => onOpenChange?.(false)} />}
      </DialogContent>
    </Dialog>
  );
};

export default AudioPickerSheet;
