import React from 'react';
import { useTranslation } from 'react-i18next';
import './global-message-banner.css';

const FALLBACK_AVATAR = '/default-avatar.svg';

export default function GlobalMessageBanner({ activeGlobalMsg, onGlobalMsgClick }) {
  const { t, i18n } = useTranslation();

  if (!activeGlobalMsg) return null;

  const dir = typeof i18n?.dir === 'function' ? i18n.dir() : 'ltr';
  const isRtl = dir === 'rtl';
  const isClickable = typeof onGlobalMsgClick === 'function';

  const senderName = activeGlobalMsg.senderName || 'Famo';
  const senderAvatar = activeGlobalMsg.senderAvatar || FALLBACK_AVATAR;
  const messageText = String(activeGlobalMsg.message || '');
  const msgLen = [...messageText].length;
  const durationSeconds = Math.max(18, Math.min(28, Math.round(14 + msgLen * 0.14)));

  const renderMessageContent = (repeatSuffix) => (
    <span key={repeatSuffix} className="inline-flex items-center gap-2 shrink-0">
      <img
        src={senderAvatar}
        alt={senderName}
        className="w-7 h-7 rounded-full object-cover border-2 border-amber-300/75 shrink-0 inline-block"
        onError={(e) => {
          e.currentTarget.src = FALLBACK_AVATAR;
        }}
      />
      <span aria-hidden="true" className="text-base leading-none shrink-0">
        🌍
      </span>
      <strong className="text-amber-200 font-bold text-sm shrink-0">
        {senderName}
      </strong>
      <span dir="auto" className="text-amber-50 font-semibold text-sm">
        {messageText}
      </span>
    </span>
  );

  return (
    <button
      type="button"
      dir={dir}
      disabled={!isClickable}
      onClick={isClickable ? () => onGlobalMsgClick(activeGlobalMsg) : undefined}
      className={`famo-global-message w-full flex items-center border-b border-amber-500/40 bg-gradient-to-r from-amber-900/95 via-yellow-800/90 to-amber-900/95 text-amber-50 overflow-hidden animate-in slide-in-from-top duration-500 ${
        isClickable ? 'cursor-pointer' : 'cursor-default'
      }`}
      style={{ height: '44px' }}
    >
      <div className="famo-global-message__viewport flex items-center overflow-hidden flex-1 min-w-0">
        <div
          key={`${activeGlobalMsg.id || 'gm'}-${isRtl ? 'rtl' : 'ltr'}`}
          className={`famo-global-message__track ${
            isRtl ? 'famo-global-message__track--rtl' : 'famo-global-message__track--ltr'
          } flex items-center gap-3 px-4`}
          style={{
            animationDuration: `${durationSeconds}s`,
          }}
        >
          {renderMessageContent('first')}
          <span className="text-amber-300/60 mx-4 shrink-0" aria-hidden="true">
            ✦
          </span>
          {renderMessageContent('repeat')}
          <span className="text-amber-300/60 mx-4 shrink-0" aria-hidden="true">
            ✦
          </span>
        </div>
      </div>

      {isClickable && (
        <div className="famo-global-message__action shrink-0 px-3 border-s border-amber-400/30">
          <span className="text-[10px] font-semibold text-amber-200/80">
            {t('s2.roomCore.tapBanner', { defaultValue: 'Tap to visit room' })}
          </span>
        </div>
      )}
    </button>
  );
}
