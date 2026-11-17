import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowUpRight,
  Loader2,
  Mic,
  MicOff,
  Minimize2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMiniRoom } from '@/contexts/MiniRoomContext';
import { useVisualViewportKeyboard } from '@/hooks/useVisualViewportKeyboard';

const FALLBACK_AVATAR = '/default-avatar.png';
const MOBILE_BOTTOM_NAV_ROUTES = new Set([
  '/',
  '/home',
  '/crush',
  '/messages',
  '/profile',
  '/rooms',
]);

function isVideoMediaUrl(url) {
  return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(String(url || '').trim());
}

export default function MiniRoomBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, i18n } = useTranslation();
  const {
    miniRoomActive,
    setMiniRoomActive,
    roomData,
    activeRoomId,
    openRoomSession,
    closeAndExitRoom,
    roomControls,
    toggleMicMute,
    toggleSpeakerMute,
  } = useMiniRoom();
  const { isKeyboardOpen, isTextInputFocused, isMobileViewport } = useVisualViewportKeyboard();

  const [collapsed, setCollapsed] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [bubblePos, setBubblePos] = useState(() => ({
    x: 16,
    y: typeof window !== 'undefined' ? Math.max(84, window.innerHeight - 168) : 420,
  }));

  const draggingRef = useRef(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const hasDraggedRef = useRef(false);
  const startPosRef = useRef({ x: 0, y: 0 });

  const targetRoomId = activeRoomId || roomData?.roomId || null;
  const rawAvatar = String(roomData?.avatar_url || roomData?.avatarUrl || '').trim();

  useEffect(() => {
    setAvatarFailed(false);
  }, [rawAvatar, targetRoomId]);

  useEffect(() => {
    if (!miniRoomActive) {
      setCollapsed(false);
      setExiting(false);
    }
  }, [miniRoomActive]);

  const isOnTargetRoomRoute =
    Boolean(targetRoomId) && location.pathname.startsWith(`/rooms/${targetRoomId}`);

  if (!miniRoomActive || !targetRoomId || isOnTargetRoomRoute) {
    return null;
  }

  const dir = typeof i18n.dir === 'function' ? i18n.dir() : 'ltr';
  const isOnMic = Boolean(roomControls?.isOnMic);
  const isMicMuted = roomControls?.isMicMuted !== false;
  const isSpeakerMuted = Boolean(roomControls?.isSpeakerMuted);
  const participantCount = Math.max(0, Number(roomControls?.participantCount || 0));
  const roomTitle = roomData?.name || roomData?.title || t('s2.roomsLobby.liveRoomFallback');

  const isMessagesDetailRoute = /^\/messages\/.+/.test(location.pathname);
  const hasMobileBottomNav =
    isMobileViewport &&
    MOBILE_BOTTOM_NAV_ROUTES.has(location.pathname) &&
    !(isKeyboardOpen && isTextInputFocused);

  const handleReturnToRoom = () => {
    setMiniRoomActive(false);
    void openRoomSession(targetRoomId);
    navigate(`/rooms/${targetRoomId}`);
  };

  const handleExit = async (e) => {
    e?.stopPropagation?.();
    if (exiting) return;
    setExiting(true);
    try {
      await closeAndExitRoom();
      if (location.pathname.startsWith('/rooms/')) {
        navigate('/rooms', { replace: true });
      }
    } finally {
      setExiting(false);
    }
  };

  const handleTouchStart = (e) => {
    const touch = e.touches[0];
    if (!touch) return;
    draggingRef.current = true;
    hasDraggedRef.current = false;
    startPosRef.current = { x: touch.clientX, y: touch.clientY };
    dragOffsetRef.current = {
      x: touch.clientX - bubblePos.x,
      y: touch.clientY - bubblePos.y,
    };
  };

  const handleTouchMove = (e) => {
    if (!draggingRef.current) return;
    const touch = e.touches[0];
    if (!touch) return;

    const moveX = Math.abs(touch.clientX - startPosRef.current.x);
    const moveY = Math.abs(touch.clientY - startPosRef.current.y);
    if (moveX > 5 || moveY > 5) {
      hasDraggedRef.current = true;
    }

    const bubbleSize = 58;
    const maxX = Math.max(8, window.innerWidth - bubbleSize - 8);
    const maxY = Math.max(8, window.innerHeight - bubbleSize - 8);

    const newX = Math.max(8, Math.min(touch.clientX - dragOffsetRef.current.x, maxX));
    const newY = Math.max(8, Math.min(touch.clientY - dragOffsetRef.current.y, maxY));
    setBubblePos({ x: newX, y: newY });
  };

  const handleTouchEnd = () => {
    draggingRef.current = false;
  };

  const handleBubbleClick = () => {
    if (!hasDraggedRef.current) {
      setCollapsed(false);
    }
  };

  const renderAvatar = (sizeClass) => {
    if (rawAvatar && !avatarFailed) {
      if (isVideoMediaUrl(rawAvatar)) {
        return (
          <video
            src={rawAvatar}
            muted
            autoPlay
            loop
            playsInline
            onError={() => setAvatarFailed(true)}
            className={`${sizeClass} rounded-full object-cover`}
          />
        );
      }
      return (
        <img
          src={rawAvatar}
          alt={roomTitle}
          onError={() => setAvatarFailed(true)}
          className={`${sizeClass} rounded-full object-cover`}
        />
      );
    }

    return (
      <img
        src={FALLBACK_AVATAR}
        alt={roomTitle}
        className={`${sizeClass} rounded-full object-cover`}
      />
    );
  };

  if (collapsed) {
    return (
      <div
        role="button"
        tabIndex={0}
        dir={dir}
        aria-label={t('s2.roomsLobby.expandMiniRoomAria')}
        className="w-14 h-14 rounded-full bg-slate-900/95 text-white shadow-2xl border border-emerald-400/40 flex items-center justify-center cursor-pointer transition-transform hover:scale-105 active:scale-95"
        style={{
          position: 'fixed',
          left: `${bubblePos.x}px`,
          top: `${bubblePos.y}px`,
          zIndex: 130,
          touchAction: 'none',
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={handleBubbleClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setCollapsed(false);
          }
        }}
      >
        <div className="relative flex items-center justify-center w-12 h-12 rounded-full overflow-hidden">
          {renderAvatar('w-12 h-12')}
          <span className="absolute bottom-0.5 end-0.5 flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 border-2 border-slate-900" />
          </span>
        </div>
      </div>
    );
  }

  const placeAtTop = isMessagesDetailRoute || (isMobileViewport && isKeyboardOpen);
  const barStyle = placeAtTop
    ? {
        position: 'fixed',
        top: 'calc(env(safe-area-inset-top, 0px) + 64px)',
        insetInlineStart: '12px',
        insetInlineEnd: '12px',
        zIndex: 120,
      }
    : isMobileViewport
      ? {
          position: 'fixed',
          bottom: hasMobileBottomNav
            ? 'calc(env(safe-area-inset-bottom, 0px) + 74px)'
            : 'calc(env(safe-area-inset-bottom, 0px) + 14px)',
          insetInlineStart: '12px',
          insetInlineEnd: '12px',
          zIndex: 120,
        }
      : {
          position: 'fixed',
          bottom: 'calc(env(safe-area-inset-bottom, 0px) + 20px)',
          insetInlineEnd: '20px',
          width: 'min(430px, calc(100vw - 40px))',
          zIndex: 120,
        };

  const statusText = isOnMic
    ? isMicMuted
      ? t('s2.roomsLobby.miniMicMuted', { defaultValue: 'Mic muted' })
      : t('s2.roomsLobby.miniOnMic', { defaultValue: 'On mic' })
    : t('s2.roomsLobby.miniListening', { defaultValue: 'Listening' });

  return (
    <aside
      dir={dir}
      aria-label={roomTitle}
      style={barStyle}
      className="mx-auto max-w-lg bg-slate-900/95 text-white backdrop-blur-md border border-white/15 rounded-2xl shadow-2xl px-3 py-2.5 flex items-center gap-2.5 transition-all duration-200"
    >
      <button
        type="button"
        onClick={handleReturnToRoom}
        className="flex items-center gap-2.5 flex-1 min-w-0 text-start rounded-xl focus:outline-none"
      >
        <div className="relative flex-shrink-0 w-10 h-10 rounded-full ring-2 ring-emerald-400/70 bg-slate-800 overflow-hidden">
          {renderAvatar('w-10 h-10')}
          <span className="absolute bottom-0 end-0 flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 border border-slate-900" />
          </span>
        </div>

        <div className="flex-1 min-w-0">
          <h4 className="font-bold text-white truncate text-xs sm:text-sm leading-tight">
            {roomTitle}
          </h4>
          <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-emerald-300/90 truncate">
            <span className="truncate">{statusText}</span>
            {participantCount > 0 && (
              <>
                <span aria-hidden="true">•</span>
                <span className="text-white/70 tabular-nums shrink-0">
                  {t('s2.roomsLobby.miniParticipantsCount', {
                    count: participantCount,
                    defaultValue: '{{count}} in room',
                  })}
                </span>
              </>
            )}
          </div>
        </div>
      </button>

      <div className="flex items-center gap-1 flex-shrink-0">
        {isOnMic && (
          <Button
            type="button"
            variant="ghost"
            disabled={exiting}
            aria-pressed={!isMicMuted}
            aria-label={
              isMicMuted
                ? t('s2.roomsLobby.miniUnmuteMicAria', { defaultValue: 'Unmute microphone' })
                : t('s2.roomsLobby.miniMuteMicAria', { defaultValue: 'Mute microphone' })
            }
            title={
              isMicMuted
                ? t('s2.roomsLobby.miniUnmuteMicAria', { defaultValue: 'Unmute microphone' })
                : t('s2.roomsLobby.miniMuteMicAria', { defaultValue: 'Mute microphone' })
            }
            className={`h-8 w-8 p-0 rounded-full transition-colors ${
              isMicMuted
                ? 'bg-white/10 text-white/75 hover:bg-white/20 hover:text-white'
                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
            }`}
            onClick={(e) => {
              e.stopPropagation();
              void toggleMicMute?.();
            }}
          >
            {isMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </Button>
        )}

        <Button
          type="button"
          variant="ghost"
          disabled={exiting}
          aria-pressed={isSpeakerMuted}
          aria-label={
            isSpeakerMuted
              ? t('s2.roomsLobby.miniUnmuteSpeakerAria', { defaultValue: 'Unmute room speaker' })
              : t('s2.roomsLobby.miniMuteSpeakerAria', { defaultValue: 'Mute room speaker' })
          }
          title={
            isSpeakerMuted
              ? t('s2.roomsLobby.miniUnmuteSpeakerAria', { defaultValue: 'Unmute room speaker' })
              : t('s2.roomsLobby.miniMuteSpeakerAria', { defaultValue: 'Mute room speaker' })
          }
          className={`h-8 w-8 p-0 rounded-full transition-colors ${
            isSpeakerMuted
              ? 'bg-amber-500/25 text-amber-200 hover:bg-amber-500/35'
              : 'bg-white/10 text-white/85 hover:bg-white/20 hover:text-white'
          }`}
          onClick={(e) => {
            e.stopPropagation();
            void toggleSpeakerMute?.();
          }}
        >
          {isSpeakerMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </Button>

        <Button
          type="button"
          variant="ghost"
          disabled={exiting}
          aria-label={t('s2.roomsLobby.collapseBtn')}
          title={t('s2.roomsLobby.collapseBtn')}
          className="h-8 w-8 p-0 rounded-full bg-white/10 text-white/75 hover:text-white hover:bg-white/20 transition-colors"
          onClick={(e) => {
            e.stopPropagation();
            setCollapsed(true);
          }}
        >
          <Minimize2 className="w-3.5 h-3.5" />
        </Button>

        <Button
          type="button"
          size="sm"
          disabled={exiting}
          aria-label={t('s2.roomsLobby.returnBtn')}
          title={t('s2.roomsLobby.returnBtn')}
          className="h-8 px-2.5 sm:px-3 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1 transition-all active:scale-95"
          onClick={(e) => {
            e.stopPropagation();
            handleReturnToRoom();
          }}
        >
          <span className="hidden sm:inline">{t('s2.roomsLobby.returnBtn')}</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          disabled={exiting}
          aria-label={t('s2.roomsLobby.exitBtn')}
          title={t('s2.roomsLobby.exitBtn')}
          className="h-8 w-8 p-0 rounded-full bg-rose-500/20 text-rose-200 hover:text-white hover:bg-rose-500 transition-colors"
          onClick={handleExit}
        >
          {exiting ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />}
        </Button>
      </div>
    </aside>
  );
}
