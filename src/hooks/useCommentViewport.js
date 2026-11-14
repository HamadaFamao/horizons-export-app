import { useEffect, useState } from 'react';

// The visible viewport excludes the software keyboard on mobile Safari/Chrome.
export default function useCommentViewport(open, postRef) {
  const [layout, setLayout] = useState({ typing: false });
  useEffect(() => {
    if (!open) { setLayout({ typing: false }); return; }
    try {
      if (window.navigator?.virtualKeyboard) {
        window.navigator.virtualKeyboard.overlaysContent = true;
      }
    } catch {
      /* ignore unsupported virtualKeyboard */
    }
    const viewport = window.visualViewport;
    const baseline = Math.max(window.innerHeight, viewport?.height || 0);
    const bounds = postRef?.current?.getBoundingClientRect?.();
    const feedPosition = { left: window.scrollX, top: window.scrollY, behavior: 'instant' };
    const originalUrl = window.location.href;
    let wasTyping = false;
    let frame;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const height = viewport?.height || window.innerHeight;
        const top = viewport?.offsetTop || 0;
        const focused = document.activeElement?.matches('.famo-comments-sheet input, .famo-comments-sheet textarea');
        const keyboardHeight = navigator.virtualKeyboard?.boundingRect?.height || 0;
        const keyboardTop = navigator.virtualKeyboard?.boundingRect?.top;
        const visibleHeight = keyboardHeight && Number.isFinite(keyboardTop) ? Math.max(0, Math.min(height, keyboardTop - top)) : height;
        const typing = Boolean((focused || wasTyping) && (baseline - visibleHeight > 80 || keyboardHeight > 0) && (viewport?.scale || 1) < 1.1);
        if (!typing) {
          setLayout({ typing: false, sheetStyle: { top: top + visibleHeight * .35, bottom: 'auto', height: visibleHeight * .65, maxHeight: visibleHeight * .65 } });
          if (wasTyping && window.location.href === originalUrl) window.scrollTo(feedPosition);
          wasTyping = false;
          return;
        }
        wasTyping = true;
        const preview = Math.min(160, visibleHeight * .3);
        setLayout({ typing, sheetStyle: { top: top + preview, bottom: 'auto', height: visibleHeight - preview, maxHeight: visibleHeight - preview }, mediaStyle: {
          minHeight: bounds?.height, '--comment-preview-top': `${top + 4}px`, '--comment-preview-height': `${preview - 8}px`,
          '--comment-preview-left': `${Math.max(0, bounds?.left || 0)}px`,
          '--comment-preview-width': `${bounds?.width || window.innerWidth}px`,
        }});
      });
    };
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    navigator.virtualKeyboard?.addEventListener('geometrychange', update);
    window.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    update();
    return () => {
      cancelAnimationFrame(frame);
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
      navigator.virtualKeyboard?.removeEventListener('geometrychange', update);
      window.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
      if (window.location.href === originalUrl) window.scrollTo(feedPosition);
    };
  }, [open, postRef]);
  return layout;
}
