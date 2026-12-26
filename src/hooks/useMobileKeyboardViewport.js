import { useEffect, useState } from 'react';

const DEFAULT_STYLE = { top: 0, bottom: 'env(keyboard-inset-height, 0px)' };

/**
 * Tracks mobile soft keyboard insets reliably across BOTH:
 * - Android Chrome / PWA with `interactive-widget=overlays-content`
 *   (uses VirtualKeyboard API `boundingRect.height` + CSS `env(keyboard-inset-height, 0px)`)
 * - iOS Safari (uses `window.visualViewport.height` & `offsetTop`)
 */
export default function useMobileKeyboardViewport() {
  const [state, setState] = useState({
    containerStyle: DEFAULT_STYLE,
    keyboardOpen: false,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const vk = window.navigator?.virtualKeyboard;
    try {
      if (vk) vk.overlaysContent = true;
    } catch {
      /* ignore unsupported virtualKeyboard */
    }

    const vv = window.visualViewport;
    let rafId = 0;

    const compute = () => {
      const vkHeight = Number(vk?.boundingRect?.height || 0);
      const isIosShrink = Boolean(
        vv && window.innerHeight - vv.height > 80 && vkHeight === 0
      );
      const keyboardOpen = vkHeight > 60 || isIosShrink;

      let containerStyle;
      if (vkHeight > 0) {
        containerStyle = { top: 0, bottom: `${Math.round(vkHeight)}px` };
      } else if (isIosShrink) {
        containerStyle = {
          top: `${Math.round(vv.offsetTop || 0)}px`,
          height: `${Math.round(vv.height)}px`,
        };
      } else {
        containerStyle = DEFAULT_STYLE;
      }

      setState((prev) => {
        if (
          prev.keyboardOpen === keyboardOpen &&
          prev.containerStyle.top === containerStyle.top &&
          prev.containerStyle.bottom === containerStyle.bottom &&
          prev.containerStyle.height === containerStyle.height
        ) {
          return prev;
        }
        return { containerStyle, keyboardOpen };
      });
    };

    const schedule = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(compute);
    };

    compute();
    vk?.addEventListener?.('geometrychange', schedule);
    vv?.addEventListener?.('resize', schedule);
    vv?.addEventListener?.('scroll', schedule);
    window.addEventListener('resize', schedule);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      vk?.removeEventListener?.('geometrychange', schedule);
      vv?.removeEventListener?.('resize', schedule);
      vv?.removeEventListener?.('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);

  return state;
}
