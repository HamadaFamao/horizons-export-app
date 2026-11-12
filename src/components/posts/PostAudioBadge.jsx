import React from 'react';
import { useTranslation } from 'react-i18next';
import { Music2, ShieldCheck, Flag, ChevronDown } from 'lucide-react';
import { LICENSE_LABEL_KEYS } from '@/lib/postsService';
import { LICENSE_TYPE_LABELS } from '@/lib/studioService';
import { cn } from '@/lib/utils';

/**
 * Track + licence line shown on posts that use a licensed Famo audio track, with the
 * attribution text and a "report copyright" action. Renders a notice if the track was
 * muted after a DMCA claim (backend returns `audio_url = null`).
 */
export default function PostAudioBadge({ audio, onReportCopyright, tone = 'dark', className }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = React.useState(false);
  if (!audio) return null;

  const isAr = String(i18n.language || '').startsWith('ar');
  const licenseType = audio.licenseType || audio.license_type || '';
  const licenseKey = LICENSE_LABEL_KEYS[licenseType];
  const fallbackLabel = LICENSE_TYPE_LABELS[licenseType]?.[isAr ? 'ar' : 'en'];
  const licenseText = licenseKey
    ? t(licenseKey, fallbackLabel || licenseType || 'Licensed')
    : fallbackLabel || licenseType || t('feed.audio.license.unknown', 'Licensed');

  const onDark = tone === 'dark';
  const rawTitle = isAr && (audio.titleAr || audio.title_ar) ? audio.titleAr || audio.title_ar : audio.title;
  const title = rawTitle || t('feed.audio.untitled', 'Untitled track');
  const artistName = audio.artistName || audio.artist_name || '';
  const line = artistName ? `${title} – ${artistName}` : title;
  const isMutedDmca = Boolean(audio.isMutedDmca ?? (!audio.audioUrl && !audio.audio_url));
  const attributionText = audio.attributionText || audio.attribution_text || '';

  return (
    <div
      className={cn(
        'max-w-full rounded-xl text-xs',
        onDark ? 'bg-black/50 text-white backdrop-blur-sm' : 'bg-gray-100 text-gray-700',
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
        aria-label={t('feed.audio.details', 'Track and license details')}
      >
        <Music2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {isMutedDmca ? (
          <span className="min-w-0 flex-1 truncate italic opacity-90">
            {t('feed.audio.muted_dmca', 'Audio removed after a copyright claim')}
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
          className={cn('h-3.5 w-3.5 shrink-0 transition-transform', open && 'rotate-180')}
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
          {attributionText && (
            <p className="whitespace-pre-wrap break-words opacity-90" dir="auto">
              {attributionText}
            </p>
          )}
          {onReportCopyright && (
            <button
              type="button"
              onClick={() => onReportCopyright()}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400',
                onDark ? 'bg-white/15 hover:bg-white/25' : 'border border-gray-200 bg-white hover:bg-gray-50'
              )}
            >
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              {t('feed.audio.report_copyright', 'Report copyright')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
