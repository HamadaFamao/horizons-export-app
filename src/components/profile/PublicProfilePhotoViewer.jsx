import React, { useRef, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { boundedPhotoTransform } from '@/lib/profilePhotoViewer';
import './public-profile-photo.css';

export default function PublicProfilePhotoViewer({ url, name, onClose, returnFocus }) {
  const { t } = useTranslation();
  const stage = useRef(null);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const [natural, setNatural] = useState({ width: 1, height: 1 });
  const [viewport, setViewport] = useState({ width: 1, height: 1 });
  const [transform, setTransform] = useState({ zoom: 1, x: 0, y: 0 });
  const [status, setStatus] = useState('loading');
  const [retry, setRetry] = useState(0);

  const bound = (value) => boundedPhotoTransform(value, viewport, natural);
  const zoom = (delta) => setTransform((tr) => bound({ ...tr, zoom: tr.zoom + delta }));

  useEffect(() => {
    setTransform({ zoom: 1, x: 0, y: 0 });
    setStatus('loading');
    pointers.current.clear();
  }, [url, retry]);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const measure = () => setViewport({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setTransform((tr) => boundedPhotoTransform(tr, viewport, natural));
  }, [viewport, natural]);

  const snapshot = () => {
    const points = [...pointers.current.values()];
    gesture.current = { points, transform };
  };

  const displayName = name || t('s1.common.user');

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="public-photo-dialog"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus?.current?.focus();
        }}
        onKeyDown={(event) => {
          if (event.target.tagName === 'INPUT') return;
          const key = event.key;
          if (
            ['+', '=', '-', '0', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)
          ) {
            event.preventDefault();
            if (key === '+' || key === '=') zoom(0.5);
            else if (key === '-') zoom(-0.5);
            else if (key === '0') setTransform({ zoom: 1, x: 0, y: 0 });
            else {
              setTransform((tr) =>
                bound({
                  ...tr,
                  x: tr.x + (key === 'ArrowLeft' ? 40 : key === 'ArrowRight' ? -40 : 0),
                  y: tr.y + (key === 'ArrowUp' ? 40 : key === 'ArrowDown' ? -40 : 0),
                })
              );
            }
          }
        }}
      >
        <DialogTitle>{t('s1.public_photo.viewer_title', { name: displayName })}</DialogTitle>
        <DialogDescription>{t('s1.public_photo.viewer_desc')}</DialogDescription>
        <div
          ref={stage}
          className="public-photo-stage"
          aria-busy={status === 'loading'}
          onDoubleClick={() =>
            setTransform((tr) => bound({ ...tr, zoom: tr.zoom === 1 ? 2 : 1, x: 0, y: 0 }))
          }
          onPointerDown={(event) => {
            if (status !== 'loaded') return;
            event.currentTarget.setPointerCapture(event.pointerId);
            pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            snapshot();
          }}
          onPointerMove={(event) => {
            if (!pointers.current.has(event.pointerId) || !gesture.current) return;
            pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            const current = [...pointers.current.values()];
            const start = gesture.current;
            if (current.length === 2 && start.points.length === 2) {
              const distance = (pts) =>
                Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
              setTransform(
                bound({
                  ...start.transform,
                  zoom:
                    (start.transform.zoom * distance(current)) /
                    Math.max(1, distance(start.points)),
                })
              );
            } else if (current.length === 1 && start.points.length === 1) {
              setTransform(
                bound({
                  ...start.transform,
                  x: start.transform.x + current[0].x - start.points[0].x,
                  y: start.transform.y + current[0].y - start.points[0].y,
                })
              );
            }
          }}
          onPointerUp={(event) => {
            pointers.current.delete(event.pointerId);
            snapshot();
          }}
          onPointerCancel={() => {
            pointers.current.clear();
            gesture.current = null;
          }}
          onLostPointerCapture={(event) => {
            pointers.current.delete(event.pointerId);
          }}
        >
          {status === 'loading' && <p role="status">{t('s1.public_photo.loading_photo')}</p>}
          {status === 'error' && (
            <div role="alert">
              {t('s1.public_photo.load_failed')}{' '}
              <button onClick={() => setRetry((n) => n + 1)}>{t('s1.common.try_again')}</button>
            </div>
          )}
          <img
            key={url + retry}
            src={url}
            draggable={false}
            alt={t('s1.public_photo.enlarged_alt', { name: displayName })}
            style={{
              visibility: status === 'loaded' ? 'visible' : 'hidden',
              transform: `translate(${transform.x}px,${transform.y}px) scale(${transform.zoom})`,
            }}
            onLoad={(event) => {
              setNatural({
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
              });
              setStatus('loaded');
            }}
            onError={() => setStatus('error')}
          />
        </div>
        <div className="public-photo-controls">
          <button
            aria-label={t('s1.public_photo.zoom_out')}
            disabled={status !== 'loaded' || transform.zoom <= 1}
            onClick={() => zoom(-0.5)}
          >
            −
          </button>
          <output aria-live="polite">{Math.round(transform.zoom * 100)}%</output>
          <button
            aria-label={t('s1.public_photo.zoom_in')}
            disabled={status !== 'loaded' || transform.zoom >= 4}
            onClick={() => zoom(0.5)}
          >
            +
          </button>
          <button
            disabled={status !== 'loaded'}
            onClick={() => setTransform({ zoom: 1, x: 0, y: 0 })}
          >
            {t('s1.public_photo.fit_photo')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
