import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Slider } from '@/components/ui/slider';
import { formatDuration } from '@/lib/mediaProcessing';

const STEP = 0.1;
const MIN_LENGTH = 1;

/**
 * Two-thumb trim bar. Reports `(start, end)` in seconds; `onScrub(time)` seeks preview.
 */
const StudioTimeline = ({ duration, start, end, onChange, onScrub, isRtl = false }) => {
  const { t } = useTranslation();
  const safeDuration = Math.max(0.1, Number(duration) || 0.1);
  const minLength = Math.min(MIN_LENGTH, safeDuration);
  const minSteps = Math.max(0, Math.round(minLength / STEP));

  const value = useMemo(() => [start, end], [start, end]);

  const handleChange = ([nextStart, nextEnd]) => {
    const s = Math.round(nextStart * 10) / 10;
    const e = Math.round(nextEnd * 10) / 10;
    if (e - s < minLength - 0.001) return;
    if (s !== start) onScrub?.(s);
    else if (e !== end) onScrub?.(Math.max(s, e - 0.4));
    onChange(s, e);
  };

  const trimmed = Math.max(0, end - start);
  const isTrimmed = start > 0.05 || end < safeDuration - 0.05;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-gray-500">
        <span>
          {t('studio.trim.start', { defaultValue: 'Start: {{time}}', time: formatDuration(start) })}
        </span>
        <span className="font-semibold text-gray-800">
          {t('studio.trim.length', { defaultValue: 'Clip: {{time}}', time: formatDuration(trimmed) })}
        </span>
        <span>
          {t('studio.trim.end', { defaultValue: 'End: {{time}}', time: formatDuration(end) })}
        </span>
      </div>
      <Slider
        dir={isRtl ? 'rtl' : 'ltr'}
        min={0}
        max={safeDuration}
        step={STEP}
        minStepsBetweenThumbs={minSteps}
        value={value}
        onValueChange={handleChange}
        aria-label={t('studio.trim.aria', 'Trim video start and end')}
      />
      <div className="flex items-center justify-between text-xs text-gray-500">
        <span>
          {t('studio.trim.total', { defaultValue: 'Total: {{time}}', time: formatDuration(safeDuration) })}
        </span>
        {isTrimmed && (
          <button
            type="button"
            className="font-medium text-rose-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            onClick={() => {
              onChange(0, safeDuration);
              onScrub?.(0);
            }}
          >
            {t('studio.trim.reset', 'Reset trim')}
          </button>
        )}
      </div>
    </div>
  );
};

export default StudioTimeline;
