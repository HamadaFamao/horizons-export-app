import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import LegacyGiftMedia from './LegacyGiftMedia';
import { giftPresentation, giftFrame, giftProfile, videoStallLimit } from '../../lib/giftPresentation.js';

export default function GiftPresentation({ gift, surface = 'room', container, onComplete }) {
  const { t, i18n } = useTranslation();
  const spec = giftPresentation(gift);
  const [source, setSource] = useState({ url: spec.url, kind: spec.kind });
  const [playbackUrl, setPlaybackUrl] = useState(null);
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState(false);
  const [aspect, setAspect] = useState(1);
  const [frame, setFrame] = useState({ size: 0, left: 0, top: 0 });
  const callback = useRef(onComplete);
  callback.current = onComplete;
  const stall = useRef(null);
  const lastProgress = useRef(0);
  const lastTime = useRef(-1);
  const frameElement = useRef(null);
  const entrance = useRef(null);
  const completed = useRef(false);
  const loaded = useRef(false);
  const timer = useRef(null);
  const media = useRef(null);

  const finish = () => {
    if (completed.current) return;
    completed.current = true;
    clearInterval(stall.current);
    entrance.current?.cancel();
    clearTimeout(timer.current);
    setDone(true);
    callback.current?.();
  };

  const fail = () => {
    if (completed.current) return;
    clearInterval(stall.current);
    entrance.current?.cancel();
    if (spec.fallback && source.url !== spec.fallback) {
      clearTimeout(timer.current);
      loaded.current = false;
      setReady(false);
      setPlaybackUrl(null);
      setSource({ url: spec.fallback, kind: 'image' });
    } else {
      finish();
    }
  };

  const start = () => {
    if (loaded.current || completed.current) return;
    loaded.current = true;
    clearTimeout(timer.current);
    setReady(true);
    const width = media.current?.naturalWidth || media.current?.videoWidth;
    const height = media.current?.naturalHeight || media.current?.videoHeight;
    if (width && height) setAspect(width / height);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      entrance.current = frameElement.current?.animate?.(
        source.kind === 'video'
          ? [
              { opacity: 0, scale: '.96' },
              { opacity: 1, scale: '1' },
            ]
          : [
              { opacity: 0, scale: '.96', offset: 0 },
              { opacity: 1, scale: '1', offset: Math.min(0.12, 120 / spec.durationMs) },
              { opacity: 1, scale: '1', offset: 1 - Math.min(0.2, 200 / spec.durationMs) },
              { opacity: 0, scale: '1', offset: 1 },
            ],
        { duration: source.kind === 'video' ? 120 : spec.durationMs, easing: 'linear' }
      );
    }
    if (source.kind === 'video') {
      lastProgress.current = performance.now();
      lastTime.current = media.current?.currentTime ?? 0;
      stall.current = setInterval(() => {
        const video = media.current;
        if (video?.ended) {
          finish();
          return;
        }
        if (video && video.currentTime > lastTime.current + 0.01) {
          lastTime.current = video.currentTime;
          lastProgress.current = performance.now();
        } else if (performance.now() - lastProgress.current >= videoStallLimit(spec.durationMs)) {
          fail();
        }
      }, 500);
    } else {
      timer.current = setTimeout(finish, spec.durationMs);
    }
  };

  useLayoutEffect(() => {
    const measure = () => {
      const bounds = container?.getBoundingClientRect();
      let bottomInset = 0;
      if (surface === 'broadcast' && bounds) {
        for (const element of document.querySelectorAll(
          '.classic-chat-composer, .classic-chat-stream, [data-gift-safe-bottom]'
        )) {
          const box = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          if (
            box.width &&
            box.height &&
            style.visibility !== 'hidden' &&
            style.display !== 'none' &&
            box.left < bounds.left + bounds.width / 2 &&
            box.right > bounds.left + bounds.width / 2 &&
            box.top < bounds.bottom &&
            box.bottom > bounds.top
          ) {
            bottomInset = Math.max(bottomInset, bounds.bottom - box.top + 8);
          }
        }
      }
      setFrame(
        giftFrame(
          bounds?.width ?? document.documentElement.clientWidth,
          bounds?.height ?? document.documentElement.clientHeight,
          spec.animated,
          surface,
          aspect,
          giftProfile(gift, aspect),
          bottomInset
        )
      );
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(container || document.documentElement);
    if (surface === 'broadcast') {
      document
        .querySelectorAll('.classic-chat-composer, .classic-chat-stream, [data-gift-safe-bottom]')
        .forEach((element) => observer?.observe(element));
    }
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [container, surface, spec.animated, aspect, gift]);

  useEffect(() => {
    if (done) return;
    if (!source.url || document.hidden) {
      finish();
      return;
    }
    const element = media.current;
    const controller = new AbortController();
    let disposed = false;
    let objectUrl;
    const isGif =
      /\.gif([?#]|$)/i.test(source.url) ||
      (source.url === spec.url && /^(image\/)?gif$/i.test(gift.animation_asset_type || ''));
    timer.current = setTimeout(fail, 5000);
    if (isGif) {
      fetch(source.url, { signal: controller.signal, credentials: 'omit', cache: 'force-cache' })
        .then((response) => {
          if (!response.ok) throw new Error('gift_media_unavailable');
          return response.blob();
        })
        .then((blob) => {
          if (disposed) return;
          objectUrl = URL.createObjectURL(blob);
          setPlaybackUrl(objectUrl);
        })
        .catch(() => {
          if (!disposed) fail();
        });
    } else {
      setPlaybackUrl(source.url);
    }
    const hidden = () => {
      if (document.hidden) finish();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      disposed = true;
      clearInterval(stall.current);
      entrance.current?.cancel();
      controller.abort();
      clearTimeout(timer.current);
      loaded.current = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      document.removeEventListener('visibilitychange', hidden);
      if (element?.tagName === 'VIDEO') {
        element.pause();
        element.removeAttribute('src');
        element.load();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.url, done]);

  if (done || !source.url) return null;

  const style = {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'contain',
    objectPosition: 'center',
    borderRadius: 0,
  };
  const alt =
    (i18n.dir() === 'rtl' && gift.name_ar
      ? gift.name_ar
      : gift.gift_name || gift.name_en) || t('s2.chatGifts.giftFallback');

  return createPortal(
    <div
      data-gift-presentation={surface}
      data-gift-profile={giftProfile(gift, aspect)}
      aria-label={alt}
      style={{
        position: container ? 'absolute' : 'fixed',
        inset: 0,
        zIndex: surface === 'room' ? 65 : 20,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      <div
        ref={frameElement}
        data-gift-frame
        style={{
          position: 'absolute',
          width: frame.width ?? frame.size,
          height: frame.height ?? frame.size,
          left: frame.left,
          top: frame.top,
          transform: 'translate(-50%, -50%)',
          opacity: ready ? 1 : 0,
          filter: 'drop-shadow(0 2px 5px rgba(0,0,0,.25))',
        }}
      >
        {source.kind === 'legacy' ? (
          <LegacyGiftMedia
            src={source.url}
            style={style}
            onReady={start}
            onComplete={finish}
            onError={fail}
          />
        ) : source.kind === 'video' ? (
          <video
            key={source.url}
            ref={media}
            src={playbackUrl || undefined}
            aria-label={alt}
            style={style}
            autoPlay
            muted
            playsInline
            preload="auto"
            onPlaying={start}
            onEnded={finish}
            onError={fail}
            onCanPlay={() => media.current?.play()?.catch(fail)}
          />
        ) : (
          <img
            key={source.url}
            ref={media}
            src={playbackUrl || undefined}
            alt={alt}
            style={style}
            loading="eager"
            onLoad={start}
            onError={fail}
          />
        )}
      </div>
    </div>,
    container || document.body
  );
}
