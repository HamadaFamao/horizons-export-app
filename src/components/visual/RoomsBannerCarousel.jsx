import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import './rooms-banner-carousel.css';

export default function RoomsBannerCarousel({ items, renderCard }) {
  const { t, i18n } = useTranslation();
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : false;
  const [selection, setSelection] = useState({ id: null, direction: 1 });
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden');
  const reduced = useReducedMotion();
  const origin = useRef(null);
  const dragged = useRef(false);

  const index = Math.max(0, items.findIndex((item) => item.id === selection.id));
  const active = items[index];
  const multiple = items.length > 1;
  const signature = items.map((x) => x.id).join('|');

  const move = (step) => {
    if (items.length) {
      setSelection({
        id: items[(index + step + items.length) % items.length].id,
        direction: step * (isRtl ? -1 : 1),
      });
    }
  };

  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  useEffect(() => {
    if (!multiple || !visible || paused || focused || hovered || reduced) return;
    const timer = setTimeout(() => move(1), 7000);
    return () => clearTimeout(timer);
  }, [signature, index, multiple, visible, paused, focused, hovered, reduced, isRtl]);

  if (!active) return null;

  return (
    <div
      className="rooms-banner-carousel"
      dir={isRtl ? 'rtl' : 'ltr'}
      role="region"
      aria-roledescription="carousel"
      aria-label={t('s1.rooms_banner.region_aria')}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
        origin.current = null;
      }}
      onPointerDownCapture={(e) => {
        dragged.current = false;
        if (multiple && !e.target.closest('button')) {
          origin.current = { x: e.clientX, y: e.clientY };
        }
      }}
      onPointerUpCapture={(e) => {
        if (!origin.current) return;
        const dx = e.clientX - origin.current.x;
        const dy = e.clientY - origin.current.y;
        origin.current = null;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
          dragged.current = true;
          move((dx < 0 ? 1 : -1) * (isRtl ? -1 : 1));
        }
      }}
      onPointerCancel={() => {
        origin.current = null;
      }}
      onClickCapture={(e) => {
        if (dragged.current) {
          e.preventDefault();
          e.stopPropagation();
          dragged.current = false;
        }
      }}
    >
      <div className="rooms-banner-window" aria-live={paused || focused ? 'polite' : 'off'}>
        <AnimatePresence initial={false} mode="wait">
          <motion.div
            key={active.id}
            className="rooms-banner-slide"
            role="group"
            aria-roledescription="slide"
            aria-label={`${index + 1} / ${items.length}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.16 }}
          >
            {renderCard(active)}
          </motion.div>
        </AnimatePresence>
      </div>

      {multiple && (
        <div className="rooms-banner-controls">
          <button
            type="button"
            onClick={() => move(-1)}
            aria-label={t('s1.rooms_banner.prev_aria')}
          >
            {isRtl ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
          </button>
          <div className="rooms-banner-dots" aria-label={t('s1.rooms_banner.choose_aria')}>
            {items.map((item, i) => (
              <button
                key={item.id}
                type="button"
                aria-label={t('s1.rooms_banner.banner_index_aria', { index: i + 1 })}
                aria-current={i === index ? 'true' : undefined}
                onClick={() => setSelection({ id: item.id, direction: 1 })}
              >
                <span />
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => move(1)}
            aria-label={t('s1.rooms_banner.next_aria')}
          >
            {isRtl ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}
          </button>
          {!reduced && (
            <button
              type="button"
              onClick={() => setPaused((v) => !v)}
              aria-label={
                paused ? t('s1.rooms_banner.play_aria') : t('s1.rooms_banner.pause_aria')
              }
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
