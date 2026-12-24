import React from "react";
import { useTranslation } from "react-i18next";
import { RoomEmojiAsset } from "./RoomChat.jsx";
import { XCircle, Mic, MicOff, Loader2, Lock } from "lucide-react";
import { ROOM_EMOJIS } from "@/lib/roomEmojis";
import { CosmeticAvatar, CosmeticBadge } from "@/features/inventory/CosmeticAppearance";

const FALLBACK_AVATAR =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
    <rect width="128" height="128" rx="64" fill="#f1f5f9"/>
    <circle cx="64" cy="52" r="22" fill="#cbd5e1"/>
    <path d="M24 112c8-22 28-34 40-34s32 12 40 34" fill="#cbd5e1"/>
  </svg>`);

function getSeatGridClass(seatCount) {
  if (seatCount <= 2) return "grid-cols-2";
  if (seatCount <= 4) return "grid-cols-2 sm:grid-cols-4 lg:grid-cols-2";
  if (seatCount <= 6) return "grid-cols-3";
  if (seatCount === 9) return "grid-cols-3";
  return "grid-cols-4 lg:grid-cols-3";
}

const ROOM_SEATS_KEYFRAMES = `
@keyframes seatEmojiPop {
  0% { transform: scale(0.3); opacity: 0; }
  60% { transform: scale(1.2); opacity: 1; }
  100% { transform: scale(1); opacity: 1; }
}
@keyframes emojiBounce {
  0%, 100% { transform: translateY(0) scale(1); }
  50% { transform: translateY(-6px) scale(1.08); }
}
@keyframes seatGiftGlow {
  0%, 100% {
    box-shadow: 0 0 0 1px rgba(251, 191, 36, 0.30), 0 0 8px rgba(245, 158, 11, 0.22);
  }
  50% {
    box-shadow: 0 0 0 1.5px rgba(253, 224, 71, 0.50), 0 0 12px rgba(245, 158, 11, 0.34);
  }
}
@media (prefers-reduced-motion: reduce) {
  .seat-gift-active-ring {
    animation: none !important;
  }
}
`;

const RoomSeatsStyles = React.memo(function RoomSeatsStyles() {
  return <style>{ROOM_SEATS_KEYFRAMES}</style>;
});

const RoomSeats = React.memo(function RoomSeats({
  loading,
  effectiveSeats,
  user,
  mutedUsers,
  activeSpeakers,
  pkUserSideMap,
  canModerate,
  canDirectSeatManage = canModerate,
  isOwner,
  room,
  micSeatRefs,
  removeFromMic,
  leaveMySeat,
  leaveSeatPending = false,
  toggleMicMute,
  isMicMuted = false,
  micChangePending = false,
  openSeatMenu,
  openUserCard,
  toast,
  micMode,
  takeSeat,
  requestMic,
  myPendingRequest = null,
  onCancelMicRequest,
  renderRoleBadge,
  micGiftTotals,
  micGiftTotalsReady,
  seatEmojiEffects,
  pauseBackdropBlur = false,
  appearanceMap = {},
  activeGiftSeats = {},
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || undefined;
  const seats = effectiveSeats || [];
  const seatCount = seats.length;
  const compactGrid = seatCount > 6;
  const gridClass = getSeatGridClass(seatCount);

  return (
    <div
      dir={i18n.dir()}
      data-room-seats-stage="true"
      className="shrink-0 bg-transparent border-b lg:border-b-0 lg:border-e border-white/20 flex flex-col lg:w-[312px] xl:w-[336px]"
    >
      <RoomSeatsStyles />
      <div className="min-h-0 max-h-[40vh] lg:max-h-none overflow-y-auto overscroll-contain p-2 sm:p-3">
        <div className={`grid ${gridClass} ${compactGrid ? "gap-1.5" : "gap-2"}`}>
          {loading
            ? null
            : seats.map((s) => {
                const person = s.occupant || null;
                let name = t("s2.roomCore.emptySeat");
                let avatar = FALLBACK_AVATAR;

                if (person) {
                  name =
                    person.display_name ||
                    person.full_name ||
                    person.raw_profile?.name ||
                    t("s2.roomCore.defaultUser");
                  avatar = person.avatar_url || FALLBACK_AVATAR;
                }

                const isMySeat = Boolean(
                  user?.id && s.user_id && String(s.user_id) === String(user.id)
                );
                const isSeatMuted = isMySeat
                  ? Boolean(isMicMuted || mutedUsers?.[String(s.user_id)])
                  : Boolean(mutedUsers?.[String(s.user_id)]);
                const isLocked = Boolean(s.locked);
                const speakerLevel = Number(activeSpeakers?.[s.user_id] || 0);
                const isSpeakingNow = speakerLevel > 0.04;
                const waveScale = 1 + Math.min(speakerLevel, 0.5) * 0.35;
                const pkSide = s.user_id ? pkUserSideMap?.get?.(String(s.user_id)) : null;
                const isHostUser = Boolean(
                  s.user_id && String(s.user_id) === String(room?.owner_user_id)
                );
                const roleBadgeEl = s.user_id ? renderRoleBadge?.(s.user_id) : null;
                const isModUser = Boolean(s.user_id && !isHostUser && roleBadgeEl);
                const activeEffect = (seatEmojiEffects || []).find(
                  (effect) => String(effect.userId) === String(s.user_id)
                );
                const activeEmojiMeta = activeEffect
                  ? ROOM_EMOJIS.find((emoji) => emoji.id === activeEffect.id) ||
                    ROOM_EMOJIS.find((emoji) => emoji.src === activeEffect.src)
                  : null;
                const seatUserId = s.user_id ? String(s.user_id) : "";
                const seatAppearance = seatUserId ? appearanceMap?.[seatUserId] || null : null;
                const giftSeatEntry = seatUserId ? activeGiftSeats?.[seatUserId] || null : null;
                const isGiftTargetActive = Boolean(giftSeatEntry);
                const giftBadgeIcon =
                  giftSeatEntry && typeof giftSeatEntry === "object"
                    ? giftSeatEntry.giftIcon ||
                      giftSeatEntry.gift_icon ||
                      giftSeatEntry.iconUrl ||
                      giftSeatEntry.icon_url ||
                      giftSeatEntry.icon ||
                      null
                    : null;
                const isGiftIconUrl =
                  typeof giftBadgeIcon === "string" &&
                  /^(https?:\/\/|\/|data:)/i.test(giftBadgeIcon);
                const seatAvatarImg =
                  !s.user_id && isLocked ? (
                    <div
                      data-testid={`room-seat-locked-avatar-${s.seat_no}`}
                      className={`relative z-10 rounded-full flex items-center justify-center bg-rose-500/20 border border-rose-300/60 text-rose-200 ring-2 ring-rose-300/40 shadow-lg ${
                        pauseBackdropBlur ? "" : "backdrop-blur-sm"
                      } ${
                        compactGrid
                          ? "w-6 h-6 sm:w-7 sm:h-7"
                          : "w-7 h-7 sm:w-8 sm:h-8"
                      }`}
                      aria-label={t("s2.roomCore.locked")}
                    >
                      <Lock className={compactGrid ? "w-3.5 h-3.5" : "w-4 h-4"} aria-hidden="true" />
                    </div>
                  ) : (
                    <img
                      src={avatar}
                      alt={name}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_AVATAR;
                      }}
                      className={`object-cover bg-white/30 relative z-10 rounded-full transition-all duration-150 ${
                        pauseBackdropBlur ? "" : "backdrop-blur-sm"
                      } ring-2 ring-white/60 shadow-lg ${
                        s.user_id
                          ? compactGrid
                            ? "w-10 h-10 sm:w-12 sm:h-12"
                            : "w-12 h-12 sm:w-14 sm:h-14"
                          : compactGrid
                            ? "w-6 h-6 sm:w-7 sm:h-7"
                            : "w-7 h-7 sm:w-8 sm:h-8"
                      } ${
                        isSpeakingNow
                          ? "ring-2 ring-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.6)]"
                          : isSeatMuted
                            ? "ring-2 ring-red-400/60"
                            : ""
                      }`}
                      style={
                        isSpeakingNow
                          ? {
                              boxShadow: `0 0 ${18 + speakerLevel * 28}px rgba(52,211,153,${
                                0.35 + speakerLevel * 0.45
                              })`,
                              transform: `scale(${1 + Math.min(speakerLevel, 0.35) * 0.18})`,
                            }
                          : undefined
                      }
                    />
                  );

                const handlePrimaryClick = () => {
                  if (isMySeat) {
                    openSeatMenu?.(s.seat_no);
                    return;
                  }
                  if (s.user_id) {
                    openUserCard?.(s.user_id);
                    return;
                  }
                  if (canDirectSeatManage) {
                    openSeatMenu?.(s.seat_no);
                    return;
                  }
                  if (isLocked) {
                    toast?.(`🔒 ${t("s2.roomCore.seatIsLocked").replace(/^🔒\s*/, '')}`, 1400);
                    return;
                  }
                  if (micMode === "open") {
                    takeSeat?.(s.seat_no);
                    return;
                  }
                  if (myPendingRequest) {
                    toast?.(t("s2.roomChat.requestSent"), 1200);
                    return;
                  }
                  if (typeof requestMic === "function") {
                    requestMic();
                  } else {
                    toast?.(t("s2.roomCore.requestMicFirst"), 1200);
                  }
                };

                return (
                  <div
                    key={`${s.room_id || "room"}_${s.seat_no}`}
                    data-seat-user-id={s.user_id ? String(s.user_id) : undefined}
                    className={`relative rounded-xl border ${
                      compactGrid ? "p-1" : "p-1.5"
                    } transition-all duration-300 ${
                      pauseBackdropBlur ? "" : "backdrop-blur-sm"
                    } ${
                      isGiftTargetActive
                        ? `seat-gift-active-ring ring-1 ring-amber-300/50 border-amber-300/60 shadow-[0_0_8px_rgba(245,158,11,0.22)] ${
                            pkSide === "A"
                              ? "bg-fuchsia-500/15"
                              : pkSide === "B"
                                ? "bg-cyan-500/15"
                                : "bg-amber-500/10"
                          }`
                        : pkSide === "A"
                          ? "bg-fuchsia-500/15 border-fuchsia-300/50 shadow-[0_0_12px_rgba(232,121,249,0.25)]"
                          : pkSide === "B"
                            ? "bg-cyan-500/15 border-cyan-300/50 shadow-[0_0_12px_rgba(34,211,238,0.25)]"
                            : pauseBackdropBlur
                              ? "bg-slate-900/65 border-white/25"
                              : "bg-slate-900/50 border-white/25 shadow-sm"
                    }`}
                    style={
                      isGiftTargetActive
                        ? { animation: "seatGiftGlow 1.3s ease-in-out infinite" }
                        : undefined
                    }
                    ref={(el) => {
                      if (s?.user_id && micSeatRefs?.current) {
                        const uid = String(s.user_id);
                        if (el) {
                          micSeatRefs.current[uid] = el;
                        } else if (!micSeatRefs.current[uid] || !micSeatRefs.current[uid].isConnected) {
                          delete micSeatRefs.current[uid];
                        }
                      }
                    }}
                  >
                    {/* Header controls — sibling buttons, NEVER nested inside another button */}
                    <div className="mb-1 flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <div className="text-[9px] text-white/70 shrink-0">#{s.seat_no}</div>
                        {s.user_id && roleBadgeEl ? (
                          <div
                            data-testid="seat-role-badge"
                            className="shrink-0 inline-flex items-center leading-none pointer-events-none [&_span]:px-1.5 [&_span]:py-0.5 [&_span]:text-[9px] [&_span]:leading-none"
                          >
                            {roleBadgeEl}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1">
                        {pkSide === "A" && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-fuchsia-100 text-fuchsia-700 border border-fuchsia-200">
                            A
                          </span>
                        )}
                        {pkSide === "B" && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-700 border border-cyan-200">
                            B
                          </span>
                        )}
                        {isLocked ? (
                          <span className="text-[9px] font-semibold px-1 py-0.5 rounded bg-rose-50 text-rose-600 border border-rose-200">
                            🔒
                          </span>
                        ) : null}

                        {isMySeat && typeof toggleMicMute === "function" ? (
                          <button
                            type="button"
                            onClick={toggleMicMute}
                            disabled={micChangePending}
                            aria-pressed={!isMicMuted}
                            className={`inline-flex h-5 w-5 items-center justify-center rounded-full border transition ${
                              isMicMuted
                                ? "border-amber-300 bg-amber-100 text-amber-800 hover:bg-amber-200"
                                : "border-emerald-300 bg-emerald-500 text-white hover:bg-emerald-600"
                            }`}
                            title={isMicMuted ? t("s2.roomChat.unmute") : t("s2.roomChat.mute")}
                            aria-label={
                              isMicMuted
                                ? t("s2.roomChat.unmuteMicAria")
                                : t("s2.roomChat.muteMicAria")
                            }
                          >
                            {micChangePending ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : isMicMuted ? (
                              <MicOff className="w-3 h-3" />
                            ) : (
                              <Mic className="w-3 h-3" />
                            )}
                          </button>
                        ) : null}

                        {canModerate &&
                        s.user_id &&
                        !isMySeat &&
                        (isOwner || String(s.user_id) !== String(room?.owner_user_id)) ? (
                          <button
                            type="button"
                            onClick={() => removeFromMic?.(s.user_id)}
                            className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition"
                            title={t("s2.roomCore.removeFromMic")}
                            aria-label={t("s2.roomCore.removeFromMic")}
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        ) : null}

                        {isMySeat ? (
                          <button
                            type="button"
                            onClick={() => leaveMySeat?.(s.seat_no)}
                            disabled={leaveSeatPending}
                            aria-busy={leaveSeatPending}
                            className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition"
                            title={
                              leaveSeatPending
                                ? t("s2.roomCore.leavingSeat")
                                : t("s2.roomCore.leaveSeat")
                            }
                            aria-label={t("s2.roomCore.leaveSeat")}
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {/* Primary seat button — pure non-interactive contents inside */}
                    <button
                      type="button"
                      className="w-full text-center cursor-pointer"
                      onClick={handlePrimaryClick}
                      title={
                        isMySeat
                          ? t("s2.roomCore.openSeatMenu")
                          : s.user_id
                            ? t("s2.roomCore.openUserCard")
                            : ""
                      }
                    >
                      <div className="flex flex-col items-center text-center">
                        <div className="relative flex items-center justify-center shrink-0" data-seat-avatar="true">
                          {activeEffect ? (
                            <div
                              key={activeEffect.id}
                              className="absolute inset-0 flex items-center justify-center pointer-events-none z-20"
                            >
                              <RoomEmojiAsset
                                src={activeEffect.src}
                                alt={activeEmojiMeta?.label || t("s2.roomCore.reaction")}
                                className={`w-16 h-16 object-contain ${
                                  pauseBackdropBlur ? "" : "drop-shadow-lg"
                                }`}
                                style={{
                                  animation: `seatEmojiPop 0.3s ease-out forwards, ${
                                    activeEffect.animation || "emojiBounce 0.8s ease-in-out infinite"
                                  }`,
                                  transform: activeEffect.flip ? "scaleX(-1)" : undefined,
                                }}
                              />
                            </div>
                          ) : null}

                          {isSpeakingNow ? (
                            pauseBackdropBlur ? (
                              <span className="absolute inset-0 rounded-full border-2 border-emerald-400/75 pointer-events-none" />
                            ) : (
                              <>
                                <span
                                  className="absolute inset-0 rounded-full border-2 border-emerald-400/70 animate-ping pointer-events-none"
                                  style={{
                                    transform: `scale(${waveScale})`,
                                    animationDuration: "900ms",
                                  }}
                                />
                                <span
                                  className="absolute inset-0 rounded-full border border-emerald-300/60 pointer-events-none"
                                  style={{
                                    transform: `scale(${1.08 + Math.min(speakerLevel, 0.4) * 0.22})`,
                                    boxShadow: `0 0 ${16 + speakerLevel * 26}px rgba(52,211,153,${
                                      0.25 + speakerLevel * 0.35
                                    })`,
                                  }}
                                />
                              </>
                            )
                          ) : null}

                          {s.user_id ? (
                            <CosmeticAvatar size="seat" appearance={seatAppearance}>
                              {seatAvatarImg}
                            </CosmeticAvatar>
                          ) : (
                            seatAvatarImg
                          )}

                          {isSpeakingNow ? (
                            <div
                              className={`absolute -top-2 left-1/2 -translate-x-1/2 flex items-end gap-[2px] px-1.5 py-1 rounded-full ${
                                pauseBackdropBlur ? "bg-black/75" : "bg-black/45 backdrop-blur-sm"
                              } z-20 pointer-events-none`}
                            >
                              {[0, 1, 2, 3].map((i) => {
                                const heights = [
                                  6 + speakerLevel * 14,
                                  10 + speakerLevel * 18,
                                  7 + speakerLevel * 12,
                                  12 + speakerLevel * 20,
                                ];
                                return (
                                  <span
                                    key={i}
                                    className="w-[3px] rounded-full bg-emerald-400 transition-all duration-150"
                                    style={{ height: `${heights[i]}px` }}
                                  />
                                );
                              })}
                            </div>
                          ) : null}

                          {isSeatMuted && s.user_id ? (
                            <div className="absolute -bottom-1 -end-1 z-20 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center border-2 border-white shadow-md pointer-events-none">
                              <MicOff className="w-3 h-3" />
                            </div>
                          ) : null}
                        </div>

                        <div className="mt-1 w-full text-xs sm:text-sm truncate flex items-center justify-center gap-0.5">
                          <span
                            className={`min-w-0 max-w-[64px] truncate text-[11px] ${
                              pauseBackdropBlur ? "" : "drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]"
                            } ${
                              !s.user_id
                                ? isLocked
                                  ? "text-rose-200 font-semibold"
                                  : "text-white/80 font-semibold"
                                : isHostUser
                                  ? "text-amber-300 font-black"
                                  : isModUser
                                    ? "text-blue-300 font-bold"
                                    : "text-white font-semibold"
                            }`}
                          >
                            {s.user_id ? name : isLocked ? t("s2.roomCore.locked") : t("s2.roomCore.emptySeat")}
                          </span>
                          {s.user_id ? (
                            <CosmeticBadge
                              className="cosmetic-badge--seat"
                              appearance={seatAppearance}
                            />
                          ) : null}
                        </div>

                        {s.user_id && micGiftTotalsReady ? (
                          <div
                            className={`mt-0.5 text-[10px] font-bold text-amber-300 ${
                              pauseBackdropBlur ? "" : "drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]"
                            } flex items-center justify-center gap-1`}
                          >
                            <span>💰</span>
                            <span>
                              {(micGiftTotals?.[s.user_id] || 0).toLocaleString(locale)}
                            </span>
                          </div>
                        ) : (
                          <div className="mt-1 h-[16px]" />
                        )}
                      </div>
                    </button>

                    {isGiftTargetActive ? (
                      <span
                        data-testid="seat-active-gift-badge"
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-1 end-1 z-20 inline-flex h-8 min-w-[32px] items-center justify-center rounded-full border border-white/30 bg-slate-950/80 px-1 text-base font-bold text-white shadow-md"
                      >
                        {isGiftIconUrl ? (
                          <img src={giftBadgeIcon} alt="" className="w-6 h-6 object-contain" />
                        ) : (
                          <span>{giftBadgeIcon || "✨"}</span>
                        )}
                      </span>
                    ) : null}
                  </div>
                );
              })}
        </div>

        {!canDirectSeatManage && myPendingRequest && typeof onCancelMicRequest === "function" ? (
          <div
            className={`mt-2 flex items-center justify-between gap-2 rounded-xl border border-amber-300/40 ${
              pauseBackdropBlur ? "bg-amber-900/60" : "bg-amber-500/20 backdrop-blur-sm"
            } px-2.5 py-1.5 text-xs text-amber-100`}
          >
            <span className="truncate font-medium">{t("s2.roomChat.requestSent")}</span>
            <button
              type="button"
              onClick={() => onCancelMicRequest(myPendingRequest)}
              className="shrink-0 rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-white transition"
            >
              {t("s2.roomModals.cancelMyRequest")}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
});

export default RoomSeats;
