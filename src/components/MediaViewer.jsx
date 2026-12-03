import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronUp, ChevronDown, Minus, Plus, X, Loader2 } from 'lucide-react';
import './media-viewer.css';
import VideoSoundButton from '@/components/VideoSoundButton';
import { mediaDestination } from '@/lib/mediaNavigation';
import useMediaBack from '@/hooks/useMediaBack';
import { viewerPlayback, setManualMediaPause } from '@/lib/mediaIntent';
import MediaCreator from '@/components/MediaCreator';
import { playbackState, readPlayback, savePlayback, restorePlayback } from '@/lib/mediaResume';

export default function MediaViewer({
  items,
  index,
  onIndexChange,
  onClose,
  playbackBridge,
  rememberLast = false,
  onActionHost,
  headerAction = null,
  initialControlsVisible = false,
  keepControlsVisible = false,
}) {
  const { t } = useTranslation();
  const [lastUrl, setLastUrl] = useState(null);
  const positions = useRef(new Map());
  const activeVideo = useRef(null);

  const remember = () => {
    if (activeVideo.current && items[index]) {
      const state = playbackState(activeVideo.current);
      positions.current.set(items[index].url, state);
      savePlayback(items[index].url, state);
    }
  };

  const transitioning = useRef(false);
  const close = () => {
    const finalState = activeVideo.current
      ? { ...playbackState(activeVideo.current), completed: activeVideo.current.ended }
      : null;
    remember();
    transitioning.current = true;
    activeVideo.current?.pause();
    if (playbackBridge) {
      playbackBridge.restore(positions.current.get(playbackBridge.url) || playbackBridge);
    }
    positions.current.clear();
    onClose(items[index], finalState);
  };

  const closeRef = useRef(close);
  closeRef.current = close;
  const actionHostRef = useCallback(
    (node) => onActionHost?.(node ? { node, dismiss: () => closeRef.current() } : null),
    [onActionHost]
  );

  const item = items[index];
  const open = Boolean(item);
  const dismiss = useMediaBack(open, close);
  closeRef.current = dismiss;

  useEffect(() => {
    if (open) transitioning.current = false;
  }, [open, item?.url]);

  useEffect(() => {
    if (!open) return;
    const position = { left: window.scrollX, top: window.scrollY, behavior: 'instant' };
    const url = window.location.href;
    return () => {
      requestAnimationFrame(() => {
        if (window.location.href === url) window.scrollTo(position);
      });
    };
  }, [open]);

  useEffect(() => {
    if (rememberLast && item?.url) setLastUrl(item.url);
  }, [rememberLast, item?.url]);

  const lastIndex = items.findIndex((media) => media.url === lastUrl);

  return (
    <Dialog.Root
      open={Boolean(item)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) dismiss();
      }}
    >
      {rememberLast && !item && lastIndex >= 0 && (
        <button className="social-action my-3" onClick={() => onIndexChange(lastIndex)}>
          {t('s1.media_viewer.resume_last')}
        </button>
      )}
      {item && (
        <Dialog.Portal>
          <Dialog.Overlay className="famo-media-overlay" />
          <MediaSlide
            onOpenProfile={() => {
              remember();
              transitioning.current = true;
              activeVideo.current?.pause();
            }}
            transitioning={transitioning}
            actionHostRef={actionHostRef}
            headerAction={headerAction}
            initialControlsVisible={initialControlsVisible}
            keepControlsVisible={keepControlsVisible}
            item={item}
            index={index}
            count={items.length}
            activeVideo={activeVideo}
            initialPlayback={viewerPlayback(
              positions.current.get(item.url) ||
                readPlayback(item.url) ||
                (playbackBridge?.url === item.url ? playbackBridge : null)
            )}
            navigate={(delta, axis) => {
              const next = mediaDestination(items, index, delta, axis);
              if (next !== index) {
                transitioning.current = true;
                remember();
                if (
                  items[next]?.type === 'video' &&
                  activeVideo.current &&
                  !positions.current.has(items[next].url)
                ) {
                  positions.current.set(
                    items[next].url,
                    readPlayback(items[next].url) || {
                      ...playbackState(activeVideo.current),
                      time: 0,
                    }
                  );
                }
                activeVideo.current?.pause();
                onIndexChange(next);
              }
            }}
          />
        </Dialog.Portal>
      )}
    </Dialog.Root>
  );
}

const MediaSlide = React.forwardRef(function MediaSlide(
  {
    onOpenProfile,
    transitioning,
    actionHostRef,
    headerAction,
    initialControlsVisible = false,
    keepControlsVisible = false,
    item,
    index,
    count,
    navigate,
    activeVideo,
    initialPlayback,
  },
  forwardedRef
) {
  const { t } = useTranslation();
  const root = useRef(null);
  const returnFocus = useRef(null);
  const video = useRef(null);
  const gesture = useRef(null);
  const pinch = useRef(null);
  const lastTap = useRef(null);
  const lastTouch = useRef(0);
  const [zoom, setZoom] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(Boolean(initialControlsVisible));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!controlsVisible || keepControlsVisible) return;
    const timer = setTimeout(() => setControlsVisible(false), 3500);
    return () => clearTimeout(timer);
  }, [controlsVisible, keepControlsVisible]);

  useEffect(() => {
    setZoom(1);
    setLoading(true);
    setError(false);
    setControlsVisible(Boolean(initialControlsVisible));
    gesture.current = null;
    pinch.current = null;
    lastTap.current = null;
  }, [item.url, index, initialControlsVisible]);

  return (
    <Dialog.Content
      ref={(node) => {
        root.current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      }}
      className={`famo-media-viewer famo-media-immersive ${controlsVisible ? 'famo-media-controls-visible' : ''}`}
      aria-describedby={undefined}
      onOpenAutoFocus={() => {
        returnFocus.current = document.activeElement;
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (returnFocus.current?.isConnected) returnFocus.current.focus({ preventScroll: true });
      }}
      onKeyDown={(event) => {
        setControlsVisible(true);
        if (event.target.tagName === 'VIDEO' || zoom > 1) return;
        if (['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(event.key)) {
          event.preventDefault();
          navigate(
            ['ArrowDown', 'ArrowRight'].includes(event.key) ? 1 : -1,
            ['ArrowLeft', 'ArrowRight'].includes(event.key) ? 'horizontal' : 'vertical'
          );
        }
      }}
    >
      <header>
        <Dialog.Title>
          {item.title ||
            (item.type === 'video' ? t('s1.media_viewer.video') : t('s1.media_viewer.photo'))}
        </Dialog.Title>
        <span
          role="status"
          aria-label={t('s1.media_viewer.media_position_aria', {
            current: index + 1,
            total: count,
          })}
        >
          {index + 1} / {count}
        </span>
        {headerAction}
        <Dialog.Close aria-label={t('s1.media_viewer.close_aria')}>
          <X size={22} />
        </Dialog.Close>
      </header>
      {item.creator && (
        <MediaCreator
          onOpenProfile={onOpenProfile}
          key={item.creator.id}
          profile={item.creator}
        />
      )}
      <div
        key={`${index}-${item.url}`}
        className="famo-media-stage"
        onClick={(event) => {
          if (
            controlsVisible &&
            event.target.tagName === 'VIDEO' &&
            event.clientY > event.target.getBoundingClientRect().bottom - 64
          ) {
            return;
          }
          setControlsVisible((value) => !value);
        }}
        style={{ touchAction: zoom > 1 ? 'pan-x pan-y' : 'none' }}
        onTouchStart={(event) => {
          lastTouch.current = Date.now();
          if (item.type !== 'video' && event.touches.length === 2) {
            const [a, b] = event.touches;
            pinch.current = {
              distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
              zoom,
            };
            gesture.current = null;
            lastTap.current = null;
            return;
          }
          const touch = event.touches[0];
          const controls =
            controlsVisible &&
            event.target.tagName === 'VIDEO' &&
            touch?.clientY > event.target.getBoundingClientRect().bottom - 64;
          gesture.current =
            !controls && event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchCancel={() => {
          gesture.current = null;
          pinch.current = null;
          lastTap.current = null;
        }}
        onTouchMove={(event) => {
          if (pinch.current && event.touches.length === 2) {
            const [a, b] = event.touches;
            const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
            setZoom(
              Math.min(
                3,
                Math.max(1, (pinch.current.zoom * distance) / Math.max(1, pinch.current.distance))
              )
            );
          }
          if (event.touches.length !== 1) gesture.current = null;
        }}
        onTouchEnd={(event) => {
          if (pinch.current) {
            if (!event.touches.length) pinch.current = null;
            gesture.current = null;
            return;
          }
          const start = gesture.current;
          gesture.current = null;
          if (!start || !event.changedTouches[0]) return;
          const dx = event.changedTouches[0].clientX - start.x;
          const dy = event.changedTouches[0].clientY - start.y;
          if (item.type !== 'video' && Math.max(Math.abs(dx), Math.abs(dy)) < 12) {
            const now = Date.now();
            if (
              lastTap.current &&
              now - lastTap.current.time < 300 &&
              Math.hypot(start.x - lastTap.current.x, start.y - lastTap.current.y) < 30
            ) {
              setZoom((value) => (value === 1 ? 2 : 1));
              lastTap.current = null;
            } else {
              lastTap.current = { ...start, time: now };
            }
          }
          if (zoom > 1) return;
          if (Math.max(Math.abs(dx), Math.abs(dy)) > 70 && count > 1) {
            navigate(
              (Math.abs(dy) > Math.abs(dx) ? dy : dx) < 0 ? 1 : -1,
              Math.abs(dy) > Math.abs(dx) ? 'vertical' : 'horizontal'
            );
          }
        }}
      >
        {loading && !error && (
          <div role="status" className="famo-media-loading">
            <Loader2 className="animate-spin" />
            <span>{t('s1.media_viewer.loading')}</span>
          </div>
        )}
        {error ? (
          <div role="alert" className="famo-media-error">
            <p>{t('s1.media_viewer.load_error')}</p>
            <button
              onClick={() => {
                setError(false);
                setLoading(true);
              }}
            >
              {t('s1.common.try_again')}
            </button>
          </div>
        ) : item.type === 'video' ? (
          <video
            ref={(node) => {
              video.current = node;
              activeVideo.current = node;
            }}
            src={item.url}
            poster={item.poster}
            controls={controlsVisible}
            controlsList="nofullscreen"
            playsInline
            preload="metadata"
            onLoadedMetadata={(event) => {
              if (!initialPlayback) return;
              const node = event.currentTarget;
              restorePlayback(node, initialPlayback);
              if (!initialPlayback.paused) {
                node.play().catch(() => {
                  setControlsVisible(true);
                });
              }
            }}
            onTimeUpdate={(event) => savePlayback(item.url, playbackState(event.currentTarget))}
            onPause={(event) => {
              setPlaying(false);
              savePlayback(item.url, playbackState(event.currentTarget));
              if (
                !transitioning.current &&
                event.currentTarget.isConnected &&
                !event.currentTarget.ended &&
                !document.hidden
              ) {
                setManualMediaPause(true);
              }
            }}
            onLoadedData={() => setLoading(false)}
            onWaiting={() => setLoading(true)}
            onPlaying={() => setLoading(false)}
            onPlay={() => {
              setPlaying(true);
              setManualMediaPause(false);
              item.onPlay?.();
            }}
            onCanPlay={() => setLoading(false)}
            onError={() => {
              setError(true);
              setLoading(false);
            }}
          />
        ) : (
          <div className="famo-media-image-scroll">
            <img
              src={item.url}
              alt={item.title || t('s1.media_viewer.photo')}
              style={{
                width: `${zoom * 100}%`,
                maxWidth: zoom > 1 ? 'none' : '100%',
                maxHeight: zoom > 1 ? 'none' : '100%',
              }}
              onLoad={() => setLoading(false)}
              onError={() => {
                setError(true);
                setLoading(false);
              }}
              onDoubleClick={() => {
                if (Date.now() - lastTouch.current > 500) {
                  setZoom((value) => (value === 1 ? 2 : 1));
                }
              }}
            />
          </div>
        )}
      </div>
      {item.type === 'video' && !error && <VideoSoundButton videoRef={video} source={item.url} />}
      <div ref={actionHostRef} className="famo-media-post-actions" />
      <footer>
        {item.type === 'video' && (
          <button
            aria-label={
              playing ? t('s1.media_viewer.pause_video_aria') : t('s1.media_viewer.play_video_aria')
            }
            onClick={() => {
              const node = video.current;
              if (!node) return;
              if (node.paused) {
                setManualMediaPause(false);
                node.play().catch(() => setControlsVisible(true));
              } else {
                setManualMediaPause(true);
                node.pause();
              }
            }}
          >
            {playing ? t('s1.media_viewer.pause') : t('s1.media_viewer.play')}
          </button>
        )}
        <button
          disabled={count < 2}
          onClick={() => navigate(-1)}
          aria-label={t('s1.media_viewer.previous_aria')}
        >
          <ChevronUp />
        </button>
        {item.type !== 'video' ? (
          <div className="famo-media-zoom">
            <button
              disabled={zoom === 1}
              onClick={() => setZoom((value) => Math.max(1, value - 0.5))}
              aria-label={t('s1.media_viewer.zoom_out_aria')}
            >
              <Minus size={18} />
            </button>
            <span
              role="status"
              aria-label={t('s1.media_viewer.zoom_percent_aria', {
                percent: Math.round(zoom * 100),
              })}
            >
              {Math.round(zoom * 100)}%
            </span>
            <button
              disabled={zoom === 3}
              onClick={() => setZoom((value) => Math.min(3, value + 0.5))}
              aria-label={t('s1.media_viewer.zoom_in_aria')}
            >
              <Plus size={18} />
            </button>
          </div>
        ) : (
          <span>
            {count > 1 ? t('s1.media_viewer.swipe_hint') : t('s1.media_viewer.video_controls_hint')}
          </span>
        )}
        <button
          disabled={count < 2}
          onClick={() => navigate(1)}
          aria-label={t('s1.media_viewer.next_aria')}
        >
          <ChevronDown />
        </button>
      </footer>
    </Dialog.Content>
  );
});
