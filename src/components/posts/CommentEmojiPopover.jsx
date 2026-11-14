import React, { useEffect, useRef, useState } from 'react';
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
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-flex shrink-0 items-center">
      <button
        type="button"
        disabled={disabled}
        aria-label={t('feed_moments.comments_ui.emoji_picker_aria', {
          defaultValue: 'إضافة إيموجي',
        })}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'inline-flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-600 disabled:opacity-40',
          open && 'border-amber-400 bg-amber-50 text-amber-600',
          buttonClassName
        )}
      >
        <Smile className="h-4 w-4" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t('feed_moments.comments_ui.emoji_picker_aria', {
            defaultValue: 'اختيار إيموجي',
          })}
          className="absolute bottom-11 start-0 z-50 w-64 rounded-2xl border border-gray-200 bg-white p-2.5 shadow-2xl"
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
                className="flex h-9 w-9 items-center justify-center rounded-xl text-lg transition hover:scale-110 hover:bg-amber-50 active:scale-95"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
