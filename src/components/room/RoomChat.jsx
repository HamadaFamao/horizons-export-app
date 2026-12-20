import useCosmeticAppearance from '@/features/inventory/useCosmeticAppearance';
import { CosmeticAvatar, CosmeticBadge, bubbleStyle } from '@/features/inventory/CosmeticAppearance';
import GlobalMessageComposer from './GlobalMessageComposer';
import useRoomEmojiInteraction from '@/hooks/useRoomEmojiInteraction';
import VipBadge from '@/components/VipBadge';
import React from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { Loader2, Send, Mic, MicOff, Gift, Trash2 } from "lucide-react";
import { FAMO_HEART_REACTION_SRC, ROOM_EMOJIS } from "@/lib/roomEmojis";
import { FamoFloatingEmojiContent, pickRandomFamoTapItem } from "@/components/room/FamoFloatingReactionsLane";
import SlotGameIcon from "@/components/games/SlotGameIcon";
import { resolveSlotGiftName } from "@/lib/slotPolicy";
import CrackGameIcon from "@/components/games/CrackGameIcon";
import { resolveCrackGiftName } from "@/lib/crackPolicy";
import { CoinDropStickyBar, CoinDropHistoryCard } from "@/components/gifts/CoinDropChatUI";

let lottieLoaderPromise = null;
let cachedLottie = null;
let dotLottieLoaderPromise = null;
let cachedDotLottie = null;

function loadLottie() {
  if (cachedLottie) return Promise.resolve(cachedLottie);
  if (!lottieLoaderPromise) {
    lottieLoaderPromise = import("lottie-react")
      .then((mod) => {
        cachedLottie = mod?.default || mod;
        return cachedLottie;
      })
      .catch((err) => {
        lottieLoaderPromise = null;
        throw err;
      });
  }
  return lottieLoaderPromise;
}

function loadDotLottie() {
  if (cachedDotLottie) return Promise.resolve(cachedDotLottie);
  if (!dotLottieLoaderPromise) {
    dotLottieLoaderPromise = import("@lottiefiles/dotlottie-react")
      .then((mod) => {
        cachedDotLottie = mod?.DotLottieReact || mod?.default?.DotLottieReact || mod?.default;
        return cachedDotLottie;
      })
      .catch((err) => {
        dotLottieLoaderPromise = null;
        throw err;
      });
  }
  return dotLottieLoaderPromise;
}

const jsonLottieCache = new Map();
const jsonLottiePromises = new Map();

function loadJsonLottieData(src) {
  if (!src) return Promise.resolve(null);
  if (jsonLottieCache.has(src)) {
    return Promise.resolve(JSON.parse(JSON.stringify(jsonLottieCache.get(src))));
  }
  if (!jsonLottiePromises.has(src)) {
    const p = fetch(src)
      .then((res) => {
        if (!res.ok) throw new Error("lottie_load_failed");
        return res.json();
      })
      .then((json) => {
        jsonLottieCache.set(src, json);
        jsonLottiePromises.delete(src);
        return JSON.parse(JSON.stringify(json));
      })
      .catch((err) => {
        jsonLottiePromises.delete(src);
        throw err;
      });
    jsonLottiePromises.set(src, p);
  }
  return jsonLottiePromises.get(src).then((json) => JSON.parse(JSON.stringify(json)));
}

export function RoomEmojiAsset({
  src,
  alt = "emoji",
  className = "",
  style,
  loop = true,
  autoplay = true,
}) {
  const [animationData, setAnimationData] = React.useState(null);
  const [LottieComponent, setLottieComponent] = React.useState(() => cachedLottie);
  const [DotLottieComponent, setDotLottieComponent] = React.useState(() => cachedDotLottie);
  const srcStr = String(src || "").toLowerCase();
  const isJsonLottie = srcStr.endsWith(".json");
  const isDotLottie = srcStr.endsWith(".lottie");

  React.useEffect(() => {
    let cancelled = false;

    if (!isDotLottie || !src) {
      return undefined;
    }

    if (cachedDotLottie) {
      setDotLottieComponent(() => cachedDotLottie);
      return undefined;
    }

    loadDotLottie()
      .then((Comp) => {
        if (!cancelled) setDotLottieComponent(() => Comp);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [src, isDotLottie]);

  React.useEffect(() => {
    let cancelled = false;

    if (!isJsonLottie || !src) {
      setAnimationData(null);
      return undefined;
    }

    Promise.all([loadLottie(), loadJsonLottieData(src)])
      .then(([Comp, json]) => {
        if (!cancelled) {
          setLottieComponent(() => Comp);
          setAnimationData(json);
        }
      })
      .catch(() => {
        if (!cancelled) setAnimationData(null);
      });

    return () => {
      cancelled = true;
    };
  }, [src, isJsonLottie]);

  if (isDotLottie) {
    if (!DotLottieComponent) {
      return <div className={className} style={style} aria-label={alt} />;
    }

    return (
      <DotLottieComponent
        src={src}
        autoplay={autoplay}
        loop={loop}
        className={className}
        style={{
          ...style,
          pointerEvents: "none",
        }}
      />
    );
  }

  if (isJsonLottie) {
    if (!animationData || !LottieComponent) {
      return <div className={className} style={style} aria-label={alt} />;
    }

    return (
      <LottieComponent
        animationData={animationData}
        loop={loop && src !== FAMO_HEART_REACTION_SRC}
        autoplay={autoplay}
        className={className}
        style={style}
        rendererSettings={{
          preserveAspectRatio: "xMidYMid meet",
        }}
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={className}
      style={style}
      draggable={false}
    />
  );
}

const FALLBACK_AVATAR =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
    <rect width="128" height="128" rx="64" fill="#f1f5f9"/>
    <circle cx="64" cy="52" r="22" fill="#cbd5e1"/>
    <path d="M24 112c8-22 28-34 40-34s32 12 40 34" fill="#cbd5e1"/>
  </svg>`);

const getVipNameStyle = (vipNumber) => {
  switch (Number(vipNumber)) {
    case 1:
      return "bg-gradient-to-r from-orange-400 to-amber-400 bg-clip-text text-transparent font-bold";
    case 2:
      return "bg-gradient-to-r from-slate-300 to-slate-100 bg-clip-text text-transparent font-bold";
    case 3:
      return "bg-gradient-to-r from-yellow-400 to-amber-300 bg-clip-text text-transparent font-black";
    case 4:
      return "bg-gradient-to-r from-cyan-300 to-blue-300 bg-clip-text text-transparent font-black";
    case 5:
      return "bg-gradient-to-r from-purple-400 via-pink-300 to-purple-400 bg-clip-text text-transparent font-black";
    default:
      return "text-white/90 font-bold";
  }
};

function renderMessageWithMentions(content) {
  const str = String(content || "");
  if (!str.includes("@")) return str;
  const parts = str.split(/(@[^\s@]{1,40})/g);
  return parts.map((part, idx) =>
    part.startsWith("@") && part.length > 1 ? (
      <span key={idx} className="font-bold text-sky-300">
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export default function RoomChat({
  room,
  chatScrollRef,
  chatBottomRef,
  visibleMessages,
  onUserScrolledUpChange,
  participantsMap,
  moderatorsMap,
  openUserCard,
  renderRoleBadge,
  lastSentGift,
  showRepeatButton,
  handleRepeatLastGift,
  floatingRepeat = null,
  onRepeatFloatingGift,
  onDismissFloatingRepeat,
  giftPanelOpen = false,
  getGiftDisplayName,
  isJoinedToRoom,
  repeatSending,
  myMutedActive,
  effectiveSeats,
  user,
  toggleMicMute,
  isMicMuted,
  micChangePending = false,
  voiceConnecting = false,
  requestMic,
  myPendingRequest,
  onCancelMicRequest,
  onDeleteMessage,
  text,
  setText,
  sendText,
  openGiftPanelForAll,
  sending,
  canModerate,
  canDirectTakeMic = canModerate,
  showEmojiPanel,
  setShowEmojiPanel,
  sendRoomEmoji,
  chatEmojiEffects,
  activeFilter,
  showFilterPanel,
  setShowFilterPanel,
  changeVoiceFilter,
  isOnSeat,
  isGlobalMsgMode,
  setIsGlobalMsgMode,
  globalMsgText,
  setGlobalMsgText,
  sendingGlobalMsg,
  sendGlobalMessage,
  showTemplates,
  setShowTemplates,
  globalMsgCooldown,
  globalMsgCooldownSeconds = 0,
  pauseWelcomeAnim = false,
  pauseBackdropBlur = false,
  externalAppearanceMap = null,
  activeCoinDrops = [],
  settledCoinDrops = [],
  coinDropNowMs = 0,
  onClaimCoinDrop,
  onOpenCoinDropDetails,
  claimingCoinDropId = null,
}) {
  const pauseGpuEffects = Boolean(pauseBackdropBlur || pauseWelcomeAnim);
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();
  const locale = i18n.resolvedLanguage || i18n.language || undefined;
  const cosmeticTargetKey = React.useMemo(() => {
    if (externalAppearanceMap) return '';
    const ids = new Set();
    (visibleMessages || []).forEach((m) => {
      const id = m?.sender_user_id || m?.user_id || m?.sender_id;
      if (id) ids.add(String(id));
    });
    return Array.from(ids).sort().join('|');
  }, [visibleMessages, externalAppearanceMap]);
  const cosmeticTargets = React.useMemo(
    () => (cosmeticTargetKey ? cosmeticTargetKey.split('|') : []),
    [cosmeticTargetKey]
  );
  const internalAppearanceMap = useCosmeticAppearance({
    surface: 'room',
    contextId: room?.id,
    targets: cosmeticTargets,
    enabled: Boolean(isJoinedToRoom && !externalAppearanceMap),
  });
  const appearanceMap = externalAppearanceMap || internalAppearanceMap;

  const [footerHeight, setFooterHeight] = React.useState(0);
  const [keyboardOffset, setKeyboardOffset] = React.useState(0);
  const [userScrolledUp, setUserScrolledUp] = React.useState(false);
  const footerRef = React.useRef(null);
  const focusScrollTimerRef = React.useRef(null);

  React.useEffect(
    () => () => {
      if (focusScrollTimerRef.current) {
        clearTimeout(focusScrollTimerRef.current);
      }
    },
    []
  );

  const [recentEmojiIds, setRecentEmojiIds] = React.useState(() => {
    try {
      const saved = localStorage.getItem('recent_room_emojis');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [emojiTab, setEmojiTab] = React.useState('all');
  const [visibleCount, setVisibleCount] = React.useState(18);
  const [tapReactions, setTapReactions] = React.useState([]);
  const tapSeqRef = React.useRef(0);
  const tapPointerStartRef = React.useRef(null);

  React.useEffect(() => {
    if (!tapReactions.length) return undefined;
    const timer = setTimeout(() => {
      setTapReactions((prev) => prev.slice(Math.max(0, prev.length - 10)));
      if (tapReactions.length <= 10) {
        setTapReactions([]);
      }
    }, 2400);
    return () => clearTimeout(timer);
  }, [tapReactions]);

  const spawnRoomTapReaction = React.useCallback(() => {
    tapSeqRef.current += 1;
    const item = pickRandomFamoTapItem();
    const id = `rt-${Date.now()}-${tapSeqRef.current}`;
    const offsetPx = Math.round(4 + Math.random() * 20);
    const driftPx = Math.round(Math.random() * 18 - 9);
    setTapReactions((prev) => [...prev.slice(-13), { id, item, offsetPx, driftPx }]);
  }, []);

  const handleChatPointerDown = React.useCallback((e) => {
    const interactive = e.target?.closest?.('button, a, input, textarea, select, [role="button"], [data-no-tap-react]');
    if (interactive) {
      tapPointerStartRef.current = null;
      return;
    }
    tapPointerStartRef.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleChatPointerUp = React.useCallback(
    (e) => {
      const start = tapPointerStartRef.current;
      tapPointerStartRef.current = null;
      if (!start || showEmojiPanel) return;
      const interactive = e.target?.closest?.('button, a, input, textarea, select, [role="button"], [data-no-tap-react]');
      if (interactive) return;
      const dx = Math.abs(e.clientX - start.x);
      const dy = Math.abs(e.clientY - start.y);
      if (dx > 10 || dy > 10) return;
      if (typeof window !== 'undefined' && window.getSelection?.()?.toString()?.length) return;
      spawnRoomTapReaction();
    },
    [showEmojiPanel, spawnRoomTapReaction]
  );
  const loadMoreRef = React.useRef(null);

  const handleScroll = () => {
    if (!chatScrollRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = chatScrollRef.current;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    setUserScrolledUp(distanceFromBottom > 100);
  };

  React.useEffect(() => {
    onUserScrolledUpChange?.(userScrolledUp);
  }, [userScrolledUp, onUserScrolledUpChange]);

  // Support both Chromium VirtualKeyboard API and iOS Safari / WKWebView visualViewport fallback
  React.useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const vk = window.navigator?.virtualKeyboard;
    try {
      if (vk) {
        vk.overlaysContent = true;
      }
    } catch {
      // no-op on unsupported browsers
    }

    const vv = window.visualViewport;
    if (!vk && !vv) return undefined;

    const updateKeyboard = () => {
      const vkRectHeight = Number(vk?.boundingRect?.height || 0);
      const vkHeight =
        Number.isFinite(vkRectHeight) && vkRectHeight > 0 ? Math.round(vkRectHeight) : 0;
      const layoutHeight = Number(
        window.innerHeight || document.documentElement?.clientHeight || 0
      );
      const vvDiff = vv
        ? Math.max(0, Math.round(layoutHeight - vv.height - vv.offsetTop))
        : 0;
      const next = Math.max(vkHeight, vvDiff > 80 ? vvDiff : 0);
      setKeyboardOffset((prev) => (prev === next ? prev : next));
    };

    updateKeyboard();
    vk?.addEventListener?.("geometrychange", updateKeyboard);
    vv?.addEventListener?.("resize", updateKeyboard);
    vv?.addEventListener?.("scroll", updateKeyboard);
    window.addEventListener("resize", updateKeyboard);

    return () => {
      vk?.removeEventListener?.("geometrychange", updateKeyboard);
      vv?.removeEventListener?.("resize", updateKeyboard);
      vv?.removeEventListener?.("scroll", updateKeyboard);
      window.removeEventListener("resize", updateKeyboard);
    };
  }, []);

  React.useEffect(() => {
    const footerEl = footerRef.current;
    if (!footerEl || typeof window === "undefined") return undefined;

    const updateFooterHeight = () => {
      const next = Math.ceil(footerEl.getBoundingClientRect().height || 0);
      setFooterHeight((prev) => (prev === next ? prev : next));
    };

    updateFooterHeight();

    let resizeObserver;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(updateFooterHeight);
      resizeObserver.observe(footerEl);
    }

    window.addEventListener("resize", updateFooterHeight);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", updateFooterHeight);
    };
  }, []);

  React.useEffect(() => {
    if (!showEmojiPanel) return undefined;

    const close = () => {
      setShowEmojiPanel(false);
    };

    const timer = setTimeout(() => {
      document.addEventListener("click", close);
    }, 100);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", close);
    };
  }, [showEmojiPanel, setShowEmojiPanel]);

  const updateRecentEmojis = React.useCallback((emojiId) => {
    setRecentEmojiIds((prev) => {
      const next = [emojiId, ...prev.filter((id) => id !== emojiId)].slice(0, 16);
      try {
        localStorage.setItem('recent_room_emojis', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const sendEmojiWithRecent = React.useCallback(
    (emoji) => {
      if (myMutedActive) return;
      updateRecentEmojis(emoji.id);
      return sendRoomEmoji(emoji);
    },
    [myMutedActive, sendRoomEmoji, updateRecentEmojis]
  );

  const {
    lastEmoji: lastUsedEmoji,
    visible: showRepeatBtn,
    sendEmoji: handleEmojiSend,
    isAutoRepeating,
    startRepeat,
    stopRepeat,
    handleRepeatClick,
  } = useRoomEmojiInteraction(sendEmojiWithRecent, 5000);

  // Only preload raster image emojis; .lottie/.json are fetched by DotLottieReact/Lottie
  React.useEffect(() => {
    if (!showEmojiPanel) return;
    recentEmojiIds.slice(0, 8).forEach((id) => {
      const emoji = ROOM_EMOJIS.find((e) => e.id === id);
      if (emoji?.src && /\.(png|jpe?g|webp|gif|svg)(\?|#|$)/i.test(emoji.src)) {
        const img = new Image();
        img.src = emoji.src;
      }
    });
  }, [showEmojiPanel, recentEmojiIds]);

  React.useEffect(() => {
    if (!showEmojiPanel) setVisibleCount(18);
  }, [showEmojiPanel]);

  React.useEffect(() => {
    if (!loadMoreRef.current) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + 18, ROOM_EMOJIS.length));
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(loadMoreRef.current);
    return () => observer.disconnect();
  }, [visibleCount, showEmojiPanel]);

  const allEmojiGrid = React.useMemo(
    () =>
      ROOM_EMOJIS.slice(0, visibleCount).map((emoji) => (
        <button
          key={emoji.id}
          type="button"
          disabled={myMutedActive}
          onClick={() => handleEmojiSend(emoji)}
          className="flex items-center justify-center p-1 hover:bg-white/10 rounded-xl transition active:scale-90 disabled:opacity-40"
        >
          <RoomEmojiAsset
            src={emoji.src}
            alt={emoji.label}
            className="w-10 h-10 object-contain select-none"
            style={{
              transform: emoji.flip ? "scaleX(-1)" : undefined,
            }}
          />
        </button>
      )),
    [visibleCount, handleEmojiSend, myMutedActive]
  );

  const isChatBlockedForUser = Boolean(room?.chat_disabled && !canModerate);
  const canTypeText = Boolean(isJoinedToRoom && !myMutedActive && !isChatBlockedForUser);
  const bottomInsetExpr =
    keyboardOffset > 0 ? `${keyboardOffset}px` : "env(keyboard-inset-height, 0px)";
  const rawWelcomeMessage = String(room?.welcome_message || "").trim();
  const displayWelcomeMessage =
    !rawWelcomeMessage ||
    /^\s*welcome to the room!?\s*(?:🎤)?\s*(?:respect everyone and enjoy the conversation\.?)?\s*$/i.test(
      rawWelcomeMessage
    )
      ? t("s2.roomChat.defaultWelcomeMessage")
      : rawWelcomeMessage;

  const seatedCheck = (effectiveSeats || []).some(
    (s) => s.user_id && String(s.user_id) === String(user?.id)
  );

  const isDirectTakeMic = Boolean(canDirectTakeMic || room?.mic_mode === "open");

  const handleMicOrRequestClick = () => {
    if (!user?.id) return;
    if (!isDirectTakeMic && myPendingRequest && typeof onCancelMicRequest === "function") {
      onCancelMicRequest(myPendingRequest);
      return;
    }
    requestMic?.();
  };

  return (
    <div dir={dir} className={`flex flex-col flex-1 min-h-0 w-full min-w-0 lg:h-full relative lg:w-2/3 ${pauseGpuEffects ? 'bg-black/40' : 'bg-black/30 backdrop-blur-sm'}`}>
      <div
        className="pointer-events-none absolute inset-y-4 start-2 w-[72px] z-20 overflow-hidden"
        aria-hidden="true"
      >
        <style>{`
          @keyframes room-tap-famo-float {
            0% { opacity: 0; transform: translate3d(0, 10px, 0) scale(0.65) rotate(-6deg); }
            15% { opacity: 1; transform: translate3d(calc(var(--hx, 0px) * 0.25), -38px, 0) scale(1.12) rotate(5deg); }
            60% { opacity: 0.94; transform: translate3d(calc(var(--hx, 0px) * 0.7), -150px, 0) scale(1) rotate(-4deg); }
            100% { opacity: 0; transform: translate3d(var(--hx, 0px), -240px, 0) scale(0.78) rotate(6deg); }
          }
        `}</style>
        {tapReactions.map((r) => (
          <span
            key={r.id}
            data-testid="room-tap-floating-emoji"
            className="room-tap-floating-emoji absolute bottom-4 w-11 h-11 flex items-center justify-center drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)]"
            style={{
              insetInlineStart: `${r.offsetPx}px`,
              '--hx': `${r.driftPx}px`,
              animation: 'room-tap-famo-float 2.25s cubic-bezier(0.22, 1, 0.36, 1) forwards',
            }}
          >
            <FamoFloatingEmojiContent item={r.item} size={44} EmojiAsset={RoomEmojiAsset} />
          </span>
        ))}
      </div>

      <CoinDropStickyBar
        drops={activeCoinDrops}
        userId={user?.id}
        nowMs={coinDropNowMs || Date.now()}
        claimingDropId={claimingCoinDropId}
        onClaim={onClaimCoinDrop}
        onOpenDetails={onOpenCoinDropDetails}
      />

      <div
        ref={chatScrollRef}
        onScroll={handleScroll}
        onPointerDown={handleChatPointerDown}
        onPointerUp={handleChatPointerUp}
        className="relative flex-1 overflow-y-auto min-h-0"
        style={{
          paddingBottom:
            keyboardOffset > 0
              ? `${footerHeight + 8 + keyboardOffset}px`
              : `calc(${footerHeight + 8}px + env(safe-area-inset-bottom, 0px) + ${bottomInsetExpr})`,
        }}
      >
        <RoomEmojiEffects effects={chatEmojiEffects} />

        <div className="p-3 mb-3 text-center">
          <div
            className="text-sm font-bold tracking-wide text-white"
            style={
              pauseWelcomeAnim
                ? undefined
                : { animation: 'dazzle-main 2.5s ease-in-out infinite' }
            }
          >
            {t("s2.roomChat.welcomeToRoom")}
          </div>
          <div
            className="text-xs mt-2 font-bold tracking-wider text-sky-200"
            style={
              pauseWelcomeAnim
                ? undefined
                : {
                    background: 'linear-gradient(90deg, #38bdf8, #c084fc, #f472b6, #c084fc, #38bdf8)',
                    backgroundSize: '200% auto',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    animation: 'shimmer 3s linear infinite, float-sub 3s ease-in-out infinite',
                    filter: 'drop-shadow(0px 2px 3px rgba(0,0,0,0.4))',
                  }
            }
          >
            {displayWelcomeMessage}
          </div>
          <style>{`
            @keyframes dazzle-main {
              0%, 100% {
                color: #ffffff;
                text-shadow: 0 0 4px rgba(255, 255, 255, 0.8), 0 0 10px #38bdf8, 0 0 15px #38bdf8;
                transform: scale(1);
              }
              50% {
                color: #fdf4ff;
                text-shadow: 0 0 8px #ffffff, 0 0 15px #c084fc, 0 0 25px #c084fc, 0 0 35px #f472b6;
                transform: scale(1.04);
              }
            }
            @keyframes shimmer {
              0% { background-position: 0% center; }
              100% { background-position: 200% center; }
            }
            @keyframes float-sub {
              0%, 100% { transform: translateY(0px); }
              50% { transform: translateY(-3px); }
            }
            @keyframes chatEmojiRise {
              0% { transform: translateY(0) scale(0.5); opacity: 0; }
              15% { transform: translateY(-15px) scale(1.1); opacity: 1; }
              70% { transform: translateY(-30px) scale(1); opacity: 1; }
              100% { transform: translateY(-50px) scale(0.9); opacity: 0; }
            }
          `}</style>
        </div>

        {visibleMessages.length === 0 ? (
          <div className="text-sm text-slate-300/70 text-center mt-4">
            {t("s2.roomChat.noMessagesYet")}
          </div>
        ) : (
          <div className="space-y-2">
            {visibleMessages.map((m) => {
              if (m.type === "spin_result") {
                if (m.game_type === 'ludo_team' && m.winner_team) {
                  const teamNames = Array.isArray(m.winning_team_names)
                    ? m.winning_team_names.filter(Boolean)
                    : [];
                  const teamAvatars = Array.isArray(m.winning_team_avatars)
                    ? m.winning_team_avatars
                    : [];
                  const namesText =
                    teamNames.length > 1
                      ? t("s2.roomChat.namesPair", {
                          first: teamNames.slice(0, -1).join(', '),
                          last: teamNames.slice(-1)[0],
                        })
                      : teamNames[0] || t("s2.roomChat.theWinningTeam");
                  const perPlayerPrize = Number(m.per_player_prize || m.winner_coins || 0);
                  const announcementText =
                    m.announcement_text ||
                    t("s2.roomChat.ludoTeamWonAnnouncement", {
                      team: m.winner_team,
                      names: namesText,
                      coins: perPlayerPrize.toLocaleString(locale),
                    });

                  return (
                    <div
                      key={m.id}
                      className="flex items-center gap-2 px-3 py-2 bg-amber-500/15 border border-amber-500/20 rounded-xl mx-2 my-1"
                    >
                      <span className="text-xl shrink-0">🎯</span>
                      <div className="flex-1 min-w-0 text-xs">
                        {teamNames.length > 0 && (
                          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                            {teamNames.slice(0, 2).map((name, idx) => (
                              <div
                                key={`${m.id}_winner_${idx}`}
                                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-2 py-0.5"
                              >
                                <img
                                  src={teamAvatars[idx] || FALLBACK_AVATAR}
                                  alt={name}
                                  onError={(e) => {
                                    e.currentTarget.src = FALLBACK_AVATAR;
                                  }}
                                  className="w-6 h-6 rounded-full object-cover border border-amber-300/60 shrink-0"
                                />
                                <span className="text-[11px] font-bold text-amber-100 truncate max-w-[90px]">
                                  {name}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                        <span className="text-amber-300 font-black break-words">{announcementText}</span>
                      </div>
                      <div className="text-white/30 text-[10px] shrink-0">
                        {t("s2.roomChat.playersCount", { count: m.total_players })}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={m.id}
                    data-testid={
                      m.game_type === 'slot'
                        ? 'room-chat-slot-result'
                        : m.game_type === 'crack'
                          ? 'room-chat-crack-result'
                          : undefined
                    }
                    className="flex items-center gap-2 px-3 py-2 bg-amber-500/15 border border-amber-500/20 rounded-xl mx-2 my-1"
                  >
                    {m.game_type === 'slot' ? (
                      <SlotGameIcon className="w-6 h-6 shrink-0" />
                    ) : m.game_type === 'crack' ? (
                      <CrackGameIcon className="w-6 h-6 shrink-0" />
                    ) : (
                      <span className="text-xl shrink-0">
                        {m.game_type === 'race' ? '🎲' : '🎡'}
                      </span>
                    )}
                    <img
                      src={m.winner_avatar || FALLBACK_AVATAR}
                      alt={m.winner_name}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_AVATAR;
                      }}
                      className="w-7 h-7 rounded-full object-cover border-2 border-amber-400/60 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <span className="text-amber-300 font-black text-xs">{m.winner_name}</span>
                      <span className="text-white/60 text-xs mx-1">
                        {m.game_type === 'slot'
                          ? m.slot_result_type === 'jackpot'
                            ? t('s2.roomChat.wonSlotJackpot')
                            : m.slot_result_type === 'gift_win'
                              ? t('s2.roomChat.wonSlotGift')
                              : t('s2.roomChat.wonSlotGame')
                          : m.game_type === 'crack'
                            ? Number(m.egg_order) === 12
                              ? t('s2.roomChat.wonCrackRoyal', {
                                  defaultValue: 'shattered the Royal Golden Egg #12 in Crack!',
                                })
                              : t('s2.roomChat.wonCrackEgg', {
                                  order: Number(m.egg_order || 1),
                                  defaultValue: `cracked Egg #${Number(m.egg_order || 1)} in Crack!`,
                                })
                            : m.game_type === 'race'
                              ? t("s2.roomChat.wonRaceGame")
                              : m.game_type === 'trivia'
                                ? t("s2.roomChat.wonTriviaQuiz")
                                : m.game_type === 'ludo'
                                  ? t("s2.roomChat.wonLudoGame")
                                  : t("s2.roomChat.wonSpinGame")}
                      </span>
                      {m.game_type === 'slot' ? (
                        <span className="inline-flex flex-wrap items-center gap-1.5 align-middle">
                          {Number(m.winner_coins || 0) > 0 && (
                            <span className="text-emerald-300 font-black text-xs">
                              🪙 {Number(m.winner_coins || 0).toLocaleString(locale)}
                            </span>
                          )}
                          {(m.gift_name || m.gift_code) && (
                            <span className="text-pink-200 font-bold text-xs">
                              🎁 {resolveSlotGiftName(t, m.gift_code, m.gift_name)}
                            </span>
                          )}
                        </span>
                      ) : m.game_type === 'crack' ? (
                        <span className="inline-flex flex-wrap items-center gap-1.5 align-middle">
                          <span className="text-emerald-300 font-black text-xs">
                            🪙 {Number(m.winner_coins || 0).toLocaleString(locale)}
                          </span>
                          {(m.gift_name || m.gift_code) && (
                            <span className="text-amber-200 font-bold text-xs">
                              👑 {resolveCrackGiftName(t, m.gift_code, m.gift_name)}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-emerald-300 font-black text-xs">
                          🪙 {(m.winner_coins || 0).toLocaleString(locale)}
                        </span>
                      )}
                    </div>
                    {m.game_type !== 'slot' && m.game_type !== 'crack' && (
                      <div className="text-white/30 text-[10px] shrink-0">
                        {t("s2.roomChat.playersCount", { count: m.total_players })}
                      </div>
                    )}
                  </div>
                );
              }

              if (m.type === "gift_notification" || m.type === "gift" || m.content_type === "gift") {
                const receiverProfile = participantsMap?.[m.receiver_id];
                const fallbackName =
                  receiverProfile?.display_name ||
                  receiverProfile?.name ||
                  t("s2.roomChat.someone");
                const recipientCount = Math.max(
                  1,
                  Number(
                    m.recipient_count ||
                      (Array.isArray(m.recipient_ids) ? m.recipient_ids.length : 0) ||
                      1
                  )
                );
                const recipientMode = m.recipient_mode || (m.is_to_all ? "all" : "specific");
                const displayReceiver =
                  recipientMode === "mic"
                    ? t("s2.roomChat.allOnMicCount", {
                        count: recipientCount,
                        defaultValue: `all on mic (${recipientCount})`,
                      })
                    : m.is_to_all || recipientMode === "all"
                      ? recipientCount > 1
                        ? t("s2.roomChat.everyoneCount", {
                            count: recipientCount,
                            defaultValue: `everyone (${recipientCount})`,
                          })
                        : t("s2.roomChat.everyone")
                      : m.receiver_name && !/^user$/i.test(String(m.receiver_name))
                        ? m.receiver_name
                        : fallbackName;
                const senderAppearance =
                  appearanceMap?.[m.sender_id] ||
                  appearanceMap?.[String(m.sender_id)] ||
                  null;
                const giftQty = Math.max(1, Number(m.quantity || 1) || 1);
                return (
                  <div
                    key={m.id}
                    data-testid="room-gift-chat-pill"
                    className="flex items-center gap-2 px-3 py-1.5 bg-amber-500/10 rounded-xl mx-2 my-1 flex-wrap"
                  >
                    <CosmeticAvatar compact appearance={senderAppearance}>
                      <img
                        src={m.sender_avatar || FALLBACK_AVATAR}
                        alt={m.sender_name}
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_AVATAR;
                        }}
                        className="w-6 h-6 rounded-full object-cover shrink-0"
                      />
                    </CosmeticAvatar>
                    <span className="inline-flex items-center gap-0.5 text-xs text-amber-300 font-bold shrink-0">
                      <span>{m.sender_name}</span>
                      <CosmeticBadge appearance={senderAppearance} />
                    </span>
                    <span className="text-xs text-white/60">{t("s2.roomChat.sentVerb")}</span>
                    {m.gift_icon && (
                      <img
                        src={m.gift_icon}
                        alt={m.gift_name}
                        className="w-5 h-5 object-contain shrink-0"
                      />
                    )}
                    <span className="text-xs text-amber-200 font-semibold">{m.gift_name}</span>
                    {giftQty > 1 && (
                      <span
                        key={`${m.id}-qty-${giftQty}`}
                        data-testid="room-gift-chat-qty"
                        className="inline-flex items-center rounded-full bg-amber-400/20 border border-amber-300/45 px-1.5 py-0.5 text-xs text-amber-300 font-black tabular-nums"
                      >
                        ×{giftQty}
                      </span>
                    )}
                    <span className="text-xs text-white/60">{t("s2.roomChat.toPreposition")}</span>
                    <span className="text-xs text-white/80 font-semibold">{displayReceiver}</span>
                  </div>
                );
              }

              if (m.type === "vehicle_join_notification") {
                const riderAppearance =
                  appearanceMap?.[m.user_id] ||
                  appearanceMap?.[String(m.user_id)] ||
                  null;
                const isStaticVehicleIcon =
                  typeof m.vehicle_icon === "string" &&
                  m.vehicle_icon.trim() &&
                  !/\.(mp4|webm)(\?|#|$)/i.test(m.vehicle_icon);
                return (
                  <div
                    key={m.id}
                    data-testid="room-vehicle-chat-pill"
                    className="flex items-center gap-2 px-3 py-1.5 mx-2 my-1 rounded-xl border border-amber-400/35 bg-gradient-to-r from-amber-500/15 via-slate-900/45 to-amber-500/10 flex-wrap"
                  >
                    <CosmeticAvatar compact appearance={riderAppearance}>
                      <img
                        src={m.avatar || FALLBACK_AVATAR}
                        alt={m.name}
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_AVATAR;
                        }}
                        className="w-6 h-6 rounded-full object-cover shrink-0"
                      />
                    </CosmeticAvatar>
                    <span className="inline-flex items-center gap-0.5 text-xs text-amber-300 font-extrabold shrink-0">
                      <span>{m.name}</span>
                      <CosmeticBadge appearance={riderAppearance} />
                    </span>
                    {isStaticVehicleIcon ? (
                      <img
                        src={m.vehicle_icon}
                        alt={m.vehicle_name || ""}
                        className="w-5 h-5 object-contain shrink-0"
                      />
                    ) : (
                      <span className="text-sm shrink-0" aria-hidden="true">🚗</span>
                    )}
                    <span className="text-xs text-amber-100/90 font-semibold">
                      {t("s2.roomChat.vehicleJoinedRoom", {
                        vehicle: m.vehicle_name || "",
                        defaultValue: `arrived in ${m.vehicle_name || ""}`,
                      })}
                    </span>
                  </div>
                );
              }

              if (m.type === "join_notification") {
                const joinerAppearance =
                  appearanceMap?.[m.user_id] ||
                  appearanceMap?.[String(m.user_id)] ||
                  null;
                return (
                  <div key={m.id} className="flex items-center gap-2 px-3 py-1 mx-2 my-0.5">
                    <CosmeticAvatar compact appearance={joinerAppearance}>
                      <img
                        src={m.avatar || FALLBACK_AVATAR}
                        alt={m.name}
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_AVATAR;
                        }}
                        className="w-5 h-5 rounded-full object-cover shrink-0 opacity-80"
                      />
                    </CosmeticAvatar>
                    <span className="text-[11px] text-white/50 italic inline-flex items-center gap-0.5 flex-wrap">
                      <span className="text-white/75 font-semibold">{m.name}</span>
                      <CosmeticBadge appearance={joinerAppearance} />
                      <span>{t("s2.roomChat.joinedRoom")}</span>
                    </span>
                  </div>
                );
              }

              const senderUserId = m.sender_user_id || m.user_id;
              const senderProfile =
                participantsMap?.[senderUserId] ||
                participantsMap?.[String(senderUserId)] ||
                null;

              const name =
                senderProfile?.display_name ||
                senderProfile?.full_name ||
                m.sender_name ||
                t("s2.roomChat.defaultUser");

              const avatar =
                senderProfile?.avatar_url ||
                m.sender_avatar ||
                m.sender_avatar_url ||
                FALLBACK_AVATAR;

              const vipNumber = Number(
                senderProfile?.raw_profile?.vip_number || senderProfile?.vip_number || 0
              );
              const hasVipFlag = Boolean(
                senderProfile?.raw_profile?.is_vip || senderProfile?.is_vip
              );
              const vipUntilRaw =
                senderProfile?.raw_profile?.vip_until || senderProfile?.vip_until;
              const isVipActive =
                !vipUntilRaw || new Date(vipUntilRaw).getTime() > Date.now();
              const isVip = hasVipFlag && isVipActive;
              const isHost = Boolean(
                senderUserId && String(senderUserId) === String(room?.owner_user_id)
              );
              const isMod = Boolean(
                senderUserId && moderatorsMap?.has?.(String(senderUserId))
              );
              const canDeleteThisMsg = Boolean(
                typeof onDeleteMessage === "function" &&
                  m.id &&
                  (canModerate || (user?.id && String(senderUserId) === String(user.id)))
              );

              const senderNameClass = isHost
                ? "text-amber-300 font-black drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]"
                : isMod
                  ? "text-blue-300 font-bold drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]"
                  : isVip
                    ? `${getVipNameStyle(vipNumber)} drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]`
                    : "text-white/90 font-semibold drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]";

              return (
                <div key={m.id} className="group px-3 py-1 flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => openUserCard?.(senderUserId)}
                    className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer shrink-0 mt-0.5"
                    title={t("s2.roomChat.openUserCard")}
                  >
                    <CosmeticAvatar compact appearance={appearanceMap[senderUserId]}>
                      <img
                        src={avatar}
                        alt={name}
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_AVATAR;
                        }}
                        className="w-7 h-7 rounded-full object-cover shrink-0"
                      />
                    </CosmeticAvatar>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="min-w-0 break-words">
                      <button
                        type="button"
                        onClick={() => openUserCard?.(senderUserId)}
                        className={`inline-flex items-center text-xs me-1.5 hover:underline cursor-pointer text-start align-middle ${senderNameClass}`}
                        title={t("s2.roomChat.openUserCard")}
                      >
                        {isVip && !isHost && !isMod ? (
                          <VipBadge tier={vipNumber} compact className="me-1" />
                        ) : null}
                        <span>{name}</span>
                        <CosmeticBadge appearance={appearanceMap[senderUserId]} />
                      </button>
                      {renderRoleBadge?.(senderUserId)}
                      <span
                        {...bubbleStyle(appearanceMap[senderUserId])}
                        dir="auto"
                        className={
                          isVip
                            ? "cosmetic-message-text text-xs text-white font-medium break-words whitespace-pre-wrap"
                            : "cosmetic-message-text text-xs text-white/85 break-words whitespace-pre-wrap"
                        }
                      >
                        {renderMessageWithMentions(m.content)}
                      </span>
                    </div>

                    <div className="mt-0.5 flex items-center gap-2 text-[10px] text-white/35 font-mono">
                      <span>{new Date(m.created_at).toLocaleString(locale)}</span>
                      {canDeleteThisMsg ? (
                        <button
                          type="button"
                          onClick={() => onDeleteMessage(m)}
                          title={t("s2.roomChat.deleteMessage")}
                          aria-label={t("s2.roomChat.deleteMessage")}
                          className="opacity-70 hover:opacity-100 text-rose-300 transition"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
            {Array.isArray(settledCoinDrops) &&
              settledCoinDrops.length > 0 &&
              [...settledCoinDrops]
                .sort((a, b) => Date.parse(a.completed_at || a.created_at) - Date.parse(b.completed_at || b.created_at))
                .map((drop) => (
                  <CoinDropHistoryCard
                    key={`coin-drop:${drop.id}`}
                    drop={drop}
                    onOpenDetails={onOpenCoinDropDetails}
                  />
                ))}
            <div ref={chatBottomRef} className="h-1 shrink-0" />
          </div>
        )}
      </div>

      <div
        ref={footerRef}
        className={`fixed lg:absolute inset-x-0 bottom-0 w-full max-w-full box-border ${pauseGpuEffects ? 'bg-black/60' : 'bg-black/45 backdrop-blur-sm'} px-2 sm:px-3 pt-2 z-20`}
        style={{
          bottom: keyboardOffset > 0 ? `${keyboardOffset}px` : "0px",
          paddingBottom:
            keyboardOffset > 0 ? "8px" : "max(env(safe-area-inset-bottom, 0px), 8px)",
        }}
      >

        {showEmojiPanel ? (
          <div
            className={`absolute bottom-[70px] inset-x-2 z-50 ${pauseGpuEffects ? 'bg-black/95' : 'bg-black/85 backdrop-blur-md'} rounded-2xl border border-white/10 shadow-2xl overflow-hidden`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex border-b border-white/10">
              <button
                type="button"
                onClick={() => setEmojiTab('recent')}
                className={`flex-1 py-2 text-xs font-bold transition ${
                  emojiTab === 'recent'
                    ? 'text-white border-b-2 border-white'
                    : 'text-white/40 hover:text-white/70'
                }`}
              >
                {t("s2.roomChat.emojiTabRecent")}
              </button>
              <button
                type="button"
                onClick={() => setEmojiTab('all')}
                className={`flex-1 py-2 text-xs font-bold transition ${
                  emojiTab === 'all'
                    ? 'text-white border-b-2 border-white'
                    : 'text-white/40 hover:text-white/70'
                }`}
              >
                {t("s2.roomChat.emojiTabAll")}
              </button>
            </div>

            <div className="p-2 max-h-[220px] overflow-y-auto">
              {emojiTab === 'recent' ? (
                recentEmojiIds.length === 0 ? (
                  <div className="text-center text-white/30 text-xs py-6">
                    {t("s2.roomChat.noRecentReactions")}
                  </div>
                ) : (
                  <div className="grid grid-cols-6 gap-1">
                    {recentEmojiIds
                      .map((id) => ROOM_EMOJIS.find((e) => e.id === id))
                      .filter(Boolean)
                      .map((emoji) => (
                        <button
                          key={emoji.id}
                          type="button"
                          disabled={myMutedActive}
                          onClick={() => handleEmojiSend(emoji)}
                          className="flex items-center justify-center p-1 hover:bg-white/10 rounded-xl transition active:scale-90 disabled:opacity-40"
                        >
                          <RoomEmojiAsset
                            src={emoji.src}
                            alt={emoji.label}
                            className="w-10 h-10 object-contain select-none"
                            style={{
                              transform: emoji.flip ? "scaleX(-1)" : undefined,
                            }}
                          />
                        </button>
                      ))}
                  </div>
                )
              ) : (
                <>
                  <div className="grid grid-cols-6 gap-1">{allEmojiGrid}</div>
                  {visibleCount < ROOM_EMOJIS.length && (
                    <div ref={loadMoreRef} className="h-4 w-full" />
                  )}
                </>
              )}
            </div>
          </div>
        ) : null}

        {isChatBlockedForUser ? (
          <div className="mb-1.5 text-xs bg-slate-900/75 border border-white/15 text-slate-200 rounded-lg px-2.5 py-1.5 text-center">
            {t("s2.roomChat.chatDisabledByHost")}
          </div>
        ) : null}

        {myMutedActive ? (
          <div className="mb-1.5 text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-2.5 py-1.5">
            {t("s2.roomChat.mutedByModeration")}
          </div>
        ) : null}

        {isGlobalMsgMode ? (
          <GlobalMessageComposer
            {...{
              globalMsgText,
              setGlobalMsgText,
              sendingGlobalMsg,
              sendGlobalMessage,
              showTemplates,
              setShowTemplates,
              globalMsgCooldown,
              globalMsgCooldownSeconds,
              setIsGlobalMsgMode,
            }}
          />
        ) : (
          <div className="flex items-center gap-1.5 sm:gap-2 w-full min-w-0">
            {seatedCheck ? (
              <button
                type="button"
                onClick={toggleMicMute}
                disabled={micChangePending || voiceConnecting}
                aria-busy={micChangePending || voiceConnecting}
                className={`shrink-0 h-10 w-10 rounded-xl border flex items-center justify-center transition-colors ${
                  isMicMuted
                    ? "bg-amber-100 border-amber-300 text-amber-900 hover:bg-amber-200"
                    : `bg-cyan-700 border-cyan-300 text-white hover:bg-cyan-600 ${pauseGpuEffects ? "" : "backdrop-blur-sm"}`
                }`}
                aria-label={
                  voiceConnecting
                    ? t("s2.roomChat.connectingMicAria")
                    : micChangePending
                      ? t("s2.roomChat.updatingMicAria")
                      : isMicMuted
                        ? t("s2.roomChat.unmuteMicAria")
                        : t("s2.roomChat.muteMicAria")
                }
                aria-pressed={!isMicMuted}
                title={
                  voiceConnecting
                    ? t("s2.roomChat.connectingMicTitle")
                    : micChangePending
                      ? t("s2.roomChat.updatingMicTitle")
                      : isMicMuted
                        ? t("s2.roomChat.unmute")
                        : t("s2.roomChat.mute")
                }
              >
                {micChangePending || voiceConnecting ? (
                  <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin" />
                ) : isMicMuted ? (
                  <MicOff className="w-4 h-4 sm:w-5 sm:h-5" />
                ) : (
                  <Mic className="w-4 h-4 sm:w-5 sm:h-5" />
                )}
              </button>
            ) : (
              <button
                type="button"
                data-testid="room-footer-mic-btn"
                onClick={handleMicOrRequestClick}
                disabled={!user?.id || (!isDirectTakeMic && Boolean(myPendingRequest) && typeof onCancelMicRequest !== "function")}
                className={`shrink-0 h-10 w-10 rounded-xl border flex items-center justify-center transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                  pauseGpuEffects ? "" : "backdrop-blur-sm "
                }${
                  !isDirectTakeMic && myPendingRequest
                    ? "bg-amber-100 border-amber-300 text-amber-900 hover:bg-amber-200"
                    : "bg-cyan-700 border-cyan-300 text-white hover:bg-cyan-600"
                }`}
                title={
                  !isDirectTakeMic && myPendingRequest
                    ? typeof onCancelMicRequest === "function"
                      ? t("s2.roomChat.cancelMicRequest")
                      : t("s2.roomChat.requestSent")
                    : isDirectTakeMic
                      ? t("s2.roomModals.takeMic")
                      : t("s2.roomChat.requestMic")
                }
                aria-label={
                  !isDirectTakeMic && myPendingRequest
                    ? typeof onCancelMicRequest === "function"
                      ? t("s2.roomChat.cancelMicRequest")
                      : t("s2.roomChat.requestSent")
                    : isDirectTakeMic
                      ? t("s2.roomModals.takeMic")
                      : t("s2.roomChat.requestMic")
                }
              >
                <Mic className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            )}

            <div className="flex-1 min-w-0 flex items-center rounded-2xl bg-white/95 border border-white/30 shadow-inner ps-2.5 pe-1 h-10">
              <Input
                dir="auto"
                maxLength={500}
                className="!w-auto flex-1 min-w-0 h-full border-0 bg-transparent shadow-none focus-visible:ring-0 px-1 text-base sm:text-sm text-slate-900 placeholder:text-slate-400"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onFocus={() => {
                  if (showEmojiPanel) {
                    setShowEmojiPanel?.(false);
                  }
                  if (focusScrollTimerRef.current) {
                    clearTimeout(focusScrollTimerRef.current);
                  }
                  focusScrollTimerRef.current = setTimeout(() => {
                    if (chatScrollRef?.current) {
                      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
                    }
                  }, 120);
                }}
                placeholder={
                  !isJoinedToRoom
                    ? t("s2.roomChat.joiningRoomPlaceholder")
                    : isChatBlockedForUser
                      ? t("s2.roomChat.chatDisabledByHost")
                      : myMutedActive
                        ? t("s2.roomChat.mutedPlaceholder")
                        : t("s2.roomChat.writeMessagePlaceholder")
                }
                disabled={!canTypeText}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    if (canTypeText && !sending && text.trim()) {
                      sendText();
                    }
                  }
                }}
              />
              <button
                type="button"
                data-testid="room-footer-send-btn"
                onClick={sendText}
                disabled={!canTypeText || sending || !text.trim()}
                aria-label={t("s2.roomChat.send")}
                title={t("s2.roomChat.send")}
                className="shrink-0 h-8 w-8 rounded-xl bg-cyan-600 text-white hover:bg-cyan-500 disabled:opacity-35 disabled:bg-slate-200 disabled:text-slate-400 flex items-center justify-center transition active:scale-95"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </div>

            <button
              type="button"
              data-testid="room-footer-global-btn"
              onClick={() => {
                setIsGlobalMsgMode(true);
                setShowTemplates(false);
                setGlobalMsgText('');
              }}
              className={`relative flex shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-full items-center justify-center text-base sm:text-lg transition active:scale-95 ${
                globalMsgCooldown || globalMsgCooldownSeconds > 0
                  ? `${pauseGpuEffects ? "bg-slate-900/75" : "bg-white/10 backdrop-blur-sm"} border border-amber-400/50 opacity-75`
                  : `${pauseGpuEffects ? "bg-slate-900/75" : "bg-white/10 backdrop-blur-sm"} border border-white/20 hover:bg-white/20`
              }`}
              title={t("s2.roomChat.globalMessageTitle")}
              aria-label={t("s2.roomChat.globalMessageTitle")}
            >
              🌍
              {globalMsgCooldownSeconds > 0 ? (
                <span
                  data-testid="room-footer-global-cooldown"
                  className="absolute -top-1.5 -end-1.5 min-w-[20px] h-4 px-1 rounded-full bg-amber-500 text-slate-950 text-[9px] font-black leading-none flex items-center justify-center shadow border border-amber-200 tabular-nums"
                >
                  {globalMsgCooldownSeconds}s
                </span>
              ) : null}
            </button>

            <div className="relative shrink-0 flex items-center justify-center" data-testid="room-emoji-anchor">
              {!showEmojiPanel && !isGlobalMsgMode && lastUsedEmoji && showRepeatBtn ? (
                <button
                  type="button"
                  disabled={myMutedActive}
                  onClick={handleRepeatClick}
                  onPointerDown={startRepeat}
                  onPointerUp={stopRepeat}
                  onLostPointerCapture={stopRepeat}
                  onPointerCancel={stopRepeat}
                  title={t("s2.roomChat.repeat")}
                  aria-label={t("s2.roomChat.repeat")}
                  data-testid="room-emoji-repeat-btn"
                  className={`absolute ${
                    floatingRepeat && !giftPanelOpen
                      ? "bottom-[calc(100%+62px)]"
                      : "bottom-[calc(100%+10px)]"
                  } left-1/2 -translate-x-1/2 z-40 h-10 px-2 rounded-full bg-slate-900/90 hover:bg-slate-800/95 ${
                    pauseGpuEffects ? "" : "backdrop-blur-md "
                  }border border-white/25 shadow-xl flex items-center gap-1.5 transition active:scale-90 disabled:opacity-40 whitespace-nowrap ${
                    isAutoRepeating ? "ring-2 ring-amber-400 animate-pulse" : ""
                  }`}
                >
                  <RoomEmojiAsset
                    src={lastUsedEmoji.src}
                    alt={lastUsedEmoji.label}
                    className="w-6 h-6 object-contain select-none"
                    style={lastUsedEmoji.flip ? { transform: "scaleX(-1)" } : undefined}
                  />
                  <span className="w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center text-[11px] font-black shadow-sm">
                    ↺
                  </span>
                </button>
              ) : null}
              <button
                type="button"
                disabled={myMutedActive}
                onClick={() => setShowEmojiPanel((prev) => !prev)}
                title={t("s2.roomChat.reactionsTitle")}
                aria-label={t("s2.roomChat.reactionsTitle")}
                className={`shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-full ${
                  pauseGpuEffects ? "bg-slate-900/75" : "bg-white/10 backdrop-blur-sm"
                } border border-white/20 flex items-center justify-center text-lg sm:text-xl hover:bg-white/20 transition active:scale-95 disabled:opacity-40`}
              >
                😊
              </button>
            </div>

            <div className="relative shrink-0 flex items-center justify-center" data-testid="room-gift-anchor">
              {!giftPanelOpen && !showEmojiPanel && !isGlobalMsgMode && floatingRepeat ? (
                <div
                  data-testid="room-gift-repeat-pill"
                  className={`absolute bottom-[calc(100%+10px)] end-0 z-[45] flex items-center gap-1.5 bg-slate-900/95 ${
                    pauseGpuEffects ? "" : "backdrop-blur-md "
                  }rounded-full px-2.5 py-1.5 shadow-2xl border border-amber-500/45 whitespace-nowrap animate-in fade-in duration-200`}
                >
                  <div className="relative shrink-0">
                    {floatingRepeat.gift?.icon_url ? (
                      <img
                        src={floatingRepeat.gift.icon_url}
                        alt={
                          typeof getGiftDisplayName === "function"
                            ? getGiftDisplayName(floatingRepeat.gift)
                            : floatingRepeat.gift?.name || t("s2.roomChat.giftAlt")
                        }
                        className="w-7 h-7 object-contain shrink-0 rounded-full bg-white/10"
                      />
                    ) : (
                      <span className="w-7 h-7 flex items-center justify-center text-base">🎁</span>
                    )}
                    {Number(floatingRepeat.quantity || 1) > 1 && (
                      <span className="absolute -top-1.5 -end-1.5 min-w-[18px] h-4 px-1 rounded-full bg-pink-500 text-white text-[10px] font-black flex items-center justify-center shadow">
                        ×{floatingRepeat.quantity}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!isJoinedToRoom || repeatSending}
                    onClick={onRepeatFloatingGift}
                    className="bg-amber-500 text-white text-[11px] font-black px-2.5 py-1 rounded-full hover:bg-amber-400 transition active:scale-95 disabled:opacity-50"
                  >
                    {repeatSending
                      ? t("s2.roomChat.sending")
                      : t("s2.liveRoom.repeatGiftButton", { defaultValue: t("s2.roomChat.repeat") })}
                  </button>
                  <button
                    type="button"
                    onClick={onDismissFloatingRepeat}
                    className="text-white/50 hover:text-white text-xs px-0.5 leading-none"
                    aria-label={t("s2.liveRoom.close", { defaultValue: t("s2.roomCore.close") })}
                  >
                    ✕
                  </button>
                </div>
              ) : !giftPanelOpen && !showEmojiPanel && !isGlobalMsgMode && lastSentGift && showRepeatButton ? (
                <div
                  data-testid="room-gift-repeat-pill"
                  className="absolute bottom-[calc(100%+10px)] end-0 z-[45] whitespace-nowrap animate-in fade-in duration-200"
                >
                  <button
                    type="button"
                    onClick={handleRepeatLastGift}
                    disabled={!isJoinedToRoom || repeatSending}
                    className={`relative rounded-full h-10 px-2.5 flex items-center gap-1.5 border border-pink-200/80 bg-white/95 ${
                      pauseGpuEffects ? "" : "backdrop-blur-md "
                    }shadow-lg text-pink-600 transition-all duration-200 hover:scale-[1.03] active:scale-95 disabled:opacity-70`}
                    title={t("s2.roomChat.repeatLastGift")}
                  >
                    {Number(lastSentGift.quantity || 1) > 1 && (
                      <span className="min-w-[20px] h-5 px-1 rounded-full bg-pink-500 text-white text-[10px] font-bold flex items-center justify-center">
                        ×{lastSentGift.quantity}
                      </span>
                    )}
                    <span className="text-xs font-bold whitespace-nowrap">
                      {repeatSending ? t("s2.roomChat.sending") : t("s2.roomChat.repeat")}
                    </span>
                  </button>
                </div>
              ) : null}
              <button
                type="button"
                onClick={openGiftPanelForAll}
                disabled={!isJoinedToRoom}
                className={`shrink-0 h-10 w-10 rounded-xl border ${
                  pauseGpuEffects ? "bg-slate-900/75" : "bg-white/20 backdrop-blur-sm"
                } hover:bg-rose-50/50 flex items-center justify-center text-rose-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed`}
                title={t("s2.roomChat.sendGiftTitle")}
                aria-label={t("s2.roomChat.sendGiftTitle")}
              >
                <Gift className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function RoomEmojiEffects({ effects = [], className = '' }) {
  const { t } = useTranslation();
  return effects.length ? (
    <div
      className={
        'fixed end-4 pointer-events-none z-[55] flex flex-col-reverse items-end gap-2 ' +
        className
      }
      style={{ bottom: 'calc(80px + env(safe-area-inset-bottom, 0px))' }}
    >
      <style>
        {'@keyframes famoEmojiRise {0%{transform:translate3d(0,6px,0) scale(.55);opacity:0}12%{transform:translate3d(calc(var(--ex,0px) * .35),-42px,0) scale(1.12);opacity:1}48%{transform:translate3d(calc(var(--ex,0px) * -.45),-128px,0) scale(1.02);opacity:1}82%{transform:translate3d(calc(var(--ex,0px) * .65),-208px,0) scale(.94);opacity:.88}100%{transform:translate3d(var(--ex,0px),-252px,0) scale(.86);opacity:0}}'}
      </style>
      {effects.slice(-20).map((effect, idx) => {
        const sway = typeof effect.sway === 'number' ? effect.sway : ((idx % 5) - 2) * 8;
        return (
          <div
            key={effect.id}
            style={{
              '--ex': `${sway}px`,
              animation: 'famoEmojiRise 2.6s cubic-bezier(.18,.78,.32,1) forwards',
            }}
          >
            <RoomEmojiAsset
              src={effect.src}
              alt={t("s2.roomChat.reactionAlt")}
              className="w-14 h-14 object-contain drop-shadow-lg select-none"
              style={{ transform: effect.flip ? 'scaleX(-1)' : undefined }}
            />
          </div>
        );
      })}
    </div>
  ) : null;
}
