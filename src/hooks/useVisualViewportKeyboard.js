import { useEffect, useState } from 'react';

/**
 * Tracks mobile virtual keyboard height and visible viewport height via `window.visualViewport`.
 * Used by Fullscreen Video Studio floating drawers and input bars so text inputs and cards
 * never slide underneath the software keyboard on iOS Safari or Android Chrome.
 */
export function useVisualViewportKeyboard() {
  const [metrics, setMetrics] = useState(() => ({
    keyboardHeight: 0,
    viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 800,
    offsetTop: 0,
    isKeyboardOpen: false,
    isTextInputFocused: false,
  }));

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const vv = window.visualViewport;

    const checkTextFocus = () => {
      const el = document.activeElement;
      if (!el) return false;
      const tag = el.tagName?.toLowerCase();
      if (tag === 'textarea') return true;
      if (tag === 'input') {
        const type = (el.getAttribute('type') || 'text').toLowerCase();
        return !['range', 'checkbox', 'radio', 'file', 'button', 'color', 'submit'].includes(type);
      }
      return Boolean(el.isContentEditable);
    };

    const updateMetrics = () => {
      const layoutH = window.innerHeight || document.documentElement.clientHeight || 800;
      const visibleH = vv ? vv.height : layoutH;
      const offsetTop = vv ? vv.offsetTop : 0;
      const rawDiff = Math.max(0, Math.round(layoutH - (visibleH + offsetTop)));
      const textFocused = checkTextFocus();
      const isKeyboardOpen = rawDiff > 85;

      setMetrics((prev) => {
        if (
          prev.keyboardHeight === rawDiff &&
          Math.abs(prev.viewportHeight - Math.round(visibleH)) <= 1 &&
          prev.offsetTop === Math.round(offsetTop) &&
          prev.isKeyboardOpen === isKeyboardOpen &&
          prev.isTextInputFocused === textFocused
        ) {
          return prev;
        }
        return {
          keyboardHeight: rawDiff,
          viewportHeight: Math.round(visibleH),
          offsetTop: Math.round(offsetTop),
          isKeyboardOpen,
          isTextInputFocused: textFocused,
        };
      });
    };

    let focusTimer = null;
    const handleFocusChange = () => {
      updateMetrics();
      if (focusTimer) clearTimeout(focusTimer);
      focusTimer = setTimeout(updateMetrics, 220);
    };

    updateMetrics();
    vv?.addEventListener('resize', updateMetrics);
    vv?.addEventListener('scroll', updateMetrics);
    window.addEventListener('resize', updateMetrics);
    document.addEventListener('focusin', handleFocusChange);
    document.addEventListener('focusout', handleFocusChange);

    return () => {
      if (focusTimer) clearTimeout(focusTimer);
      vv?.removeEventListener('resize', updateMetrics);
      vv?.removeEventListener('scroll', updateMetrics);
      window.removeEventListener('resize', updateMetrics);
      document.removeEventListener('focusin', handleFocusChange);
      document.removeEventListener('focusout', handleFocusChange);
    };
  }, []);

  return metrics;
}

export default useVisualViewportKeyboard;
