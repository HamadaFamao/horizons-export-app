import React from 'react';
const FALLBACK_AVATAR='/default-avatar.svg';
export default function GiftActivityBanner({largeGiftBanner,onLargeGiftBannerClick}){
  const isLudoTeamBanner =
    largeGiftBanner?.giftName === '🎯 Ludo Winner' &&
    Array.isArray(largeGiftBanner?.teamWinnerNames) &&
    largeGiftBanner.teamWinnerNames.length > 0;
  const teamWinnerNames = isLudoTeamBanner
    ? largeGiftBanner.teamWinnerNames.slice(0, 2)
    : [];
  const teamWinnerAvatars = isLudoTeamBanner && Array.isArray(largeGiftBanner?.teamWinnerAvatars)
    ? largeGiftBanner.teamWinnerAvatars
    : [];

return <> <style>{'@keyframes bannerScroll {0% {transform:translateX(100vw)} 100% {transform:translateX(-100%)}}'}</style>
        <button
          type="button"
          onClick={() => onLargeGiftBannerClick?.(largeGiftBanner)}
          className={`w-full flex items-center
            border-b overflow-hidden
            animate-in slide-in-from-top duration-500
            ${largeGiftBanner.isGlobal
              ? 'bg-gradient-to-r from-amber-900/90 via-yellow-800/90 to-amber-900/90 border-amber-500/40'
              : 'bg-gradient-to-r from-purple-900/80 via-rose-900/80 to-purple-900/80 border-purple-500/30'
            }`}
          style={{ height: '44px' }}
        >
          {/* Scrolling container */}
          <div className="flex items-center overflow-hidden flex-1">
            <div
              className="flex items-center gap-3 px-4"
              style={{
                animation: 'bannerScroll 14s linear infinite',
                whiteSpace: 'nowrap',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '12px',
                willChange: 'transform',
                transform: 'translateX(100vw)',
              }}
            >
              {/* Sender */}
              <img
                src={largeGiftBanner.senderAvatar || ''}
                alt={largeGiftBanner.senderName}
                className="w-7 h-7 rounded-full object-cover
                  border-2 border-purple-400/60 shrink-0 inline-block"
                onError={e => e.currentTarget.style.display='none'}
              />
              <span className="text-purple-300 font-bold text-sm">
                {largeGiftBanner.senderName}
              </span>

              <span className="text-purple-400 text-sm">sent</span>

              {/* Gift */}
              {largeGiftBanner.giftIcon ? (
                <img
                  src={largeGiftBanner.giftIcon}
                  alt={largeGiftBanner.giftName}
                  className="w-7 h-7 object-contain shrink-0 inline-block
                    drop-shadow-[0_0_6px_rgba(245,158,11,0.8)]"
                />
              ) : (
                <span className="text-lg">🎁</span>
              )}
              <span className="text-amber-300 font-bold text-sm">
                {largeGiftBanner.giftName}
              </span>

              <span className="text-purple-400 text-sm">to</span>

              {/* Receiver */}
              {largeGiftBanner.isToAll ? (
                <>
                  <span className="text-xl">🌍</span>
                  <span className="text-rose-300 font-bold text-sm">
                    Everyone
                  </span>
                </>
              ) : (
                <>
                  {isLudoTeamBanner ? (
                    <div className="inline-flex items-center -space-x-2 shrink-0">
                      {teamWinnerNames.map((name, idx) => (
                        <img
                          key={`team_banner_winner_${idx}`}
                          src={teamWinnerAvatars[idx] || FALLBACK_AVATAR}
                          alt={name}
                          className="w-6 h-6 rounded-full object-cover border-2 border-rose-300/80 inline-block"
                          onError={e => (e.currentTarget.src = FALLBACK_AVATAR)}
                        />
                      ))}
                    </div>
                  ) : (
                    <img
                      src={largeGiftBanner.receiverAvatar || ''}
                      alt={largeGiftBanner.receiverName}
                      className="w-7 h-7 rounded-full object-cover
                        border-2 border-rose-400/60 shrink-0 inline-block"
                      onError={e => e.currentTarget.style.display='none'}
                    />
                  )}
                  <span className="text-rose-300 font-bold text-sm">
                    {largeGiftBanner.receiverName}
                  </span>
                </>
              )}

              {/* Separator before repeat */}
              <span className="text-purple-500/40 mx-4">✦</span>

              {/* Duplicate for seamless loop */}
              <img
                src={largeGiftBanner.senderAvatar || ''}
                alt={largeGiftBanner.senderName}
                className="w-7 h-7 rounded-full object-cover
                  border-2 border-purple-400/60 shrink-0 inline-block"
                onError={e => e.currentTarget.style.display='none'}
              />
              <span className="text-purple-300 font-bold text-sm">
                {largeGiftBanner.senderName}
              </span>
              <span className="text-purple-400 text-sm">sent</span>
              {largeGiftBanner.giftIcon ? (
                <img
                  src={largeGiftBanner.giftIcon}
                  alt={largeGiftBanner.giftName}
                  className="w-7 h-7 object-contain shrink-0 inline-block
                    drop-shadow-[0_0_6px_rgba(245,158,11,0.8)]"
                />
              ) : (
                <span className="text-lg">🎁</span>
              )}
              <span className="text-amber-300 font-bold text-sm">
                {largeGiftBanner.giftName}
              </span>
              <span className="text-purple-400 text-sm">to</span>
              {largeGiftBanner.isToAll ? (
                <>
                  <span className="text-xl">🌍</span>
                  <span className="text-rose-300 font-bold text-sm">Everyone</span>
                </>
              ) : (
                <>
                  {isLudoTeamBanner ? (
                    <div className="inline-flex items-center -space-x-2 shrink-0">
                      {teamWinnerNames.map((name, idx) => (
                        <img
                          key={`team_banner_repeat_winner_${idx}`}
                          src={teamWinnerAvatars[idx] || FALLBACK_AVATAR}
                          alt={name}
                          className="w-6 h-6 rounded-full object-cover border-2 border-rose-300/80 inline-block"
                          onError={e => (e.currentTarget.src = FALLBACK_AVATAR)}
                        />
                      ))}
                    </div>
                  ) : (
                    <img
                      src={largeGiftBanner.receiverAvatar || ''}
                      alt={largeGiftBanner.receiverName}
                      className="w-7 h-7 rounded-full object-cover
                        border-2 border-rose-400/60 shrink-0 inline-block"
                      onError={e => e.currentTarget.style.display='none'}
                    />
                  )}
                  <span className="text-rose-300 font-bold text-sm">
                    {largeGiftBanner.receiverName}
                  </span>
                </>
              )}
              <span className="text-purple-500/40 mx-4">✦</span>
            </div>
          </div>

          {/* Tap indicator - fixed right */}
          {onLargeGiftBannerClick&&<div className="shrink-0 px-3 border-l border-purple-500/30">
            <span className="text-[10px] text-purple-300/60">
              Tap →
            </span>
          </div>}
        </button></>;
}
