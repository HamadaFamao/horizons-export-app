import React from 'react';
import './global-message-banner.css';

export default function GlobalMessageBanner({ activeGlobalMsg, onGlobalMsgClick }) {
  if (!activeGlobalMsg) return null;
  return (
    <button type="button" onClick={onGlobalMsgClick} className="famo-global-message" dir="auto">
      <img src={activeGlobalMsg.senderAvatar || '/default-avatar.svg'} alt="" />
      <span aria-hidden="true">🌍</span>
      <span className="famo-global-message__text">
        <strong>{activeGlobalMsg.senderName || 'Famo'}</strong>
        <span>{activeGlobalMsg.message}</span>
      </span>
      {onGlobalMsgClick && <span className="famo-global-message__action" aria-hidden="true">→</span>}
    </button>
  );
}
