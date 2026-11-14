import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Smile } from 'lucide-react';
import { cn } from '@/lib/utils';

export const POPULAR_COMMENT_EMOJIS = [
  '😂', '❤️', '🔥', '😍', '👏', '🥺', '✨', '🎉', '💯', '🥰',
  '🤣', '🙏', '🤩', '👑', '🌹', '💎', '🙌', '😎', '💜', '🎬',
  '💐', '🤗', '😊', '😘',
];

export const QUICK_BAR_EMOJIS = ['❤️', '😂', '🔥', '😍', '👏', '✨', '👑', '🌹'];

export default function CommentEmojiPopover({
  onSelectEmoji,
  disabled = false,
  buttonClassName = '',
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const popRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    const syncPos = () => {
      const el = btnRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const popW = 264;
      const vw = Math.min(
        window.innerWidth || 390,
        document.documentElement?.clientWidth || window.innerWidth || 390,
        window.visualViewport?.width || window.innerWidth || 390
      );
      const vh = window.innerHeight || document.documentElement?.clientHeight || 800;
      const clampedLeft = Math.max(8, Math.min(vw - popW - 8, rect.left));
      const bottomOffset = Math.max(8, vh - rect.top + 8);
      setPos({ left: clampedLeft, bottom: bottomOffset });
    };

    syncPos();

    const handleOutside = (event) => {
      if (
        btnRef.current?.contains(event.target) ||
        popRef.current?.contains(event.target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleEsc = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };

    const vk = window.navigator?.virtualKeyboard;
    window.addEventListener('resize', syncPos);
    window.visualViewport?.addEventListener('resize', syncPos);
    window.visualViewport?.addEventListener('scroll', syncPos);
    vk?.addEventListener?.('geometrychange', syncPos);
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('resize', syncPos);
      window.visualViewport?.removeEventListener('resize', syncPos);
      window.visualViewport?.removeEventListener('scroll', syncPos);
      vk?.removeEventListener?.('geometrychange', syncPos);
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div className="relative inline-flex shrink-0 items-center">
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        aria-label={t('feed_moments.comments_ui.emoji_picker_aria', {
          defaultValue: 'إضافة إيموجي',
        })}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'inline-flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition touch-manipulation hover:border-amber-300 hover:bg-amber-50 hover:text-amber-600 disabled:opacity-40',
          open && 'border-amber-400 bg-amber-50 text-amber-600',
          buttonClassName
        )}
      >
        <Smile className="h-4 w-4" aria-hidden="true" />
      </button>

      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label={t('feed_moments.comments_ui.emoji_picker_aria', {
              defaultValue: 'اختيار إيموجي',
            })}
            style={{ left: `${pos.left}px`, bottom: `${pos.bottom}px` }}
            className="fixed z-[125] w-[264px] rounded-2xl border border-gray-200 bg-white p-2.5 shadow-2xl pointer-events-auto"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="grid grid-cols-6 gap-1">
              {POPULAR_COMMENT_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onSelectEmoji?.(emoji);
                    setOpen(false);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-lg transition touch-manipulation hover:scale-110 hover:bg-amber-50 active:scale-95"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
