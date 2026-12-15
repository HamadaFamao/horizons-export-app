import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Flag, Music2, Scissors, ShieldCheck, User } from 'lucide-react';
import {
  licenseLabel,
  resolveAudioTrackAttribution,
  trackDisplayTitle,
} from '@/lib/audioLibraryClient';
import { cn } from '@/lib/utils';

/**
 * Track + license badge shown on Posts, Moments & Stories using a Famo audio track,
 * displaying Original Source (`original_source || artist_name`), Original Publisher
 * (`publisher_name` + `@publisher_username`), license badge, and DMCA copyright reporting.
 */
export default function PostAudioBadge({
  audio,
  onReportCopyright,
  onUseSound = null,
  tone = 'dark',
  className,
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [enriched, setEnriched] = useState(null);

  const audioId = audio?.id || audio?.track_id || null;
  const audioUrl = audio?.audioUrl || audio?.audio_url || null;

  useEffect(() => {
    let active = true;
    setEnriched(null);
    if (!audio || (!audioId && !audioUrl)) return () => {};

    void resolveAudioTrackAttribution(audio).then((meta) => {
      if (active && meta) {
        setEnriched(meta);
      }
    });

    return () => {
      active = false;
    };
  }, [audio, audioId, audioUrl]);

  if (!audio) return null;

  const isRtl =
    typeof i18n.dir === 'function'
      ? i18n.dir() === 'rtl'
      : /^(ar|ur|fa)\b/i.test(i18n.language || '');

  const onDark = tone === 'dark';
  const licenseType = audio.licenseType || audio.license_type || 'royalty_free';
  const licenseText = licenseLabel(licenseType);

  const normalizedTitleInput = {
    title: audio.title,
    title_ar: audio.titleAr || audio.title_ar,
  };
  const title =
    trackDisplayTitle(normalizedTitleInput, i18n.language) ||
    t('music_lib.common.untitled_track', { defaultValue: 'Untitled Track' });

  const originalSource =
    enriched?.original_source ||
    audio.original_source ||
    audio.originalSource ||
    audio.artist_name ||
    audio.artistName ||
    '';

  const publisherName =
    enriched?.publisher_name ||
    audio.publisher_name ||
    audio.publisherName ||
    '';

  const publisherUsername =
    enriched?.publisher_username ||
    audio.publisher_username ||
    audio.publisherUsername ||
    '';

  const publisherAvatar =
    enriched?.publisher_avatar ||
    audio.publisher_avatar ||
    audio.publisherAvatar ||
    '';

  const summaryParts = [title];
  if (originalSource) {
    summaryParts.push(originalSource);
  }
  if (publisherName && publisherName !== originalSource) {
    summaryParts.push(
      t('music_lib.post_badge.publisher_inline', {
        defaultValue: 'Publisher: {{name}}',
        name: publisherName,
      })
    );
  }
  const line = summaryParts.join(' • ');

  const isMutedDmca = Boolean(
    audio.isMutedDmca ?? (!audio.audioUrl && !audio.audio_url)
  );
  const attributionText = audio.attributionText || audio.attribution_text || '';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={cn(
        'max-w-full rounded-xl text-xs',
        onDark
          ? 'bg-black/50 text-white backdrop-blur-sm'
          : 'bg-gray-100 text-gray-700',
        className
      )}
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
        aria-expanded={open}
        aria-label={t('music_lib.post_badge.details_aria', {
          defaultValue: 'Track and license details',
        })}
      >
        <Music2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {isMutedDmca ? (
          <span className="min-w-0 flex-1 truncate italic opacity-90">
            {t('music_lib.post_badge.muted_dmca', {
              defaultValue: 'Audio removed after a copyright claim',
            })}
          </span>
        ) : (
          <span className="min-w-0 flex-1 truncate font-medium" dir="auto">
            {line}
          </span>
        )}
        <span
          className={cn(
            'hidden shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold sm:inline-flex',
            onDark ? 'bg-white/15' : 'bg-emerald-100 text-emerald-700'
          )}
        >
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          {licenseText}
        </span>
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 transition-transform',
            open && 'rotate-180'
          )}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          className={cn(
            'space-y-1.5 border-t px-2.5 pb-2 pt-1.5',
            onDark ? 'border-white/15' : 'border-gray-200'
          )}
          onClick={(event) => event.stopPropagation()}
        >
          <p className="inline-flex items-center gap-1 font-semibold">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {licenseText}
          </p>

          {originalSource && (
            <p className="truncate opacity-95" dir="auto">
              <span className="opacity-70">
                {t('music_lib.attribution.original_source', {
                  defaultValue: 'Original Source:',
                })}
              </span>{' '}
              <span className="font-semibold">{originalSource}</span>
            </p>
          )}

          {(publisherName || publisherUsername) && (
            <div className="flex items-center gap-1.5 truncate opacity-95">
              <span className="opacity-70">
                {t('music_lib.attribution.original_publisher', {
                  defaultValue: 'Publisher:',
                })}
              </span>
              {publisherAvatar ? (
                <img
                  src={publisherAvatar}
                  alt=""
                  className="h-4 w-4 rounded-full object-cover shrink-0"
                />
              ) : (
                <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="font-semibold truncate">
                {publisherName ||
                  t('music_lib.attribution.famo_creator', {
                    defaultValue: 'Famo Member',
                  })}
              </span>
              {publisherUsername && (
                <span className="opacity-70 truncate" dir="ltr">
                  @{String(publisherUsername).replace(/^@/, '')}
                </span>
              )}
            </div>
          )}

          {attributionText && (
            <p className="whitespace-pre-wrap break-words opacity-85" dir="auto">
              {attributionText}
            </p>
          )}

          {(onUseSound || onReportCopyright) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {onUseSound && !isMutedDmca && (
                <button
                  type="button"
                  onClick={() => onUseSound()}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400',
                    onDark
                      ? 'bg-fuchsia-500/80 text-white hover:bg-fuchsia-500'
                      : 'bg-fuchsia-600 text-white hover:bg-fuchsia-700'
                  )}
                >
                  <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('music_lib.post_badge.use_sound', {
                    defaultValue: 'استخدام الصوت',
                  })}
                </button>
              )}
              {onReportCopyright && (
                <button
                  type="button"
                  onClick={() => onReportCopyright()}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400',
                    onDark
                      ? 'bg-white/15 hover:bg-white/25'
                      : 'border border-gray-200 bg-white hover:bg-gray-50'
                  )}
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('music_lib.post_badge.report_copyright', {
                    defaultValue: 'Report copyright',
                  })}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
