import { useEffect, useState } from 'react';

function isEditableElement(el) {
  if (!el) return false;
  const tag = el.tagName?.toLowerCase();
  if (tag === 'textarea') return true;
  if (tag === 'input') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return !['range', 'checkbox', 'radio', 'file', 'button', 'color', 'submit', 'reset'].includes(type);
  }
  return Boolean(el.isContentEditable);
}

/**
 * Tracks mobile virtual keyboard height and visible viewport height via `window.visualViewport`.
 * Used across Famo Crush forms, search comboboxes, modals, and chat composers so typing bars
 * stay visible above the software keyboard on iOS Safari and Android Chrome.
 */
export function useVisualViewportKeyboard() {
  const [metrics, setMetrics] = useState(() => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const h = typeof window !== 'undefined' ? window.innerHeight : 800;
    return {
      keyboardHeight: 0,
      viewportHeight: h,
      offsetTop: 0,
      isKeyboardOpen: false,
      isTextInputFocused: false,
      isMobileViewport: w < 768,
      isSmallViewport: w < 640,
    };
  });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const vv = window.visualViewport;
    let maxLayoutH = window.innerHeight || document.documentElement.clientHeight || 800;

    const updateMetrics = () => {
      const innerW = window.innerWidth || document.documentElement.clientWidth || 1024;
      const layoutH = window.innerHeight || document.documentElement.clientHeight || 800;
      const isMobile = innerW < 768;
      const isSmall = innerW < 640;

      if (!isMobile || layoutH > maxLayoutH) {
        maxLayoutH = layoutH;
      }

      const visibleH = vv ? vv.height : layoutH;
      const offsetTop = vv ? vv.offsetTop : 0;
      const baseline = Math.max(layoutH, maxLayoutH);
      const vkRectH = window.navigator?.virtualKeyboard?.boundingRect?.height || 0;
      const rawDiff = Math.max(vkRectH, Math.round(baseline - (visibleH + offsetTop)), 0);
      const textFocused = isEditableElement(document.activeElement);
      const isKeyboardOpen = rawDiff > 80 || (textFocused && isMobile && rawDiff > 40);

      setMetrics((prev) => {
        const roundedH = Math.round(visibleH);
        const roundedTop = Math.round(offsetTop);
        if (
          prev.keyboardHeight === rawDiff &&
          Math.abs(prev.viewportHeight - roundedH) <= 1 &&
          Math.abs(prev.offsetTop - roundedTop) <= 1 &&
          prev.isKeyboardOpen === isKeyboardOpen &&
          prev.isTextInputFocused === textFocused &&
          prev.isMobileViewport === isMobile &&
          prev.isSmallViewport === isSmall
        ) {
          return prev;
        }
        return {
          keyboardHeight: rawDiff,
          viewportHeight: roundedH,
          offsetTop: roundedTop,
          isKeyboardOpen,
          isTextInputFocused: textFocused,
          isMobileViewport: isMobile,
          isSmallViewport: isSmall,
        };
      });
    };

    let focusTimer1 = null;
    let focusTimer2 = null;
    const handleFocusChange = () => {
      updateMetrics();
      if (focusTimer1) clearTimeout(focusTimer1);
      if (focusTimer2) clearTimeout(focusTimer2);
      focusTimer1 = setTimeout(updateMetrics, 160);
      focusTimer2 = setTimeout(updateMetrics, 360);
    };

    updateMetrics();
    vv?.addEventListener('resize', updateMetrics);
    vv?.addEventListener('scroll', updateMetrics);
    window.navigator?.virtualKeyboard?.addEventListener('geometrychange', updateMetrics);
    window.addEventListener('resize', updateMetrics);
    document.addEventListener('focusin', handleFocusChange);
    document.addEventListener('focusout', handleFocusChange);

    return () => {
      if (focusTimer1) clearTimeout(focusTimer1);
      if (focusTimer2) clearTimeout(focusTimer2);
      vv?.removeEventListener('resize', updateMetrics);
      vv?.removeEventListener('scroll', updateMetrics);
      window.navigator?.virtualKeyboard?.removeEventListener('geometrychange', updateMetrics);
      window.removeEventListener('resize', updateMetrics);
      document.removeEventListener('focusin', handleFocusChange);
      document.removeEventListener('focusout', handleFocusChange);
    };
  }, []);

  return metrics;
}

/**
 * Automatically scrolls `scrollContainerRef` so whichever `<input>` / `<textarea>` has focus
 * remains cleanly above the mobile virtual keyboard inside the visible viewport.
 */
export function useKeepFocusedInputVisible(
  scrollContainerRef,
  { enabled = true, extraOffset = 28 } = {}
) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;

    const vv = window.visualViewport;

    const ensureFocusedVisible = () => {
      const container = scrollContainerRef?.current;
      const el = document.activeElement;
      if (!container || !el || !isEditableElement(el) || !container.contains(el)) {
        return;
      }

      if (window.innerWidth < 768 && window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }

      const vvTop = vv ? vv.offsetTop : 0;
      const vvHeight = vv ? vv.height : window.innerHeight;
      const vvBottom = vvTop + vvHeight;
      const containerRect = container.getBoundingClientRect();
      const safeBottom = Math.min(vvBottom, containerRect.bottom) - extraOffset;
      const safeTop = Math.max(vvTop, containerRect.top) + 12;
      const rect = el.getBoundingClientRect();

      if (rect.bottom > safeBottom) {
        const delta = rect.bottom - safeBottom + 16;
        container.scrollTop += delta;
      } else if (rect.top < safeTop) {
        const delta = safeTop - rect.top + 12;
        container.scrollTop = Math.max(0, container.scrollTop - delta);
      }
    };

    const timers = [];
    const scheduleEnsure = () => {
      ensureFocusedVisible();
      timers.push(setTimeout(ensureFocusedVisible, 140));
      timers.push(setTimeout(ensureFocusedVisible, 340));
    };

    vv?.addEventListener('resize', ensureFocusedVisible);
    vv?.addEventListener('scroll', ensureFocusedVisible);
    document.addEventListener('focusin', scheduleEnsure);

    return () => {
      timers.forEach((id) => clearTimeout(id));
      vv?.removeEventListener('resize', ensureFocusedVisible);
      vv?.removeEventListener('scroll', ensureFocusedVisible);
      document.removeEventListener('focusin', scheduleEnsure);
    };
  }, [scrollContainerRef, enabled, extraOffset]);
}

export default useVisualViewportKeyboard;
