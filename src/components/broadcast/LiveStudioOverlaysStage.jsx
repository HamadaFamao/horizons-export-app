import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Minus, Move, Pencil, Plus, Volume2, VolumeX, X } from 'lucide-react';

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function DraggableOverlayItem({
  kind,
  dataTemplate,
  canModerate,
  pos,
  style,
  className = '',
  onCommitPos,
  children,
}) {
  const stageRef = useRef(null);
  const [draggingPos, setDraggingPos] = useState(null);
  const dragState = useRef(null);

  useEffect(() => {
    const handleMove = (ev) => {
      const ds = dragState.current;
      if (!ds) return;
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
  }, [onCommitPos]);

  const startDrag = (ev) => {
    ev.stopPropagation();
    if (!canModerate) return;
    if (ev.target?.closest?.('button')) return;
    if (ev.button !== undefined && ev.button !== 0) return;
    const parentEl = stageRef.current?.parentElement;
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

  const activeX = draggingPos ? draggingPos.x : Number(pos?.x ?? 0.5);
  const activeY = draggingPos ? draggingPos.y : Number(pos?.y ?? 0.3);

  return (
    <div
      ref={stageRef}
      data-overlay-kind={kind}
      data-template={dataTemplate || undefined}
      data-draggable={canModerate ? 'true' : undefined}
      data-dragging={draggingPos ? 'true' : undefined}
      className={`live-studio-overlay-item ${className}`}
      style={{
        left: `${activeX * 100}%`,
        top: `${activeY * 100}%`,
        ...style,
      }}
      onPointerDown={startDrag}
      onTouchStart={(e) => e.stopPropagation()}
    >
      {children}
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

  if (!media && !text) return null;

  return (
    <div className="live-studio-overlays-stage" aria-live="polite">
      {media?.url && (
        <DraggableOverlayItem
          kind="media"
          canModerate={canModerate}
          pos={{ x: media.x ?? 0.5, y: media.y ?? 0.34 }}
          style={{
            width: `${clamp(Number(media.widthPct || 38), 18, 70)}%`,
            opacity: clamp(Number(media.opacity ?? 1), 0.25, 1),
          }}
          onCommitPos={(nextPos) => void onSave?.({ media_layer: { ...media, ...nextPos } })}
        >
          <div className="live-studio-media-frame">
            {media.kind === 'video' ? (
              <video
                src={media.url}
                autoPlay
                playsInline
                muted={media.muted !== false}
                loop={media.loop !== false}
                controls={false}
              />
            ) : (
              <img src={media.url} alt={media.name || (isAr ? 'وسائط مضافة للبث' : 'Broadcast overlay media')} draggable={false} />
            )}

            {canModerate && (
              <div className="live-studio-overlay-controls">
                <span className="live-studio-drag-badge" title={isAr ? 'اسحب لتحريك الطبقة' : 'Drag to move'}>
                  <Move size={11} />
                </span>
                <button
                  type="button"
                  className="live-studio-ctrl-btn"
                  aria-label={isAr ? 'تصغير الحجم' : 'Decrease size'}
                  onClick={() =>
                    void onSave?.({
                      media_layer: {
                        ...media,
                        widthPct: clamp(Number(media.widthPct || 38) - 6, 18, 70),
                      },
                    })
                  }
                >
                  <Minus size={11} />
                </button>
                <button
                  type="button"
                  className="live-studio-ctrl-btn"
                  aria-label={isAr ? 'تكبير الحجم' : 'Increase size'}
                  onClick={() =>
                    void onSave?.({
                      media_layer: {
                        ...media,
                        widthPct: clamp(Number(media.widthPct || 38) + 6, 18, 70),
                      },
                    })
                  }
                >
                  <Plus size={11} />
                </button>
                {media.kind === 'video' && (
                  <button
                    type="button"
                    className="live-studio-ctrl-btn"
                    aria-label={media.muted !== false ? (isAr ? 'تشغيل الصوت' : 'Unmute') : (isAr ? 'كتم الصوت' : 'Mute')}
                    onClick={() =>
                      void onSave?.({
                        media_layer: {
                          ...media,
                          muted: media.muted === false,
                        },
                      })
                    }
                  >
                    {media.muted !== false ? <VolumeX size={11} /> : <Volume2 size={11} />}
                  </button>
                )}
                <button
                  type="button"
                  className="live-studio-ctrl-btn"
                  data-danger="true"
                  aria-label={isAr ? 'حذف الوسائط' : 'Remove media'}
                  onClick={() => void onSave?.({ media_layer: null })}
                >
                  <X size={11} />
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
          style={{
            '--overlay-scale': clamp(Number(text.scale || 1), 0.75, 1.45),
          }}
          onCommitPos={(nextPos) => void onSave?.({ text_layer: { ...text, ...nextPos } })}
        >
          <div className="live-studio-text-card" data-template={text.templateId || 'chat_bubble'}>
            <div className="live-studio-text-content">
              <strong className="live-studio-text-title">{text.title}</strong>
              {text.subtitle && <span className="live-studio-text-sub">{text.subtitle}</span>}
            </div>
            {canModerate && (
              <div className="live-studio-text-actions">
                <button
                  type="button"
                  className="live-studio-ctrl-btn"
                  aria-label={isAr ? 'تعديل النص' : 'Edit text'}
                  onClick={() => onOpenPanel?.('overlays')}
                >
                  <Pencil size={11} />
                </button>
                <button
                  type="button"
                  className="live-studio-ctrl-btn"
                  data-danger="true"
                  aria-label={isAr ? 'حذف النص' : 'Remove text'}
                  onClick={() => void onSave?.({ text_layer: null })}
                >
                  <X size={11} />
                </button>
              </div>
            )}
          </div>
        </DraggableOverlayItem>
      )}
    </div>
  );
}
