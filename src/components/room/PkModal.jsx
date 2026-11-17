import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, Swords, Crown, Trophy, Flame, Gift, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DEFAULT_AVATAR = "/default-avatar.svg";

function getDisplayName(userLike, t) {
  return (
    userLike?.display_name ||
    userLike?.name ||
    userLike?.username ||
    t("s2.roomModals.defaultUser")
  );
}

function getSecondaryLabel(userLike, seatNo, t) {
  return (
    userLike?.profile_id ||
    userLike?.vip_id ||
    userLike?.public_id ||
    t("s2.roomModals.seatNumber", { seatNo })
  );
}

export function getLocalizedPkError(error, t) {
  const code = String(
    error?.error_code || error?.error || error?.message || error || ""
  ).toLowerCase();
  if (code.includes("invalid_pk_duration")) return t("s2.liveRoom.invalidPkDuration");
  if (code.includes("pk_already_active")) return t("s2.roomModals.pkErrAlreadyActive");
  if (code.includes("not_authorized") || code.includes("room_management_required")) {
    return t("s2.roomModals.pkErrUnauthorized");
  }
  if (code.includes("participant")) return t("s2.roomModals.pkErrInvalidParticipants");
  if (code.includes("not_found")) return t("s2.roomModals.pkErrSessionNotFound");
  return t("s2.liveRoom.failedStartPk");
}

export function PkHudCard({
  pkSession,
  pkScores = { A: 0, B: 0 },
  pkSideA = [],
  pkSideB = [],
  pkRemainingLabel = "00:00",
  pkRemainingMs = null,
  mvpA = null,
  mvpB = null,
  canModerate = false,
  pkBusy = false,
  onStartPendingPk,
  onCancelPk,
  onFinishPk,
  onOpenUserCard,
  onSendGiftToUser,
  fallbackAvatar = DEFAULT_AVATAR,
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || undefined;
  const [pendingMinutesInput, setPendingMinutesInput] = useState("5");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [startError, setStartError] = useState("");

  useEffect(() => {
    setConfirmCancel(false);
    setStartError("");
  }, [pkSession?.id, pkSession?.status]);

  if (!pkSession) return null;

  const scoreA = Number(pkScores?.A ?? pkSession?.score_a ?? 0);
  const scoreB = Number(pkScores?.B ?? pkSession?.score_b ?? 0);
  const totalScore = scoreA + scoreB;
  const percentA =
    totalScore <= 0 ? 50 : Math.max(8, Math.min(92, Math.round((scoreA / totalScore) * 100)));
  const percentB = 100 - percentA;
  const leadSide = scoreA > scoreB ? "A" : scoreB > scoreA ? "B" : null;
  const isUrgent =
    pkSession.status === "live" &&
    typeof pkRemainingMs === "number" &&
    pkRemainingMs > 0 &&
    pkRemainingMs <= 30000;

  const handlePendingStart = () => {
    const mins = parseInt(String(pendingMinutesInput || "").trim(), 10);
    if (!Number.isInteger(mins) || mins < 1 || mins > 60) {
      setStartError(t("s2.liveRoom.invalidPkDuration"));
      return;
    }
    setStartError("");
    onStartPendingPk?.(mins);
  };

  const renderPlayerChip = (p, side) => {
    const isA = side === "A";
    const name = p.display_name || p.name || t("s2.liveRoom.defaultUser");
    return (
      <div
        key={p.id || p.user_id}
        className={`flex items-center gap-1.5 rounded-xl border p-1 shadow-sm w-full backdrop-blur-sm ${
          isA
            ? "border-fuchsia-200/70 bg-white/90"
            : "border-cyan-200/70 bg-white/90"
        }`}
      >
        <button
          type="button"
          onClick={() => onOpenUserCard?.(p.user_id)}
          title={t("s2.liveRoom.openUserCard")}
          className="flex items-center gap-1.5 min-w-0 flex-1 text-start hover:opacity-85 transition"
        >
          <img
            src={p.avatar_url || fallbackAvatar}
            onError={(e) => {
              e.currentTarget.src = fallbackAvatar;
            }}
            alt={name}
            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover shrink-0 ring-2 ${
              isA ? "ring-fuchsia-200" : "ring-cyan-200"
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[11px] font-bold text-slate-800">{name}</div>
            {p.seat_no ? (
              <div
                className={`text-[9px] font-bold ${
                  isA ? "text-fuchsia-600" : "text-cyan-700"
                }`}
              >
                #{p.seat_no}
              </div>
            ) : null}
          </div>
        </button>

        {typeof onSendGiftToUser === "function" ? (
          <button
            type="button"
            onClick={() =>
              onSendGiftToUser({
                id: p.user_id,
                name,
                username: name,
                avatar_url: p.avatar_url || fallbackAvatar,
              })
            }
            title={t("s2.liveRoom.sendGift")}
            aria-label={t("s2.liveRoom.sendGift")}
            className="shrink-0 w-7 h-7 rounded-full bg-gradient-to-b from-pink-500 to-rose-600 text-white flex items-center justify-center shadow hover:scale-105 active:scale-95 transition"
          >
            <Gift className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>
    );
  };

  return (
    <section
      dir={i18n.dir()}
      aria-label={t("s2.liveRoom.pkLabel")}
      className="shrink-0 mx-2 sm:mx-4 mt-1.5 mb-1 z-20 rounded-2xl p-2 sm:p-2.5 bg-white/85 backdrop-blur-xl border border-white/80 shadow-lg"
    >
      {/* Top Bar: Side A score | VS + Countdown | Side B score */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-100 border border-fuchsia-200 px-2 py-0.5 text-[10px] font-black text-fuchsia-700 shrink-0">
            {leadSide === "A" ? <Crown className="w-3 h-3 text-amber-500" /> : null}
            {t("s2.liveRoom.sideA")}
          </span>
          <span className="text-base sm:text-xl font-black text-fuchsia-700 tabular-nums truncate">
            {scoreA.toLocaleString(locale)}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="px-2 py-0.5 rounded-full bg-slate-900 text-amber-400 text-[10px] font-black tracking-wider flex items-center gap-1 shadow">
            <Swords className="w-3 h-3" />
            <span>{t("s2.liveRoom.vs")}</span>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums border ${
              isUrgent
                ? "bg-rose-50 text-rose-600 border-rose-300 animate-pulse"
                : "bg-slate-100 text-slate-700 border-slate-200"
            }`}
          >
            {pkSession.status === "live"
              ? pkRemainingLabel
              : t(`s2.liveRoom.pkStatus_${pkSession.status}`)}
          </span>
        </div>

        <div className="flex items-center justify-end gap-1.5 min-w-0">
          <span className="text-base sm:text-xl font-black text-cyan-700 tabular-nums truncate">
            {scoreB.toLocaleString(locale)}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-cyan-100 border border-cyan-200 px-2 py-0.5 text-[10px] font-black text-cyan-700 shrink-0">
            {leadSide === "B" ? <Crown className="w-3 h-3 text-amber-500" /> : null}
            {t("s2.liveRoom.sideB")}
          </span>
        </div>
      </div>

      {/* Animated Progress Bar */}
      <div className="relative h-2.5 w-full rounded-full overflow-hidden bg-slate-200 flex mb-2 shadow-inner">
        <div
          className="h-full bg-gradient-to-r from-fuchsia-600 via-pink-500 to-fuchsia-400 transition-all duration-500 ease-out"
          style={{ width: `${percentA}%` }}
        />
        <div
          className="h-full bg-gradient-to-l from-cyan-600 via-sky-500 to-cyan-400 transition-all duration-500 ease-out"
          style={{ width: `${percentB}%` }}
        />
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-white shadow flex items-center justify-center transition-all duration-500 pointer-events-none"
          style={{ left: i18n.dir() === "rtl" ? `${percentB}%` : `${percentA}%` }}
        >
          <Flame className="w-2 h-2 text-white" />
        </div>
      </div>

      {/* Players & MVPs */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1 min-w-0">
          {pkSideA.length === 0 ? (
            <div className="text-[10px] text-fuchsia-500 text-center py-1 rounded-lg border border-dashed border-fuchsia-200">
              {t("s2.liveRoom.noPlayer")}
            </div>
          ) : (
            pkSideA.map((p) => renderPlayerChip(p, "A"))
          )}
          {mvpA ? (
            <div className="flex items-center gap-1 text-[10px] text-fuchsia-700 bg-fuchsia-50/90 rounded-lg px-1.5 py-0.5 truncate">
              <Crown className="w-3 h-3 text-amber-500 shrink-0" />
              <span className="font-bold shrink-0">{t("s2.roomModals.pkMvpSupporter")}:</span>
              <span className="truncate font-semibold">{mvpA.name}</span>
            </div>
          ) : null}
        </div>

        <div className="space-y-1 min-w-0">
          {pkSideB.length === 0 ? (
            <div className="text-[10px] text-cyan-600 text-center py-1 rounded-lg border border-dashed border-cyan-200">
              {t("s2.liveRoom.noPlayer")}
            </div>
          ) : (
            pkSideB.map((p) => renderPlayerChip(p, "B"))
          )}
          {mvpB ? (
            <div className="flex items-center gap-1 text-[10px] text-cyan-700 bg-cyan-50/90 rounded-lg px-1.5 py-0.5 truncate">
              <Crown className="w-3 h-3 text-amber-500 shrink-0" />
              <span className="font-bold shrink-0">{t("s2.roomModals.pkMvpSupporter")}:</span>
              <span className="truncate font-semibold">{mvpB.name}</span>
            </div>
          ) : null}
        </div>
      </div>

      {/* Mod / Owner Inline Controls (styled in-app controls, no browser dialogs) */}
      {canModerate && (pkSession.status === "pending" || pkSession.status === "live") ? (
        <div className="mt-2 pt-1.5 border-t border-slate-200/70 flex flex-wrap items-center justify-center gap-2">
          {pkSession.status === "pending" ? (
            <>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  value={pendingMinutesInput}
                  onChange={(e) => {
                    setPendingMinutesInput(e.target.value.replace(/\D/g, "").slice(0, 2));
                    setStartError("");
                  }}
                  aria-label={t("s2.roomModals.durationMinutes")}
                  className="w-14 h-7 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-slate-800 text-center"
                />
                <Button
                  size="sm"
                  onClick={handlePendingStart}
                  disabled={pkBusy}
                  className="h-7 rounded-full px-3 text-xs font-bold bg-slate-900 text-white hover:bg-slate-800"
                >
                  {t("s2.liveRoom.startPk")}
                </Button>
              </div>
              {startError ? (
                <span className="text-[11px] font-semibold text-rose-600">{startError}</span>
              ) : null}
            </>
          ) : null}

          {!confirmCancel ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setConfirmCancel(true)}
              disabled={pkBusy}
              className="h-7 rounded-full px-3 text-xs font-bold border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-600"
            >
              {pkSession.status === "live"
                ? t("s2.roomModals.pkEndNow")
                : t("s2.liveRoom.cancelPk")}
            </Button>
          ) : (
            <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-full px-2.5 py-0.5">
              <span className="text-[11px] font-bold text-rose-700">
                {t("s2.roomModals.pkConfirmEnd")}
              </span>
              <button
                type="button"
                disabled={pkBusy}
                onClick={() => {
                  setConfirmCancel(false);
                  if (pkSession.status === "live" && typeof onFinishPk === "function") {
                    onFinishPk();
                  } else {
                    onCancelPk?.();
                  }
                }}
                className="text-[11px] font-black text-rose-700 underline px-1"
              >
                {t("s2.roomCore.ok")}
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                className="text-[11px] font-semibold text-slate-600 px-1"
              >
                {t("s2.roomModals.cancel")}
              </button>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

export function PkResultCardModal({
  open,
  resultData,
  canModerate = false,
  onClose,
  onRematch,
  onOpenUserCard,
  fallbackAvatar = DEFAULT_AVATAR,
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || undefined;

  if (!open || !resultData) return null;

  const scoreA = Number(resultData.scoreA || 0);
  const scoreB = Number(resultData.scoreB || 0);
  const winnerSide =
    resultData.winnerSide || (scoreA > scoreB ? "A" : scoreB > scoreA ? "B" : "draw");
  const isDraw = winnerSide === "draw";
  const isSideAWinner = winnerSide === "A";
  const isSideBWinner = winnerSide === "B";
  const scoreDiff = Math.abs(scoreA - scoreB);

  const mvpA = (resultData.topSupportersA || resultData.mvpSideA || []).slice(0, 3);
  const mvpB = (resultData.topSupportersB || resultData.mvpSideB || []).slice(0, 3);

  const renderSupporterList = (list, accentClass) => {
    if (!list.length) return null;
    return (
      <div className="mt-2 pt-2 border-t border-slate-100 space-y-1">
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 text-center">
          {t("s2.roomModals.pkTopSupporters")}
        </div>
        {list.map((sup, idx) => (
          <button
            key={sup.user_id || idx}
            type="button"
            onClick={() => sup.user_id && onOpenUserCard?.(sup.user_id)}
            className="w-full flex items-center gap-1.5 rounded-xl bg-slate-50/90 hover:bg-slate-100 px-2 py-1 text-start transition"
          >
            <span className="text-[11px] font-black shrink-0">
              {idx === 0 ? "🥇" : idx === 1 ? "🥈" : "🥉"}
            </span>
            <img
              src={sup.avatar_url || fallbackAvatar}
              onError={(e) => {
                e.currentTarget.src = fallbackAvatar;
              }}
              alt={sup.name || t("s2.roomModals.defaultUser")}
              className="w-6 h-6 rounded-full object-cover shrink-0 border border-white"
            />
            <span className="text-[11px] font-bold text-slate-800 truncate flex-1">
              {sup.name || sup.display_name || t("s2.roomModals.defaultUser")}
            </span>
            <span className={`text-[10px] font-black tabular-nums shrink-0 ${accentClass}`}>
              {Number(sup.coins || sup.total_coins || 0).toLocaleString(locale)}
            </span>
          </button>
        ))}
      </div>
    );
  };

  return (
    <div
      dir={i18n.dir()}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-300"
      onClick={onClose}
    >
      <div className="absolute w-[80vw] h-[80vw] max-w-[400px] max-h-[400px] bg-gradient-to-tr from-fuchsia-500/30 via-amber-400/20 to-cyan-500/30 blur-[80px] rounded-full animate-pulse pointer-events-none" />

      <div
        className="w-full max-w-[400px] sm:max-w-md overflow-hidden rounded-[32px] bg-white/95 backdrop-blur-md shadow-[0_0_50px_rgba(0,0,0,0.45)] border border-white/40 relative animate-in zoom-in-95 duration-500 max-h-[90dvh] flex flex-col"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-fuchsia-50 via-amber-50/40 to-cyan-50 text-center shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label={t("s2.roomModals.close")}
            className="absolute top-3 end-3 w-8 h-8 rounded-full bg-black/5 hover:bg-slate-200/70 flex items-center justify-center text-slate-600 transition"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md mb-1.5">
            {isDraw ? <Swords className="w-6 h-6" /> : <Trophy className="w-6 h-6" />}
          </div>

          <h2 className="text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-fuchsia-600 via-amber-600 to-cyan-600">
            {t("s2.roomModals.pkResultTitle")}
          </h2>
        </div>

        <div className="p-4 sm:p-5 bg-slate-50/40 relative overflow-y-auto flex-1">
          <div className="flex flex-col items-center gap-1.5 mb-4">
            <div
              className={`inline-flex items-center gap-2 rounded-full px-6 py-2 text-white font-extrabold text-base sm:text-lg border shadow-[0_0_20px_rgba(34,211,238,0.35)] ${
                isDraw
                  ? "bg-gradient-to-r from-slate-500 to-slate-600 border-slate-300"
                  : isSideAWinner
                    ? "bg-gradient-to-r from-fuchsia-500 to-purple-600 border-fuchsia-300/60"
                    : "bg-gradient-to-r from-cyan-500 to-blue-600 border-cyan-300/60"
              }`}
            >
              {!isDraw ? <Crown className="w-5 h-5 text-amber-300" /> : null}
              <span>
                {isDraw
                  ? t("s2.roomModals.pkDrawBanner")
                  : t("s2.roomModals.pkWinnerSideBanner", { side: winnerSide })}
              </span>
            </div>

            <div className="text-xs font-bold text-slate-600 bg-white border border-slate-200 rounded-full px-3 py-0.5 shadow-sm">
              {isDraw
                ? t("s2.roomModals.pkTieScore")
                : t("s2.roomModals.pkScoreDiff", { diff: scoreDiff.toLocaleString(locale) })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-4">
            {/* Side A Score */}
            <div
              className={`relative rounded-[24px] p-4 text-center shadow-sm overflow-hidden ${
                isDraw
                  ? "border border-slate-200 bg-white"
                  : isSideAWinner
                    ? "border-2 border-fuchsia-400 bg-gradient-to-b from-white to-fuchsia-100/70 shadow-[0_0_25px_rgba(217,70,239,0.22)]"
                    : "border border-fuchsia-200 bg-gradient-to-b from-white to-fuchsia-50/80"
              }`}
            >
              <div
                className={`mx-auto mb-2 inline-flex items-center gap-1 rounded-full px-3 py-1 font-bold text-[10px] sm:text-xs shadow-sm ${
                  isDraw
                    ? "border border-slate-200 bg-slate-50 text-slate-500"
                    : isSideAWinner
                      ? "border border-fuchsia-200 bg-fuchsia-50 text-fuchsia-700"
                      : "border border-fuchsia-100 bg-fuchsia-50/80 text-fuchsia-600"
                }`}
              >
                {isDraw
                  ? t("s2.roomModals.pkBadgeDraw")
                  : isSideAWinner
                    ? t("s2.roomModals.pkBadgeWinner")
                    : t("s2.roomModals.pkBadgeRunnerUp")}
              </div>
              <div className="font-black tracking-widest text-xs sm:text-sm mb-1 text-fuchsia-900">
                {t("s2.roomModals.sideAUpper")}
              </div>
              <div className="text-3xl sm:text-4xl leading-none font-black text-transparent bg-clip-text bg-gradient-to-b from-fuchsia-500 to-fuchsia-700 tabular-nums">
                {scoreA.toLocaleString(locale)}
              </div>
            </div>

            {/* Side B Score */}
            <div
              className={`relative rounded-[24px] p-4 text-center shadow-sm overflow-hidden ${
                isDraw
                  ? "border border-slate-200 bg-white"
                  : isSideBWinner
                    ? "border-2 border-cyan-400 bg-gradient-to-b from-white to-cyan-100/60 shadow-[0_0_25px_rgba(34,211,238,0.24)]"
                    : "border border-cyan-200 bg-gradient-to-b from-white to-cyan-50/70"
              }`}
            >
              <div
                className={`mx-auto mb-2 inline-flex items-center gap-1 rounded-full px-3 py-1 font-bold text-[10px] sm:text-xs shadow-sm ${
                  isDraw
                    ? "border border-slate-200 bg-slate-50 text-slate-500"
                    : isSideBWinner
                      ? "border border-cyan-200 bg-cyan-50 text-cyan-700"
                      : "border border-cyan-100 bg-cyan-50/80 text-cyan-600"
                }`}
              >
                {isDraw
                  ? t("s2.roomModals.pkBadgeDraw")
                  : isSideBWinner
                    ? t("s2.roomModals.pkBadgeWinner")
                    : t("s2.roomModals.pkBadgeRunnerUp")}
              </div>
              <div className="font-black tracking-widest text-xs sm:text-sm mb-1 text-cyan-900">
                {t("s2.roomModals.sideBUpper")}
              </div>
              <div className="text-3xl sm:text-4xl leading-none font-black text-transparent bg-clip-text bg-gradient-to-b from-cyan-400 to-cyan-600 tabular-nums">
                {scoreB.toLocaleString(locale)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-5">
            <div className="rounded-[24px] border border-fuchsia-100 bg-white/90 p-3 shadow-sm">
              <div className="text-fuchsia-800 text-xs sm:text-sm font-black mb-2 text-center">
                {t("s2.roomModals.sideAPlayers")}
              </div>
              <div className="space-y-2 max-h-[120px] overflow-y-auto">
                {(resultData.sideAPlayers || []).map((player, idx) => (
                  <div
                    key={`${player.user_id || player.id || idx}-A`}
                    className="flex items-center gap-2 rounded-2xl border border-fuchsia-50 bg-fuchsia-50/20 p-1.5"
                  >
                    <div className="relative shrink-0">
                      <img
                        src={player.avatar_url || fallbackAvatar}
                        alt={player.display_name || t("s2.roomModals.defaultUser")}
                        className="w-9 h-9 rounded-full object-cover border-2 border-white shadow-sm"
                        onError={(e) => {
                          e.currentTarget.src = fallbackAvatar;
                        }}
                      />
                      <div className="absolute -bottom-1 -end-1 text-xs drop-shadow-md">
                        {isDraw ? "🤝" : isSideAWinner ? "🏆" : "🥈"}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1 text-start">
                      <div className="text-slate-800 font-bold text-[11px] truncate">
                        {player.display_name || player.name || t("s2.roomModals.defaultUser")}
                      </div>
                      <div className="text-slate-400 text-[9px] font-medium">
                        {t("s2.roomModals.seatHash", { seatNo: player.seat_no })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {renderSupporterList(mvpA, "text-fuchsia-700")}
            </div>

            <div className="rounded-[24px] border border-cyan-100 bg-white/90 p-3 shadow-sm">
              <div className="text-cyan-900 text-xs sm:text-sm font-black mb-2 text-center">
                {t("s2.roomModals.sideBPlayers")}
              </div>
              <div className="space-y-2 max-h-[120px] overflow-y-auto">
                {(resultData.sideBPlayers || []).map((player, idx) => (
                  <div
                    key={`${player.user_id || player.id || idx}-B`}
                    className="flex items-center gap-2 rounded-2xl border border-cyan-50 bg-cyan-50/20 p-1.5"
                  >
                    <div className="relative shrink-0">
                      <img
                        src={player.avatar_url || fallbackAvatar}
                        alt={player.display_name || t("s2.roomModals.defaultUser")}
                        className="w-9 h-9 rounded-full object-cover border-2 border-white shadow-sm"
                        onError={(e) => {
                          e.currentTarget.src = fallbackAvatar;
                        }}
                      />
                      <div className="absolute -bottom-1 -end-1 text-xs drop-shadow-md">
                        {isDraw ? "🤝" : isSideBWinner ? "🏆" : "🥈"}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1 text-start">
                      <div className="text-slate-800 font-bold text-[11px] truncate">
                        {player.display_name || player.name || t("s2.roomModals.defaultUser")}
                      </div>
                      <div className="text-slate-400 text-[9px] font-medium">
                        {t("s2.roomModals.seatHash", { seatNo: player.seat_no })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {renderSupporterList(mvpB, "text-cyan-700")}
            </div>
          </div>

          <div className={`grid ${canModerate && typeof onRematch === "function" ? "grid-cols-2" : "grid-cols-1"} gap-3`}>
            <button
              type="button"
              onClick={onClose}
              className="h-12 rounded-[20px] border-2 border-slate-200 bg-white text-slate-700 text-sm font-bold hover:bg-slate-50 transition-all active:scale-95"
            >
              {t("s2.roomModals.close")}
            </button>

            {canModerate && typeof onRematch === "function" ? (
              <button
                type="button"
                onClick={onRematch}
                className="h-12 rounded-[20px] bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white text-sm font-bold shadow-[0_4px_15px_rgba(168,85,247,0.4)] hover:shadow-[0_6px_20px_rgba(168,85,247,0.6)] transition-all active:scale-95 px-3"
              >
                {t("s2.roomModals.pkRematch")}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PkModal({
  open,
  onClose,
  pkBusy = false,
  pkError = null,
  pkMode = "1v1",
  setPkMode,
  pkSeatsA = [],
  setPkSeatsA,
  pkSeatsB = [],
  setPkSeatsB,
  setPkSeatA,
  setPkSeatB,
  pkDuration = 5,
  setPkDuration,
  occupiedPkEligibleSeats = [],
  togglePkSeat,
  getRequiredPkTeamSize,
  fallbackAvatar = DEFAULT_AVATAR,
  onCreatePk,
}) {
  const { t, i18n } = useTranslation();
  const [vpHeight, setVpHeight] = useState(() =>
    typeof window !== "undefined" && window.visualViewport
      ? window.visualViewport.height
      : typeof window !== "undefined"
        ? window.innerHeight
        : 800
  );
  const [vpTop, setVpTop] = useState(() =>
    typeof window !== "undefined" && window.visualViewport
      ? window.visualViewport.offsetTop
      : 0
  );
  const [durationInput, setDurationInput] = useState(() =>
    String(Math.max(1, Math.min(60, Math.floor(Number(pkDuration) || 5))))
  );
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    if (open) {
      const normalized = Math.max(1, Math.min(60, Math.floor(Number(pkDuration) || 5)));
      setDurationInput(String(normalized));
      setLocalError("");
    }
  }, [open, pkDuration]);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;

    const update = () => {
      const vv = window.visualViewport;
      if (vv) {
        setVpHeight(vv.height);
        setVpTop(vv.offsetTop);
      } else {
        setVpHeight(window.innerHeight);
        setVpTop(0);
      }
    };

    update();
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener("resize", update);
      vv.addEventListener("scroll", update);
    } else {
      window.addEventListener("resize", update);
    }
    return () => {
      if (vv) {
        vv.removeEventListener("resize", update);
        vv.removeEventListener("scroll", update);
      } else {
        window.removeEventListener("resize", update);
      }
    };
  }, [open]);

  if (!open) return null;

  const eligibleSeats = (occupiedPkEligibleSeats || []).filter(
    (seat) => !seat?.occupant?.is_demo_visitor && !seat?.is_demo_visitor
  );

  const requiredCount =
    typeof getRequiredPkTeamSize === "function" ? getRequiredPkTeamSize(pkMode) : 1;

  const handleModeChange = (e) => {
    setPkMode?.(e.target.value);
    setPkSeatsA?.([]);
    setPkSeatsB?.([]);
    setPkSeatA?.("");
    setPkSeatB?.("");
  };

  const handleDurationChange = (e) => {
    const clean = String(e.target.value || "").replace(/\D/g, "").slice(0, 2);
    setDurationInput(clean);
    setLocalError("");
    const parsed = parseInt(clean, 10);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 60) {
      setPkDuration?.(parsed);
    }
  };

  const handleCreateSubmit = () => {
    const parsed = parseInt(String(durationInput || "").trim(), 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 60) {
      setLocalError(t("s2.liveRoom.invalidPkDuration"));
      return;
    }
    setLocalError("");
    setPkDuration?.(parsed);
    onCreatePk?.(parsed);
  };

  const resolvedError =
    localError || (pkError ? getLocalizedPkError(pkError, t) : "");

  const renderSeatButton = (side, seat) => {
    const seatId = String(seat.seat_no);
    const isA = side === "A";
    const selected = isA ? pkSeatsA.includes(seatId) : pkSeatsB.includes(seatId);
    const blocked = isA ? pkSeatsB.includes(seatId) : pkSeatsA.includes(seatId);
    const occupant = seat.occupant || {};
    const displayName = getDisplayName(occupant, t);
    return (
      <button
        key={`${side}-${seat.seat_no}`}
        type="button"
        disabled={blocked}
        onClick={() => togglePkSeat?.(side, seatId)}
        className={`w-full flex items-center gap-3 rounded-xl border px-3 py-2 text-start transition ${
          selected
            ? isA
              ? "border-fuchsia-400 bg-fuchsia-50"
              : "border-sky-400 bg-sky-50"
            : blocked
              ? "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed"
              : "border-slate-200 bg-white hover:bg-slate-50"
        }`}
      >
        <img
          src={occupant?.avatar_url || occupant?.avatar || fallbackAvatar}
          alt={displayName}
          className="w-9 h-9 rounded-full object-cover bg-slate-100 shrink-0"
          onError={(e) => {
            e.currentTarget.src = fallbackAvatar;
          }}
        />
        <div className="min-w-0 flex-1">
          <div className="font-medium truncate text-slate-900 text-sm">{displayName}</div>
          <div className="text-xs text-slate-500 truncate">
            {getSecondaryLabel(occupant, seat.seat_no, t)}
          </div>
        </div>
        {selected && (
          <span
            className={`ms-auto text-[11px] font-bold shrink-0 ${
              isA ? "text-fuchsia-600" : "text-sky-600"
            }`}
          >
            {t("s2.roomModals.selected")}
          </span>
        )}
      </button>
    );
  };

  const modalMaxHeight = vpHeight * 0.88;

  return (
    <div
      dir={i18n.dir()}
      style={{
        position: "fixed",
        top: vpTop,
        left: 0,
        right: 0,
        height: vpHeight,
        zIndex: 90,
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        alignItems: "center",
      }}
    >
      <div
        style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)" }}
        onClick={onClose}
      />

      <div
        style={{
          position: "relative",
          width: "100%",
          maxWidth: 448,
          maxHeight: modalMaxHeight,
          display: "flex",
          flexDirection: "column",
          background: "white",
          borderRadius: "16px 16px 0 0",
          boxShadow: "0 -4px 24px rgba(0,0,0,0.15)",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-base text-slate-900">
            <Swords className="w-5 h-5 text-violet-600" />
            {t("s2.roomModals.startPk")}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-slate-500 hover:text-slate-900 px-2 py-1"
          >
            {t("s2.roomModals.close")}
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
          {resolvedError ? (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium px-3 py-2"
            >
              {resolvedError}
            </div>
          ) : null}

          <div>
            <label className="block text-[13px] font-medium text-slate-700 mb-1">
              {t("s2.roomModals.pkMode")}
            </label>
            <select
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-900"
              value={pkMode}
              onChange={handleModeChange}
            >
              <option value="1v1">{t("s2.roomModals.pkMode1v1")}</option>
              <option value="2v2">{t("s2.roomModals.pkMode2v2")}</option>
              <option value="3v3">{t("s2.roomModals.pkMode3v3")}</option>
            </select>
          </div>

          <div>
            <label className="block text-[13px] font-medium text-slate-700 mb-1.5">
              {t("s2.roomModals.sideASeats")}
            </label>
            <div className="flex flex-col gap-1.5 max-h-[120px] overflow-y-auto">
              {eligibleSeats.length > 0 ? (
                eligibleSeats.map((s) => renderSeatButton("A", s))
              ) : (
                <div className="text-[13px] text-slate-400 italic">
                  {t("s2.roomModals.noAvailableSeats")}
                </div>
              )}
            </div>
            <div className="mt-1.5 text-xs text-fuchsia-600 font-medium">
              {t("s2.roomModals.selectedRatio", {
                selected: pkSeatsA.length,
                required: requiredCount,
              })}
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-medium text-slate-700 mb-1.5">
              {t("s2.roomModals.sideBSeats")}
            </label>
            <div className="flex flex-col gap-1.5 max-h-[120px] overflow-y-auto">
              {eligibleSeats.length > 0 ? (
                eligibleSeats.map((s) => renderSeatButton("B", s))
              ) : (
                <div className="text-[13px] text-slate-400 italic">
                  {t("s2.roomModals.noAvailableSeats")}
                </div>
              )}
            </div>
            <div className="mt-1.5 text-xs text-sky-600 font-medium">
              {t("s2.roomModals.selectedRatio", {
                selected: pkSeatsB.length,
                required: requiredCount,
              })}
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-medium text-slate-700 mb-1">
              {t("s2.roomModals.durationMinutes")}
            </label>
            <Input
              type="text"
              inputMode="numeric"
              maxLength={2}
              value={durationInput}
              onChange={handleDurationChange}
              onFocus={(e) => e.target.select()}
            />
          </div>
        </div>

        {/* Footer */}
        <div
          className="shrink-0 px-4 py-3 border-t border-slate-200 flex gap-2 bg-white"
          style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom, 0px))" }}
        >
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={onClose}
            disabled={pkBusy}
          >
            {t("s2.roomModals.cancel")}
          </Button>
          <Button
            type="button"
            className="flex-1 bg-violet-600 hover:bg-violet-700 text-white"
            onClick={handleCreateSubmit}
            disabled={pkBusy}
          >
            {pkBusy ? <Loader2 className="w-4 h-4 me-1 animate-spin" /> : null}
            {t("s2.roomModals.start")}
          </Button>
        </div>
      </div>
    </div>
  );
}
