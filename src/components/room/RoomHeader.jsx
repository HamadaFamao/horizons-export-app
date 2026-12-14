import GiftActivityBanner from './GiftActivityBanner';
import GlobalMessageBanner from './GlobalMessageBanner';
import PkButton from './PkButton';
import FamoHeartMark from '@/components/FamoHeartMark';
import { formatCompactTapCount } from '@/lib/roomTapCount';
import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import ReportModal from "@/components/ReportModal";
import PeopleInRoomButton from "@/components/room/PeopleInRoomButton";
import MicRequestsButton from "@/components/room/MicRequestsButton";
import { GiftAudioControlPill } from "@/contexts/GiftAudioContext";
import { isRoomActivelyLocked } from "@/lib/roomLockRequest";
import { getRoomLevelProgress, getRoomLevelTier } from "@/lib/roomLevelUtils";
import {
  Lock,
  Unlock,
  LogOut,
  Minimize2,
  Copy,
  Check,
  Heart,
  Mic,
  CheckCircle2,
  XCircle,
  Settings,
  X,
  Star,
} from "lucide-react";

const FALLBACK_AVATAR =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="64" fill="#f1f5f9"/><circle cx="64" cy="52" r="22" fill="#cbd5e1"/><path d="M24 112c8-22 28-34 40-34s32 12 40 34" fill="#cbd5e1"/></svg>`);

function isVideoUrl(url) {
  return /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(String(url || ""));
}

function RoomAvatarMedia({ src, alt, className = "w-full h-full object-cover", fallback, pauseVideo = false }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed || (pauseVideo && isVideoUrl(src))) {
    return fallback;
  }

  if (isVideoUrl(src)) {
    return (
      <video
        src={src}
        className={className}
        autoPlay
        loop
        muted
        playsInline
        preload="metadata"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => setFailed(true)}
    />
  );
}

const SHIMMER_STYLE = `
  @keyframes shimmer {
    0% { transform: translateX(-100%); }
    100% { transform: translateX(100%); }
  }
  .animate-shimmer {
    animation: shimmer 2s infinite;
  }
`;

const DEFAULT_TIER_LABELS = {
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
  diamond: "Diamond",
  royal: "Royal",
};

function resolveRoomLevelTier(level) {
  if (typeof getRoomLevelTier === "function") {
    const tier = getRoomLevelTier(level);
    if (tier && typeof tier === "object") return tier;
  }
  const lvl = Math.max(1, Number(level) || 1);
  if (lvl >= 80) {
    return {
      id: "royal",
      labelKey: "s2.roomCore.levelTier_royal",
      pillClass: "bg-gradient-to-r from-amber-500 via-yellow-500 to-rose-500 text-white border-amber-300",
      cardClass: "bg-gradient-to-br from-amber-100 via-rose-50 to-purple-100 border-amber-400/70",
      barClass: "bg-gradient-to-r from-amber-500 via-rose-500 to-purple-600",
    };
  }
  if (lvl >= 50) {
    return {
      id: "diamond",
      labelKey: "s2.roomCore.levelTier_diamond",
      pillClass: "bg-gradient-to-r from-cyan-500 to-indigo-500 text-white border-cyan-300",
      cardClass: "bg-gradient-to-br from-cyan-50 via-sky-50 to-indigo-100 border-cyan-300/70",
      barClass: "bg-gradient-to-r from-cyan-500 via-blue-500 to-indigo-500",
    };
  }
  if (lvl >= 30) {
    return {
      id: "gold",
      labelKey: "s2.roomCore.levelTier_gold",
      pillClass: "bg-amber-500 text-white border-amber-300",
      cardClass: "bg-gradient-to-br from-amber-100 via-yellow-50 to-orange-100 border-amber-300/60",
      barClass: "bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500",
    };
  }
  if (lvl >= 11) {
    return {
      id: "silver",
      labelKey: "s2.roomCore.levelTier_silver",
      pillClass: "bg-slate-600 text-white border-slate-400",
      cardClass: "bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-50 border-slate-300/70",
      barClass: "bg-gradient-to-r from-slate-500 via-indigo-500 to-sky-500",
    };
  }
  return {
    id: "bronze",
    labelKey: "s2.roomCore.levelTier_bronze",
    pillClass: "bg-amber-700 text-amber-50 border-amber-500/60",
    cardClass: "bg-gradient-to-br from-orange-50 via-amber-50 to-yellow-50 border-amber-200/80",
    barClass: "bg-gradient-to-r from-amber-600 via-orange-500 to-amber-500",
  };
}

function RoomCardModal({
  room,
  hostUser,
  onClose,
  openUserCard,
  followsCount,
  isFollowingRoom = false,
  toggleFollowRoom,
  copyRoomId,
  onOpenFollowersModal,
}) {
  const { t, i18n } = useTranslation();
  const [showReport, setShowReport] = useState(false);
  const [copied, setCopied] = useState(false);

  const isLocked = isRoomActivelyLocked(room);
  const roomId = room?.public_room_id
    ? `#${room.public_room_id}`
    : room?.id
      ? `#${String(room.id).slice(0, 8)}`
      : "";

  const handleCopyId = (e) => {
    e.stopPropagation();
    if (typeof copyRoomId === "function") {
      copyRoomId();
    } else if (roomId) {
      navigator.clipboard?.writeText(roomId).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const roomIdDisplay = (
    <div className="flex items-center gap-2 bg-slate-100/50 ps-3 pe-1 py-1 rounded-lg border border-slate-200/50 shadow-sm mt-1">
      <div className="text-slate-600 text-sm font-mono font-semibold tracking-wide">{roomId}</div>
      <button
        type="button"
        onClick={handleCopyId}
        className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-white hover:shadow-[0_0_10px_rgba(99,102,241,0.2)] transition-all duration-300 active:scale-95"
        title={copied ? t("s2.roomCore.copied") : t("s2.roomCore.copyRoomId")}
        aria-label={t("s2.roomCore.copyRoomId")}
      >
        {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
      </button>
    </div>
  );

  const levelProgress = getRoomLevelProgress(room);
  const levelTier = resolveRoomLevelTier(levelProgress.level);
  const tierLabel = t(levelTier.labelKey || `s2.roomCore.levelTier_${levelTier.id}`, {
    defaultValue: DEFAULT_TIER_LABELS[levelTier.id] || levelTier.id,
  });

  return (
    <div dir={i18n.dir()} className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center p-4 sm:p-0">
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />
      <div className="relative w-full max-w-sm bg-gradient-to-br from-white/95 via-slate-50/95 to-indigo-50/95 backdrop-blur-xl rounded-[2rem] shadow-[0_0_50px_-12px_rgba(0,0,0,0.4)] border border-white/60 overflow-hidden max-h-[90vh] flex flex-col animate-in slide-in-from-bottom-8 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-500 ease-out">
        {/* Header Close */}
        <div className="flex justify-end p-4 absolute top-0 end-0 z-10">
          <button
            type="button"
            onClick={onClose}
            aria-label={t("s2.roomCore.close")}
            className="w-8 h-8 rounded-full bg-black/5 backdrop-blur-md flex items-center justify-center hover:bg-rose-100 hover:text-rose-600 transition-all duration-300 hover:rotate-90 hover:scale-110"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Room avatar & Info */}
        <div className="px-6 pt-8 pb-6 overflow-y-auto hide-scrollbar">
          <div className="flex flex-col items-center text-center gap-3 mb-5">
            <div className="relative group">
              <div className="absolute inset-0 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 rounded-3xl blur-xl opacity-30 group-hover:opacity-60 transition-opacity duration-500 animate-pulse" />
              <div className="w-24 h-24 rounded-3xl border-[4px] border-white/80 shadow-[0_0_25px_rgba(0,0,0,0.15)] overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200 shrink-0 relative z-10 transform group-hover:scale-105 transition-transform duration-500">
                <RoomAvatarMedia
                  src={room?.avatar_url}
                  alt={room?.title || t("s2.roomCore.roomInfo")}
                  fallback={
                    <div className="w-full h-full flex items-center justify-center">
                      <Mic className="w-10 h-10 text-slate-400" />
                    </div>
                  }
                />
              </div>
            </div>

            <div className="min-w-0 flex flex-col items-center gap-1.5 w-full">
              <div className="font-extrabold text-slate-900 text-xl truncate w-full px-4">
                {room?.title}
              </div>
              {roomIdDisplay}

              <div className="flex flex-wrap items-center justify-center gap-1.5 mt-1">
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                    isLocked
                      ? "bg-amber-50 border-amber-200 text-amber-700"
                      : "bg-emerald-50 border-emerald-200 text-emerald-700"
                  }`}
                >
                  {isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  {isLocked ? t("s2.roomCore.locked") : t("s2.roomCore.open")}
                </div>

                {room?.category ? (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {t(`s2.roomModals.category_${room.category}`, { defaultValue: room.category })}
                  </span>
                ) : null}
              </div>

              {room?.topic ? (
                <p className="text-xs font-semibold text-indigo-700 bg-indigo-50/70 border border-indigo-100 rounded-xl px-3 py-1.5 mt-1 max-w-full break-words">
                  {room.topic}
                </p>
              ) : null}

              {room?.description ? (
                <p className="text-xs text-slate-600 leading-relaxed mt-1 max-w-full break-words">
                  {room.description}
                </p>
              ) : null}

              {typeof toggleFollowRoom === "function" ? (
                <button
                  type="button"
                  onClick={toggleFollowRoom}
                  className={`mt-1 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-bold border transition ${
                    isFollowingRoom
                      ? "bg-rose-500 text-white border-rose-500 hover:bg-rose-600"
                      : "bg-white text-rose-600 border-rose-200 hover:bg-rose-50"
                  }`}
                >
                  <Heart className="w-3.5 h-3.5" fill={isFollowingRoom ? "currentColor" : "none"} />
                  {isFollowingRoom ? t("s2.roomCore.followingRoom") : t("s2.roomCore.followRoom")}
                </button>
              ) : null}
            </div>
          </div>

          {/* Stats */}
          <div className="space-y-3 mb-5">
            <div
              data-testid="room-card-level-progress"
              data-level-tier={levelTier.id}
              className={`${
                levelTier.cardClass ||
                "bg-gradient-to-br from-amber-100 via-yellow-50 to-orange-100 border-amber-300/60"
              } border rounded-2xl p-4 flex flex-col gap-2.5 shadow-[0_4px_15px_-5px_rgba(251,191,36,0.4)] hover:shadow-[0_8px_25px_-5px_rgba(251,191,36,0.55)] transition-all duration-300 relative overflow-hidden group`}
            >
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/40 to-transparent -translate-x-full group-hover:animate-shimmer pointer-events-none" />
              <div className="flex items-center justify-between gap-2 relative z-10">
                <div className="flex items-center gap-2 min-w-0">
                  <Star className="w-6 h-6 text-amber-500 drop-shadow-sm shrink-0" fill="currentColor" />
                  <span className="text-xs text-slate-900 font-extrabold uppercase tracking-wider truncate">
                    {t("s2.roomCore.roomLevel")}
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wide shrink-0 ${
                      levelTier.pillClass || "bg-amber-500 text-white border-amber-300"
                    }`}
                  >
                    {tierLabel}
                  </span>
                </div>
                <span
                  className={`inline-flex items-center px-3 py-1 rounded-full border text-sm font-black shadow-sm shrink-0 ${
                    levelTier.pillClass || "bg-amber-500 text-white border-amber-300"
                  }`}
                >
                  {t("s2.roomCore.roomLevelShort", { level: levelProgress.level })}
                </span>
              </div>

              <div className="relative z-10 w-full h-2.5 rounded-full bg-slate-900/10 overflow-hidden shadow-inner">
                <div
                  className={`h-full rounded-full ${
                    levelTier.barClass || "bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500"
                  } transition-all duration-500`}
                  style={{ width: `${levelProgress.progressPercent}%` }}
                />
              </div>

              <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] font-bold text-slate-800/90">
                <span>
                  {levelProgress.isMaxLevel
                    ? t("s2.roomCore.roomMaxLevel")
                    : t("s2.roomCore.roomXpRemaining", {
                        xp: levelProgress.remainingXp.toLocaleString(),
                        nextLevel: levelProgress.nextLevel,
                      })}
                </span>
                {!levelProgress.isMaxLevel && (
                  <span className="font-mono text-amber-800/80 shrink-0" dir="ltr">
                    {levelProgress.xpInLevel.toLocaleString()} / {levelProgress.xpSpanForNext.toLocaleString()} XP
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFollowersModal?.();
              }}
              className="rounded-2xl bg-rose-50 border border-rose-100 p-3.5 flex items-center justify-between gap-3 hover:bg-rose-100 transition active:scale-95 w-full"
            >
              <div className="flex items-center gap-2">
                <Heart className="w-5 h-5 text-rose-500" fill="currentColor" />
                <span className="text-xs font-black uppercase tracking-wider text-rose-500">
                  {t("s2.roomCore.followers")}
                </span>
              </div>
              <div className="text-xl font-black text-rose-600">{followsCount}</div>
            </button>
          </div>

          {/* Host */}
          {room?.owner_user_id && (
            <div className="space-y-2">
              <div className="text-[11px] text-slate-400 font-bold uppercase tracking-wider px-1 text-start">
                {t("s2.roomCore.roomHost")}
              </div>
              <button
                type="button"
                onClick={() => {
                  openUserCard(room.owner_user_id);
                  onClose();
                }}
                className="w-full flex items-center gap-4 p-3 rounded-2xl border border-indigo-100/50 bg-gradient-to-r from-indigo-50/50 via-white to-purple-50/50 hover:from-indigo-100 hover:to-purple-100 hover:border-indigo-300/50 hover:shadow-[0_8px_25px_-5px_rgba(99,102,241,0.25)] transition-all duration-300 group text-start"
              >
                <div className="w-12 h-12 rounded-full bg-slate-200 overflow-hidden shrink-0 border-2 border-white shadow-sm group-hover:shadow-[0_0_15px_rgba(99,102,241,0.4)] transition-all duration-300 group-hover:scale-105">
                  {hostUser?.avatar_url ? (
                    <img
                      src={hostUser.avatar_url}
                      alt=""
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_AVATAR;
                      }}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Mic className="w-5 h-5 text-slate-400" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-slate-800 truncate group-hover:text-indigo-700 transition-colors">
                    {hostUser?.name || hostUser?.display_name || t("s2.roomCore.roomOwner")}
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    {t("s2.roomCore.viewProfile")}
                  </div>
                </div>
                <div className="shrink-0 bg-gradient-to-r from-yellow-400 via-amber-500 to-yellow-600 text-white px-4 py-1.5 rounded-full text-xs font-extrabold shadow-[0_0_15px_rgba(251,191,36,0.6)] border border-yellow-300/50 group-hover:shadow-[0_0_25px_rgba(251,191,36,0.8)] group-hover:scale-105 transition-all duration-300 relative overflow-hidden">
                  <span className="relative z-10 drop-shadow-md tracking-wider">
                    {t("s2.roomCore.hostBadge")}
                  </span>
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/50 to-transparent -translate-x-full animate-shimmer" />
                </div>
              </button>
            </div>
          )}

          <div className="mt-4 border-t pt-4">
            <button
              type="button"
              onClick={() => setShowReport(true)}
              className="w-full flex items-center justify-center gap-2 py-2 rounded-xl border border-red-100 text-red-400 hover:bg-red-50 hover:text-red-500 transition text-sm"
            >
              <span aria-hidden="true">🚩</span>
              {t("s2.roomCore.reportRoom")}
            </button>
          </div>

          <ReportModal
            isOpen={showReport}
            onClose={() => setShowReport(false)}
            reportType="room"
            targetId={room?.id}
            targetName={room?.title}
          />
        </div>
      </div>
    </div>
  );
}

export default function RoomHeader({
  room,
  hostUser,
  setLeaveRoomOpen,
  onLeave,
  onMinimize,
  openUserCard,
  copyRoomId,
  isFollowingRoom = false,
  followsCount = 0,
  toggleFollowRoom,
  onOpenFollowersModal,
  currentPeopleRanked = [],
  setShowPeople,
  canModerate = false,
  pendingRequests = [],
  setRequestsOpen,
  pkSession = null,
  pkBusy = false,
  setShowPkModal,
  setShowLeaderboard,
  openSettings,
  myIncomingInvites = [],
  handleAcceptMyInvite,
  handleRejectMyInvite,
  largeGiftBanner,
  onLargeGiftBannerClick,
  activeGlobalMsg,
  onGlobalMsgClick,
  pauseBackdropBlur = false,
  showGiftAudioPill = false,
  roomLikeCount = 0,
  onRoomHeartTap = null,
  isRoomEngagementManager = false,
}) {
  const { t, i18n } = useTranslation();
  const [showRoomCard, setShowRoomCard] = useState(false);

  const isLocked = isRoomActivelyLocked(room);
  const levelProgress = getRoomLevelProgress(room);
  const levelTier = resolveRoomLevelTier(levelProgress.level);

  const handleLeaveClick = () => {
    if (typeof onLeave === "function") {
      onLeave();
    } else {
      setLeaveRoomOpen?.(true);
    }
  };

  const canClickGiftBanner = Boolean(
    onLargeGiftBannerClick &&
      ((largeGiftBanner?.roomId &&
        String(largeGiftBanner.roomId) !== "null" &&
        String(largeGiftBanner.roomId) !== "undefined" &&
        String(largeGiftBanner.roomId) !== String(room?.id)) ||
        largeGiftBanner?.broadcastId ||
        largeGiftBanner?.broadcast_id)
  );

  const canClickGlobalMsg = Boolean(
    onGlobalMsgClick &&
      ((activeGlobalMsg?.room_id &&
        String(activeGlobalMsg.room_id) !== "null" &&
        String(activeGlobalMsg.room_id) !== String(room?.id)) ||
        activeGlobalMsg?.broadcast_id)
  );

  return (
    <>
      <style>{SHIMMER_STYLE}</style>
      {showRoomCard && (
        <RoomCardModal
          room={room}
          hostUser={hostUser}
          onClose={() => setShowRoomCard(false)}
          openUserCard={openUserCard}
          followsCount={followsCount}
          isFollowingRoom={isFollowingRoom}
          toggleFollowRoom={toggleFollowRoom}
          copyRoomId={copyRoomId}
          onOpenFollowersModal={onOpenFollowersModal}
        />
      )}

      <div
        dir={i18n.dir()}
        className={`shrink-0 sticky top-0 z-20 ${
          pauseBackdropBlur ? "bg-white/95" : "bg-white/80 backdrop-blur-xl"
        } border-b border-slate-200/60 shadow-sm p-2 sm:p-3 flex items-center justify-between gap-2 transition-all`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {isLocked ? (
            <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-full bg-gradient-to-r from-amber-50 to-orange-50 text-amber-700 border border-amber-200/60 shadow-sm font-medium shrink-0">
              <Lock className="w-3 h-3 text-amber-500" /> {t("s2.roomCore.locked")}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-full bg-gradient-to-r from-emerald-50 to-teal-50 text-emerald-700 border border-emerald-200/60 shadow-sm font-medium shrink-0">
              <span className="relative flex h-2 w-2">
                {!pauseBackdropBlur ? (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                ) : null}
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              {t("s2.roomCore.open")}
            </span>
          )}

          {typeof onMinimize === "function" ? (
            <button
              type="button"
              onClick={onMinimize}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 transition-all duration-200 flex items-center justify-center shrink-0"
              title={t("s2.roomCore.minimizeRoom")}
              aria-label={t("s2.roomCore.minimizeRoom")}
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {typeof onRoomHeartTap === "function" ? (
            <button
              type="button"
              onClick={onRoomHeartTap}
              data-testid="room-engagement-heart-btn"
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border border-rose-200/80 bg-gradient-to-r from-rose-50 to-pink-50 hover:from-rose-100 hover:to-pink-100 active:scale-95 text-rose-600 shadow-sm transition-all duration-150 shrink-0"
              title={isRoomEngagementManager ? t("s2.roomCore.viewRoomEngagement") : t("s2.roomCore.tapHeartTitle")}
              aria-label={isRoomEngagementManager ? t("s2.roomCore.viewRoomEngagement") : t("s2.roomCore.tapHeart")}
            >
              <FamoHeartMark size={15} />
              <span className="text-[11px] font-bold tabular-nums leading-none">
                {formatCompactTapCount(roomLikeCount)}
              </span>
            </button>
          ) : null}

          {showGiftAudioPill ? (
            <GiftAudioControlPill compact pauseBackdropBlur={pauseBackdropBlur} />
          ) : null}

          <button
            type="button"
            onClick={handleLeaveClick}
            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition-all duration-300 hover:shadow-[0_0_15px_rgba(225,29,72,0.15)] group flex items-center justify-center shrink-0"
            title={t("s2.roomCore.leaveRoom")}
            aria-label={t("s2.roomCore.leaveRoom")}
          >
            <LogOut className="w-4 h-4 transition-transform" />
          </button>
        </div>
      </div>

      {largeGiftBanner && (
        <GiftActivityBanner
          largeGiftBanner={largeGiftBanner}
          onLargeGiftBannerClick={canClickGiftBanner ? onLargeGiftBannerClick : undefined}
        />
      )}

      <div
        dir={i18n.dir()}
        className={`relative shrink-0 px-2 py-1.5 sm:p-3 border-b border-slate-200/60 ${
          pauseBackdropBlur ? "bg-white/90" : "bg-white/60 backdrop-blur-lg shadow-[0_4px_20px_-10px_rgba(0,0,0,0.05)]"
        } flex items-center gap-1 sm:gap-2.5 overflow-x-auto whitespace-nowrap hide-scrollbar`}
      >
        {/* Room avatar — opens room card */}
        <button
          type="button"
          onClick={() => setShowRoomCard(true)}
          className="relative group shrink-0 w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center cursor-pointer border-2 border-white shadow-md hover:shadow-[0_0_20px_rgba(99,102,241,0.4)] hover:border-indigo-100 transition-all duration-300 hover:scale-105"
          title={t("s2.roomCore.roomInfo")}
          aria-label={t("s2.roomCore.roomInfo")}
        >
          <RoomAvatarMedia
            src={room?.avatar_url}
            alt={room?.title || t("s2.roomCore.roomInfo")}
            pauseVideo={pauseBackdropBlur}
            fallback={<Mic className="w-5 h-5 text-slate-500 group-hover:text-indigo-500 transition-colors" />}
          />
        </button>

        <div className="min-w-[44px] flex-1 overflow-hidden flex flex-col justify-center min-h-[36px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              data-testid="room-header-title-button"
              onClick={() => setShowRoomCard(true)}
              className="font-bold text-slate-800 truncate text-[13px] sm:text-[14px] leading-tight text-start hover:text-indigo-600 transition-colors min-w-0"
            >
              {room?.title}
            </button>
            <button
              type="button"
              data-testid="room-header-level-badge"
              data-level-tier={levelTier.id}
              onClick={() => setShowRoomCard(true)}
              title={t("s2.roomCore.roomLevel", { defaultValue: "Room Level" })}
              className={`shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full border text-[10px] font-black leading-none shadow-sm transition hover:brightness-105 active:scale-95 ${
                levelTier.pillClass || "bg-amber-500 text-white border-amber-300"
              }`}
            >
              <Star className="w-2.5 h-2.5 shrink-0" fill="currentColor" aria-hidden="true" />
              <span>
                {t("s2.roomCore.roomLevelShort", {
                  level: levelProgress.level,
                  defaultValue: `Lv.${levelProgress.level}`,
                })}
              </span>
            </button>
          </div>
          {room?.topic ? (
            <span className="text-[10px] sm:text-[11px] text-slate-500 truncate text-start leading-tight mt-0.5">
              {room.topic}
            </span>
          ) : null}
        </div>

        <div className="hidden sm:block h-8 w-px bg-slate-200/60 mx-0.5 shrink-0" />

        <PeopleInRoomButton
          people={currentPeopleRanked}
          pauseGpuEffects={pauseBackdropBlur}
          onClick={() => setShowPeople?.(true)}
        />

        {canModerate ? (
          <div className="relative shrink-0 group flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10">
            {!pauseBackdropBlur && pendingRequests.length > 0 ? (
              <div className="absolute inset-0 bg-blue-400/40 blur-md rounded-xl group-hover:bg-blue-400/60 transition-all duration-300 animate-pulse" />
            ) : null}
            <div className="relative z-10 w-full h-full [&>*]:!w-full [&>*]:!h-full [&_button]:!w-full [&_button]:!h-full [&_button]:!rounded-xl [&_button]:!p-0 [&_button]:!flex [&_button]:!items-center [&_button]:!justify-center">
              <MicRequestsButton
                count={pendingRequests.length}
                pauseGpuEffects={pauseBackdropBlur}
                onClick={() => setRequestsOpen?.((prev) => !prev)}
                className="!w-full !h-full !p-0 !flex !items-center !justify-center !rounded-xl"
              />
            </div>
          </div>
        ) : null}

        {canModerate && !pkSession && typeof setShowPkModal === "function" ? (
          <PkButton
            onClick={() => setShowPkModal(true)}
            disabled={pkBusy}
          />
        ) : null}

        <Button
          variant="outline"
          className={`relative shrink-0 h-9 w-9 sm:h-10 sm:w-10 rounded-xl ${
            pauseBackdropBlur
              ? "bg-amber-100 border border-yellow-300/60 text-yellow-900"
              : "bg-gradient-to-br from-yellow-100/50 via-amber-200/50 to-yellow-300/50 border border-yellow-300/50 text-yellow-900 shadow-[0_0_15px_rgba(251,191,36,0.3)] hover:shadow-[0_0_25px_rgba(251,191,36,0.5)] transition-all duration-300 hover:scale-110 backdrop-blur-md"
          } p-0 flex items-center justify-center group overflow-hidden`}
          onClick={() => setShowLeaderboard?.(true)}
          title={t("s2.roomCore.leaderboard")}
          aria-label={t("s2.roomCore.leaderboard")}
        >
          {!pauseBackdropBlur ? (
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/60 to-transparent -translate-x-full animate-shimmer" />
          ) : null}
          <span
            className={`text-lg sm:text-xl relative z-10 ${
              pauseBackdropBlur ? "" : "group-hover:animate-bounce drop-shadow-md"
            }`.trim()}
          >
            🏆
          </span>
        </Button>

        {canModerate ? (
          <Button
            variant="outline"
            className="shrink-0 h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-indigo-600 hover:border-indigo-200 hover:shadow-[0_0_15px_rgba(99,102,241,0.15)] transition-all duration-300 hover:rotate-90 p-0 flex items-center justify-center"
            onClick={openSettings}
            title={t("s2.roomCore.settings")}
            aria-label={t("s2.roomCore.settings")}
          >
            <Settings className="w-4 h-4 sm:w-5 sm:h-5" />
          </Button>
        ) : null}

        {myIncomingInvites.length > 0 ? (
          <div className="flex items-center gap-2 shrink-0 ms-1">
            {myIncomingInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center gap-2 bg-gradient-to-r from-indigo-50 to-blue-50 border border-indigo-100 shadow-sm px-3 py-1.5 rounded-xl animate-in fade-in zoom-in duration-300"
              >
                <span className="text-xs font-bold text-indigo-800 items-center gap-1.5 hidden sm:flex">
                  <span className="relative flex h-2 w-2">
                    {!pauseBackdropBlur ? (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75" />
                    ) : null}
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500" />
                  </span>
                  {t("s2.roomCore.micInvite")}
                </span>
                <Button
                  size="sm"
                  onClick={() => handleAcceptMyInvite?.(inv)}
                  className="h-7 text-xs gap-1 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white px-2.5 shadow-[0_0_10px_rgba(16,185,129,0.3)] hover:shadow-[0_0_15px_rgba(16,185,129,0.5)] transition-all duration-300 hover:scale-105 border-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {t("s2.roomCore.accept")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleRejectMyInvite?.(inv)}
                  className="h-7 text-xs gap-1 bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 hover:shadow-[0_0_10px_rgba(225,29,72,0.15)] transition-all duration-300 hover:scale-105 px-2.5"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  {t("s2.roomCore.reject")}
                </Button>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {activeGlobalMsg && (
        <GlobalMessageBanner
          activeGlobalMsg={activeGlobalMsg}
          onGlobalMsgClick={canClickGlobalMsg ? () => onGlobalMsgClick(activeGlobalMsg) : undefined}
        />
      )}
    </>
  );
}
