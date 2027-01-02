import { useEffect, useState } from 'react';

const maxViewportByOrientation = {
  portrait: 0,
  landscape: 0,
};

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

function ensureVirtualKeyboardOverlay() {
  if (typeof window === 'undefined') return;
  try {
    if (window.navigator?.virtualKeyboard) {
      window.navigator.virtualKeyboard.overlaysContent = true;
      return;
    }
  } catch {
    /* ignore unsupported virtualKeyboard */
  }

  try {
    if (window.innerWidth < 768 && typeof document !== 'undefined') {
      const meta = document.querySelector('meta[name="viewport"]');
      const content = meta?.getAttribute('content') || '';
      if (content.includes('interactive-widget=overlays-content')) {
        meta.setAttribute(
          'content',
          content.replace('interactive-widget=overlays-content', 'interactive-widget=resizes-visual')
        );
      }
    }
  } catch {
    /* ignore viewport meta access errors */
  }
}

function measureViewportKeyboard() {
  if (typeof window === 'undefined') {
    return {
      keyboardHeight: 0,
      viewportHeight: 800,
      offsetTop: 0,
      isKeyboardOpen: false,
      isTextInputFocused: false,
      isMobileViewport: false,
      isSmallViewport: false,
    };
  }

  const innerW = window.innerWidth || document.documentElement.clientWidth || 1024;
  const layoutH = window.innerHeight || document.documentElement.clientHeight || 800;
  const isMobile = innerW < 768;
  const isSmall = innerW < 640;

  const vv = window.visualViewport;
  const vvH = vv ? vv.height : layoutH;
  const vvTop = vv ? vv.offsetTop : 0;

  const vkRect = window.navigator?.virtualKeyboard?.boundingRect;
  const vkH = Math.round(vkRect?.height || 0);
  const vkTop =
    vkH > 0 && Number.isFinite(vkRect?.top) && vkRect.top > 0 ? Math.round(vkRect.top) : null;

  const visibleH =
    vkH > 0
      ? Math.min(
          vvH,
          vkTop !== null ? Math.max(160, vkTop - vvTop) : Math.max(160, vvH - vkH)
        )
      : vvH;

  const textFocused = isEditableElement(document.activeElement);
  const orientKey = innerW >= layoutH ? 'landscape' : 'portrait';

  if (!textFocused && vkH === 0) {
    const candidate = Math.max(layoutH, visibleH + vvTop);
    if (!isMobile || candidate > maxViewportByOrientation[orientKey] || maxViewportByOrientation[orientKey] === 0) {
      maxViewportByOrientation[orientKey] = candidate;
    }
  }

  const baseline = isMobile
    ? Math.max(layoutH, maxViewportByOrientation[orientKey] || 0, visibleH + vvTop)
    : layoutH;

  const keyboardHeight = Math.max(vkH, Math.round(baseline - (visibleH + vvTop)), 0);
  const isKeyboardOpen =
    keyboardHeight > 80 || vkH > 60 || (textFocused && isMobile && keyboardHeight > 40);

  return {
    keyboardHeight,
    viewportHeight: Math.round(visibleH),
    offsetTop: Math.round(vvTop),
    isKeyboardOpen,
    isTextInputFocused: textFocused,
    isMobileViewport: isMobile,
    isSmallViewport: isSmall,
  };
}

/**
 * Tracks mobile virtual keyboard height and unobstructed viewport height via both
 * `navigator.virtualKeyboard` (when `<meta name="viewport">` sets `interactive-widget=overlays-content`)
 * and `window.visualViewport` on iOS Safari / Android Chrome / WebViews.
 */
export function useVisualViewportKeyboard() {
  const [metrics, setMetrics] = useState(() => measureViewportKeyboard());

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    ensureVirtualKeyboardOverlay();
    const vv = window.visualViewport;

    const updateMetrics = () => {
      const next = measureViewportKeyboard();
      setMetrics((prev) => {
        if (
          prev.keyboardHeight === next.keyboardHeight &&
          Math.abs(prev.viewportHeight - next.viewportHeight) <= 1 &&
          Math.abs(prev.offsetTop - next.offsetTop) <= 1 &&
          prev.isKeyboardOpen === next.isKeyboardOpen &&
          prev.isTextInputFocused === next.isTextInputFocused &&
          prev.isMobileViewport === next.isMobileViewport &&
          prev.isSmallViewport === next.isSmallViewport
        ) {
          return prev;
        }
        return next;
      });
    };

    const focusTimers = [];
    const clearFocusTimers = () => {
      while (focusTimers.length) clearTimeout(focusTimers.pop());
    };

    const handleFocusChange = () => {
      ensureVirtualKeyboardOverlay();
      updateMetrics();
      clearFocusTimers();
      for (const delay of [80, 200, 380, 650]) {
        focusTimers.push(setTimeout(updateMetrics, delay));
      }
    };

    updateMetrics();
    vv?.addEventListener('resize', updateMetrics);
    vv?.addEventListener('scroll', updateMetrics);
    window.navigator?.virtualKeyboard?.addEventListener('geometrychange', updateMetrics);
    window.addEventListener('resize', updateMetrics);
    document.addEventListener('focusin', handleFocusChange);
    document.addEventListener('focusout', handleFocusChange);

    return () => {
      clearFocusTimers();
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
 * stays cleanly above the mobile virtual keyboard inside the unobstructed viewport.
 */
export function useKeepFocusedInputVisible(
  scrollContainerRef,
  { enabled = true, extraOffset = 36 } = {}
) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;

    ensureVirtualKeyboardOverlay();
    const vv = window.visualViewport;
    let lastViewportHeight = measureViewportKeyboard().viewportHeight;

    const ensureFocusedVisible = () => {
      const container = scrollContainerRef?.current;
      const el = document.activeElement;
      if (!container || !el || !isEditableElement(el) || !container.contains(el)) {
        return;
      }

      const { offsetTop: vvTop, viewportHeight: visibleH } = measureViewportKeyboard();
      lastViewportHeight = visibleH;
      const vvBottom = vvTop + visibleH;
      const containerRect = container.getBoundingClientRect();
      const safeBottom = Math.min(vvBottom, containerRect.bottom) - (extraOffset + 12);
      const safeTop = Math.max(vvTop, containerRect.top) + 12;
      const availableH = Math.max(0, safeBottom - safeTop);
      const rect = el.getBoundingClientRect();
      const deadband = 8;

      if (rect.height >= availableH && availableH > 0) {
        // Tall multi-line textarea: align top near safeTop without oscillating
        if (rect.top < safeTop - deadband) {
          container.scrollTop = Math.max(0, container.scrollTop - (safeTop - rect.top));
        } else if (rect.top > safeBottom - 44) {
          container.scrollTop += rect.top - safeTop;
        }
        return;
      }

      if (rect.bottom > safeBottom + deadband) {
        const rawDelta = rect.bottom - safeBottom + 12;
        const maxSafeDelta = Math.max(0, rect.top - safeTop);
        const delta = Math.min(rawDelta, maxSafeDelta);
        if (delta > deadband) {
          container.scrollTop += delta;
        }
      } else if (rect.top < safeTop - deadband) {
        const delta = safeTop - rect.top + 8;
        container.scrollTop = Math.max(0, container.scrollTop - delta);
      }
    };

    const timers = [];
    const scheduleEnsure = () => {
      ensureFocusedVisible();
      while (timers.length) clearTimeout(timers.pop());
      for (const delay of [80, 220, 420]) {
        timers.push(setTimeout(ensureFocusedVisible, delay));
      }
    };

    const handleViewportResize = () => {
      const nextH = measureViewportKeyboard().viewportHeight;
      if (Math.abs(nextH - lastViewportHeight) > 16) {
        lastViewportHeight = nextH;
        ensureFocusedVisible();
      }
    };

    vv?.addEventListener('resize', handleViewportResize);
    window.navigator?.virtualKeyboard?.addEventListener('geometrychange', scheduleEnsure);
    window.addEventListener('resize', handleViewportResize);
    document.addEventListener('focusin', scheduleEnsure);

    return () => {
      while (timers.length) clearTimeout(timers.pop());
      vv?.removeEventListener('resize', handleViewportResize);
      window.navigator?.virtualKeyboard?.removeEventListener('geometrychange', scheduleEnsure);
      window.removeEventListener('resize', handleViewportResize);
      document.removeEventListener('focusin', scheduleEnsure);
    };
  }, [scrollContainerRef, enabled, extraOffset]);
}

export default useVisualViewportKeyboard;
