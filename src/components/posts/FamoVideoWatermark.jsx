import React from 'react';
import { cn } from '@/lib/utils';

export default function FamoVideoWatermark({
  handle = '',
  compact = false,
  className = '',
}) {
  const cleanHandle = String(handle || '').trim().replace(/^@/, '');

  return (
    <div
      data-testid="famo-video-watermark"
      aria-hidden="true"
      className={cn(
        'pointer-events-none select-none inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/45 backdrop-blur-sm text-white/90 shadow-xs',
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]',
        className
      )}
    >
      <img
        src="/branding/famo-mark-approved-transparent.png"
        alt=""
        className={cn('object-contain shrink-0', compact ? 'h-3.5 w-3.5' : 'h-4 w-4')}
      />
      <span className="font-black tracking-wider text-amber-300">FAMO</span>
      {cleanHandle && (
        <span className="truncate max-w-[110px] font-semibold text-white/85" dir="ltr">
          @{cleanHandle}
        </span>
      )}
    </div>
  );
}
