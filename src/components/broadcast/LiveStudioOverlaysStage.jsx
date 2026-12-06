import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Maximize2,
  Move,
  Pause,
  Pencil,
  Play,
  Trash2,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getTextOverlayFontFamily } from '@/lib/broadcastOverlays';

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function MediaVideoPlayer({ media }) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (media?.paused) {
      el.pause();
    } else {
      void el.play()?.catch?.(() => {});
    }
  }, [media?.paused, media?.url]);

  return (
    <video
      ref={videoRef}
      src={media.url}
      autoPlay={!media.paused}
      playsInline
      muted={media.muted !== false}
      loop={media.loop !== false}
      controls={false}
    />
  );
}

function DraggableOverlayItem({
  kind,
  dataTemplate,
  canModerate,
  pos,
  sizeValue,
  minSize,
  maxSize,
  sizeStep = 1,
  style,
  className = '',
  onCommitPos,
  onCommitSize,
  children,
}) {
  const itemRef = useRef(null);
  const [draggingPos, setDraggingPos] = useState(null);
  const [liveSize, setLiveSize] = useState(null);
  const dragState = useRef(null);
  const pinchState = useRef(null);
  const resizeState = useRef(null);
  const latestSizeRef = useRef(sizeValue);
  latestSizeRef.current = sizeValue;

  const commitSize = (val) => {
    const clamped = clamp(Number(val), minSize, maxSize);
    const rounded = sizeStep < 1 ? Number(clamped.toFixed(2)) : Math.round(clamped * 10) / 10;
    onCommitSize?.(rounded);
  };

  useEffect(() => {
    const handleMove = (ev) => {
      if (resizeState.current) {
        const rs = resizeState.current;
        const curDist = Math.max(16, Math.hypot(ev.clientX - rs.cx, ev.clientY - rs.cy));
        const nextSize = clamp(rs.startSize * (curDist / rs.startDist), minSize, maxSize);
        const rounded = sizeStep < 1 ? Number(nextSize.toFixed(2)) : Math.round(nextSize * 10) / 10;
        rs.latest = rounded;
        setLiveSize(rounded);
        return;
      }

      const ds = dragState.current;
      if (!ds || pinchState.current) return;
      const dx = ev.clientX - ds.startX;
      const dy = ev.clientY - ds.startY;
      if (!ds.moved && Math.hypot(dx, dy) < 4) return;
      ds.moved = true;
      const nextX = clamp(ds.originX + dx / Math.max(1, ds.stageW), 0.08, 0.92);
      const nextY = clamp(ds.originY + dy / Math.max(1, ds.stageH), 0.12, 0.86);
      ds.latest = { x: Number(nextX.toFixed(4)), y: Number(nextY.toFixed(4)) };
      setDraggingPos(ds.latest);
    };

    const handleUp = () => {
      if (resizeState.current) {
        const rs = resizeState.current;
        resizeState.current = null;
        setLiveSize(null);
        if (rs.latest != null && rs.latest !== rs.startSize) {
          commitSize(rs.latest);
        }
      }

      const ds = dragState.current;
      if (!ds) return;
      dragState.current = null;
      setDraggingPos(null);
      if (ds.moved && ds.latest) {
        onCommitPos?.(ds.latest);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [minSize, maxSize, sizeStep, onCommitPos, onCommitSize]);

  const startDrag = (ev) => {
    ev.stopPropagation();
    if (!canModerate) return;
    if (pinchState.current || resizeState.current) return;
    if (ev.target?.closest?.('button, [data-resize-handle="true"], [data-thickness-handle="true"]')) return;
    if (ev.button !== undefined && ev.button !== 0) return;
    const parentEl = itemRef.current?.parentElement;
    const rect = parentEl?.getBoundingClientRect();
    if (!rect?.width || !rect?.height) return;
    dragState.current = {
      startX: ev.clientX,
      startY: ev.clientY,
      originX: Number(pos?.x ?? 0.5),
      originY: Number(pos?.y ?? 0.3),
      stageW: rect.width,
      stageH: rect.height,
      moved: false,
      latest: null,
    };
  };

  const startCornerResize = (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
    if (!canModerate || !onCommitSize) return;
    const el = itemRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const startDist = Math.max(20, Math.hypot(ev.clientX - cx, ev.clientY - cy));
    dragState.current = null;
    resizeState.current = {
      cx,
      cy,
      startDist,
      startSize: Number(latestSizeRef.current ?? minSize),
      latest: null,
    };
  };

  const handleTouchStart = (e) => {
    e.stopPropagation();
    if (!canModerate || !onCommitSize) return;
    if (e.touches && e.touches.length === 2) {
      e.preventDefault();
      dragState.current = null;
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.max(24, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
      const base = Number(liveSize ?? latestSizeRef.current ?? minSize);
      pinchState.current = {
        startDist: dist,
        startSize: base,
        latest: base,
      };
    }
  };

  const handleTouchMove = (e) => {
    e.stopPropagation();
    if (!pinchState.current || !e.touches || e.touches.length !== 2) return;
    e.preventDefault();
    const t1 = e.touches[0];
    const t2 = e.touches[1];
    const dist = Math.max(12, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
    const ps = pinchState.current;
    const next = clamp(ps.startSize * (dist / ps.startDist), minSize, maxSize);
    const rounded = sizeStep < 1 ? Number(next.toFixed(2)) : Math.round(next * 10) / 10;
    ps.latest = rounded;
    setLiveSize(rounded);
  };

  const handleTouchEnd = (e) => {
    e.stopPropagation();
    if (pinchState.current && (!e.touches || e.touches.length < 2)) {
      const ps = pinchState.current;
      pinchState.current = null;
      setLiveSize(null);
      if (ps.latest != null && ps.latest !== ps.startSize) {
        commitSize(ps.latest);
      }
    }
  };

  const activeX = draggingPos ? draggingPos.x : Number(pos?.x ?? 0.5);
  const activeY = draggingPos ? draggingPos.y : Number(pos?.y ?? 0.3);
  const effectiveSize = liveSize !== null ? liveSize : sizeValue;

  const computedStyle = {
    left: `${activeX * 100}%`,
    top: `${activeY * 100}%`,
    ...(kind === 'media'
      ? { width: `${clamp(Number(effectiveSize || 38), 18, 75)}%` }
      : { '--overlay-scale': clamp(Number(effectiveSize || 1), 0.65, 1.45) }),
    ...style,
  };

  return (
    <div
      ref={itemRef}
      data-overlay-kind={kind}
      data-template={dataTemplate || undefined}
      data-draggable={canModerate ? 'true' : undefined}
      data-dragging={draggingPos ? 'true' : undefined}
      data-resizing={liveSize !== null ? 'true' : undefined}
      className={`live-studio-overlay-item ${className}`}
      style={computedStyle}
      onPointerDown={startDrag}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {children}
      {canModerate && onCommitSize && (
        <span
          role="slider"
          tabIndex={-1}
          data-resize-handle="true"
          className="live-studio-resize-handle"
          aria-label={kind === 'media' ? 'تغيير حجم الوسائط بالسحب' : 'تغيير حجم النص بالسحب'}
          aria-valuemin={minSize}
          aria-valuemax={maxSize}
          aria-valuenow={effectiveSize}
          title="اسحب لتغيير الحجم"
          onPointerDown={startCornerResize}
        >
          <Maximize2 size={12} strokeWidth={2.5} />
        </span>
      )}
    </div>
  );
}

export default function LiveStudioOverlaysStage({
  overlays,
  canModerate,
  onSave,
  onOpenPanel,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const media = overlays?.media_layer || null;
  const text = overlays?.text_layer || null;
  const [confirmDeleteText, setConfirmDeleteText] = useState(false);
  const [livePadY, setLivePadY] = useState(null);
  const thicknessDragRef = useRef(null);

  useEffect(() => {
    setConfirmDeleteText(false);
  }, [text?.title]);

  useEffect(() => {
    const onMove = (ev) => {
      const ts = thicknessDragRef.current;
      if (!ts) return;
      const dy = ev.clientY - ts.startY;
      const nextPadY = clamp(Math.round(ts.startPadY + dy * 0.25), 1, 18);
      ts.latest = nextPadY;
      setLivePadY(nextPadY);
    };
    const onUp = () => {
      const ts = thicknessDragRef.current;
      if (!ts) return;
      thicknessDragRef.current = null;
      setLivePadY(null);
      if (ts.latest != null && ts.latest !== ts.startPadY) {
        void onSave?.({ text_layer: { ...ts.text, padY: ts.latest } });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [onSave]);

  if (!media && !text) return null;

  const activePadY = livePadY !== null ? livePadY : clamp(Number(text?.padY ?? 6), 1, 18);
  const startThicknessDrag = (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
    if (!canModerate || !text) return;
    thicknessDragRef.current = {
      startY: ev.clientY,
      startPadY: activePadY,
      latest: activePadY,
      text,
    };
  };

  return (
    <div className="live-studio-overlays-stage" aria-live="polite">
      {media?.url && (
        <DraggableOverlayItem
          kind="media"
          canModerate={canModerate}
          pos={{ x: media.x ?? 0.5, y: media.y ?? 0.34 }}
          sizeValue={clamp(Number(media.widthPct || 38), 18, 75)}
          minSize={18}
          maxSize={75}
          sizeStep={1}
          style={{
            opacity: clamp(Number(media.opacity ?? 1), 0.25, 1),
          }}
          onCommitPos={(nextPos) => void onSave?.({ media_layer: { ...media, ...nextPos } })}
          onCommitSize={(nextWidth) =>
            void onSave?.({ media_layer: { ...media, widthPct: nextWidth } })
          }
        >
          <div className="live-studio-media-frame">
            {media.kind === 'video' ? (
              <MediaVideoPlayer media={media} />
            ) : (
              <img
                src={media.url}
                alt={media.name || (isAr ? 'وسائط مضافة للبث' : 'Broadcast overlay media')}
                draggable={false}
              />
            )}

            {canModerate && (
              <div className="live-studio-overlay-controls">
                <span className="live-studio-drag-badge" title={isAr ? 'اسحب لتحريك الطبقة' : 'Drag to move'}>
                  <Move size={13} strokeWidth={2.4} />
                </span>
                {media.kind === 'video' && (
                  <button
                    type="button"
                    className="live-studio-ctrl-btn"
                    data-action="play-pause"
                    aria-label={media.paused ? (isAr ? 'تشغيل الفيديو' : 'Play video') : isAr ? 'إيقاف الفيديو' : 'Pause video'}
                    onClick={() =>
                      void onSave?.({
                        media_layer: {
                          ...media,
                          paused: !media.paused,
                        },
                      })
                    }
                  >
                    {media.paused ? <Play size={14} strokeWidth={2.4} /> : <Pause size={14} strokeWidth={2.4} />}
                    <span>{media.paused ? (isAr ? 'تشغيل' : 'Play') : isAr ? 'إيقاف' : 'Pause'}</span>
                  </button>
                )}
                {media.kind === 'video' && (
                  <button
                    type="button"
                    className="live-studio-ctrl-btn"
                    data-action="mute"
                    aria-label={media.muted !== false ? (isAr ? 'تشغيل الصوت' : 'Unmute') : isAr ? 'كتم الصوت' : 'Mute'}
                    onClick={() =>
                      void onSave?.({
                        media_layer: {
                          ...media,
                          muted: media.muted === false,
                        },
                      })
                    }
                  >
                    {media.muted !== false ? <VolumeX size={14} strokeWidth={2.4} /> : <Volume2 size={14} strokeWidth={2.4} />}
                  </button>
                )}
                <button
                  type="button"
                  className="live-studio-ctrl-btn"
                  data-action="zoom-out"
                  aria-label={isAr ? 'تصغير الحجم' : 'Decrease size'}
                  onClick={() =>
                    void onSave?.({
                      media_layer: {
                        ...media,
                        widthPct: clamp(Number(media.widthPct || 38) - 6, 18, 75),
                      },
                    })
                  }
                >
                  <ZoomOut size={14} strokeWidth={2.4} />
                </button>
                <button
                  type="button"
                  className="live-studio-ctrl-btn"
                  data-action="zoom-in"
                  aria-label={isAr ? 'تكبير الحجم' : 'Increase size'}
                  onClick={() =>
                    void onSave?.({
                      media_layer: {
                        ...media,
                        widthPct: clamp(Number(media.widthPct || 38) + 6, 18, 75),
                      },
                    })
                  }
                >
                  <ZoomIn size={14} strokeWidth={2.4} />
                </button>
                <button
                  type="button"
                  className="live-studio-ctrl-btn"
                  data-action="remove"
                  data-danger="true"
                  aria-label={isAr ? 'حذف الوسائط' : 'Remove media'}
                  onClick={() => void onSave?.({ media_layer: null })}
                >
                  <X size={14} strokeWidth={2.6} />
                  <span>{isAr ? 'حذف' : 'Close'}</span>
                </button>
              </div>
            )}
          </div>
        </DraggableOverlayItem>
      )}

      {text?.title && (
        <DraggableOverlayItem
          kind="text"
          dataTemplate={text.templateId || 'chat_bubble'}
          canModerate={canModerate}
          pos={{ x: text.x ?? 0.5, y: text.y ?? 0.22 }}
          sizeValue={clamp(Number(text.scale || 1), 0.65, 1.45)}
          minSize={0.65}
          maxSize={1.45}
          sizeStep={0.05}
          onCommitPos={(nextPos) => void onSave?.({ text_layer: { ...text, ...nextPos } })}
          onCommitSize={(nextScale) =>
            void onSave?.({ text_layer: { ...text, scale: nextScale } })
          }
        >
          <div className="live-studio-text-wrap">
            {canModerate && (
              <div className="live-studio-text-actions">
                {!confirmDeleteText ? (
                  <>
                    <button
                      type="button"
                      className="live-studio-mini-icon-btn"
                      data-action="edit"
                      aria-label={isAr ? 'تعديل النص' : 'Edit text'}
                      title={isAr ? 'تعديل النص' : 'Edit text'}
                      onClick={() => onOpenPanel?.('overlays')}
                    >
                      <Pencil size={11} strokeWidth={2.5} />
                    </button>
                    <button
                      type="button"
                      className="live-studio-mini-icon-btn"
                      data-action="remove"
                      data-danger="true"
                      aria-label={isAr ? 'حذف النص' : 'Delete text'}
                      title={isAr ? 'حذف النص' : 'Delete text'}
                      onClick={() => setConfirmDeleteText(true)}
                    >
                      <Trash2 size={11} strokeWidth={2.5} />
                    </button>
                  </>
                ) : (
                  <div className="live-studio-confirm-pill" data-testid="text-overlay-delete-confirm">
                    <span>{isAr ? 'حذف النص؟' : 'Delete?'}</span>
                    <button
                      type="button"
                      className="live-studio-confirm-btn"
                      data-action="confirm-remove"
                      data-danger="true"
                      onClick={() => {
                        setConfirmDeleteText(false);
                        void onSave?.({ text_layer: null });
                      }}
                    >
                      {isAr ? 'حذف' : 'Yes'}
                    </button>
                    <button
                      type="button"
                      className="live-studio-confirm-btn"
                      data-action="cancel-remove"
                      onClick={() => setConfirmDeleteText(false)}
                    >
                      {isAr ? 'إلغاء' : 'No'}
                    </button>
                  </div>
                )}
              </div>
            )}
            <div
              className="live-studio-text-card"
              data-template={text.templateId || 'chat_bubble'}
              style={{
                fontFamily: getTextOverlayFontFamily(text.fontId),
                color: text.textColor || '#ffffff',
                paddingTop: `${activePadY}px`,
                paddingBottom: `${activePadY}px`,
                lineHeight: activePadY <= 3 ? 1.1 : 1.28,
              }}
            >
              <div className="live-studio-text-content">
                <strong className="live-studio-text-title">{text.title}</strong>
                {text.subtitle && <span className="live-studio-text-sub">{text.subtitle}</span>}
              </div>
              {canModerate && (
                <span
                  role="slider"
                  tabIndex={-1}
                  data-thickness-handle="true"
                  className="live-studio-thickness-handle"
                  aria-label={isAr ? 'تغيير سُمك طبقة النص بالسحب عمودياً' : 'Drag vertically to adjust text thickness'}
                  aria-valuemin={1}
                  aria-valuemax={18}
                  aria-valuenow={activePadY}
                  title={isAr ? 'اسحب لأعلى أو لأسفل لتغيير السُمك' : 'Drag up/down for thickness'}
                  onPointerDown={startThicknessDrag}
                />
              )}
            </div>
          </div>
        </DraggableOverlayItem>
      )}
    </div>
  );
}
