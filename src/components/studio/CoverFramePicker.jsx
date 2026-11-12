import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { captureVideoFrame, formatDuration } from '@/lib/mediaProcessing';

/**
 * Scrub a range slider within the trim window and capture the poster frame
 * through canvas. Emits `(timeSec, blob)` after the user stops scrubbing.
 */
const CoverFramePicker = ({ videoUrl, trimStart = 0, trimEnd = 1, coverTime = 0, onChange }) => {
  const { t } = useTranslation();
  const [previewUrl, setPreviewUrl] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [localTime, setLocalTime] = useState(coverTime);
  const previewRef = useRef(null);
  const tokenRef = useRef(0);
  const timerRef = useRef(null);

  const safeEnd = Math.max(trimStart + 0.1, Number(trimEnd) || 1);
  const clampedTime = Math.min(Math.max(localTime, trimStart), safeEnd);

  useEffect(() => {
    if (!videoUrl) return undefined;
    const token = tokenRef.current + 1;
    tokenRef.current = token;
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(async () => {
      setBusy(true);
      setFailed(false);
      try {
        const blob = await captureVideoFrame(videoUrl, clampedTime);
        if (tokenRef.current !== token) return;
        const nextUrl = URL.createObjectURL(blob);
        if (previewRef.current) URL.revokeObjectURL(previewRef.current);
        previewRef.current = nextUrl;
        setPreviewUrl(nextUrl);
        onChange?.(clampedTime, blob);
      } catch {
        if (tokenRef.current === token) setFailed(true);
      } finally {
        if (tokenRef.current === token) setBusy(false);
      }
    }, 250);
    return () => window.clearTimeout(timerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoUrl, clampedTime]);

  useEffect(
    () => () => {
      tokenRef.current += 1;
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
    },
    []
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <div className="relative aspect-[9/16] w-20 shrink-0 overflow-hidden rounded-lg bg-black">
          {previewUrl && (
            <img
              src={previewUrl}
              alt={t('studio.cover.preview_alt', 'Selected video cover')}
              className="h-full w-full object-cover"
            />
          )}
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-white">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            </div>
          )}
        </div>
        <div className="flex-1 space-y-2">
          <label htmlFor="studio-cover-range" className="text-xs font-semibold text-gray-700">
            {t('studio.cover.label', 'Choose cover frame')}
          </label>
          <input
            id="studio-cover-range"
            type="range"
            min={trimStart}
            max={safeEnd}
            step={0.1}
            value={clampedTime}
            onChange={(event) => setLocalTime(Number(event.target.value))}
            className="w-full accent-rose-500"
            aria-valuetext={formatDuration(clampedTime)}
          />
          <p className="text-xs text-gray-500">
            {t('studio.cover.at', { defaultValue: 'Frame at {{time}}', time: formatDuration(clampedTime) })}
          </p>
          {failed && (
            <p role="alert" className="text-xs text-red-500">
              {t('studio.cover.failed', 'Could not capture frame at this position.')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default CoverFramePicker;
