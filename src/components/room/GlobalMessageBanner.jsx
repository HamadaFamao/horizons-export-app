import React from 'react';
const FALLBACK_AVATAR='/default-avatar.svg';
export default function GlobalMessageBanner({activeGlobalMsg,onGlobalMsgClick}){return (
        <button
          type="button"
          onClick={onGlobalMsgClick}
          className="w-full flex items-center gap-2 px-3 py-1.5
            bg-gradient-to-r from-amber-500/20 to-yellow-500/10
            border-b border-amber-500/20 overflow-hidden"
        >
          <img
            src={activeGlobalMsg.senderAvatar || FALLBACK_AVATAR}
            alt={activeGlobalMsg.senderName}
            className="w-6 h-6 rounded-full object-cover shrink-0
              border border-amber-400/40"
          />

          <span className="text-sm shrink-0">🌍</span>

          <div className="flex-1 overflow-hidden">
            <p className="text-sm text-amber-200 font-medium
              whitespace-nowrap animate-[marquee_15s_linear_infinite]">
              <span className="text-sm text-amber-400 font-bold mr-1">
                {activeGlobalMsg.senderName}:
              </span>
              {activeGlobalMsg.message}
            </p>
          </div>

          {onGlobalMsgClick&&<span className="text-[10px] text-amber-400/60 shrink-0">
            Tap →
          </span>}
        </button>);}
