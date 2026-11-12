import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Loader2, Music, Pause, Play, Search, ShieldCheck, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  POST_AUDIO_CATEGORIES,
  SharedAudioPreview,
  licenseLabel,
  listPostAudioTracks,
} from '@/lib/studioService';
import { formatDuration } from '@/lib/mediaProcessing';

export const LicenseBadge = ({ track, isAr }) => (
  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
    {licenseLabel(track.license_type, isAr)}
  </span>
);

export const CopyrightNotice = ({ className = '' }) => {
  const { t } = useTranslation();
  return (
    <p
      className={`rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 ${className}`}
    >
      <AlertTriangle className="me-1 inline h-3.5 w-3.5 align-text-bottom text-amber-600" aria-hidden="true" />
      {t(
        'studio.audio.copyright_notice',
        'Famo Licensed Sounds are cleared for posts. Only publish audio you own or have rights to share.'
      )}{' '}
      <Link to="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold underline">
        {t('studio.audio.terms_link', 'Terms')}
      </Link>
    </p>
  );
};

const AudioPickerContent = ({
  selectedTrack,
  onSelect,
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
  const isAr = String(i18n.language || '').startsWith('ar');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [category, setCategory] = useState('all');
  const [tracks, setTracks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [playingId, setPlayingId] = useState(null);
  const previewRef = useRef(null);
  const requestRef = useRef(0);

  // Single shared preview player, released when the sheet closes.
  useEffect(() => {
    const preview = new SharedAudioPreview();
    previewRef.current = preview;
    const unsubscribe = preview.subscribe(setPlayingId);
    return () => {
      unsubscribe();
      preview.destroy();
      previewRef.current = null;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setLoading(true);
    setError(false);
    const result = await listPostAudioTracks({ search: debounced, category, commercialOnly: isBusiness });
    if (requestRef.current !== requestId) return;
    setTracks(result.tracks || []);
    setError(Boolean(result.error));
    setLoading(false);
  }, [debounced, category, isBusiness]);

  useEffect(() => {
    void load();
    return () => {
      requestRef.current += 1;
    };
  }, [load]);

  useEffect(() => {
    previewRef.current?.setVolume(volume);
  }, [volume]);

  const trackTitle = (track) => (isAr && track.title_ar ? track.title_ar : track.title);

  return (
    <div className="space-y-4">
      <DialogHeader className="text-start">
        <DialogTitle className="flex items-center gap-2 text-gray-900">
          <Music className="h-5 w-5 text-rose-500" aria-hidden="true" />
          {t('studio.audio.title', 'Famo Licensed Music')}
        </DialogTitle>
        <DialogDescription className="text-gray-500">
          {t('studio.audio.description', 'Choose a cleared sound for your photo or video moment.')}
        </DialogDescription>
      </DialogHeader>

      <CopyrightNotice />
      {isBusiness && (
        <p className="text-xs text-sky-700">
          {t('studio.audio.business_note', 'Showing commercially cleared tracks for business accounts.')}
        </p>
      )}

      {selectedTrack && !hideMixControls && (
        <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/70 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-gray-900">
                {trackTitle(selectedTrack)} - {selectedTrack.artist_name}
              </p>
              <LicenseBadge track={selectedTrack} isAr={isAr} />
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onSelect(null)}
              aria-label={t('studio.audio.remove', 'Remove selected track')}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          {onVolume && (
            <div className="space-y-1">
              <label htmlFor="studio-audio-volume" className="flex justify-between text-xs font-medium text-gray-700">
                <span>{t('studio.audio.volume', 'Music volume')}</span>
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
              <label htmlFor="studio-audio-mix" className="text-xs font-medium text-gray-700">
                {t('studio.audio.keep_original', 'Keep original video audio')}
              </label>
              <Switch id="studio-audio-mix" checked={mixOriginal} onCheckedChange={onMixOriginal} />
            </div>
          )}
        </div>
      )}

      <div className="relative">
        <Search
          className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t('studio.audio.search', 'Search licensed tracks…')}
          aria-label={t('studio.audio.search', 'Search licensed tracks')}
          className="ps-9"
        />
      </div>

      <div
        role="radiogroup"
        aria-label={t('studio.audio.categories', 'Music categories')}
        className="flex gap-2 overflow-x-auto pb-1"
      >
        {POST_AUDIO_CATEGORIES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={category === item.id}
            onClick={() => setCategory(item.id)}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
              category === item.id
                ? 'border-rose-500 bg-rose-500 text-white'
                : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
            }`}
          >
            {isAr ? item.labelAr : item.label}
          </button>
        ))}
      </div>

      <div className="min-h-[120px]" aria-live="polite">
        {loading && (
          <div className="flex items-center justify-center py-8">
            <Loader2
              className="h-6 w-6 animate-spin text-rose-500"
              aria-label={t('studio.audio.loading', 'Loading tracks')}
            />
          </div>
        )}
        {!loading && error && (
          <div className="space-y-2 py-6 text-center text-sm">
            <p className="text-red-600">{t('studio.audio.error', 'Could not load audio library.')}</p>
            <Button type="button" size="sm" variant="secondary" onClick={load}>
              {t('studio.retry', 'Retry')}
            </Button>
          </div>
        )}
        {!loading && !error && tracks.length === 0 && (
          <p className="py-8 text-center text-sm text-gray-500">
            {t('studio.audio.empty', 'No matching tracks found.')}
          </p>
        )}
        {!loading && !error && tracks.length > 0 && (
          <ul className="space-y-2">
            {tracks.map((track) => {
              const isPlaying = playingId === track.id;
              const isSelected = selectedTrack?.id === track.id;
              return (
                <li
                  key={track.id}
                  className={`flex items-center gap-3 rounded-xl border p-2.5 ${
                    isSelected ? 'border-rose-400 bg-rose-50/70' : 'border-gray-200 bg-white'
                  }`}
                >
                  <Button
                    type="button"
                    size="icon"
                    variant="secondary"
                    className="h-10 w-10 shrink-0 rounded-full"
                    disabled={!track.audio_url}
                    onClick={() => previewRef.current?.toggle(track, volume)}
                    aria-label={
                      isPlaying
                        ? t('studio.audio.pause_preview', 'Pause preview')
                        : t('studio.audio.play_preview', 'Preview track')
                    }
                  >
                    {isPlaying ? (
                      <Pause className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Play className="h-4 w-4" aria-hidden="true" />
                    )}
                  </Button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-gray-900">
                      {trackTitle(track)} - {track.artist_name}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      <LicenseBadge track={track} isAr={isAr} />
                      {track.duration_sec ? (
                        <span className="text-[11px] text-gray-500">
                          {formatDuration(track.duration_sec).split('.')[0]}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={isSelected ? 'default' : 'outline'}
                    onClick={() => {
                      previewRef.current?.stop();
                      onSelect(track);
                      if (autoCloseOnSelect) onClose?.();
                    }}
                  >
                    {isSelected ? t('studio.audio.selected', 'Selected') : t('studio.audio.use', 'Use')}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Button type="button" className="w-full" onClick={onClose}>
        {t('studio.audio.done', 'Done')}
      </Button>
    </div>
  );
};

const AudioPickerSheet = ({ open, onOpenChange, ...props }) => {
  const { i18n } = useTranslation();
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={isRtl ? 'rtl' : 'ltr'}
        className="max-h-[85vh] overflow-y-auto bg-white text-gray-900 sm:max-w-lg"
      >
        {open && <AudioPickerContent {...props} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
};

export default AudioPickerSheet;
