import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp } from 'lucide-react';

export default function HomeBackToTop({ blocked = false }) {
  const { t } = useTranslation();
  const anchor = useRef(null);
  const scroller = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let root = anchor.current?.parentElement;
    while (root && !/(auto|scroll)/.test(getComputedStyle(root).overflowY)) {
      root = root.parentElement;
    }
    if (root === document.body || root === document.documentElement) root = null;
    scroller.current = root;
    const target = root || window;
    const update = () => {
      const typing = document.activeElement?.matches(
        'input,textarea,[contenteditable="true"]'
      );
      setVisible(
        !typing &&
          (root ? root.scrollTop : window.scrollY) >
            Math.max(700, (root?.clientHeight || window.innerHeight) * 1.5)
      );
    };
    target.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    update();
    return () => {
      target.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, []);

  const label = t('feed_moments.back_to_top.button');
  return (
    <>
      <span
        ref={anchor}
        tabIndex={-1}
        aria-label={t('feed_moments.back_to_top.start_anchor')}
      />
      {visible && !blocked && (
        <button
          type="button"
          className="home-back-to-top"
          aria-label={label}
          title={label}
          onClick={() => {
            if (document.querySelector('[role="dialog"]')) return;
            (scroller.current || window).scrollTo({
              top: 0,
              behavior: window.matchMedia('(prefers-reduced-motion: reduce)')
                .matches
                ? 'instant'
                : 'smooth',
            });
            anchor.current?.focus({ preventScroll: true });
          }}
        >
          <ArrowUp size={20} aria-hidden="true" />
        </button>
      )}
    </>
  );
}
