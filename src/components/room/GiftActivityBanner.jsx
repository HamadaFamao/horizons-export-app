import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isGameWinBanner, resolveGameBannerParts } from '@/lib/gameEventBanner';

const FALLBACK_AVATAR = '/default-avatar.svg';
const BANNER_DISPLAY_MS = 9500;

function getBannerKey(banner) {
  if (!banner) return '';
  return (
    banner.event_id ||
    banner.eventId ||
    banner.id ||
    [
      banner.roomId ?? banner.room_id ?? '',
      banner.broadcastId ?? banner.broadcast_id ?? '',
      banner.gameType || banner.game_type || '',
      banner.senderName || '',
      banner.winRewardText || '',
      banner.giftName || '',
      banner.receiverName || '',
      banner.ts || '',
    ].join(':')
  );
}

function isTickerAllowed(banner) {
  if (!banner) return false;
  if (banner.showInGlobalTicker === false || banner.show_in_global_ticker === false) {
    return false;
  }
  const rawCoins = banner.coins_spent ?? banner.total_coins ?? banner.coins;
  if (!isGameWinBanner(banner) && rawCoins != null && Number.isFinite(Number(rawCoins)) && Number(rawCoins) < 5000) {
    return false;
  }
  return true;
}

export default function GiftActivityBanner({ largeGiftBanner, onLargeGiftBannerClick }) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';

  const [queuedBanners, setQueuedBanners] = useState([]);
  const lastEnqueuedKeyRef = useRef('');

  useEffect(() => {
    if (!largeGiftBanner || !isTickerAllowed(largeGiftBanner)) {
      if (largeGiftBanner === null && queuedBanners.length === 0) {
        lastEnqueuedKeyRef.current = '';
      }
      return;
    }

    const key = getBannerKey(largeGiftBanner);
    if (!key || key === lastEnqueuedKeyRef.current) return;
    lastEnqueuedKeyRef.current = key;

    setQueuedBanners((prev) => {
      if (prev.some((item) => item._queueKey === key)) return prev;
      return [...prev, { ...largeGiftBanner, _queueKey: key }].slice(-12);
    });
  }, [largeGiftBanner, queuedBanners.length]);

  const activeBanner =
    queuedBanners[0] || (largeGiftBanner && isTickerAllowed(largeGiftBanner) ? largeGiftBanner : null);
  const activeKey = activeBanner?._queueKey || getBannerKey(activeBanner);

  useEffect(() => {
    if (queuedBanners.length === 0) return undefined;
    const timer = setTimeout(() => {
      setQueuedBanners((prev) => prev.slice(1));
    }, BANNER_DISPLAY_MS);
    return () => clearTimeout(timer);
  }, [queuedBanners.length, activeKey]);

  if (!activeBanner) return null;

  const isGameWin = isGameWinBanner(activeBanner);
  const gameParts = isGameWin ? resolveGameBannerParts(t, activeBanner, i18n.language) : null;

  const isLudoTeamBanner =
    Array.isArray(activeBanner?.teamWinnerNames) && activeBanner.teamWinnerNames.length > 0;
  const teamWinnerNames = isLudoTeamBanner ? activeBanner.teamWinnerNames.slice(0, 2) : [];
  const teamWinnerAvatars =
    isLudoTeamBanner && Array.isArray(activeBanner?.teamWinnerAvatars)
      ? activeBanner.teamWinnerAvatars
      : [];

  const resolvedRoomId =
    activeBanner.roomId &&
    String(activeBanner.roomId) !== 'null' &&
    String(activeBanner.roomId) !== 'undefined'
      ? activeBanner.roomId
      : null;
  const resolvedBroadcastId =
    activeBanner.broadcastId || activeBanner.broadcast_id || null;
  const isClickable = Boolean(
    onLargeGiftBannerClick && (resolvedRoomId || resolvedBroadcastId)
  );

  const renderBannerContent = (repeatSuffix) => {
    if (isGameWin && gameParts) {
      return (
        <>
          {gameParts.isTeamAvatars && gameParts.teamWinnerAvatars.length > 0 ? (
            <div className="inline-flex items-center -space-x-2 shrink-0">
              {gameParts.teamWinnerAvatars.map((avatar, idx) => (
                <img
                  key={`team_banner_${repeatSuffix}_winner_${idx}`}
                  src={avatar || FALLBACK_AVATAR}
                  alt={gameParts.teamWinnerNames[idx] || ''}
                  className="w-6 h-6 rounded-full object-cover border-2 border-purple-400/70 inline-block"
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_AVATAR;
                  }}
                />
              ))}
            </div>
          ) : (
            <img
              src={activeBanner.senderAvatar || activeBanner.sender_avatar || FALLBACK_AVATAR}
              alt={gameParts.subjectName || ''}
              className="w-7 h-7 rounded-full object-cover border-2 border-purple-400/60 shrink-0 inline-block"
              onError={(e) => {
                e.currentTarget.src = FALLBACK_AVATAR;
              }}
            />
          )}
          <span className="text-purple-300 font-bold text-sm">{gameParts.subjectName}</span>
          <span className="text-purple-400 text-sm">
            {t('s2.roomCore.wonVerb', { defaultValue: 'won' })}
          </span>

          {gameParts.giftIconUrl ? (
            <img
              src={gameParts.giftIconUrl}
              alt={activeBanner.giftName || gameParts.rewardText || ''}
              className="w-7 h-7 object-contain shrink-0 inline-block drop-shadow-[0_0_6px_rgba(245,158,11,0.8)]"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          ) : null}
          <span className="text-amber-300 font-bold text-sm">{gameParts.rewardText}</span>
          <span className="text-purple-400 text-sm">
            {t('s2.roomCore.inGamePreposition', { defaultValue: 'in' })}
          </span>
          <span className="text-rose-300 font-bold text-sm">{gameParts.gameLabel}</span>
        </>
      );
    }

    return (
      <>
        <img
          src={activeBanner.senderAvatar || FALLBACK_AVATAR}
          alt={activeBanner.senderName || ''}
          className="w-7 h-7 rounded-full object-cover border-2 border-purple-400/60 shrink-0 inline-block"
          onError={(e) => {
            e.currentTarget.src = FALLBACK_AVATAR;
          }}
        />
        <span className="text-purple-300 font-bold text-sm">{activeBanner.senderName}</span>
        <span className="text-purple-400 text-sm">{t('s2.roomCore.sentVerb')}</span>

        {activeBanner.giftIcon ? (
          <img
            src={activeBanner.giftIcon}
            alt={activeBanner.giftName || ''}
            className="w-7 h-7 object-contain shrink-0 inline-block drop-shadow-[0_0_6px_rgba(245,158,11,0.8)]"
          />
        ) : (
          <span className="text-lg">🎁</span>
        )}
        <span className="text-amber-300 font-bold text-sm">{activeBanner.giftName}</span>
        <span className="text-purple-400 text-sm">{t('s2.roomCore.toPreposition')}</span>

        {activeBanner.isToAll ? (
          <>
            <span className="text-xl">🌍</span>
            <span className="text-rose-300 font-bold text-sm">{t('s2.roomCore.everyone')}</span>
          </>
        ) : (
          <>
            {isLudoTeamBanner ? (
              <div className="inline-flex items-center -space-x-2 shrink-0">
                {teamWinnerNames.map((name, idx) => (
                  <img
                    key={`team_banner_${repeatSuffix}_winner_${idx}`}
                    src={teamWinnerAvatars[idx] || FALLBACK_AVATAR}
                    alt={name}
                    className="w-6 h-6 rounded-full object-cover border-2 border-rose-300/80 inline-block"
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_AVATAR;
                    }}
                  />
                ))}
              </div>
            ) : (
              <img
                src={activeBanner.receiverAvatar || FALLBACK_AVATAR}
                alt={activeBanner.receiverName || ''}
                className="w-7 h-7 rounded-full object-cover border-2 border-rose-400/60 shrink-0 inline-block"
                onError={(e) => {
                  e.currentTarget.src = FALLBACK_AVATAR;
                }}
              />
            )}
            <span className="text-rose-300 font-bold text-sm">{activeBanner.receiverName}</span>
          </>
        )}
      </>
    );
  };

  return (
    <>
      <style>
        {'@keyframes bannerScroll {0% {transform:translateX(100vw)} 100% {transform:translateX(-100%)}} @keyframes bannerScrollRtl {0% {transform:translateX(-100vw)} 100% {transform:translateX(100%)}}'}
      </style>
      <button
        type="button"
        dir={i18n.dir()}
        data-banner-kind={isGameWin ? 'game_win' : 'gift'}
        data-game-type={isGameWin && gameParts?.gameType ? gameParts.gameType : undefined}
        disabled={!isClickable}
        onClick={() => {
          if (isClickable) onLargeGiftBannerClick?.(activeBanner);
        }}
        className={`w-full flex items-center border-b overflow-hidden animate-in slide-in-from-top duration-500 ${
          isClickable ? 'cursor-pointer' : 'cursor-default'
        } ${
          activeBanner.isGlobal
            ? 'bg-gradient-to-r from-amber-900/90 via-yellow-800/90 to-amber-900/90 border-amber-500/40'
            : 'bg-gradient-to-r from-purple-900/80 via-rose-900/80 to-purple-900/80 border-purple-500/30'
        }`}
        style={{ height: '44px' }}
      >
        <div className="flex items-center overflow-hidden flex-1">
          <div
            className="flex items-center gap-3 px-4"
            style={{
              animation: `${isRtl ? 'bannerScrollRtl' : 'bannerScroll'} 14s linear infinite`,
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '12px',
              willChange: 'transform',
              transform: isRtl ? 'translateX(-100vw)' : 'translateX(100vw)',
            }}
          >
            {renderBannerContent('first')}
            <span className="text-purple-500/40 mx-4">✦</span>
            {renderBannerContent('repeat')}
            <span className="text-purple-500/40 mx-4">✦</span>
          </div>
        </div>

        {isClickable && (
          <div className="shrink-0 px-3 border-s border-purple-500/30">
            <span className="text-[10px] text-purple-300/60">
              {t('s2.roomCore.tapBanner')}
            </span>
          </div>
        )}
      </button>
    </>
  );
}
