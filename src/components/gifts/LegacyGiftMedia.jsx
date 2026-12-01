import React, { useEffect, useRef, useState } from 'react';

let lottieLoaderPromise = null;
let cachedLottie = null;
let dotLottieLoaderPromise = null;
let cachedDotLottie = null;

function loadLottie() {
  if (cachedLottie) return Promise.resolve(cachedLottie);
  if (!lottieLoaderPromise) {
    lottieLoaderPromise = import('lottie-react')
      .then((mod) => {
        cachedLottie = mod?.default || mod;
        return cachedLottie;
      })
      .catch((err) => {
        lottieLoaderPromise = null;
        throw err;
      });
  }
  return lottieLoaderPromise;
}

function loadDotLottie() {
  if (cachedDotLottie) return Promise.resolve(cachedDotLottie);
  if (!dotLottieLoaderPromise) {
    dotLottieLoaderPromise = import('@lottiefiles/dotlottie-react')
      .then((mod) => {
        cachedDotLottie = mod?.DotLottieReact || mod?.default?.DotLottieReact || mod?.default;
        return cachedDotLottie;
      })
      .catch((err) => {
        dotLottieLoaderPromise = null;
        throw err;
      });
  }
  return dotLottieLoaderPromise;
}

// Keep existing Lottie gifts in the same bounded one-shot stage as native media.
export default function LegacyGiftMedia({ src, style, onReady, onComplete, onError }) {
  const [data, setData] = useState(null);
  const [player, setPlayer] = useState(null);
  const [LottieComponent, setLottieComponent] = useState(() => cachedLottie);
  const [DotLottieComponent, setDotLottieComponent] = useState(() => cachedDotLottie);
  const callbacks = useRef({ onReady, onComplete, onError });
  callbacks.current = { onReady, onComplete, onError };
  const dot = /\.lottie([?#]|$)/i.test(src);

  useEffect(() => {
    if (!dot || !src) return undefined;
    if (cachedDotLottie) {
      setDotLottieComponent(() => cachedDotLottie);
      return undefined;
    }
    let cancelled = false;
    loadDotLottie()
      .then((Comp) => {
        if (!cancelled) setDotLottieComponent(() => Comp);
      })
      .catch(() => {
        if (!cancelled) callbacks.current.onError?.();
      });
    return () => {
      cancelled = true;
    };
  }, [src, dot]);

  useEffect(() => {
    if (dot || !src) return undefined;
    const controller = new AbortController();
    let cancelled = false;
    setData(null);
    Promise.all([
      loadLottie(),
      fetch(src, { signal: controller.signal }).then((r) => {
        if (!r.ok) throw Error('Media unavailable');
        return r.json();
      }),
    ])
      .then(([Comp, json]) => {
        if (cancelled || controller.signal.aborted) return;
        setLottieComponent(() => Comp);
        setData(json);
      })
      .catch(() => {
        if (!cancelled && !controller.signal.aborted) callbacks.current.onError?.();
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [src, dot]);

  useEffect(() => {
    if (!player) return undefined;
    const ready = () => callbacks.current.onReady();
    const complete = () => callbacks.current.onComplete();
    const error = () => callbacks.current.onError();
    player.addEventListener('load', ready);
    player.addEventListener('complete', complete);
    player.addEventListener('loadError', error);
    if (player.isLoaded) ready();
    return () => {
      player.removeEventListener('load', ready);
      player.removeEventListener('complete', complete);
      player.removeEventListener('loadError', error);
    };
  }, [player]);

  if (dot) {
    return DotLottieComponent ? (
      <DotLottieComponent
        src={src}
        autoplay
        loop={false}
        style={style}
        dotLottieRefCallback={setPlayer}
      />
    ) : null;
  }

  return data && LottieComponent ? (
    <LottieComponent
      animationData={data}
      autoplay
      loop={false}
      style={style}
      onDOMLoaded={() => callbacks.current.onReady()}
      onComplete={() => callbacks.current.onComplete()}
      onDataFailed={() => callbacks.current.onError()}
      rendererSettings={{ preserveAspectRatio: 'xMidYMid meet' }}
    />
  ) : null;
}
