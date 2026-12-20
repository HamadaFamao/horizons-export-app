import useStaffPractice from '@/hooks/useStaffPractice';
import {createVoiceReconnect} from '@/lib/voiceReconnect.mjs';
import VoiceConnectionStatus from '@/components/room/VoiceConnectionStatus';
import {changeVoiceMicrophone} from '@/lib/voiceMicrophone.mjs';
import { withCanonicalPkScores, createPkReadFence } from '@/lib/staffPkScores';
const GiftPresentation = lazy(() => import('@/components/gifts/GiftPresentation'));
const SeatSlapGiftLayer = lazy(() => import('@/components/gifts/SeatSlapGiftLayer'));
import { isSeatSlapGift, shouldPlayGiftRepeatSound } from '@/lib/giftPresentation';
import { createChatInvalidator, readCanonicalChat, roomBroadcastFields } from '@/lib/messageAuthority';
import { createRoomReadQueue, startRoomMicReconciliation } from '@/lib/roomMicSync.mjs';
import { createVoiceSeatCleanupGate } from '@/lib/voiceSeatCleanup';
import { createRoomMessageReader } from '@/lib/roomMessageReader';
import { admitVoiceRoom, publicVoiceRoomFields } from '@/lib/voiceRoomAdmission';
import {getGiftTier} from '@/lib/roomGiftTier';
import { loadStageGiftCatalog } from '@/lib/stageGiftCatalog';
const RoomMusicPanel = lazy(() => import('@/components/room/RoomMusicPanel'));
import { giftRequest } from '@/lib/giftRequest';
import { communityMessageRequest } from '@/lib/communityGlobalMessage';
import { roomLockRequest, roomLockError } from '@/lib/roomLockRequest';
import VipBadge from '@/components/VipBadge';
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useParams, useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import i18n from "@/i18n";
import { supabase } from "@/lib/supabaseClient";
import { tickSurfaceDemoVisitors } from "@/lib/demoVisitorsService";
import { ROOM_EMOJIS } from "@/lib/roomEmojis";
import { resolveRoomBackgroundUrl } from "@/lib/mediaStorageAssets";
import { useAuth } from "@/contexts/AuthContext";
import { useCoinsOptional } from "@/contexts/CoinsContext";
import useStaffBenefits from '@/hooks/useStaffBenefits';
import { useMiniRoom } from "@/contexts/MiniRoomContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
const GiftPanel = lazy(() => import("@/components/room/GiftPanel"));
import { isGiftRecipientUnavailable, roomGiftErrorMessage } from '@/lib/roomGiftErrors';
import { getLevelFromXp } from "@/lib/xpLevelUtils";
import PeopleInRoomButton from "@/components/room/PeopleInRoomButton";
import MicRequestsButton from "@/components/room/MicRequestsButton";
import PkButton from "@/components/room/PkButton";
import { PkHudCard, getLocalizedPkError } from "@/components/room/PkModal";
import { fetchUserWallet } from "@/lib/walletUtils";
import { connectVoice } from "@/lib/livekit";
import { requestVoiceContext } from "@/lib/voiceContextProtocol.mjs";
import {
  VOICE_FILTERS,
  applyVoiceFilter,
  applyLiveKitVoiceFilter,
  cleanupLiveKitVoiceFilter,
  cleanupFilters,
  setFilterMuted,
} from "@/lib/voiceFilters";
import {
  roomMusicPlayer,
  isLicensedAudioUrl,
  getLicensedTrackMeta,
} from "@/lib/roomMusic";
import { Track } from "livekit-client";
import {
  sendLiveRoomGift,
  fetchLiveRoomGiftEventFull,
  buildLiveRoomGiftEffect
} from "@/lib/liveRoomGiftService";
import {
  Loader2,
  ArrowLeft,
  Send,
  MoreVertical,
  Trash2,
  Mic,
  X,
  Power,
  Heart
} from "lucide-react";

import { GLOBAL_MESSAGE_TEMPLATES } from "@/lib/globalMessageTemplates";
import RoomHeader from "@/components/room/RoomHeader";
import RoomFloatingHearts from "@/components/room/RoomFloatingHearts";
import RoomEngagementModal from "@/components/room/RoomEngagementModal";
import { calculateTapEngagementPoints } from "@/lib/roomTapCount";
import { shouldTriggerScreenEngagementTap } from "@/lib/screenTapEngagement";
import RoomSeats from "@/components/room/RoomSeats";
import RoomChat from "@/components/room/RoomChat";
import RoomGiftInteractionLayer from "@/components/room/RoomGiftInteractionLayer";
import { useCoinDrops } from "@/hooks/useCoinDrops";
import { useCoinDropTierConfigs } from "@/hooks/useCoinDropTierConfigs";
import CoinDropOverlay from "@/components/gifts/CoinDropOverlay";
import { CoinDropDetailsModal } from "@/components/gifts/CoinDropChatUI";
import {
  COIN_DROP_GLOBAL_BANNER_MIN_COINS,
  publishCoinDropGlobalBanner,
} from "@/lib/coinDropService";
const VehicleEntranceOverlay = lazy(() => import("@/components/cosmetics/VehicleEntranceOverlay"));
import { GiftAudioProvider } from "@/contexts/GiftAudioContext";
import useCosmeticAppearance from "@/features/inventory/useCosmeticAppearance";
import { CosmeticAvatar, CosmeticBadge } from "@/features/inventory/CosmeticAppearance";
import { STORE_COLLECTION, getCatalogItemName } from "@/features/accessories/catalog";
import {
  buildGiftComboKey,
  createInitialStageState,
  enqueueStageItem,
  advanceStageQueue,
  upsertComboBanner,
  mergeAggregatedGiftChatMessage,
  resolveStageGiftTier,
  resolveStagePriority,
} from "@/lib/roomStageCoordinator";
const RoomModals = lazy(() => import("@/components/room/RoomModals"));
const GamesLobby = lazy(() => import("@/components/room/GamesLobby"));
const SpinGame = lazy(() => import("@/components/room/SpinGame"));
import SpinWheelIcon from "@/components/games/SpinWheelIcon";
const RaceGame = lazy(() => import("@/components/room/RaceGame"));
import RaceGameIcon from "@/components/games/RaceGameIcon";
const LudoGame = lazy(() => import("@/components/room/LudoGame"));
import LudoGameIcon from "@/components/games/LudoGameIcon";
const CrackGame = lazy(() => import("@/components/room/CrackGame"));
import { evaluateCrackWinAnnouncements, resolveCrackGiftName } from "@/lib/crackPolicy";
const SlotGame = lazy(() => import("@/components/room/SlotGame"));
import { evaluateSlotWinAnnouncements, resolveSlotGiftName } from "@/lib/slotPolicy";
import {
  buildGameWinBanner,
  formatBannerJumpMessage,
  fromGlobalBannerBroadcastPayload,
  isGameWinBanner,
  resolveGameBannerParts,
  toGlobalBannerBroadcastPayload,
} from "@/lib/gameEventBanner";
const TriviaGame = lazy(() => import("@/components/room/TriviaGame"));
import TriviaGameIcon from "@/components/games/TriviaGameIcon";
import RoomCoverReminder from '@/components/RoomCoverReminder';
import VoiceRoomPromoMissionPill from '@/components/rooms/VoiceRoomPromoMissionPill';

import { FALLBACK_AVATAR } from "@/components/room/ludoUtils";
import useRoomMicActivityPulse from "@/features/competitions/useRoomMicActivityPulse";

function isVipActive(profile) {
  if (!profile?.is_vip) return false;
  if (!profile?.vip_until) return true;
  const t = new Date(profile.vip_until).getTime();
  return Number.isFinite(t) ? t > Date.now() : true;
}

function parseInvitedSeatNo(note) {
  const m = String(note || "").match(/seat:(\d+)/i);
  return m ? Number(m[1]) : null;
}

const getEventTotalCoins = (event, fallbackQuantity = 1) => {
  const quantityValue = Number(
    event?.quantity ??
    event?.quantity_sent ??
    event?.quantity_requested ??
    fallbackQuantity ??
    1
  );

  if (event?.total_coins !== undefined && event?.total_coins !== null) {
    return Number(event.total_coins) || 0;
  }

  if (event?.coins_spent_total !== undefined && event?.coins_spent_total !== null) {
    return Number(event.coins_spent_total) || 0;
  }

  const baseCoins = Number(
    event?.coins_spent ??
    event?.gift_cost ??
    event?.cost ??
    0
  );

  if (!baseCoins) return 0;

  return quantityValue > 1 ? baseCoins * quantityValue : baseCoins;
};

const getPkEventCoins = (ev) => (
  Number(ev?.total_coins) ||
  Number(ev?.coins_spent_total) ||
  (Number(ev?.coins_spent || 0) * Number(ev?.quantity || ev?.quantity_sent || ev?.quantity_requested || 1))
);

const getPkScoreFromEvents = (events, session, participants) => {
  if (!session?.started_at || !(participants || []).length) {
    return { A: 0, B: 0 };
  }

  const startedAtMs = new Date(session.started_at).getTime();
  const endedAtMs = session?.ends_at ? new Date(session.ends_at).getTime() : Infinity;

  const userToSide = new Map();
  (participants || []).forEach((p) => {
    if (p?.user_id && p?.side) {
      userToSide.set(String(p.user_id), p.side);
    }
  });

  const totals = { A: 0, B: 0 };

  (events || []).forEach((ev) => {
    const ts = ev?.created_at ? new Date(ev.created_at).getTime() : 0;
    if (!ts || ts < startedAtMs || ts > endedAtMs) return;

    const receiverId = ev?.receiver_id ? String(ev.receiver_id) : null;
    if (!receiverId) return;

    const side = userToSide.get(receiverId);
    if (!side) return;

    const coins = getPkEventCoins(ev);
    if (!coins) return;

    totals[side] = (totals[side] || 0) + coins;
  });

  return totals;
};

const rebuildMicGiftTotalsFromEvents = (events) => {
  const totals = {};
  (events || []).forEach((ev) => {
    const receiverId = ev?.receiver_id;
    if (!receiverId) return;

    const coins = getEventTotalCoins(
      ev,
      ev?.quantity || ev?.quantity_sent || ev?.quantity_requested || 1
    );

    if (coins > 0) {
      totals[receiverId] = (totals[receiverId] || 0) + coins;
    }
  });
  return totals;
};

const normalizeGiftHistoryForRoomMessages = (events) => {
  return (events || []).map((ev) => ({
    ...ev,
    id: ev.id ? `gift-${ev.id}` : `gift-${ev.created_at}-${ev.receiver_id || "x"}`,
    type: "gift",
    content_type: "gift",
    quantity:
      ev.quantity ??
      ev.quantity_sent ??
      ev.quantity_requested ??
      1,
    total_coins:
      ev.total_coins ??
      ev.coins_spent_total ??
      getEventTotalCoins(ev, ev.quantity ?? ev.quantity_sent ?? ev.quantity_requested ?? 1),
  }));
};

const getMicGiftTotalsStorageKey = (roomId) => `live_room_mic_gift_totals:${roomId}`;

const areRoomMessagesEqual = (prev = [], next = []) => {
  if (prev === next) return true;
  if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (!a || !b) return false;
    if (
      String(a.id) !== String(b.id) ||
      a.deleted_at !== b.deleted_at ||
      a.content !== b.content ||
      a.created_at !== b.created_at ||
      a.quantity !== b.quantity ||
      a._lastMergedAt !== b._lastMergedAt
    ) {
      return false;
    }
  }
  return true;
};

const areSeatsEqual = (prev = [], next = []) => {
  if (prev === next) return true;
  if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (!a || !b) return false;
    if (
      a.seat_no !== b.seat_no ||
      String(a.user_id || '') !== String(b.user_id || '') ||
      Boolean(a.locked) !== Boolean(b.locked) ||
      Boolean(a.is_self_muted) !== Boolean(b.is_self_muted) ||
      Boolean(a.is_forced_muted) !== Boolean(b.is_forced_muted)
    ) {
      return false;
    }
  }
  return true;
};

const areParticipantsEqual = (prev = [], next = []) => {
  if (prev === next) return true;
  if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (!a || !b) return false;
    if (
      String(a.user_id || '') !== String(b.user_id || '') ||
      (a.avatar_url || '') !== (b.avatar_url || '') ||
      (a.display_name || '') !== (b.display_name || '') ||
      (a.name || '') !== (b.name || '')
    ) {
      return false;
    }
  }
  return true;
};

const areMutesMapsEqual = (prev, next) => {
  if (prev === next) return true;
  if (!(prev instanceof Map) || !(next instanceof Map) || prev.size !== next.size) return false;
  for (const [k, v] of prev.entries()) {
    if (!next.has(k)) return false;
    const nv = next.get(k);
    if (
      Boolean(v?.is_active) !== Boolean(nv?.is_active) ||
      (v?.muted_until || null) !== (nv?.muted_until || null)
    ) {
      return false;
    }
  }
  return true;
};



const KICK_OPTIONS = [
  { key: "kick5m", minutes: 5 },
  { key: "kick10m", minutes: 10 },
  { key: "kick15m", minutes: 15 },
  { key: "kick30m", minutes: 30 },
  { key: "kick60m", minutes: 60 },
  { key: "kick24h", minutes: 24 * 60 },
];

const SPARKLE_CSS = `
@keyframes giftPop {
  0%   { opacity: 0; transform: translateY(30px) scale(0.7); }
  12%  { opacity: 1; transform: translateY(-8px) scale(1.08); }
  20%  { opacity: 1; transform: translateY(0)    scale(1);    }
  75%  { opacity: 1; transform: translateY(0)    scale(1);    }
  100% { opacity: 0; transform: translateY(-30px) scale(0.85); }
}
@keyframes slideArrow {
  0% { transform: translateX(0); opacity: 0.6; }
  50% { transform: translateX(6px); opacity: 1; }
  100% { transform: translateX(0); opacity: 0.6; }
}
.arrow-anim {
  animation: slideArrow 1s infinite;
}
@keyframes giftBounce {
  0%,100% { transform: scale(1); }
  50% { transform: scale(1.15); }
}
.gift-bounce {
  /* Removed: emoji animation CSS (wiggle, bounce, pulse, spin, shake, float) -- now handled by Lottie */
}
@keyframes marquee {
  0%   { transform: translateX(100%); }
  100% { transform: translateX(-100%); }
}
@keyframes tinyFadeIn {
  0%   { opacity: 0; transform: translate(-50%, -50%) scale(0.3); }
  20%  { opacity: 1; transform: translate(-50%, -50%) scale(1.1); }
  90%  { opacity: 1; transform: translate(-50%, -50%) scale(0.9); }
  100% { opacity: 0; transform: translate(-50%, -50%) scale(0.8); }
}
`;

function getExt(file) {
  const name = file?.name || "";
  const parts = name.split(".");
  return parts.length > 1 ? parts.pop().toLowerCase() : "jpg";
}

function isVideoBackground(url) {
  return /\.(mp4|webm)(\?|#|$)/i.test(String(url || ""));
}

const ENABLE_GIFT_MESSAGE_TEXT = true;

const buildPkDisplaySidesFromSeats = (seatA, seatB, seats) => {
  const findSeat = (seatNo) =>
    (seats || []).find((s) => String(s.seat_no) === String(seatNo));

  const aSeat = findSeat(seatA);
  const bSeat = findSeat(seatB);

  const mapSeatToPkUser = (seat, side) => {
    if (!seat) return [];

    const occ = seat.occupant || null;

    const userId =
      occ?.user_id ||
      seat.user_id ||
      null;

    const displayName =
      occ?.display_name ||
      occ?.name ||
      seat.display_name ||
      seat.name ||
      i18n.t("s2.liveRoom.defaultUser");

    const avatarUrl =
      occ?.avatar_url ||
      seat.avatar_url ||
      FALLBACK_AVATAR;

    if (!userId && !displayName) return [];

    return [
      {
        user_id: userId,
        display_name: displayName,
        avatar_url: avatarUrl,
        seat_no: seat.seat_no,
        side,
      },
    ];
  };

  return {
    A: mapSeatToPkUser(aSeat, "A"),
    B: mapSeatToPkUser(bSeat, "B"),
  };
};

const PK_AUDIO_TRACKS = [
  '/sounds/pk-audio/countdown.mp3',
  '/sounds/pk-audio/last-seconds.mp3',
  '/sounds/pk-audio/crowd.mp3',
];

function getSpinSessionSignature(sess) {
  if (!sess?.id) return '';
  return [
    sess.id,
    sess.status ?? '',
    sess.max_players ?? '',
    sess.entry_cost ?? '',
    sess.started_at ?? '',
    sess.winner_id ?? '',
    sess.selected_winner_id ?? '',
    Boolean(sess.is_staff_practice),
  ].join('|');
}

function getRaceSessionSignature(sess) {
  if (!sess?.id) return '';
  return [
    sess.id,
    sess.status ?? '',
    sess.max_players ?? '',
    sess.entry_cost ?? '',
    sess.started_at ?? '',
    sess.winner_id ?? '',
    sess.current_turn_user_id ?? '',
    sess.turn_number ?? '',
    Boolean(sess.is_staff_practice),
  ].join('|');
}

function getLudoSessionSignature(sess) {
  if (!sess?.id) return '';
  return [
    sess.id,
    sess.status ?? '',
    sess.max_players ?? '',
    sess.entry_cost ?? '',
    Boolean(sess.team_mode),
    sess.game_variant ?? 'classic',
    sess.started_at ?? '',
    sess.winner_id ?? '',
    sess.winner_team ?? '',
    sess.current_turn_user_id ?? '',
    sess.last_roll ?? '',
    sess.last_move?.seq ?? '',
    Boolean(sess.is_staff_practice),
  ].join('|');
}

function getTriviaSessionSignature(sess) {
  if (!sess?.id) return '';
  return [
    sess.id,
    sess.status ?? '',
    sess.entry_cost ?? '',
    sess.current_question ?? sess.current_question_index ?? '',
    sess.total_questions ?? '',
    sess.question_started_at ?? '',
    sess.winner_id ?? '',
    sess.winner_team_id ?? '',
    Boolean(sess.is_staff_practice),
  ].join('|');
}

export default function LiveRoomPage({ persistentRoomId = null, isMinimized = false }) {
  // ==========================================
  // 1. Contexts & Router
  // ==========================================
  const { t } = useTranslation();
  const { roomId: paramRoomId } = useParams();
  const roomId = persistentRoomId || paramRoomId;
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isRouteForThisRoom = Boolean(roomId && location.pathname === `/rooms/${roomId}`);
  const urlInviteToken = isRouteForThisRoom ? (searchParams.get("invite") || null) : null;
  const inviteTokenRef = useRef({ roomId: null, token: null });
  if (inviteTokenRef.current.roomId !== roomId) {
    inviteTokenRef.current = { roomId, token: urlInviteToken };
  } else if (urlInviteToken) {
    inviteTokenRef.current.token = urlInviteToken;
  }
  const navigate = useNavigate();
  const { user } = useAuth();
  const { fetchWalletData } = useCoinsOptional();
  const staffPractice = useStaffPractice(user?.id);
  const staffPracticeRef = useRef(staffPractice);
  staffPracticeRef.current = staffPractice;
  const staffBenefits = useStaffBenefits(user?.id);
  const {
    miniRoomActive,
    setMiniRoomActive,
    roomData,
    setRoomData,
    activeRoomId,
    minimizeRoom,
    closeAndExitRoom,
    roomControls,
    updateRoomControls,
    registerExitHandler,
    registerControlActions,
  } = useMiniRoom();

  const getGiftDisplayName = useCallback(
    (gift) =>
      (i18n.language?.startsWith("ar")
        ? gift?.name_ar || gift?.name_en
        : gift?.name_en || gift?.name_ar) || t("s2.liveRoom.defaultGift"),
    [t]
  );

  const getLocalizedVoiceFailure = useCallback(
    (error) => {
      const name = error?.name || "";
      const code = typeof error === "string" ? error : error?.message || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        return t("s2.liveRoom.voiceErrMicBlocked");
      }
      if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        return t("s2.liveRoom.voiceErrNoMic");
      }
      if (name === "NotReadableError" || name === "TrackStartError") {
        return t("s2.liveRoom.voiceErrMicStart");
      }
      if (name === "SecurityError" || code === "voice_secure_context_required") {
        return t("s2.liveRoom.voiceErrSecureContext");
      }
      if (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") {
        return t("s2.liveRoom.voiceErrMicUnavailable");
      }
      if (name === "DeviceUnsupportedError" || name === "NotSupportedError" || code === "voice_media_unsupported") {
        return t("s2.liveRoom.voiceErrUnsupported");
      }
      if (code === "voice_publish_pending") return t("s2.liveRoom.voiceErrPublishPending");
      if (code === "voice_seat_required" || code === "voice_publish_not_authorized") {
        return t("s2.liveRoom.voiceErrSeatRequired");
      }
      if (code === "voice_microphone_cancelled") return t("s2.liveRoom.voiceErrCancelled");
      if (code === "voice_context_retired") return t("s2.liveRoom.voiceErrContextRetired");
      if (code === "voice_not_connected") return t("s2.liveRoom.voiceErrNotConnected");
      if (code === "room_admission_required" || (name === "ConnectionError" && error?.reasonName === "NotAllowed")) {
        return t("s2.liveRoom.voiceErrAdmissionRequired");
      }
      if (code === "voice_authority_unavailable" || code === "voice_authority_stale") {
        return t("s2.liveRoom.voiceErrAuthorityUnavailable");
      }
      if (
        name === "NetworkError" ||
        name === "TimeoutError" ||
        name === "FunctionsFetchError" ||
        name === "SignalReconnectError" ||
        name === "ConnectionError"
      ) {
        return t("s2.liveRoom.voiceErrNetwork");
      }
      return t("s2.liveRoom.voiceErrGenericMic");
    },
    [t]
  );

  const getLocalizedGlobalMsgError = useCallback(
    (error) => {
      const key = error?.error || error?.message || "";
      if (key === "insufficient_coins") return t("s2.liveRoom.globalMsgErrInsufficientCoins");
      if (key === "invalid_message") return t("s2.liveRoom.globalMsgErrInvalid");
      if (key === "not_authenticated") return t("s2.liveRoom.globalMsgErrNotAuth");
      if (key === "room_access_denied") return t("s2.liveRoom.globalMsgErrAccessDenied");
      if (key === "request_conflict") return t("s2.liveRoom.globalMsgErrConflict");
      if (key === "cooldown") return t("s2.liveRoom.globalMsgErrCooldown");
      return t("s2.liveRoom.globalMsgErrUnconfirmed");
    },
    [t]
  );

  const getLocalizedGiftError = useCallback(
    (error) => roomGiftErrorMessage(error, t),
    [t]
  );

  const getLocalizedJoinError = useCallback(
    (errorOrData) => {
      const code = String(
        errorOrData?.error ||
        errorOrData?.error_code ||
        errorOrData?.message ||
        errorOrData ||
        ""
      );
      const lower = code.toLowerCase();
      const retryAfter = Number(errorOrData?.retry_after || 0);
      if (lower.includes("pin_retry_later") || retryAfter > 0) {
        return {
          needsPin: true,
          message: t("s2.liveRoom.pinRetryLater", { seconds: retryAfter || 30 }),
        };
      }
      if (lower.includes("invalid_invite") || lower.includes("invite_expired") || lower.includes("invite_revoked")) {
        return { needsPin: true, message: t("s2.liveRoom.invalidOrExpiredInvite") };
      }
      if (lower.includes("incorrect") && lower.includes("pin")) {
        return { needsPin: true, message: t("s2.liveRoom.incorrectPin") };
      }
      if (lower.includes("invalid_pin") || lower.includes("invalid_lock_pin")) {
        return { needsPin: true, message: t("s2.liveRoom.enterValid4DigitPin") };
      }
      if (lower.includes("pin_required") || lower.includes("room_locked") || /\bpin\b/i.test(code)) {
        return { needsPin: true, message: "" };
      }
      if (lower.includes("banned")) {
        return { needsPin: false, message: t("s2.liveRoom.bannedFromRoom") };
      }
      if (lower.includes("kicked")) {
        return { needsPin: false, message: t("s2.liveRoom.kickedFromRoom") };
      }
      if (lower.includes("room_not_found") || lower.includes("room_inactive")) {
        return { needsPin: false, message: t("s2.liveRoom.roomNotFound") };
      }
      return { needsPin: false, message: t("s2.liveRoom.failedJoinRoom") };
    },
    [t]
  );

  const getLocalizedRpcError = useCallback(
    (error, fallbackKey = "s2.liveRoom.failedGeneric") => {
      const code = String(
        error?.error_code ||
        error?.error ||
        error?.message ||
        error ||
        ""
      ).trim();
      const lower = code.toLowerCase();
      if (!code) return t(fallbackKey);
      if (code.startsWith("🔒 ")) return code;
      const localizedLocked = String(t("s2.liveRoom.seatLocked") || "");
      const localizedCoreLocked = String(t("s2.roomCore.seatIsLocked") || "");
      const lockedSeatWithIcon = `🔒 ${localizedLocked.replace(/^🔒\s*/, "")}`;
      if (
        lower.includes("seat_locked") ||
        (localizedLocked && lower === localizedLocked.toLowerCase()) ||
        (localizedCoreLocked && lower === localizedCoreLocked.toLowerCase())
      ) {
        return lockedSeatWithIcon;
      }
      if (lower === "not_in_room") return t("s2.liveRoom.notInRoomError");
      if (lower === "not_authenticated") return t("s2.liveRoom.giftErrNotAuth");
      if (lower.includes("room_management_required") || lower.includes("not_authorized") || lower.includes("forbidden") || lower.includes("permission")) {
        return t("s2.liveRoom.notAllowed");
      }
      if (lower.includes("seat_occupied") || lower.includes("seat_not_available")) {
        return t("s2.liveRoom.seatNotAvailable");
      }
      if (lower.includes("already_on_mic")) return t("s2.liveRoom.alreadyOnMic");
      if (lower.includes("chat_disabled") || lower.includes("chat_locked")) {
        return t("s2.roomChat.chatDisabledByHost");
      }
      if (lower.includes("muted")) return t("s2.roomChat.mutedByModeration");
      if (lower.includes("receiver_not_in_room")) return t("s2.liveRoom.receiverLeftRoom");
      if (lower.includes("cannot_gift_demo_visitor")) return t("s2.liveRoom.cannotGiftDemoVisitor");
      if (lower.includes("pk_already_active")) return t("s2.liveRoom.pkAlreadyActive");
      if (lower.includes("invalid_pk_duration")) return t("s2.liveRoom.invalidPkDuration");
      if (lower.includes("not_enough") || lower.includes("participant")) {
        return t("s2.liveRoom.selectedSeatsNeedUsers");
      }
      if (lower.includes("not_active_in_room")) return t("s2.liveRoom.notActiveInRoom");
      return t(fallbackKey);
    },
    [t]
  );

  // ==========================================
  // 2. Refs
  // ==========================================
  const countdownAudioRef = useRef(null);
  const countdownStartedRef = useRef(false);
  const selectedPkAudioRef = useRef(null);
  const selectedPkSessionIdRef = useRef(null);
  const audioUnlockedRef = useRef(false);
  const roomAvatarInputRef = useRef(null);
  const roomAvatarVipInputRef = useRef(null);
  const roomBackgroundInputRef = useRef(null);
  const roomBackgroundVipInputRef = useRef(null);

  const miniRoomActiveRef = useRef(Boolean(isMinimized || miniRoomActive));
  const isMinimizedRef = useRef(Boolean(isMinimized));
  isMinimizedRef.current = Boolean(isMinimized);
  miniRoomActiveRef.current = Boolean(isMinimized || miniRoomActive);
  const voiceContextIdRef = useRef(null);
  const roomRef = useRef(null);
  const roomResetAtRef = useRef(null);
  const lastChatClearedAtRef = useRef(0);
  const sessionChatSinceMsRef = useRef(0);
  const retireChannelsRef = useRef(null);
  const unloadSentRef = useRef(false);
  const exitPromiseRef = useRef(null);
  const exitCompletedRef = useRef(false);
  const pkScoredGiftIdsRef = useRef(new Set());
  const pkScoreSyncTimerRef = useRef(null);
  const largeGiftBannerQueueRef = useRef([]);
  const activeLudoSessionIdRef = useRef(null);
  const accessTokenRef = useRef(null);
  const livekitRoomRef = useRef(null);
  const mountedRef = useRef(true);
  const profilesCacheRef = useRef(new Map());
  const channelRef = useRef(null);
  const messageReaderRef = useRef(null);
  const participantsChannelRef = useRef(null);
  const micSeatsChannelRef = useRef(null);
  const micRequestsChannelRef = useRef(null);
  const roomSongsChannelRef = useRef(null);
  const rtNameRef = useRef(null);
  const rtAuthUnsubRef = useRef(null);
  const rtDebugBoundRef = useRef(false);
  const rtGenerationRef = useRef(0);
  const rtCleanupRef = useRef(Promise.resolve());
  const rtRoomIdRef = useRef(null);
  const pollRef = useRef(null);
  const lastJoinIdsRef = useRef(new Set());
  const activeParticipantsRef = useRef([]);
  const participantsMapRef = useRef({});
  const processedRoomGiftIdsRef = useRef(new Set());
  const processingRoomGiftIdsRef = useRef(new Set());
  const repeatHideTimerRef = useRef(null);
  const micSeatRefs = useRef({});
  const chatScrollRef = useRef(null);
  const chatBottomRef = useRef(null);
  const userScrolledUpRef = useRef(false);
  const micGiftTotalsHydratedRef = useRef(false);
  const pkSessionRef = useRef(null);
  const pkReadFenceRef = useRef(null);
  if (!pkReadFenceRef.current) pkReadFenceRef.current = createPkReadFence();
  pkReadFenceRef.current.setScope(`${roomId || ''}:${user?.id || ''}`);
  useEffect(() => () => pkReadFenceRef.current.invalidate(), []);
  const pkParticipantsRef = useRef([]);
  const pkDisplaySidesRef = useRef({ A: [], B: [] });
  const pkFinishTriggeredRef = useRef(false);
  const roomGiftMessagesRef = useRef([]);
  const serverOffsetMsRef = useRef(0);
  const pkTimerIntervalRef = useRef(null);
  const rawMicStreamRef = useRef(null);
  const musicProgressIntervalRef = useRef(null);
  const songInputRef = useRef(null);
  const inRoomMsgTimerRef = useRef(null);
  const inRoomChatChannelRef = useRef(null);
  const inRoomChatBottomRef = useRef(null);
  const globalMsgTimerRef = useRef(null);


  // ==========================================
  // 3. States
  // ==========================================
  const [joinTime] = useState(Date.now());
  const [room, setRoom] = useState(null);
  roomRef.current = room;
  const [currentUserProfile, setCurrentUserProfile] = useState(null);
  const [micMode, setMicMode] = useState("requests");
  const [activeSpeakers, setActiveSpeakers] = useState({});
  const [voiceStatus, setVoiceStatus] = useState("idle");
  const [voiceAudioBlocked, setVoiceAudioBlocked] = useState(false);
  const [voiceError, setVoiceError] = useState(null);
  const [isMicMuted, setIsMicMuted] = useState(true);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const isSpeakerMutedRef = useRef(false);
  isSpeakerMutedRef.current = isSpeakerMuted;
  const [mutedUsers, setMutedUsers] = useState({});
  const [micSeats, setMicSeats] = useState([]);
  useRoomMicActivityPulse({ roomId, userId: user?.id, room, micSeats, isMicMuted, voiceStatus, livekitRoomRef });
  const [micRequests, setMicRequests] = useState([]);
  const [myMicInvites, setMyMicInvites] = useState([]);
  const [activeParticipants, setActiveParticipants] = useState([]);
  const [demoVisitors, setDemoVisitors] = useState([]);
  const [participantsMap, setParticipantsMap] = useState({});
  const [accessDeniedMessage, setAccessDeniedMessage] = useState("");
  const [roomJumpTarget, setRoomJumpTarget] = useState(null);
  const [inAppDialog, setInAppDialog] = useState(null);
  const [inAppPromptValue, setInAppPromptValue] = useState("");
  const [roomAdminsMap, setRoomAdminsMap] = useState(new Map());
  const [showPeople, setShowPeople] = useState(false);
  const [currentPeopleRanked, setCurrentPeopleRanked] = useState([]);
  const [messages, setMessages] = useState([]);
  const [sessionChatSinceIso, setSessionChatSinceIso] = useState(null);
  const [roomGiftMessages, setRoomGiftMessages] = useState([]);
  const [stageState, setStageState] = useState(createInitialStageState);
  const [activeGiftCombos, setActiveGiftCombos] = useState([]);
  const [giftFlights, setGiftFlights] = useState([]);
  const [seatSlapBursts, setSeatSlapBursts] = useState([]);
  const [activeGiftSeats, setActiveGiftSeats] = useState({});
  const seatGlowTimersRef = useRef(new Map());
  const seatSlapSoundAtByComboRef = useRef(new Map());
  const topSendersCacheRef = useRef({ roomId: null, fetchedAt: 0, promise: null, map: null });
  const giftHistoryInFlightRef = useRef(new Map());
  const giftHistoryCacheRef = useRef(new Map());
  const recentBatchMetaRef = useRef(new Map());
  const seenGiftBatchIdsRef = useRef(new Set());
  const vehicleCooldownRef = useRef(new Map());
  const recentJoinAnnouncedRef = useRef(new Map());
  const selfEntranceTriggeredRef = useRef('');
  const admittedGiftVisualsRef = useRef(new Set());
  useEffect(() => {
    sessionChatSinceMsRef.current = 0;
    setSessionChatSinceIso(null);
    setMessages([]);
    setRoomGiftMessages([]);
    setStageState(createInitialStageState());
    setActiveGiftCombos([]);
    setGiftFlights([]);
    setSeatSlapBursts([]);
    setActiveGiftSeats({});
    seatGlowTimersRef.current.forEach((timerId) => clearTimeout(timerId));
    seatGlowTimersRef.current.clear();
    seatSlapSoundAtByComboRef.current.clear();
    topSendersCacheRef.current = { roomId: null, fetchedAt: 0, promise: null, map: null };
    giftHistoryInFlightRef.current.clear();
    giftHistoryCacheRef.current.clear();
    recentBatchMetaRef.current.clear();
    seenGiftBatchIdsRef.current.clear();
    vehicleCooldownRef.current.clear();
    recentJoinAnnouncedRef.current.clear();
    selfEntranceTriggeredRef.current = '';
    admittedGiftVisualsRef.current.clear();
  }, [roomId]);

  const enqueueStageItemSafe = useCallback((item) => {
    setStageState((prev) => enqueueStageItem(prev, item, Date.now()).state);
  }, []);

  const handleStageItemComplete = useCallback((finishedId) => {
    setStageState((prev) => advanceStageQueue(prev, finishedId, Date.now()));
  }, []);

  useEffect(() => {
    if (isMinimized) {
      setStageState(createInitialStageState());
    }
  }, [isMinimized]);

  useEffect(() => {
    const activeId = stageState.active?.id;
    if (!activeId) return undefined;
    const hardTimer = setTimeout(() => {
      if (mountedRef.current) {
        handleStageItemComplete(activeId);
      }
    }, 26000);
    return () => clearTimeout(hardTimer);
  }, [stageState.active?.id, handleStageItemComplete]);

  useEffect(() => {
    if (!activeGiftCombos.length) return undefined;
    const now = Date.now();
    const earliestExpiry = activeGiftCombos.reduce((min, item) => {
      const exp = Number(item?.expiresAt || 0);
      return exp < min ? exp : min;
    }, Infinity);
    const delay = Number.isFinite(earliestExpiry) ? Math.max(40, earliestExpiry - now + 30) : 4500;
    const timer = setTimeout(() => {
      setActiveGiftCombos((prev) => upsertComboBanner(prev, null, Date.now()));
    }, delay);
    return () => clearTimeout(timer);
  }, [activeGiftCombos]);
  const [seatEmojiEffects, setSeatEmojiEffects] = useState([]);
  const [chatEmojiEffects, setChatEmojiEffects] = useState([]);
  const [showEmojiPanel, setShowEmojiPanel] = useState(false);
  const [activeFilter, setActiveFilter] = useState('none');
  const [showFilterPanel, setShowFilterPanel] = useState(false);
  const [playlist, setPlaylist] = useState([]);
  const [currentSongIndex, setCurrentSongIndex] = useState(null);
  const [activeLicensedTrack, setActiveLicensedTrack] = useState(null);
  const [addingTrackUrl, setAddingTrackUrl] = useState(null);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicVolume, setMusicVolume] = useState(0.8);
  const [showMusicPanel, setShowMusicPanel] = useState(false);
  const [uploadingSong, setUploadingSong] = useState(false);
  const [musicProgress, setMusicProgress] = useState(0);
  const [musicStartedBy, setMusicStartedBy] = useState(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const errTimerRef = useRef(null);
  const [successMsg, setSuccessMsg] = useState("");
  const [isFollowingRoom, setIsFollowingRoom] = useState(false);
  const [followsCount, setFollowsCount] = useState(0);
  const [followersList, setFollowersList] = useState([]);
  const [showFollowersModal, setShowFollowersModal] = useState(false);
  const [inRoomMsgNotif, setInRoomMsgNotif] = useState(null);
  const [inRoomChatOpen, setInRoomChatOpen] = useState(false);
  const [inRoomChatThreadId, setInRoomChatThreadId] = useState(null);
  const [inRoomChatUser, setInRoomChatUser] = useState(null);
  const [inRoomChatMessages, setInRoomChatMessages] = useState([]);
  const [inRoomChatText, setInRoomChatText] = useState('');
  const [inRoomChatSending, setInRoomChatSending] = useState(false);
  const [inRoomChatLoading, setInRoomChatLoading] = useState(false);

  const [isGlobalMsgMode, setIsGlobalMsgMode] = useState(false);
  const [globalMsgText, setGlobalMsgText] = useState('');
  const [sendingGlobalMsg, setSendingGlobalMsg] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [globalMsgQueue, setGlobalMsgQueue] = useState([]);
  const [activeGlobalMsg, setActiveGlobalMsg] = useState(null);
  const [showRoomJoinConfirm, setShowRoomJoinConfirm] = useState(false);
  const [globalMsgCooldown, setGlobalMsgCooldown] = useState(false);
  const [globalMsgCooldownUntilMs, setGlobalMsgCooldownUntilMs] = useState(0);
  const [globalMsgCooldownSeconds, setGlobalMsgCooldownSeconds] = useState(0);
  const globalRequestRef = useRef(null);
  const globalSendingRef = useRef(false);
  const globalCooldownTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(globalCooldownTimerRef.current), []);

  const startGlobalMsgCooldown = useCallback((nextAllowedAt) => {
    clearTimeout(globalCooldownTimerRef.current);
    const untilMs = nextAllowedAt ? new Date(nextAllowedAt).getTime() : 0;
    if (!Number.isFinite(untilMs) || untilMs <= Date.now()) {
      setGlobalMsgCooldownUntilMs(0);
      setGlobalMsgCooldownSeconds(0);
      setGlobalMsgCooldown(false);
      return;
    }
    setGlobalMsgCooldownUntilMs(untilMs);
    setGlobalMsgCooldownSeconds(Math.max(1, Math.ceil((untilMs - Date.now()) / 1000)));
    setGlobalMsgCooldown(true);
  }, []);

  useEffect(() => {
    if (!globalMsgCooldownUntilMs) {
      setGlobalMsgCooldownSeconds(0);
      setGlobalMsgCooldown(false);
      return undefined;
    }
    const syncCooldown = () => {
      const remainingMs = globalMsgCooldownUntilMs - Date.now();
      if (remainingMs <= 0) {
        setGlobalMsgCooldownUntilMs(0);
        setGlobalMsgCooldownSeconds(0);
        setGlobalMsgCooldown(false);
        return false;
      }
      setGlobalMsgCooldownSeconds(Math.ceil(remainingMs / 1000));
      setGlobalMsgCooldown(true);
      return true;
    };
    if (!syncCooldown()) return undefined;
    const intervalId = setInterval(() => {
      if (!syncCooldown()) {
        clearInterval(intervalId);
      }
    }, 1000);
    return () => clearInterval(intervalId);
  }, [globalMsgCooldownUntilMs]);

  useEffect(() => {
    console.log('[MINI_CHAT_STATE_CHANGE]', {
      inRoomChatOpen,
      inRoomChatThreadId,
    });
  }, [inRoomChatOpen, inRoomChatThreadId]);

  // Keep access token ref current so keepalive fetch works during page unload
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      accessTokenRef.current = s?.access_token ?? null;
    });
    const { data: { subscription: _tokenSub } } = supabase.auth.onAuthStateChange((_, s) => {
      accessTokenRef.current = s?.access_token ?? null;
    });
    return () => _tokenSub.unsubscribe();
  }, []);

  // Active Ludo session state is kept in sync below (and cached in activeLudoSessionIdRef for beforeunload)
  const [showLudoGame, setShowLudoGame] = useState(false);
  const [showTriviaGame, setShowTriviaGame] = useState(false);

  const processGlobalMsgQueue = useCallback(() => {
    setGlobalMsgQueue(prev => {
      if (prev.length === 0) {
        setActiveGlobalMsg(null);
        globalMsgTimerRef.current = null;
        return prev;
      }

      const [next, ...rest] = prev;
      setActiveGlobalMsg(next);

      globalMsgTimerRef.current = setTimeout(() => {
        processGlobalMsgQueue();
      }, 12000);

      return rest;
    });
  }, []);

  const addToGlobalMsgQueue = useCallback((notif) => {
    if (!notif?.room_id) return;
    setGlobalMsgQueue(prev => {
      const newRepeated = Array(2).fill({ ...notif });

      if (prev.length === 0) {
        setTimeout(() => processGlobalMsgQueue(), 100);
        return newRepeated;
      }

      // Interleave new message with existing queue
      const merged = [];
      const maxLen = Math.max(prev.length, newRepeated.length);
      for (let i = 0; i < maxLen; i++) {
        if (i < prev.length) merged.push(prev[i]);
        if (i < newRepeated.length) merged.push(newRepeated[i]);
      }
      return merged;
    });
  }, [processGlobalMsgQueue]);

  const fetchActiveGlobalMessage = useCallback(async () => {
    console.log('[GLOBAL_MSG_FETCH]', { roomId });
    const ninetySecsAgo = new Date(Date.now() - 90000).toISOString();

    const { data } = await supabase
      .from('global_messages')
      .select('*')
      .not('room_id', 'is', null)
      .gte('created_at', ninetySecsAgo)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    console.log('[GLOBAL_MSG_FETCH_RESULT]', data);

    if (!data || !data.room_id) return;

    const { data: profile } = await supabase
      .from('v_user_profile_public')
      .select('name, avatar_url')
      .eq('id', data.user_id)
      .maybeSingle();

    const timeLeft = 90000 - (Date.now() - new Date(data.created_at).getTime());
    if (timeLeft <= 0) return;

    const notif = {
      id: data.id,
      message: data.message,
      user_id: data.user_id,
      room_id: data.room_id,
      senderName: profile?.name || i18n.t('s2.liveRoom.defaultUser'),
      senderAvatar: profile?.avatar_url || null,
      created_at: data.created_at,
    };

    const repeatsLeft = Math.min(2, Math.max(1, Math.floor(timeLeft / 12000)));
    for (let i = 0; i < repeatsLeft; i++) {
      addToGlobalMsgQueue(notif);
    }
  }, [addToGlobalMsgQueue]);

  useEffect(() => {
    const channel = supabase
      .channel('global_messages_rt')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'global_messages' },
        async (payload) => {
          if (!payload?.new) return;
          const msg = payload.new;
          if (!msg.room_id) return;

          const { data: profile } = await supabase
            .from('v_user_profile_public')
            .select('name, avatar_url')
            .eq('id', msg.user_id)
            .maybeSingle();

          const notif = {
            id: msg.id,
            message: msg.message,
            user_id: msg.user_id,
            room_id: msg.room_id,
            senderName: profile?.name || i18n.t('s2.liveRoom.defaultUser'),
            senderAvatar: profile?.avatar_url || null,
            created_at: msg.created_at,
          };

          addToGlobalMsgQueue(notif);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      clearTimeout(globalMsgTimerRef.current);
    };
  }, [addToGlobalMsgQueue]);

  const showNextLargeGiftBanner = useCallback(() => {
    if (!mountedRef.current) return;
    if (largeGiftBannerQueueRef.current.length === 0) {
      setLargeGiftBanner(null);
      largeGiftBannerTimerRef.current = null;
      return;
    }
    const nextBanner = largeGiftBannerQueueRef.current.shift();
    setLargeGiftBanner(nextBanner);
    if (largeGiftBannerTimerRef.current) {
      clearTimeout(largeGiftBannerTimerRef.current);
    }
    largeGiftBannerTimerRef.current = setTimeout(() => {
      largeGiftBannerTimerRef.current = null;
      showNextLargeGiftBanner();
    }, 8000);
  }, []);

  const enqueueLargeGiftBanner = useCallback((banner) => {
    if (!banner) return;
    largeGiftBannerQueueRef.current.push(banner);
    if (largeGiftBannerQueueRef.current.length > 20) {
      largeGiftBannerQueueRef.current = largeGiftBannerQueueRef.current.slice(-20);
    }
    if (!largeGiftBannerTimerRef.current) {
      showNextLargeGiftBanner();
    }
  }, [showNextLargeGiftBanner]);

  const globalGiftChannelRef = useRef(null);
  const globalGiftSeenRef = useRef(new Set());
  const receiveGlobalGiftRef = useRef(null);
  const publishedGlobalGiftIdsRef = useRef(new Set());
  useEffect(() => {
    const receiveGlobalGift = ({ payload }) => {
          if (!payload) return;
          const bannerId = payload.event_id || [payload.room_id, payload.ts, payload.sender_id, payload.gift_id].join(':');
          if (bannerId) {
            if (globalGiftSeenRef.current.has(bannerId)) return;
            globalGiftSeenRef.current.add(bannerId);
            while (globalGiftSeenRef.current.size > 200) globalGiftSeenRef.current.delete(globalGiftSeenRef.current.values().next().value);
          }

          // Cross-room/broadcast giant gifts show ONLY the Global Banner in other rooms.
          // Full-screen gift animations remain scoped strictly to their originating room/broadcast.
          enqueueLargeGiftBanner(fromGlobalBannerBroadcastPayload(payload));
        };
    receiveGlobalGiftRef.current = receiveGlobalGift;
    const globalGiftChannel = supabase.channel('global_large_gifts')
      .on('broadcast', { event: 'large_gift_banner' }, receiveGlobalGift).subscribe();

    globalGiftChannelRef.current = globalGiftChannel;
    return () => {
      receiveGlobalGiftRef.current = null;
      globalGiftChannelRef.current = null;
      supabase.removeChannel(globalGiftChannel);
    };
  }, [enqueueLargeGiftBanner]);

  const fetchRoomFollowState = async () => {
    if (!roomId) return;

    const { count } = await supabase
      .from('live_room_follows')
      .select('*', { count: 'exact', head: true })
      .eq('room_id', roomId);
    setFollowsCount(count || 0);

    const { data: followsData } = await supabase
      .from('live_room_follows')
      .select('user_id, created_at')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (followsData && followsData.length > 0) {
      const userIds = followsData.map((f) => f.user_id);
      const { data: profilesData } = await supabase
        .from('v_user_profile_public')
        .select('id, name, avatar_url, is_vip, vip_number')
        .in('id', userIds);

      const profilesMap = new Map((profilesData || []).map((p) => [p.id, p]));

      const merged = followsData.map((f) => {
        const profile = profilesMap.get(f.user_id) || {};
        return {
          user_id: f.user_id,
          name: profile.name || t('s2.liveRoom.defaultUser'),
          avatar_url: profile.avatar_url || null,
          is_vip: !!profile.is_vip,
          vip_number: profile.vip_number || null,
          followed_at: f.created_at,
        };
      });

      setFollowersList(merged);
    } else {
      setFollowersList([]);
    }

    if (user?.id) {
      const { data } = await supabase
        .from('live_room_follows')
        .select('id')
        .eq('room_id', roomId)
        .eq('user_id', user.id)
        .maybeSingle();
      setIsFollowingRoom(!!data);
      return;
    }

    setIsFollowingRoom(false);
  };

  const toggleFollowRoom = async () => {
    if (!user?.id || !roomId) return;

    const wasFollowing = isFollowingRoom;

    // Optimistic update
    setIsFollowingRoom(!wasFollowing);
    setFollowsCount((prev) => Math.max(0, prev + (wasFollowing ? -1 : 1)));

    try {
      if (wasFollowing) {
        const { error } = await supabase
          .from('live_room_follows')
          .delete()
          .eq('room_id', roomId)
          .eq('user_id', user.id);
        if (error) throw error;

        if (channelRef.current) {
          await channelRef.current.send({
            type: 'broadcast',
            event: 'room_follow_changed',
            payload: {
              room_id: roomId,
              user_id: user.id,
              action: 'unfollow',
              ts: Date.now(),
            },
          });
        }

        toastSuccess(t('s2.liveRoom.removedFromFavorites'), 1200);
      } else {
        const { error } = await supabase
          .from('live_room_follows')
          .insert({ room_id: roomId, user_id: user.id });
        if (error) throw error;

        const { data: profileData } = await supabase
          .from('v_user_profile_public')
          .select('id, name, avatar_url, is_vip, vip_number')
          .eq('id', user.id)
          .maybeSingle();

        if (channelRef.current) {
          await channelRef.current.send({
            type: 'broadcast',
            event: 'room_follow_changed',
            payload: {
              room_id: roomId,
              user_id: user.id,
              action: 'follow',
              profile: profileData || null,
              ts: Date.now(),
            },
          });
        }

        toastSuccess(t('s2.liveRoom.addedToFavorites'), 1200);
      }
    } catch (err) {
      // Revert optimistic update on error
      console.warn('[LiveRoomPage] toggle follow failed, rolling back', err);
      setIsFollowingRoom(wasFollowing);
      setFollowsCount((prev) => Math.max(0, prev + (wasFollowing ? 1 : -1)));
      toast(t('s2.liveRoom.failedUpdateFollow'), 1400);
    }
  };

  const [isUserCardOpen, setIsUserCardOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [selectedUserProfile, setSelectedUserProfile] = useState(null);
  const [selectedUserIsMod, setSelectedUserIsMod] = useState(false);
  const [cardLoading, setCardLoading] = useState(false);
const fetchProfileCardData = async (userId) => {
  if (!userId) return null;

  const { data: profile, error: profileError } = await supabase
    .from("v_user_profile_public")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (profileError || !profile) return null;

  let merged = { ...profile };

  try {
    const { data: ua } = await supabase
      .from("v_user_agency")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (ua) {
      merged = {
        ...merged,
        agency_id: ua.agency_id ?? merged.agency_id ?? null,
        agency_name:
          ua.agency_name ??
          merged.agency_name ??
          merged.family_name ??
          null,
        family_id: ua.agency_id ?? merged.family_id ?? null,
        family_name:
          ua.agency_name ??
          merged.family_name ??
          merged.agency_name ??
          null,
      };
    }
  } catch (e) {
    // ignore
  }

  const normalizedLevel =
  merged?.xp !== undefined && merged?.xp !== null
    ? getLevelFromXp(merged.xp)?.currentLevel ?? null
    : null;

const normalizedVipNumber =
  Number(
    merged?.vip_number ??
    merged?.vipLevel ??
    merged?.vip_level ??
    merged?.plan_level ??
    (merged?.is_vip ? 1 : 0)
  ) || 0;

return {
  ...merged,
  profile_id: merged?.profile_id ?? null,
  display_id:
    merged?.profile_id ??
    (String(merged?.id || "").slice(0, 6) || null),
  level: normalizedLevel,
  currentLevel: normalizedLevel,
  vip_number: normalizedVipNumber,
  agency_name:
    merged?.agency_name ??
    merged?.family_name ??
    null,
  family_name:
    merged?.family_name ??
    merged?.agency_name ??
    null,
};
};
  const [mutesMap, setMutesMap] = useState(new Map());
  const [myRoomRole, setMyRoomRole] = useState(null);
  const [roomRole, setRoomRole] = useState('guest');
  const [moderatorsMap, setModeratorsMap] = useState(new Map());
  const buildModeratorsMap = (rows = []) =>
    new Map(rows.map((row) => [String(row.user_id), String(row.role || 'mod').toLowerCase()]));
  const [kickOpen, setKickOpen] = useState(false);
  const [kickTargetId, setKickTargetId] = useState(null);
  const [kickBusy, setKickBusy] = useState(false);

  const activeDemoVisitors = useMemo(() => {
    const realIds = new Set(
      (activeParticipants || []).map((p) => String(p.user_id || p.id))
    );
    const now = Date.now();
    return (demoVisitors || []).filter((v) => {
      const uid = String(v?.user_id || v?.id || "");
      if (!uid || realIds.has(uid)) return false;
      if (v?.leave_after) {
        const leaveAt = new Date(v.leave_after).getTime();
        if (Number.isFinite(leaveAt) && leaveAt <= now) return false;
      }
      return true;
    });
  }, [demoVisitors, activeParticipants]);

  const visibleParticipants = useMemo(
    () => [...(activeParticipants || []), ...activeDemoVisitors],
    [activeParticipants, activeDemoVisitors]
  );

  async function fetchCurrentPeopleRanked(targetRoomId) {
    if (!targetRoomId) {
      setCurrentPeopleRanked([]);
      return;
    }

    const onlineUsers = Array.isArray(visibleParticipants) ? visibleParticipants : [];
    const onlineIds = [...new Set(onlineUsers.map((p) => p.user_id).filter(Boolean))];

    if (!onlineIds.length) {
      setCurrentPeopleRanked([]);
      return;
    }

    let sendersMap = new Map();
    const cache = topSendersCacheRef.current;
    const cacheFresh =
      cache.roomId === targetRoomId &&
      cache.map instanceof Map &&
      Date.now() - cache.fetchedAt < 15000;

    if (cacheFresh) {
      sendersMap = cache.map;
    } else {
      try {
        if (!cache.promise || cache.roomId !== targetRoomId) {
          const promise = Promise.resolve(
            supabase
              .from("v_room_top_senders_alltime")
              .select("*")
              .eq("room_id", targetRoomId)
          ).then(({ data: sendersRows, error }) => {
            if (!error && Array.isArray(sendersRows)) {
              const built = new Map(
                sendersRows.map((row) => [String(row.sender_id), Number(row.total_coins || 0)])
              );
              topSendersCacheRef.current = {
                roomId: targetRoomId,
                fetchedAt: Date.now(),
                promise: null,
                map: built,
              };
              return built;
            }
            if (topSendersCacheRef.current.promise === promise) {
              topSendersCacheRef.current.promise = null;
            }
            return new Map();
          }).catch((err) => {
            if (topSendersCacheRef.current.promise === promise) {
              topSendersCacheRef.current.promise = null;
            }
            throw err;
          });
          topSendersCacheRef.current = {
            roomId: targetRoomId,
            fetchedAt: cache.fetchedAt,
            promise,
            map: cache.map,
          };
        }
        sendersMap = await topSendersCacheRef.current.promise;
      } catch (err) {
        console.warn("current people ranking error:", err);
      }
    }

    const merged = onlineUsers.map((p) => {
      const uidStr = String(p.user_id || "");
      const isHost = !!(room?.owner_user_id && uidStr === String(room.owner_user_id));
      const roleStr = roomAdminsMap.has(uidStr)
        ? "admin"
        : moderatorsMap.has(uidStr)
          ? "mod"
          : null;
      return {
        user_id: p.user_id,
        id: p.user_id,
        name: p.display_name || p.name || t("s2.liveRoom.defaultUser"),
        display_name: p.display_name || p.name || t("s2.liveRoom.defaultUser"),
        avatar: p.avatar_url || "",
        avatar_url: p.avatar_url || null,
        is_host: isHost,
        is_mod: roleStr === "mod",
        is_room_admin: roleStr === "admin",
        roleLabel: isHost
          ? t("s2.liveRoom.roleHost")
          : roleStr === "admin"
            ? t("s2.liveRoom.roleAdmin")
            : roleStr === "mod"
              ? t("s2.liveRoom.roleMod")
              : null,
        is_demo_visitor: !!p.is_demo_visitor,
        support_coins: p.is_demo_visitor ? 0 : (sendersMap.get(uidStr) || 0),
        identity: p.raw_profile, // Reuse already-loaded profile for visual badges only.
      };
    });

    merged.sort((a, b) => {
      if (Boolean(a.is_demo_visitor) !== Boolean(b.is_demo_visitor)) {
        return a.is_demo_visitor ? 1 : -1;
      }
      if ((b.support_coins || 0) !== (a.support_coins || 0)) {
        return (b.support_coins || 0) - (a.support_coins || 0);
      }
      return String(a.name || "").localeCompare(String(b.name || ""));
    });

    setCurrentPeopleRanked(merged);
  }
  useEffect(() => {
    if (!roomId) return;
    fetchCurrentPeopleRanked(roomId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, visibleParticipants, room?.owner_user_id, moderatorsMap, roomAdminsMap]);

  const [kickMinutes, setKickMinutes] = useState(10);
  const [banOpen, setBanOpen] = useState(false);
  const [banTargetId, setBanTargetId] = useState(null);
  const [banBusy, setBanBusy] = useState(false);
  const [banReason, setBanReason] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState("general");
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [roomAvatarUploading, setRoomAvatarUploading] = useState(false);
  const [roomAvatarVipUploading, setRoomAvatarVipUploading] = useState(false);
  const [roomBackgroundUploading, setRoomBackgroundUploading] = useState(false);
  const [roomBackgroundMediaFailed, setRoomBackgroundMediaFailed] = useState(false);
  const [bgVisible, setBgVisible] = useState(true);
  const prevBgUrlRef = useRef(null);
  const [bannedList, setBannedList] = useState([]);
  const [loadingBans, setLoadingBans] = useState(false);
  const [seatMenuOpen, setSeatMenuOpen] = useState(false);
  const [seatMenuSeatNo, setSeatMenuSeatNo] = useState(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteTargetUserId, setInviteTargetUserId] = useState(null);
  const [inviteOnlyMode, setInviteOnlyMode] = useState(false);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [leaveRoomOpen, setLeaveRoomOpen] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [leaderboardTab, setLeaderboardTab] = useState("weekly");
  const [leaderboardData, setLeaderboardData] = useState([]);

  useEffect(() => {
    setRoomBackgroundMediaFailed(false);
  }, [room?.background_url]);

  useEffect(() => {
    const nextUrl = room?.background_url || null;
    const prevUrl = prevBgUrlRef.current;
    prevBgUrlRef.current = nextUrl;

    if (!prevUrl || !nextUrl || prevUrl === nextUrl) {
      setBgVisible(true);
      return undefined;
    }

    setBgVisible(false);
    const timer = setTimeout(() => {
      setBgVisible(true);
    }, 220);

    return () => clearTimeout(timer);
  }, [room?.background_url]);

  const leaderboardRefreshTimerRef = useRef(null);
  const refreshLeaderboardNow = useCallback(() => {
  if (!roomId) return;

  fetchLeaderboard(
    roomId,
    leaderboardTab === "weekly" ? "weekly" : "alltime"
  );
}, [roomId, leaderboardTab]);

const scheduleLeaderboardRefresh = useCallback((delay = 500) => {
  topSendersCacheRef.current.fetchedAt = 0;
  if (leaderboardRefreshTimerRef.current) {
    clearTimeout(leaderboardRefreshTimerRef.current);
  }

  leaderboardRefreshTimerRef.current = setTimeout(() => {
    if (!mountedRef.current) return;
    refreshLeaderboardNow();
  }, delay);
}, [refreshLeaderboardNow]);

 async function fetchLeaderboard(targetRoomId, period = "alltime") {
  if (!targetRoomId) return;

  const source =
    period === "weekly"
      ? "v_room_top_senders_24h"
      : "v_room_top_senders_alltime";

  const coinsColumn =
    period === "weekly"
      ? "coins_sent_24h"
      : "total_coins";

  const userIdColumn =
    period === "weekly"
      ? "user_id"
      : "sender_id";

  const { data, error } = await supabase
    .from(source)
    .select("*")
    .eq("room_id", targetRoomId)
    .order(coinsColumn, { ascending: false })
    .limit(50);

  if (error) {
    console.error("Leaderboard source error:", error);
    setLeaderboardData([]);
    return;
  }

  const rows = data || [];
  const userIds = rows.map((row) => row[userIdColumn]).filter(Boolean);

  if (!userIds.length) {
    setLeaderboardData([]);
    return;
  }

  const { data: profilesData, error: profilesError } = await supabase
    .from("v_user_profile_public")
    .select("id, name, avatar_url, is_vip, vip_number")
    .in("id", userIds);

  if (profilesError) {
    console.error("Leaderboard profiles error:", profilesError);
    setLeaderboardData([]);
    return;
  }

  const profilesMap = new Map(
    (profilesData || []).map((p) => [p.id, p])
  );

  const formatted = rows.map((row, index) => {
    const uid = row[userIdColumn];
    const profile = profilesMap.get(uid);

    return {
      rank: index + 1,
      user_id: uid,
      name: profile?.name || t("s2.liveRoom.defaultUser"),
      avatar: profile?.avatar_url || "",
      coins: Number(row[coinsColumn] || 0),
      is_vip: !!profile?.is_vip,
      vip_number: profile?.vip_number || null,
      gifts_count: Number(row.gifts_count || 0),
      last_at: row.last_at || null,
    };
  });

  setLeaderboardData(formatted);
}
useEffect(() => {
  if (!roomId) return;

  fetchLeaderboard(
    roomId,
    leaderboardTab === "weekly" ? "weekly" : "alltime"
  );
}, [roomId, leaderboardTab]);
  const [giftPanelOpen, setGiftPanelOpen] = useState(false);
  const [giftPanelTarget, setGiftPanelTarget] = useState(null);
  const [userWalletCoins, setUserWalletCoins] = useState(0);
  const { tierConfigs: coinDropTierConfigs } = useCoinDropTierConfigs();
  const coinDrops = useCoinDrops({
    surface: 'room',
    contextId: room?.id || null,
    userId: user?.id || null,
  });
  const clearCoinDropHistoryRef = useRef(coinDrops.clearSettledHistory);
  clearCoinDropHistoryRef.current = coinDrops.clearSettledHistory;
  const [floatingRepeat, setFloatingRepeat] = useState(null);
  const floatingRepeatTimerRef = useRef(null);
  const [giftTarget, setGiftTarget] = useState(null);
  const [giftTargetMode, setGiftTargetMode] = useState("all");
  const [giftQuantity, setGiftQuantity] = useState(1);
  const [giftSelectedRecipient, setGiftSelectedRecipient] = useState(null);
  const [isJoinedToRoom, setIsJoinedToRoom] = useState(false);
  const [admittedContext, setAdmittedContext] = useState(null);
  const admissionAttemptRef = useRef({ scope: null, epoch: 0, pending: null, accepted: null, leaving: false });
  const admissionScope = roomId && user?.id ? `${roomId}:${user.id}` : null;
  if (admissionAttemptRef.current.scope !== admissionScope) {
    admissionAttemptRef.current = { scope: admissionScope, epoch: admissionAttemptRef.current.epoch + 1, pending: null, accepted: null, leaving: false };
  }
  const seatCleanupGateRef = useRef(null);
  if (!seatCleanupGateRef.current) seatCleanupGateRef.current = createVoiceSeatCleanupGate();
  seatCleanupGateRef.current.setContext(roomId, user?.id);
  useEffect(() => () => seatCleanupGateRef.current.leave(roomId, user?.id), [roomId, user?.id]);
  const voiceAttemptRef = useRef(0);
  const voiceConnectingRef = useRef(false);
  const voiceContextRequestRef = useRef(null);
  const voiceReconnectRef = useRef(null);
  const latestVoiceStartRef = useRef(null);
  const [rtStatus, setRtStatus] = useState("INIT");
  const [showJoinPinModal, setShowJoinPinModal] = useState(false);
  const [joinPinInput, setJoinPinInput] = useState("");
  const [joinPinError, setJoinPinError] = useState("");

  const [lastSentGift, setLastSentGift] = useState(null);
  const [repeatSending, setRepeatSending] = useState(false);
  const [showRepeatButton, setShowRepeatButton] = useState(false);
  const [largeGiftBanner, setLargeGiftBanner] = useState(null);
  const largeGiftBannerTimerRef = useRef(null);
  const [roomLikeCount, setRoomLikeCount] = useState(0);
  const [showRoomEngagement, setShowRoomEngagement] = useState(false);
  const roomHeartsRef = useRef(null);
  const pendingHeartTapsRef = useRef(0);
  const myRoomTapsRef = useRef(0);
  const heartFlushTimerRef = useRef(null);
  const roomLikeCountRef = useRef(0);
  const canModerateRoomRef = useRef(false);
  roomLikeCountRef.current = roomLikeCount;

  useEffect(() => {
    setRoomLikeCount(0);
    setShowRoomEngagement(false);
    pendingHeartTapsRef.current = 0;
    myRoomTapsRef.current = 0;
    if (heartFlushTimerRef.current) {
      clearTimeout(heartFlushTimerRef.current);
      heartFlushTimerRef.current = null;
    }
  }, [roomId]);

  useEffect(() => {
    const serverLikes = Number(room?.like_count || 0);
    if (serverLikes >= 0) {
      setRoomLikeCount((prev) => Math.max(prev, serverLikes));
    }
  }, [room?.id, room?.like_count]);

  const loadRoomEngagementSummary = useCallback(async () => {
    if (!roomId || !user?.id) return;
    try {
      const { data } = await supabase.rpc('get_live_room_engagement_summary', {
        p_room_id: roomId,
      });
      if (mountedRef.current && data?.success) {
        setRoomLikeCount(Number(data.total_points || 0));
        if (typeof data.my_taps === 'number') {
          myRoomTapsRef.current = Math.max(myRoomTapsRef.current, Number(data.my_taps));
        }
      }
    } catch { }
  }, [roomId, user?.id]);
  const loadRoomEngagementSummaryRef = useRef(null);
  loadRoomEngagementSummaryRef.current = loadRoomEngagementSummary;

  useEffect(() => {
    return () => {
      if (heartFlushTimerRef.current) {
        clearTimeout(heartFlushTimerRef.current);
        heartFlushTimerRef.current = null;
      }
    };
  }, []);

  const flushRoomHeartTaps = useCallback(async () => {
    heartFlushTimerRef.current = null;
    const batch = Math.min(25, pendingHeartTapsRef.current);
    pendingHeartTapsRef.current = Math.max(0, pendingHeartTapsRef.current - batch);
    if (batch <= 0 || !roomId || !user?.id || canModerateRoomRef.current) return;

    let authoritativeTotal = roomLikeCountRef.current;
    try {
      const { data } = await supabase.rpc('record_live_room_taps', {
        p_room_id: roomId,
        p_tap_count: batch,
      });
      if (mountedRef.current && data?.success) {
        if (typeof data.user_taps === 'number' && !data.ignored_host) {
          myRoomTapsRef.current = Math.max(myRoomTapsRef.current, Number(data.user_taps));
        }
        if (typeof data.total_points === 'number') {
          authoritativeTotal = Number(data.total_points);
          setRoomLikeCount(authoritativeTotal);
        }
      }
    } catch { }

    try {
      if (channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'room_heart_tap',
          payload: {
            room_id: roomId,
            sender_id: user.id,
            count: batch,
            total_points: authoritativeTotal,
          },
        });
      }
    } catch { }

    if (pendingHeartTapsRef.current > 0 && !heartFlushTimerRef.current) {
      heartFlushTimerRef.current = setTimeout(flushRoomHeartTaps, 550);
    }
  }, [roomId, user?.id]);

  const handleRoomHeartTap = useCallback(() => {
    if (!roomId || !user?.id) return;
    if (canModerateRoomRef.current) {
      setShowRoomEngagement(true);
      return;
    }
    roomHeartsRef.current?.spawn(1);
    const prevTaps = myRoomTapsRef.current;
    const nextTaps = prevTaps + 1;
    myRoomTapsRef.current = nextTaps;
    const pointDelta =
      calculateTapEngagementPoints(nextTaps) - calculateTapEngagementPoints(prevTaps);
    if (pointDelta > 0) {
      setRoomLikeCount((prev) => prev + pointDelta);
    }
    pendingHeartTapsRef.current += 1;
    if (pendingHeartTapsRef.current >= 10) {
      if (heartFlushTimerRef.current) {
        clearTimeout(heartFlushTimerRef.current);
        heartFlushTimerRef.current = null;
      }
      void flushRoomHeartTaps();
    } else if (!heartFlushTimerRef.current) {
      heartFlushTimerRef.current = setTimeout(flushRoomHeartTaps, 550);
    }
  }, [roomId, user?.id, flushRoomHeartTaps]);
  const [micGiftTotals, setMicGiftTotals] = useState({});
  const [micGiftTotalsReady, setMicGiftTotalsReady] = useState(false);

  // PK States
  const [pkSession, setPkSession] = useState(null);
  const [pkParticipants, setPkParticipants] = useState([]);
  const [pkDisplaySides, setPkDisplaySides] = useState({ A: [], B: [] });
  const [pkLoading, setPkLoading] = useState(false);
  const [pkBusy, setPkBusy] = useState(false);
  const [pkError, setPkError] = useState("");
  const [pkRemainingMs, setPkRemainingMs] = useState(0);
  const [showPkModal, setShowPkModal] = useState(false);
  const [showGamesLobby, setShowGamesLobby] = useState(false);
  const [showSpinGame, setShowSpinGame] = useState(false);
  const [spinMinimized, setSpinMinimized] = useState(false);
  const [dismissedSpinSessionId, setDismissedSpinSessionId] = useState(null);
  const [showRaceGame, setShowRaceGame] = useState(false);
  const [raceMinimized, setRaceMinimized] = useState(false);
  const [dismissedRaceSessionId, setDismissedRaceSessionId] = useState(null);
  const [ludoMinimized, setLudoMinimized] = useState(false);
  const [dismissedLudoSessionId, setDismissedLudoSessionId] = useState(null);
  const [triviaMinimized, setTriviaMinimized] = useState(false);
  const [dismissedTriviaSessionId, setDismissedTriviaSessionId] = useState(null);
  const [triviaAutoOpenSetup, setTriviaAutoOpenSetup] = useState(false);
  const [showCrackGame, setShowCrackGame] = useState(false);
  const [crackMinimized, setCrackMinimized] = useState(false);
  const [showSlotGame, setShowSlotGame] = useState(false);
  const [slotMinimized, setSlotMinimized] = useState(false);
  const [activeSpinSession, setActiveSpinSession] = useState(null);
  const [activeRaceSession, setActiveRaceSession] = useState(null);
  const [activeLudoSession, setActiveLudoSession] = useState(null);
  const [activeTriviaSession, setActiveTriviaSession] = useState(null);
  const bgVideoRef = useRef(null);
  const roomModalsActivatedRef = useRef(false);
  const showCrackGameRef = useRef(false);
  showCrackGameRef.current = showCrackGame;
  const crackMinimizedRef = useRef(false);
  crackMinimizedRef.current = crackMinimized;
  const showSlotGameRef = useRef(false);
  showSlotGameRef.current = showSlotGame;
  const activeSpinSessionRef = useRef(null);
  activeSpinSessionRef.current = activeSpinSession;
  const showSpinGameRef = useRef(false);
  showSpinGameRef.current = showSpinGame;
  const spinMinimizedRef = useRef(false);
  spinMinimizedRef.current = spinMinimized;
  const dismissedSpinSessionIdRef = useRef(null);
  dismissedSpinSessionIdRef.current = dismissedSpinSessionId;
  const activeRaceSessionRef = useRef(null);
  activeRaceSessionRef.current = activeRaceSession;
  const showRaceGameRef = useRef(false);
  showRaceGameRef.current = showRaceGame;
  const raceMinimizedRef = useRef(false);
  raceMinimizedRef.current = raceMinimized;
  const dismissedRaceSessionIdRef = useRef(null);
  dismissedRaceSessionIdRef.current = dismissedRaceSessionId;
  const activeLudoSessionRef = useRef(null);
  activeLudoSessionRef.current = activeLudoSession;
  activeLudoSessionIdRef.current = activeLudoSession?.status === 'playing' ? activeLudoSession.id : null;
  const showLudoGameRef = useRef(false);
  showLudoGameRef.current = showLudoGame;
  const ludoMinimizedRef = useRef(false);
  ludoMinimizedRef.current = ludoMinimized;
  const dismissedLudoSessionIdRef = useRef(null);
  dismissedLudoSessionIdRef.current = dismissedLudoSessionId;
  const activeTriviaSessionRef = useRef(null);
  activeTriviaSessionRef.current = activeTriviaSession;
  const showTriviaGameRef = useRef(false);
  showTriviaGameRef.current = showTriviaGame;
  const triviaMinimizedRef = useRef(false);
  triviaMinimizedRef.current = triviaMinimized;
  const dismissedTriviaSessionIdRef = useRef(null);
  dismissedTriviaSessionIdRef.current = dismissedTriviaSessionId;
  useEffect(() => {
    setRoomRole('guest');
    setMyRoomRole(null);
  }, [roomId, user?.id]);
  useEffect(() => {
    if (!roomId) return;
    let active = true;
    setActiveSpinSession(null);
    setActiveRaceSession(null);
    setActiveLudoSession(null);
    setActiveTriviaSession(null);
    setShowSpinGame(false);
    setShowRaceGame(false);
    setShowLudoGame(false);
    setShowTriviaGame(false);
    setShowCrackGame(false);
    setShowSlotGame(false);
    setSpinMinimized(false);
    setRaceMinimized(false);
    setLudoMinimized(false);
    setTriviaMinimized(false);
    setCrackMinimized(false);
    setSlotMinimized(false);
    setDismissedSpinSessionId(null);
    setDismissedRaceSessionId(null);
    setDismissedLudoSessionId(null);
    setDismissedTriviaSessionId(null);
    setTriviaAutoOpenSetup(false);
    Promise.all([
      supabase
        .from('room_spin_sessions')
        .select('*')
        .eq('room_id', roomId)
        .eq('is_staff_practice', false)
        .in('status', ['waiting', 'spinning'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('room_race_sessions')
        .select('*')
        .eq('room_id', roomId)
        .eq('is_staff_practice', false)
        .in('status', ['waiting', 'playing'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('room_ludo_sessions')
        .select('*')
        .eq('room_id', roomId)
        .eq('is_staff_practice', false)
        .in('status', ['waiting', 'playing'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('room_trivia_sessions')
        .select('*')
        .eq('room_id', roomId)
        .eq('is_staff_practice', false)
        .in('status', ['waiting', 'active'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]).then(([spinRes, raceRes, ludoRes, triviaRes]) => {
      if (!active) return;
      setActiveSpinSession(spinRes?.data || null);
      setActiveRaceSession(raceRes?.data || null);
      setActiveLudoSession(ludoRes?.data || null);
      setActiveTriviaSession(triviaRes?.data || null);
    });
    return () => { active = false; };
  }, [roomId]);
  useEffect(() => {
    if (!roomId || !isJoinedToRoom) return undefined;
    let active = true;
    supabase
      .rpc('get_room_spin_snapshot', {
        p_room_id: roomId,
        p_staff_practice: false,
      })
      .then(({ data, error }) => {
        if (!active || error || !data || typeof data !== 'object') return;
        setActiveSpinSession(data.session || null);
      })
      .catch(() => {});
    supabase
      .rpc('get_room_race_snapshot', {
        p_room_id: roomId,
      })
      .then(({ data, error }) => {
        if (!active || error || !data || typeof data !== 'object') return;
        setActiveRaceSession(data.session || null);
      })
      .catch(() => {});
    supabase
      .rpc('get_room_ludo_snapshot', {
        p_room_id: roomId,
      })
      .then(({ data, error }) => {
        if (!active || error || !data || typeof data !== 'object') return;
        setActiveLudoSession(data.session || null);
      })
      .catch(() => {});
    supabase
      .rpc('get_trivia_snapshot', {
        p_room_id: roomId,
      })
      .then(({ data, error }) => {
        if (!active || error || !data || typeof data !== 'object') return;
        const sess = data.session;
        setActiveTriviaSession(
          sess && (sess.status === 'waiting' || sess.status === 'active') ? sess : null
        );
      })
      .catch(() => {});
    return () => { active = false; };
  }, [roomId, isJoinedToRoom]);
  const [pkSeatA, setPkSeatA] = useState("");
  const [pkSeatB, setPkSeatB] = useState("");
  const [pkDuration, setPkDuration] = useState(5);
  const [pkScores, setPkScores] = useState({ A: 0, B: 0 });
  const [pkResultOpen, setPkResultOpen] = useState(false);
  const pkShownResultRef = useRef(null);
  const [pkResultData, setPkResultData] = useState(null);

  const [pkMode, setPkMode] = useState("1v1");
  const [pkSeatsA, setPkSeatsA] = useState([]);
  const [pkSeatsB, setPkSeatsB] = useState([]);

  // ==========================================
  // Helper Functions that don't depend on hooks 
  // (can be placed above memos)
  // ==========================================
  const getRequiredPkTeamSize = (mode) => {
    if (mode === "2v2") return 2;
    if (mode === "3v3") return 3;
    return 1;
  };

  const togglePkSeat = (side, seatNoStr) => {
    const requiredCount = getRequiredPkTeamSize(pkMode);

    if (side === "A") {
      setPkSeatsA((prev) => {
        if (prev.includes(seatNoStr)) {
          return prev.filter((s) => s !== seatNoStr);
        }
        if (prev.length >= requiredCount) {
          toast(t("s2.liveRoom.maxSeatsSideA", { count: requiredCount }), 1200);
          return prev;
        }
        return [...prev, seatNoStr];
      });
      return;
    }

    setPkSeatsB((prev) => {
      if (prev.includes(seatNoStr)) {
        return prev.filter((s) => s !== seatNoStr);
      }
      if (prev.length >= requiredCount) {
        toast(t("s2.liveRoom.maxSeatsSideB", { count: requiredCount }), 1200);
        return prev;
      }
      return [...prev, seatNoStr];
    });
  };

  // ==========================================
  // 4. Memos & Callbacks
  // ==========================================
  const hostUser = useMemo(() => {
    if (!room?.owner_user_id) return null;
    const p = activeParticipants.find((x) => String(x.user_id) === String(room.owner_user_id));
    if (p) {
      return {
        id: p.user_id,
        name: p.name || p.username || p.display_name || p.full_name || t("s2.liveRoom.host"),
        isHost: true,
        avatar_url: p.avatar_url || p.photo_url || p.profile_image || p.image || p.avatar || null
      };
    }
    return { id: room.owner_user_id, name: t("s2.liveRoom.host"), isHost: true, avatar_url: null };
  }, [room?.owner_user_id, activeParticipants, t]);

  const isOwner = useMemo(() => {
    return !!(room?.owner_user_id && user?.id && String(room.owner_user_id) === String(user.id));
  }, [room?.owner_user_id, user?.id]);

  const isModerator = useMemo(() => {
    return String(myRoomRole || "").toLowerCase() === "mod";
  }, [myRoomRole]);

  const effectiveSeats = useMemo(() => {
    return (micSeats || []).map(seat => {
      let occupant = null;
      if (seat.user_id) {
        occupant =
          activeParticipants.find(p => String(p.user_id) === String(seat.user_id)) ||
          activeParticipants.find(p => String(p.id) === String(seat.user_id)) ||
          // Canonical seats have already been checked against active participants.
          // A delayed public-profile read must not turn an occupied seat into Empty.
          { user_id: seat.user_id, display_name: t("s2.liveRoom.defaultUser"), avatar_url: null };
      }

      const renderedSeat = {
        ...seat,
        occupant,
        isOccupied: !!occupant,
        user_id: occupant ? seat.user_id : null
      };

      return renderedSeat;
    });
  }, [micSeats, activeParticipants, t]);

  const occupiedPkEligibleSeats = useMemo(() => {
    return (effectiveSeats || []).filter((s) => !!s.user_id && !!s.occupant);
  }, [effectiveSeats]);

  const seatedUsers = useMemo(() => {
    return (effectiveSeats || [])
      .filter(s => s.user_id)
      .map(s => {
        const participant = participantsMap?.[s.user_id];
        return {
          user_id: s.user_id,
          name: participant?.name || participant?.display_name || t("s2.liveRoom.defaultUser"),
          avatar_url: participant?.avatar_url || null,
        };
      });
  }, [effectiveSeats, participantsMap, t]);

  const micUsersForGift = useMemo(() => {
    const users = [];
    const seen = new Set();
    (effectiveSeats || []).forEach(seat => {
      if (seat.user_id && String(seat.user_id) !== String(user?.id) && !seat.occupant?.is_demo_visitor && !seen.has(seat.user_id)) {
        seen.add(seat.user_id);
        users.push(seat.occupant || { id: seat.user_id, user_id: seat.user_id, name: t("s2.liveRoom.defaultUser") });
      }
    });
    return users;
  }, [effectiveSeats, user?.id, t]);

  const roomUsersForGift = useMemo(() => {
    const users = [];
    const seen = new Set();
    (activeParticipants || []).forEach(p => {
      if (p?.is_demo_visitor) return;
      const uid = p.user_id || p.id;
      if (uid && String(uid) !== String(user?.id) && !seen.has(uid)) {
        seen.add(uid);
        users.push(p);
      }
    });
    return users;
  }, [activeParticipants, user?.id]);

  const giftPanelUsers = useMemo(() => {
    const allLabel = t("s2.liveRoom.everyoneInRoom");
    const micLabel = t("s2.liveRoom.everyoneOnMic");
    const allOption = {
      id: 'all_users_virtual',
      user_id: 'all_users_virtual',
      name: allLabel,
      display_name: allLabel,
      username: allLabel,
      full_name: allLabel,
      avatar_url: null,
    };
    const micOption = {
      id: 'mic_users_virtual',
      user_id: 'mic_users_virtual',
      name: micLabel,
      display_name: micLabel,
      username: micLabel,
      full_name: micLabel,
      avatar_url: null,
    };
    return [allOption, micOption, ...(activeParticipants || []).filter((p) => !p?.is_demo_visitor)];
  }, [activeParticipants, t]);

  const pkSideA = useMemo(() => {
    const fromParticipants = (pkParticipants || []).filter((p) => p.side === "A");
    const fromDisplaySides = pkDisplaySides.A || [];

    const hasRealParticipantData =
      fromParticipants.length > 0 &&
      fromParticipants.some(
        (p) =>
          (p?.display_name && p.display_name !== t("s2.liveRoom.defaultUser")) ||
          (p?.avatar_url && p.avatar_url !== FALLBACK_AVATAR)
      );

    // مهم: لو participants أكثر عدداً من displaySides، استخدمهم
    if (fromParticipants.length > fromDisplaySides.length) {
      return fromParticipants;
    }

    return hasRealParticipantData ? fromParticipants : fromDisplaySides;
  }, [pkParticipants, pkDisplaySides, t]);

  const pkSideB = useMemo(() => {
    const fromParticipants = (pkParticipants || []).filter((p) => p.side === "B");
    const fromDisplaySides = pkDisplaySides.B || [];

    const hasRealParticipantData =
      fromParticipants.length > 0 &&
      fromParticipants.some(
        (p) =>
          (p?.display_name && p.display_name !== t("s2.liveRoom.defaultUser")) ||
          (p?.avatar_url && p.avatar_url !== FALLBACK_AVATAR)
      );

    if (fromParticipants.length > fromDisplaySides.length) {
      return fromParticipants;
    }

    return hasRealParticipantData ? fromParticipants : fromDisplaySides;
  }, [pkParticipants, pkDisplaySides, t]);

  const pkRemainingLabel = useMemo(() => {
  const totalSec = Math.floor(pkRemainingMs / 1000);
  const mm = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const ss = String(totalSec % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}, [pkRemainingMs]);

  const pkUserSideMap = useMemo(() => {
    const map = new Map();
    (pkParticipants || []).forEach((p) => {
      if (p?.user_id && p?.side) map.set(String(p.user_id), p.side);
    });
    return map;
  }, [pkParticipants]);

  const triggerRoomVehicleEntrance = useCallback(
    async (targetUserId, displayName, avatarUrl) => {
      if (!roomId || !targetUserId) return false;
      const nowMs = Date.now();
      const last = vehicleCooldownRef.current.get(String(targetUserId)) || 0;
      if (nowMs - last < 8000) return false;
      vehicleCooldownRef.current.set(String(targetUserId), nowMs);

      try {
        const { data, error } = await supabase.rpc("cosmetic_appearance_read", {
          p_surface: "room",
          p_context: roomId,
          p_targets: [targetUserId],
        });
        if (error || !Array.isArray(data?.items)) return false;
        const veh = data.items.find((x) => x.slot === "vehicle");
        if (!veh || !mountedRef.current) return false;
        const vehKey = `${targetUserId}_${nowMs}`;
        const matchedVeh = STORE_COLLECTION.find(
          (x) =>
            (veh.item_code && x.id === veh.item_code) ||
            (veh.item_id && x.catalog_id === veh.item_id)
        );
        const vehicleName =
          getCatalogItemName({ ...(matchedVeh || {}), ...veh }) ||
          veh.name_ar ||
          veh.name ||
          "";
        enqueueStageItemSafe({
          id: `veh-${vehKey}`,
          kind: "vehicle",
          priority: resolveStagePriority("vehicle", veh),
          senderId: targetUserId,
          payload: {
            ...veh,
            key: vehKey,
            user_id: targetUserId,
            user_name: displayName || t("s2.liveRoom.defaultUser"),
            user_avatar: avatarUrl || FALLBACK_AVATAR,
          },
        });
        const vehNotifMsg = {
          id: `veh_notif_${vehKey}`,
          type: "vehicle_join_notification",
          user_id: targetUserId,
          name: displayName || t("s2.liveRoom.defaultUser"),
          avatar: avatarUrl || FALLBACK_AVATAR,
          vehicle_name: vehicleName,
          vehicle_icon: veh.image_url || matchedVeh?.image_url || null,
          tone: veh.tone || matchedVeh?.tone || "gold",
          created_at: new Date(nowMs).toISOString(),
        };
        setRoomGiftMessages((prev) => {
          const list = prev || [];
          if (
            list.some(
              (m) =>
                m?.type === "vehicle_join_notification" &&
                String(m.user_id) === String(targetUserId) &&
                nowMs - Date.parse(m.created_at || "") < 30000
            )
          ) {
            return list;
          }
          return [...list, vehNotifMsg];
        });
        return true;
      } catch {
        /* non-blocking entrance presentation */
        return false;
      }
    },
    [roomId, t, enqueueStageItemSafe]
  );

  const announceParticipantJoin = useCallback(
    async (p) => {
      if (!p?.user_id || !mountedRef.current) return;
      const uid = String(p.user_id);
      if (user?.id && uid === String(user.id)) return;

      const nowMs = Date.now();
      const prevAnnouncedAt = recentJoinAnnouncedRef.current.get(uid) || 0;
      if (nowMs - prevAnnouncedAt < 15000) return;
      recentJoinAnnouncedRef.current.set(uid, nowMs);
      while (recentJoinAnnouncedRef.current.size > 200) {
        recentJoinAnnouncedRef.current.delete(recentJoinAnnouncedRef.current.keys().next().value);
      }

      const name = p?.display_name || p?.full_name || p?.name || t("s2.liveRoom.defaultUser");
      const avatar = p?.avatar_url || FALLBACK_AVATAR;

      const hadVehicle = await triggerRoomVehicleEntrance(p.user_id, name, avatar);
      if (hadVehicle || !mountedRef.current) return;

      const joinMsg = {
        id: `join_${uid}_${nowMs}`,
        type: "join_notification",
        user_id: p.user_id,
        name,
        avatar,
        created_at: new Date(nowMs).toISOString(),
      };
      setRoomGiftMessages((prev) => {
        const list = prev || [];
        if (
          list.some(
            (m) =>
              (m?.type === "join_notification" || m?.type === "vehicle_join_notification") &&
              String(m.user_id) === uid &&
              nowMs - Date.parse(m.created_at || "") < 15000
          )
        ) {
          return list;
        }
        return [...list, joinMsg];
      });
    },
    [user?.id, t, triggerRoomVehicleEntrance]
  );

  const micChangePendingRef = useRef(false);
  const [micChangePending, setMicChangePending] = useState(false);
  const toggleMicMute = useCallback(async () => {
    if (micChangePendingRef.current) return;
    const lkRoom = livekitRoomRef.current;
    const nextMuted = !isMicMuted;
    micChangePendingRef.current = true;
    setMicChangePending(true);
    try {
      const hasSeat = (micSeats || []).some(s => String(s.user_id) === String(user?.id));
      await changeVoiceMicrophone(lkRoom, nextMuted, hasSeat);
      if (livekitRoomRef.current !== lkRoom) return;
      setIsMicMuted(nextMuted);
      setFilterMuted(nextMuted);
    } catch (error) {
      if (livekitRoomRef.current === lkRoom && error?.message !== "voice_microphone_cancelled") {
        toast(getLocalizedVoiceFailure(error), 4000);
      }
    } finally { micChangePendingRef.current = false; setMicChangePending(false); }
  }, [isMicMuted, micSeats, user?.id, getLocalizedVoiceFailure]);

  const toggleSpeakerMute = useCallback(() => {
    const nextMuted = !isSpeakerMutedRef.current;
    isSpeakerMutedRef.current = nextMuted;
    setIsSpeakerMuted(nextMuted);
    const lkRoom = livekitRoomRef.current;
    if (lkRoom && typeof lkRoom.setSpeakerMuted === "function") {
      lkRoom.setSpeakerMuted(nextMuted);
    } else if (typeof document !== "undefined") {
      document.querySelectorAll("audio[data-famo-voice-audio]").forEach((el) => {
        el.muted = nextMuted;
      });
    }
    if (typeof roomMusicPlayer?.setMuted === "function") {
      roomMusicPlayer.setMuted(nextMuted);
    }
  }, []);

  // ==========================================
  // 5. Derived Variables
  // ==========================================
  const effectiveRole = String(roomRole || myRoomRole || "").toLowerCase();
  const isStaff = Boolean(
    user?.isadmin === true ||
    user?.isAdminOrManager === true ||
    user?.staff_role ||
    user?.admin_role ||
    staffBenefits?.can_manage_rooms
  );
  const isRoomAdmin = effectiveRole === "admin";
  const isMod = effectiveRole === "mod" || effectiveRole === "moderator";
  const isRoomHostOrMod = Boolean(isOwner || isRoomAdmin || isMod);
  const canManageSettings = Boolean(isOwner || isRoomAdmin || isStaff);
  const canModerate = Boolean(isOwner || isRoomAdmin || isMod || isStaff);
canModerateRoomRef.current = isRoomHostOrMod;

useEffect(() => {
  if (!roomId || !user?.id || !isJoinedToRoom) return undefined;
  void loadRoomEngagementSummary();
  const id = setInterval(() => {
    if (!document.hidden) void loadRoomEngagementSummary();
  }, 30000);
  return () => clearInterval(id);
}, [roomId, user?.id, isJoinedToRoom, loadRoomEngagementSummary]);
  const canManageRoomGames = Boolean(isOwner || isRoomAdmin || isMod);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth <= 767 : false
  );
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const mq = window.matchMedia("(max-width: 767px)");
    const syncViewport = () => setIsMobileViewport(Boolean(mq.matches));
    syncViewport();
    mq.addEventListener?.("change", syncViewport);
    return () => mq.removeEventListener?.("change", syncViewport);
  }, []);
  const isMicOpenMode = micMode === "open";
  const spinStageOpen = Boolean(
    isJoinedToRoom && (
      showSpinGame ||
      (Boolean(activeSpinSession?.id) && String(dismissedSpinSessionId) !== String(activeSpinSession.id))
    )
  );
  const raceStageOpen = Boolean(
    isJoinedToRoom && (
      showRaceGame ||
      (Boolean(activeRaceSession?.id) && String(dismissedRaceSessionId) !== String(activeRaceSession.id))
    )
  );
  const ludoStageOpen = Boolean(
    isJoinedToRoom && (
      showLudoGame ||
      (Boolean(activeLudoSession?.id) && String(dismissedLudoSessionId) !== String(activeLudoSession.id))
    )
  );
  const triviaStageOpen = Boolean(
    isJoinedToRoom && (
      showTriviaGame ||
      (Boolean(activeTriviaSession?.id) && String(dismissedTriviaSessionId) !== String(activeTriviaSession.id))
    )
  );
  const spinStageExpanded = Boolean(
    (spinStageOpen && !spinMinimized) ||
    (raceStageOpen && !raceMinimized) ||
    (ludoStageOpen && !ludoMinimized) ||
    (showSlotGame && !slotMinimized) ||
    (showCrackGame && !crackMinimized)
  );
  const spinStageExpandedRef = useRef(false);
  spinStageExpandedRef.current = spinStageExpanded;
  const roomTapPointerRef = useRef(null);
  const handleRoomStagePointerDown = useCallback((e) => {
    roomTapPointerRef.current = { x: e.clientX, y: e.clientY };
  }, []);
  const handleRoomStageClick = useCallback(
    (e) => {
      const startPoint = roomTapPointerRef.current;
      roomTapPointerRef.current = null;
      if (!roomId || !user?.id || canModerateRoomRef.current) return;
      if (
        showRoomEngagement ||
        giftPanelOpen ||
        showGamesLobby ||
        spinStageExpanded ||
        showTriviaGame ||
        showMusicPanel ||
        showPkModal
      ) {
        return;
      }
      const selectedText =
        typeof window !== "undefined" ? window.getSelection?.()?.toString?.() || "" : "";
      if (
        !shouldTriggerScreenEngagementTap({
          target: e.target,
          startPoint,
          endPoint: { x: e.clientX, y: e.clientY },
          selectedText,
        })
      ) {
        return;
      }
      handleRoomHeartTap();
    },
    [
      roomId,
      user?.id,
      showRoomEngagement,
      giftPanelOpen,
      showGamesLobby,
      spinStageExpanded,
      showTriviaGame,
      showMusicPanel,
      showPkModal,
      handleRoomHeartTap,
    ]
  );

  useEffect(() => {
    const videoEl = bgVideoRef.current;
    if (!videoEl) return;
    if (spinStageExpanded) {
      try {
        videoEl.pause?.();
      } catch {
        // Ignore media pause failures in headless tests
      }
    } else {
      try {
        const playPromise = videoEl.play?.();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => {});
        }
      } catch {
        // Ignore autoplay rejections
      }
    }
  }, [spinStageExpanded, room?.background_url, roomBackgroundMediaFailed]);

  const nonDemoParticipants = useMemo(
    () => (activeParticipants || []).filter((p) => !p?.is_demo_visitor),
    [activeParticipants]
  );

  const openSpinStage = useCallback(() => {
    setShowRaceGame(false);
    if (activeRaceSessionRef.current?.id) {
      setRaceMinimized(true);
    }
    setShowLudoGame(false);
    if (activeLudoSessionRef.current?.id) {
      setLudoMinimized(true);
    }
    setShowTriviaGame(false);
    if (activeTriviaSessionRef.current?.id) {
      setTriviaMinimized(true);
    }
    if (showSlotGameRef.current) {
      setSlotMinimized(true);
    }
    if (showCrackGameRef.current) {
      setCrackMinimized(true);
    }
    setDismissedSpinSessionId(null);
    setSpinMinimized(false);
    setShowSpinGame(true);
  }, []);

  const openRaceStage = useCallback(() => {
    setShowSpinGame(false);
    if (activeSpinSessionRef.current?.id) {
      setSpinMinimized(true);
    }
    setShowLudoGame(false);
    if (activeLudoSessionRef.current?.id) {
      setLudoMinimized(true);
    }
    setShowTriviaGame(false);
    if (activeTriviaSessionRef.current?.id) {
      setTriviaMinimized(true);
    }
    if (showSlotGameRef.current) {
      setSlotMinimized(true);
    }
    if (showCrackGameRef.current) {
      setCrackMinimized(true);
    }
    setDismissedRaceSessionId(null);
    setRaceMinimized(false);
    setShowRaceGame(true);
  }, []);

  const openLudoStage = useCallback(() => {
    setShowSpinGame(false);
    if (activeSpinSessionRef.current?.id) {
      setSpinMinimized(true);
    }
    setShowRaceGame(false);
    if (activeRaceSessionRef.current?.id) {
      setRaceMinimized(true);
    }
    setShowTriviaGame(false);
    if (activeTriviaSessionRef.current?.id) {
      setTriviaMinimized(true);
    }
    if (showSlotGameRef.current) {
      setSlotMinimized(true);
    }
    if (showCrackGameRef.current) {
      setCrackMinimized(true);
    }
    setDismissedLudoSessionId(null);
    setLudoMinimized(false);
    setShowLudoGame(true);
  }, []);

  const openTriviaStage = useCallback((shouldAutoOpenSetup = false) => {
    setShowSpinGame(false);
    if (activeSpinSessionRef.current?.id) {
      setSpinMinimized(true);
    }
    setShowRaceGame(false);
    if (activeRaceSessionRef.current?.id) {
      setRaceMinimized(true);
    }
    setShowLudoGame(false);
    if (activeLudoSessionRef.current?.id) {
      setLudoMinimized(true);
    }
    if (showSlotGameRef.current) {
      setSlotMinimized(true);
    }
    if (showCrackGameRef.current) {
      setCrackMinimized(true);
    }
    setDismissedTriviaSessionId(null);
    setTriviaMinimized(false);
    if (shouldAutoOpenSetup) {
      setTriviaAutoOpenSetup(true);
    }
    setShowTriviaGame(true);
  }, []);

  const openSlotStage = useCallback(() => {
    setShowSpinGame(false);
    if (activeSpinSessionRef.current?.id) {
      setSpinMinimized(true);
    }
    setShowRaceGame(false);
    if (activeRaceSessionRef.current?.id) {
      setRaceMinimized(true);
    }
    setShowLudoGame(false);
    if (activeLudoSessionRef.current?.id) {
      setLudoMinimized(true);
    }
    setShowTriviaGame(false);
    if (activeTriviaSessionRef.current?.id) {
      setTriviaMinimized(true);
    }
    if (showCrackGameRef.current) {
      setCrackMinimized(true);
    }
    setSlotMinimized(false);
    setShowSlotGame(true);
  }, []);

  const openCrackStage = useCallback(() => {
    setShowSpinGame(false);
    if (activeSpinSessionRef.current?.id) {
      setSpinMinimized(true);
    }
    setShowRaceGame(false);
    if (activeRaceSessionRef.current?.id) {
      setRaceMinimized(true);
    }
    setShowLudoGame(false);
    if (activeLudoSessionRef.current?.id) {
      setLudoMinimized(true);
    }
    setShowTriviaGame(false);
    if (activeTriviaSessionRef.current?.id) {
      setTriviaMinimized(true);
    }
    if (showSlotGameRef.current) {
      setSlotMinimized(true);
    }
    setCrackMinimized(false);
    setShowCrackGame(true);
  }, []);

  useEffect(() => {
    if (!isRouteForThisRoom || !isJoinedToRoom) return;
    if (searchParams.get('game') !== 'trivia') return;
    const wantCreate = searchParams.get('create') === '1';
    openTriviaStage(wantCreate);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('game');
    nextParams.delete('create');
    const qs = nextParams.toString();
    navigate(qs ? `${location.pathname}?${qs}` : location.pathname, { replace: true });
  }, [isRouteForThisRoom, isJoinedToRoom, searchParams, openTriviaStage, navigate, location.pathname]);

  const handleSpinMinimizeChange = useCallback((nextMin) => {
    const next = Boolean(nextMin);
    setSpinMinimized(next);
    if (!next) {
      setShowRaceGame(false);
      if (activeRaceSessionRef.current?.id) {
        setRaceMinimized(true);
      }
      setShowLudoGame(false);
      if (activeLudoSessionRef.current?.id) {
        setLudoMinimized(true);
      }
      setShowTriviaGame(false);
      if (activeTriviaSessionRef.current?.id) {
        setTriviaMinimized(true);
      }
      if (showSlotGameRef.current) {
        setSlotMinimized(true);
      }
      if (showCrackGameRef.current) {
        setCrackMinimized(true);
      }
    }
  }, []);

  const handleRaceMinimizeChange = useCallback((nextMin) => {
    const next = Boolean(nextMin);
    setRaceMinimized(next);
    if (!next) {
      setShowSpinGame(false);
      if (activeSpinSessionRef.current?.id) {
        setSpinMinimized(true);
      }
      setShowLudoGame(false);
      if (activeLudoSessionRef.current?.id) {
        setLudoMinimized(true);
      }
      setShowTriviaGame(false);
      if (activeTriviaSessionRef.current?.id) {
        setTriviaMinimized(true);
      }
      if (showSlotGameRef.current) {
        setSlotMinimized(true);
      }
      if (showCrackGameRef.current) {
        setCrackMinimized(true);
      }
    }
  }, []);

  const handleLudoMinimizeChange = useCallback((nextMin) => {
    const next = Boolean(nextMin);
    setLudoMinimized(next);
    if (!next) {
      setShowSpinGame(false);
      if (activeSpinSessionRef.current?.id) {
        setSpinMinimized(true);
      }
      setShowRaceGame(false);
      if (activeRaceSessionRef.current?.id) {
        setRaceMinimized(true);
      }
      setShowTriviaGame(false);
      if (activeTriviaSessionRef.current?.id) {
        setTriviaMinimized(true);
      }
      if (showSlotGameRef.current) {
        setSlotMinimized(true);
      }
      if (showCrackGameRef.current) {
        setCrackMinimized(true);
      }
    }
  }, []);

  const handleTriviaMinimizeChange = useCallback((nextMin) => {
    const next = Boolean(nextMin);
    setTriviaMinimized(next);
    if (!next) {
      setShowSpinGame(false);
      if (activeSpinSessionRef.current?.id) {
        setSpinMinimized(true);
      }
      setShowRaceGame(false);
      if (activeRaceSessionRef.current?.id) {
        setRaceMinimized(true);
      }
      setShowLudoGame(false);
      if (activeLudoSessionRef.current?.id) {
        setLudoMinimized(true);
      }
      if (showSlotGameRef.current) {
        setSlotMinimized(true);
      }
      if (showCrackGameRef.current) {
        setCrackMinimized(true);
      }
    }
  }, []);

  const handleSlotMinimizeChange = useCallback((nextMin) => {
    const next = Boolean(nextMin);
    setSlotMinimized(next);
    if (!next) {
      setShowSpinGame(false);
      if (activeSpinSessionRef.current?.id) {
        setSpinMinimized(true);
      }
      setShowRaceGame(false);
      if (activeRaceSessionRef.current?.id) {
        setRaceMinimized(true);
      }
      setShowLudoGame(false);
      if (activeLudoSessionRef.current?.id) {
        setLudoMinimized(true);
      }
      setShowTriviaGame(false);
      if (activeTriviaSessionRef.current?.id) {
        setTriviaMinimized(true);
      }
      if (showCrackGameRef.current) {
        setCrackMinimized(true);
      }
    }
  }, []);

  const handleCrackMinimizeChange = useCallback((nextMin) => {
    const next = Boolean(nextMin);
    setCrackMinimized(next);
    if (!next) {
      setShowSpinGame(false);
      if (activeSpinSessionRef.current?.id) {
        setSpinMinimized(true);
      }
      setShowRaceGame(false);
      if (activeRaceSessionRef.current?.id) {
        setRaceMinimized(true);
      }
      setShowLudoGame(false);
      if (activeLudoSessionRef.current?.id) {
        setLudoMinimized(true);
      }
      setShowTriviaGame(false);
      if (activeTriviaSessionRef.current?.id) {
        setTriviaMinimized(true);
      }
      if (showSlotGameRef.current) {
        setSlotMinimized(true);
      }
    }
  }, []);

  const handleSpinClose = useCallback((closedSessionId) => {
    const sid = closedSessionId || activeSpinSessionRef.current?.id || null;
    if (sid) setDismissedSpinSessionId(String(sid));
    setShowSpinGame(false);
    setSpinMinimized(false);
  }, []);

  const handleRaceClose = useCallback((closedSessionId) => {
    const sid = closedSessionId || activeRaceSessionRef.current?.id || null;
    if (sid) setDismissedRaceSessionId(String(sid));
    setShowRaceGame(false);
    setRaceMinimized(false);
  }, []);

  const handleLudoClose = useCallback((closedSessionId) => {
    const sid = closedSessionId || activeLudoSessionRef.current?.id || null;
    if (sid) setDismissedLudoSessionId(String(sid));
    setShowLudoGame(false);
    setLudoMinimized(false);
  }, []);

  const handleTriviaClose = useCallback((closedSessionId) => {
    const sid = closedSessionId || activeTriviaSessionRef.current?.id || null;
    if (sid) setDismissedTriviaSessionId(String(sid));
    setShowTriviaGame(false);
    setTriviaMinimized(false);
    setTriviaAutoOpenSetup(false);
  }, []);

  const handleSlotClose = useCallback(() => {
    setShowSlotGame(false);
    setSlotMinimized(false);
  }, []);

  const handleCrackClose = useCallback(() => {
    setShowCrackGame(false);
    setCrackMinimized(false);
  }, []);

  const handleSpinSessionChange = useCallback((nextSess) => {
    const normalizedNext = nextSess || null;
    const prevSess = activeSpinSessionRef.current || null;
    const raceExpandedNow =
      Boolean(showRaceGameRef.current && !raceMinimizedRef.current) ||
      Boolean(
        activeRaceSessionRef.current?.id &&
          !raceMinimizedRef.current &&
          String(dismissedRaceSessionIdRef.current) !== String(activeRaceSessionRef.current.id)
      );
    if (
      !normalizedNext &&
      prevSess?.status === 'spinning' &&
      !spinMinimizedRef.current &&
      !raceExpandedNow &&
      String(dismissedSpinSessionIdRef.current) !== String(prevSess.id)
    ) {
      setShowSpinGame(true);
    }
    const nextSig = getSpinSessionSignature(normalizedNext);
    if (getSpinSessionSignature(prevSess) === nextSig) {
      return;
    }
    activeSpinSessionRef.current = normalizedNext;
    setActiveSpinSession((prev) =>
      getSpinSessionSignature(prev) === nextSig ? prev : normalizedNext
    );
  }, []);

  const handleRaceSessionChange = useCallback((nextSess) => {
    const normalizedNext = nextSess || null;
    const prevSess = activeRaceSessionRef.current || null;
    const spinExpandedNow =
      Boolean(showSpinGameRef.current && !spinMinimizedRef.current) ||
      Boolean(
        activeSpinSessionRef.current?.id &&
          !spinMinimizedRef.current &&
          String(dismissedSpinSessionIdRef.current) !== String(activeSpinSessionRef.current.id)
      );
    if (
      !normalizedNext &&
      prevSess?.status === 'playing' &&
      !raceMinimizedRef.current &&
      !spinExpandedNow &&
      String(dismissedRaceSessionIdRef.current) !== String(prevSess.id)
    ) {
      setShowRaceGame(true);
    }
    const nextSig = getRaceSessionSignature(normalizedNext);
    if (getRaceSessionSignature(prevSess) === nextSig) {
      return;
    }
    activeRaceSessionRef.current = normalizedNext;
    setActiveRaceSession((prev) =>
      getRaceSessionSignature(prev) === nextSig ? prev : normalizedNext
    );
  }, []);

  const handleLudoSessionChange = useCallback((nextSess) => {
    const normalizedNext = nextSess || null;
    const prevSess = activeLudoSessionRef.current || null;
    const otherGameExpandedNow =
      Boolean(showSpinGameRef.current && !spinMinimizedRef.current) ||
      Boolean(
        activeSpinSessionRef.current?.id &&
          !spinMinimizedRef.current &&
          String(dismissedSpinSessionIdRef.current) !== String(activeSpinSessionRef.current.id)
      ) ||
      Boolean(showRaceGameRef.current && !raceMinimizedRef.current) ||
      Boolean(
        activeRaceSessionRef.current?.id &&
          !raceMinimizedRef.current &&
          String(dismissedRaceSessionIdRef.current) !== String(activeRaceSessionRef.current.id)
      );
    if (
      !normalizedNext &&
      prevSess?.status === 'playing' &&
      !ludoMinimizedRef.current &&
      !otherGameExpandedNow &&
      String(dismissedLudoSessionIdRef.current) !== String(prevSess.id)
    ) {
      setShowLudoGame(true);
    }
    const nextSig = getLudoSessionSignature(normalizedNext);
    if (getLudoSessionSignature(prevSess) === nextSig) {
      return;
    }
    activeLudoSessionRef.current = normalizedNext;
    activeLudoSessionIdRef.current =
      normalizedNext?.status === 'playing' ? normalizedNext.id : null;
    setActiveLudoSession((prev) =>
      getLudoSessionSignature(prev) === nextSig ? prev : normalizedNext
    );
  }, []);

  const handleTriviaSessionChange = useCallback((nextSess) => {
    const normalizedNext = nextSess || null;
    const prevSess = activeTriviaSessionRef.current || null;
    const nextSig = getTriviaSessionSignature(normalizedNext);
    if (getTriviaSessionSignature(prevSess) === nextSig) {
      return;
    }
    activeTriviaSessionRef.current = normalizedNext;
    setActiveTriviaSession((prev) =>
      getTriviaSessionSignature(prev) === nextSig ? prev : normalizedNext
    );
    if (normalizedNext?.id) {
      setTriviaAutoOpenSetup(false);
    }
  }, []);

  const handleRefreshRoomWallet = useCallback(() => {
    if (user?.id) {
      fetchUserWallet(user.id)
        .then(({ data }) => {
          if (data) setUserWalletCoins(data.coins || 0);
        })
        .catch(console.error);
    }
  }, [user?.id]);

  const handlePromoMissionWalletRefresh = useCallback(async () => {
    handleRefreshRoomWallet();
    await fetchWalletData?.();
  }, [handleRefreshRoomWallet, fetchWalletData]);

  const handleSpinResultBroadcast = useCallback(
    async ({ winnerName, winnerAvatar, winnerId, winnerCoins, totalPlayers, entryCost }) => {
      const now = Date.now();
      const resultMsg = {
        id: `spin_result_${now}`,
        type: 'spin_result',
        winner_name: winnerName,
        winner_avatar: winnerAvatar,
        winner_id: winnerId,
        winner_coins: winnerCoins,
        total_players: totalPlayers,
        entry_cost: entryCost,
        created_at: new Date(now + 1000).toISOString(),
      };

      setRoomGiftMessages((prev) => {
        if (prev.some((m) => m.id === resultMsg.id)) return prev;
        return [...prev, resultMsg];
      });

      if (channelRef.current) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'spin_result',
          payload: {
            room_id: roomId,
            ...resultMsg,
            ts: Date.now(),
          },
        });
      }

      const BIG_WIN_THRESHOLD = 5000;
      if (winnerCoins >= BIG_WIN_THRESHOLD) {
        const banner = buildGameWinBanner({
          gameType: 'spin',
          senderName: winnerName,
          senderAvatar: winnerAvatar,
          coinsWon: winnerCoins,
          roomId,
          isGlobal: winnerCoins >= 50000,
          eventId: `spin:${roomId}:${winnerId || 'winner'}:${now}`,
          t,
          language: i18n.language,
        });
        enqueueLargeGiftBanner(banner);

        if (globalGiftChannelRef.current) {
          globalGiftChannelRef.current.send({
            type: 'broadcast',
            event: 'large_gift_banner',
            payload: toGlobalBannerBroadcastPayload(banner),
          });
        }
      }
    },
    [roomId, enqueueLargeGiftBanner, t]
  );

  const handleRaceResultBroadcast = useCallback(
    ({ winnerName, winnerAvatar, winnerId, winnerCoins, totalPlayers }) => {
      const now = Date.now();
      const resultMsg = {
        id: `result_${winnerId}_${roomId}`,
        type: 'spin_result',
        winner_name: winnerName,
        winner_avatar: winnerAvatar,
        winner_id: winnerId,
        winner_coins: winnerCoins,
        total_players: totalPlayers,
        game_type: 'race',
        created_at: new Date(now + 1000).toISOString(),
      };

      setRoomGiftMessages((prev) => {
        if (prev.some((m) => m.id === resultMsg.id)) return prev;
        return [...prev, resultMsg];
      });

      if (channelRef.current) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'spin_result',
          payload: {
            room_id: roomId,
            ...resultMsg,
            ts: now,
          },
        });
      }

      if (winnerCoins >= 5000) {
        const banner = buildGameWinBanner({
          gameType: 'race',
          senderName: winnerName,
          senderAvatar: winnerAvatar,
          coinsWon: winnerCoins,
          roomId,
          isGlobal: winnerCoins >= 50000,
          eventId: `race:${roomId}:${winnerId || 'winner'}:${now}`,
          t,
          language: i18n.language,
        });
        enqueueLargeGiftBanner(banner);

        if (globalGiftChannelRef.current) {
          globalGiftChannelRef.current.send({
            type: 'broadcast',
            event: 'large_gift_banner',
            payload: toGlobalBannerBroadcastPayload(banner),
          });
        }
      }
    },
    [roomId, enqueueLargeGiftBanner, t]
  );

  const handleLudoResultBroadcast = useCallback(
    ({
      winnerName,
      winnerAvatar,
      winnerId,
      winnerCoins,
      totalPlayers,
      teamMode,
      winnerTeam,
      winningTeamPlayers,
      perPlayerPrize,
      totalTeamPrize,
    }) => {
      const now = Date.now();
      const teamNames = (winningTeamPlayers || []).map((p) => p.name).filter(Boolean);
      const teamAvatars = (winningTeamPlayers || []).map((p) => p.avatar_url || null);
      const listFormatter =
        typeof Intl !== 'undefined' && Intl.ListFormat
          ? new Intl.ListFormat(i18n.language, { style: 'long', type: 'conjunction' })
          : null;
      const teamNamesText =
        teamNames.length > 1
          ? listFormatter
            ? listFormatter.format(teamNames)
            : teamNames.join(', ')
          : teamNames[0] || winnerName || t('s2.liveRoom.teamFallback');
      const effectivePerPlayerPrize = Number(perPlayerPrize || winnerCoins || 0);
      const effectiveTotalTeamPrize = Number(
        totalTeamPrize || effectivePerPlayerPrize * (winningTeamPlayers?.length || 0) || 0
      );
      const teamAnnouncementText =
        teamMode && winnerTeam
          ? t('s2.liveRoom.ludoTeamAnnouncement', {
              team: winnerTeam,
              names: teamNamesText,
              amount: effectivePerPlayerPrize.toLocaleString(),
            })
          : null;

      const resultMsg = {
        id:
          teamMode && winnerTeam
            ? `result_ludo_team_${winnerTeam}_${roomId}_${now}`
            : `result_ludo_${winnerId}_${roomId}_${now}`,
        type: 'spin_result',
        winner_name: winnerName,
        winner_avatar: winnerAvatar,
        winner_id: winnerId,
        winner_coins: winnerCoins,
        total_players: totalPlayers,
        game_type: teamMode ? 'ludo_team' : 'ludo',
        team_mode: Boolean(teamMode),
        winner_team: teamMode ? winnerTeam : null,
        winning_team_names: teamMode ? teamNames : null,
        winning_team_avatars: teamMode ? teamAvatars : null,
        per_player_prize: teamMode ? effectivePerPlayerPrize : null,
        total_team_prize: teamMode ? effectiveTotalTeamPrize : null,
        announcement_text: teamMode ? teamAnnouncementText : null,
        created_at: new Date(now + 1000).toISOString(),
      };

      setRoomGiftMessages((prev) => {
        if (prev.some((m) => m.id === resultMsg.id)) return prev;
        return [...prev, resultMsg];
      });

      if (channelRef.current) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'spin_result',
          payload: {
            room_id: roomId,
            ...resultMsg,
            ts: now,
          },
        });
      }

      const bigWinValue = teamMode ? effectivePerPlayerPrize : Number(winnerCoins || 0);
      if (bigWinValue >= 5000) {
        const bannerSenderAvatar = teamMode
          ? winningTeamPlayers?.[0]?.avatar_url || winnerAvatar
          : winnerAvatar;
        const isGlobalBanner = teamMode
          ? effectivePerPlayerPrize >= 50000
          : Number(winnerCoins || 0) >= 50000;

        const banner = buildGameWinBanner({
          gameType: teamMode ? 'ludo_team' : 'ludo',
          senderName: winnerName,
          senderAvatar: bannerSenderAvatar,
          coinsWon: teamMode ? effectivePerPlayerPrize : Number(winnerCoins || 0),
          teamWinner: teamMode ? winnerTeam : null,
          teamWinnerNames: teamMode ? teamNames : null,
          teamWinnerAvatars: teamMode ? teamAvatars : null,
          perPlayerPrize: teamMode ? effectivePerPlayerPrize : null,
          roomId,
          isGlobal: isGlobalBanner,
          eventId: resultMsg.id,
          t,
          language: i18n.language,
        });

        enqueueLargeGiftBanner(banner);

        if (globalGiftChannelRef.current) {
          globalGiftChannelRef.current.send({
            type: 'broadcast',
            event: 'large_gift_banner',
            payload: toGlobalBannerBroadcastPayload(banner),
          });
        }
      }
    },
    [roomId, enqueueLargeGiftBanner, t]
  );

  const handleSlotResultBroadcast = useCallback(
    ({
      spinId,
      resultType,
      coinsWon = 0,
      betAmount = 0,
      giftId = null,
      giftCode = null,
      giftName = null,
      giftIcon = null,
      giftGems = 0,
    } = {}) => {
      const decision = evaluateSlotWinAnnouncements({
        resultType,
        coinsWon,
        giftId,
        giftName,
        giftGems,
      });
      if (!decision.shouldPostChat) return;

      const now = Date.now();
      const myProfile = user?.id ? participantsMap?.[user.id] : null;
      const senderName =
        myProfile?.display_name ||
        myProfile?.name ||
        currentUserProfile?.display_name ||
        currentUserProfile?.name ||
        user?.name ||
        t('s2.liveRoom.playerFallback');
      const senderAvatar =
        myProfile?.avatar_url ||
        currentUserProfile?.avatar_url ||
        user?.avatar_url ||
        null;
      const resolvedGiftName = giftName
        ? resolveSlotGiftName(t, giftCode, giftName)
        : giftCode
          ? resolveSlotGiftName(t, giftCode, giftCode)
          : null;

      const resultMsg = {
        id: `result_slot_${spinId || now}_${user?.id || 'player'}`,
        type: 'spin_result',
        game_type: 'slot',
        winner_id: user?.id || null,
        winner_name: senderName,
        winner_avatar: senderAvatar,
        winner_coins: Number(coinsWon || 0),
        slot_result_type: resultType,
        gift_name: resolvedGiftName,
        gift_code: giftCode || null,
        gift_icon: giftIcon || null,
        gift_gems: Number(giftGems || 0),
        bet_amount: Number(betAmount || 0),
        total_players: 1,
        created_at: new Date(now + 1000).toISOString(),
      };

      setRoomGiftMessages((prev) => {
        if (prev.some((m) => m.id === resultMsg.id)) return prev;
        return [...prev, resultMsg];
      });

      if (channelRef.current) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'spin_result',
          payload: {
            room_id: roomId,
            ...resultMsg,
            ts: now,
          },
        });
      }

      if (decision.shouldTriggerBanner) {
        const banner = buildGameWinBanner({
          gameType: 'slot',
          senderName,
          senderAvatar,
          coinsWon: Number(coinsWon || 0),
          giftCode: giftCode || null,
          giftName: resolvedGiftName || null,
          giftIcon: giftIcon || null,
          roomId,
          isGlobal: decision.isGlobalBanner,
          eventId: resultMsg.id,
          t,
          language: i18n.language,
        });

        enqueueLargeGiftBanner(banner);

        if (globalGiftChannelRef.current) {
          globalGiftChannelRef.current.send({
            type: 'broadcast',
            event: 'large_gift_banner',
            payload: toGlobalBannerBroadcastPayload(banner),
          });
        }
      }
    },
    [roomId, user?.id, user?.name, user?.avatar_url, participantsMap, currentUserProfile, enqueueLargeGiftBanner, t]
  );

  const handleCrackResultBroadcast = useCallback(
    ({
      attemptId = null,
      cracked = true,
      winAmount = 0,
      eggGroup = null,
      eggOrder = null,
      giftId = null,
      giftCode = null,
      giftName = null,
      giftIcon = null,
      giftGems = 0,
    } = {}) => {
      const decision = evaluateCrackWinAnnouncements({
        cracked,
        winAmount,
        giftId,
        giftName,
        giftGems,
      });
      if (!decision.shouldPostChat) return;

      const now = Date.now();
      const myProfile = user?.id ? participantsMap?.[user.id] : null;
      const senderName =
        myProfile?.display_name ||
        myProfile?.name ||
        currentUserProfile?.display_name ||
        currentUserProfile?.name ||
        user?.name ||
        t('s2.liveRoom.playerFallback');
      const senderAvatar =
        myProfile?.avatar_url ||
        currentUserProfile?.avatar_url ||
        user?.avatar_url ||
        null;
      const resolvedGiftName = giftName
        ? resolveCrackGiftName(t, giftCode, giftName)
        : giftCode
          ? resolveCrackGiftName(t, giftCode, giftCode)
          : null;

      const resultMsg = {
        id: `result_crack_${attemptId || now}_${user?.id || 'player'}`,
        type: 'spin_result',
        game_type: 'crack',
        winner_id: user?.id || null,
        winner_name: senderName,
        winner_avatar: senderAvatar,
        winner_coins: Number(winAmount || 0),
        egg_order: eggOrder ?? null,
        egg_group: eggGroup || null,
        gift_name: resolvedGiftName,
        gift_code: giftCode || null,
        gift_icon: giftIcon || null,
        gift_gems: Number(giftGems || 0),
        total_players: 1,
        created_at: new Date(now + 1000).toISOString(),
      };

      setRoomGiftMessages((prev) => {
        if (prev.some((m) => m.id === resultMsg.id)) return prev;
        return [...prev, resultMsg];
      });

      if (channelRef.current) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'spin_result',
          payload: {
            room_id: roomId,
            ...resultMsg,
            ts: now,
          },
        });
      }

      if (decision.shouldTriggerBanner) {
        const banner = buildGameWinBanner({
          gameType: 'crack',
          senderName,
          senderAvatar,
          coinsWon: Number(winAmount || 0),
          eggGroup: eggGroup || null,
          eggOrder: eggOrder ?? null,
          giftCode: giftCode || null,
          giftName: resolvedGiftName || null,
          giftIcon: giftIcon || null,
          roomId,
          isGlobal: decision.isGlobalBanner,
          eventId: resultMsg.id,
          t,
          language: i18n.language,
        });

        enqueueLargeGiftBanner(banner);

        if (globalGiftChannelRef.current) {
          globalGiftChannelRef.current.send({
            type: 'broadcast',
            event: 'large_gift_banner',
            payload: toGlobalBannerBroadcastPayload(banner),
          });
        }
      }
    },
    [roomId, user?.id, user?.name, user?.avatar_url, participantsMap, currentUserProfile, enqueueLargeGiftBanner, t]
  );

  const pendingRequests = micRequests.filter((r) => String(r.status || "").toLowerCase() === "pending");
  const myPendingRequest = user?.id ? pendingRequests.find((r) => String(r.user_id) === String(user.id)) : null;

  // ==========================================
  // 6. Helper Functions
  // ==========================================
  const rebuildPkScoresNow = ({
    session,
    participants,
    roomGiftMessagesSource,
  }) => {
    const effectiveParticipants =
      (participants || []).length > 0
        ? participants
        : [
          ...(pkDisplaySidesRef.current?.A || []),
          ...(pkDisplaySidesRef.current?.B || []),
        ];

    if (!session?.id || !effectiveParticipants.length) {
      return { A: 0, B: 0 };
    }

    return getPkScoreFromEvents(
      roomGiftMessagesSource || [],
      session,
      effectiveParticipants
    );
  };

  const clearErr = useCallback(() => {
    if (errTimerRef.current) {
      clearTimeout(errTimerRef.current);
      errTimerRef.current = null;
    }
    setErr("");
  }, []);

  const showTransientErr = useCallback((msg, ms = 3200) => {
    if (errTimerRef.current) {
      clearTimeout(errTimerRef.current);
      errTimerRef.current = null;
    }
    setErr(msg);
    if (msg && ms > 0) {
      errTimerRef.current = setTimeout(() => {
        errTimerRef.current = null;
        if (mountedRef.current) setErr("");
      }, ms);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (errTimerRef.current) {
        clearTimeout(errTimerRef.current);
        errTimerRef.current = null;
      }
    };
  }, []);

  const isSeatedNow = Boolean(
    user?.id && (micSeats || []).some((s) => String(s.user_id) === String(user.id))
  );
  useEffect(() => {
    if (!err) return;
    if (
      isSeatedNow &&
      (errTimerRef.current ||
        err === t("s2.liveRoom.failedTakeSeat") ||
        err === t("s2.liveRoom.notActiveInRoom") ||
        err === t("s2.liveRoom.notInRoomError") ||
        err === t("s2.liveRoom.failedRequestMic"))
    ) {
      clearErr();
      return;
    }
    if (
      isJoinedToRoom &&
      (err === t("s2.liveRoom.notActiveInRoom") || err === t("s2.liveRoom.notInRoomError"))
    ) {
      clearErr();
    }
  }, [isSeatedNow, isJoinedToRoom, err, clearErr, t]);

  const toast = (msg, ms = 1400) => {
    showTransientErr(msg, ms);
  };

  const toastSuccess = (msg, ms = 1400) => {
    setSuccessMsg(msg);
    setTimeout(() => mountedRef.current && setSuccessMsg(""), ms);
  };

  const sendGlobalMessage = async () => {
    const text = globalMsgText.trim();
    if (!text || !user?.id || !roomId || globalSendingRef.current) return;
    if ([...text].length > 100) { toast(t('s2.liveRoom.globalMsgTooLong'), 1400); return; }
    globalSendingRef.current = true;
    setSendingGlobalMsg(true);
    try {
      let storage;
      try { storage = window.sessionStorage; } catch { /* in-memory retry remains available */ }
      const previous = globalRequestRef.current;
      const request = previous?.userId === user.id && previous?.roomId === roomId && previous?.message === text
        ? previous : { ...communityMessageRequest(storage, user.id, roomId, text), userId: user.id };
      globalRequestRef.current = request;
      const { data, error } = await supabase.rpc('send_community_global_message', {
        p_room_id: roomId, p_message: text, p_request_id: request.requestId,
      });
      if (error) throw error;
      if (data?.next_allowed_at) {
        startGlobalMsgCooldown(data.next_allowed_at);
      }
      if (!data?.success) throw data || new Error('unconfirmed');
      globalRequestRef.current = null;
      try { storage?.removeItem('famo:community-message:' + user.id); } catch { /* no storage */ }
      setGlobalMsgText('');
      setIsGlobalMsgMode(false);
      setShowTemplates(false);
      if (user?.id) {
        fetchUserWallet(user.id)
          .then(({ data: walletRes }) => {
            if (walletRes && mountedRef.current) {
              setUserWalletCoins(walletRes.coins || 0);
            }
          })
          .catch(() => {});
      }
      toastSuccess(t('s2.liveRoom.globalMsgSent'), 1400);
    } catch (error) {
      if (error?.next_allowed_at) {
        startGlobalMsgCooldown(error.next_allowed_at);
      }
      toast(getLocalizedGlobalMsgError(error), 2500);
    } finally {
      globalSendingRef.current = false;
      setSendingGlobalMsg(false);
    }
  };
  // Removed all legacy emoji animation references; Lottie handles all animation now.
  const showEmojiEffect = (userId, emojiSrc, isOnSeat, emojiFlip) => {
    const effectId = `emoji_${Date.now()}_${Math.random()}`;
    const flip = !!emojiFlip;

    if (isOnSeat) {
      setSeatEmojiEffects((prev) => [
        ...prev,
        { id: effectId, userId, src: emojiSrc, flip, ts: Date.now() },
      ]);
      setTimeout(() => {
        if (!mountedRef.current) return;
        setSeatEmojiEffects((prev) => prev.filter((effect) => effect.id !== effectId));
      }, 3000);
      return;
    }

    setChatEmojiEffects((prev) => [
      ...prev,
      { id: effectId, src: emojiSrc, flip, ts: Date.now() },
    ]);
    setTimeout(() => {
      if (!mountedRef.current) return;
      setChatEmojiEffects((prev) => prev.filter((effect) => effect.id !== effectId));
    }, 3000);
  };

  const changeVoiceFilter = async (filterId) => {
    if (!livekitRoomRef.current) {
      toast(t('s2.liveRoom.voiceFilterNeedSeat'), 1400);
      return;
    }

    setActiveFilter(filterId);
    setShowFilterPanel(false);

    try {
      const lkRoom = livekitRoomRef.current;
      await applyLiveKitVoiceFilter(lkRoom, filterId);

      if (filterId === 'none') {
        toastSuccess(t('s2.liveRoom.voiceFilterRemoved'), 1200);
      } else {
        const filter = VOICE_FILTERS.find(f => f.id === filterId);
        toastSuccess(
          t('s2.liveRoom.voiceFilterApplied', {
            emoji: filter?.emoji || '🎤',
            label: t(`s2.liveRoom.voiceFilter_${filterId}`),
          }),
          1200
        );
      }
    } catch (err) {
      console.error('[VOICE_FILTER_APPLY_ERROR]', err);
      toast(t('s2.liveRoom.voiceFilterFailed'), 1400);
      setActiveFilter('none');
    }
  };

  const fetchPlaylist = async () => {
    if (!roomId) return;
    const { data, error } = await supabase
      .from('room_songs')
      .select('*')
      .eq('room_id', roomId)
      .order('sort_order', { ascending: true });
    if (!error) setPlaylist(data || []);
  };

  const handleAddLicensedTrack = async (track) => {
    if (!canModerate || !roomId || !user?.id) return;
    const trackUrl = String(track?.audio_url || track?.file_url || '').trim();
    if (!trackUrl || !isLicensedAudioUrl(trackUrl)) {
      toast(t('s2.liveRoom.onlyFamoLicensedAudio'), 1500);
      return;
    }

    if (playlist.some((s) => (s.file_url || s.audio_url) === trackUrl)) {
      toast(t('s2.liveRoom.trackAlreadyInPlaylist'), 1300);
      return;
    }

    setAddingTrackUrl(trackUrl);
    setUploadingSong(true);
    try {
      const title = track.title || t('s2.liveRoom.licensedTrack');
      const { error: dbError } = await supabase
        .from('room_songs')
        .insert({
          room_id: roomId,
          uploaded_by: user.id,
          title,
          file_url: trackUrl,
          sort_order: playlist.length,
        });

      if (dbError) {
        // Sub-moderator fallback if `can_manage_live_room` restricts DB playlist writes to owner/staff
        setPlaylist((prev) => [
          ...prev,
          {
            id: `local-${Date.now()}`,
            room_id: roomId,
            uploaded_by: user.id,
            title,
            file_url: trackUrl,
            sort_order: prev.length,
            isSessionOnly: true,
          },
        ]);
        toastSuccess(t('s2.liveRoom.addedToSessionPlaylist'), 1400);
        return;
      }

      await fetchPlaylist();
      toastSuccess(t('s2.liveRoom.licensedTrackAdded'), 1400);
    } catch (err) {
      toast(err?.message || t('s2.liveRoom.failedAddTrack'), 1400);
    } finally {
      setAddingTrackUrl(null);
      setUploadingSong(false);
    }
  };

  const startMusicProgressLoop = () => {
    clearInterval(musicProgressIntervalRef.current);
    musicProgressIntervalRef.current = setInterval(() => {
      const current = roomMusicPlayer.getCurrentTime();
      const duration = roomMusicPlayer.getDuration();
      if (duration > 0) {
        setMusicProgress((current / duration) * 100);
      }
    }, 500);
  };

  const playSong = async (index) => {
    if (!canModerate) return;

    const song = playlist[index];
    if (!song) return;

    // Stop current song silently before playing new one
    if (musicPlaying) {
      await roomMusicPlayer.stop();
      setMusicPlaying(false);
      setMusicProgress(0);
      clearInterval(musicProgressIntervalRef.current);
    }

    const meta = getLicensedTrackMeta(song) || song;
    const fileUrl = song.file_url || song.audio_url;

    if (channelRef.current) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'music_playing',
        payload: {
          room_id: roomId,
          action: 'play',
          song_title: song.title,
          file_url: fileUrl,
          artist_name: meta?.artist_name || t('s2.liveRoom.studioFallback'),
          license_type: meta?.license_type || 'royalty_free',
          song_index: index,
          started_by: user?.id,
          ts: Date.now(),
        },
      });
    }

    setCurrentSongIndex(index);
    setActiveLicensedTrack(meta);
    setMusicPlaying(true);
    setMusicStartedBy(user?.id);

    roomMusicPlayer.onEnded = () => {
      const nextIndex = index + 1;
      if (nextIndex < playlist.length) {
        void playSong(nextIndex);
      } else {
        setMusicPlaying(false);
        setCurrentSongIndex(null);
        setActiveLicensedTrack(null);
        setMusicProgress(0);
        clearInterval(musicProgressIntervalRef.current);
        if (channelRef.current) {
          void channelRef.current.send({
            type: 'broadcast',
            event: 'music_playing',
            payload: {
              room_id: roomId,
              action: 'stop',
              ts: Date.now(),
            },
          });
        }
      }
    };

    const success = await roomMusicPlayer.playSong(
      fileUrl,
      livekitRoomRef.current
    );

    if (!success) {
      toast(t('s2.liveRoom.failedPlayLicensedTrack'), 1400);
      setMusicPlaying(false);
      setCurrentSongIndex(null);
      setActiveLicensedTrack(null);
      setMusicStartedBy(null);
      return;
    }

    startMusicProgressLoop();
  };

  const playLicensedTrack = async (track) => {
    if (!canModerate || !track) return;
    const trackUrl = String(track.audio_url || track.file_url || '').trim();
    if (!trackUrl) return;

    const isSfx = track.track_kind === 'sfx' || track.category === 'sfx';
    if (isSfx) {
      const played = await roomMusicPlayer.playSfx(track, livekitRoomRef.current);
      if (played && channelRef.current) {
        await channelRef.current.send({
          type: 'broadcast',
          event: 'music_playing',
          payload: {
            room_id: roomId,
            action: 'sfx',
            song_title: track.title,
            file_url: trackUrl,
            started_by: user?.id,
            ts: Date.now(),
          },
        });
      }
      return;
    }

    const existingIndex = playlist.findIndex(
      (s) => (s.file_url || s.audio_url) === trackUrl
    );
    if (existingIndex >= 0) {
      await playSong(existingIndex);
      return;
    }

    if (musicPlaying) {
      await roomMusicPlayer.stop();
      setMusicPlaying(false);
      setMusicProgress(0);
      clearInterval(musicProgressIntervalRef.current);
    }

    const meta = getLicensedTrackMeta(track) || track;
    setCurrentSongIndex(null);
    setActiveLicensedTrack(meta);
    setMusicPlaying(true);
    setMusicStartedBy(user?.id);

    if (channelRef.current) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'music_playing',
        payload: {
          room_id: roomId,
          action: 'play',
          song_title: meta.title || t('s2.liveRoom.licensedTrack'),
          file_url: trackUrl,
          artist_name: meta.artist_name || t('s2.liveRoom.studioFallback'),
          license_type: meta.license_type || 'royalty_free',
          song_index: null,
          started_by: user?.id,
          ts: Date.now(),
        },
      });
    }

    roomMusicPlayer.onEnded = () => {
      setMusicPlaying(false);
      setActiveLicensedTrack(null);
      setMusicProgress(0);
      clearInterval(musicProgressIntervalRef.current);
      if (channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'music_playing',
          payload: { room_id: roomId, action: 'stop', ts: Date.now() },
        });
      }
    };

    const success = await roomMusicPlayer.playSong(meta, livekitRoomRef.current);
    if (!success) {
      toast(t('s2.liveRoom.failedPlayLicensedTrack'), 1400);
      setMusicPlaying(false);
      setActiveLicensedTrack(null);
      setMusicStartedBy(null);
      return;
    }

    startMusicProgressLoop();
  };

  const pauseRoomMusic = async () => {
    roomMusicPlayer.pause();
    setMusicPlaying(false);
    if (canModerate && channelRef.current) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'music_playing',
        payload: { room_id: roomId, action: 'pause', started_by: user?.id, ts: Date.now() },
      });
    }
  };

  const resumeRoomMusic = async () => {
    const ok = await roomMusicPlayer.resume();
    setMusicPlaying(ok !== false);
    if (ok !== false && canModerate && channelRef.current) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'music_playing',
        payload: {
          room_id: roomId,
          action: 'resume',
          position_sec: roomMusicPlayer.getCurrentTime?.() || 0,
          started_at_ms: Date.now(),
          started_by: user?.id,
          ts: Date.now(),
        },
      });
    }
  };

  const seekRoomMusic = async (positionSec) => {
    const targetSec = Math.max(0, Number(positionSec) || 0);
    roomMusicPlayer.seekTo?.(targetSec);
    if (canModerate && channelRef.current) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'music_playing',
        payload: {
          room_id: roomId,
          action: 'seek',
          position_sec: targetSec,
          started_at_ms: Date.now(),
          started_by: user?.id,
          ts: Date.now(),
        },
      });
    }
  };

  const stopMusic = async () => {
    await roomMusicPlayer.stop();
    setMusicPlaying(false);
    setMusicStartedBy(null);
    setCurrentSongIndex(null);
    setActiveLicensedTrack(null);
    setMusicProgress(0);
    clearInterval(musicProgressIntervalRef.current);

    if (channelRef.current) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'music_playing',
        payload: {
          room_id: roomId,
          action: 'stop',
          ts: Date.now(),
        },
      });
    }
  };

  const deleteSong = async (songId) => {
    if (!canModerate) return;

    const deletingIndex = playlist.findIndex(s => s.id === songId);

    // Stop if deleting currently playing song
    if (deletingIndex === currentSongIndex && musicPlaying) {
      await roomMusicPlayer.stop();
      setMusicPlaying(false);
      setCurrentSongIndex(null);
      setActiveLicensedTrack(null);
      setMusicProgress(0);
      clearInterval(musicProgressIntervalRef.current);

      if (channelRef.current) {
        await channelRef.current.send({
          type: 'broadcast',
          event: 'music_playing',
          payload: { room_id: roomId, action: 'stop', ts: Date.now() },
        });
      }
    }

    if (String(songId).startsWith('local-')) {
      setPlaylist((prev) => prev.filter((s) => s.id !== songId));
      if (currentSongIndex !== null && deletingIndex >= 0 && deletingIndex < currentSongIndex) {
        setCurrentSongIndex((prev) => prev - 1);
      }
      toastSuccess(t('s2.liveRoom.songRemoved'), 1200);
      return;
    }

    const { error } = await supabase
      .from('room_songs')
      .delete()
      .eq('id', songId);

    if (error) {
      toast(t('s2.liveRoom.failedDeleteSong'), 1400);
      return;
    }

    // Adjust index
    if (currentSongIndex !== null) {
      if (deletingIndex < currentSongIndex) {
        setCurrentSongIndex(prev => prev - 1);
      }
    }

    await fetchPlaylist();
    toastSuccess(t('s2.liveRoom.songRemoved'), 1200);
  };

  const moveSong = async (index, direction) => {
    const newPlaylist = [...playlist];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= newPlaylist.length) return;

    [newPlaylist[index], newPlaylist[targetIndex]] =
      [newPlaylist[targetIndex], newPlaylist[index]];

    await Promise.all(
      newPlaylist
        .filter((song) => !String(song.id).startsWith('local-'))
        .map((song, i) =>
          supabase.from('room_songs').update({ sort_order: i }).eq('id', song.id)
        )
    );

    setPlaylist(newPlaylist);
  };

  const changeMusicVolume = (value) => {
    setMusicVolume(value);
    roomMusicPlayer.setVolume(value);
  };

  const sendRoomEmoji = async (emoji) => {
    if (!user?.id || !roomId) return;

    const isOnSeat = (effectiveSeats || []).some(
      (seat) => seat.user_id && String(seat.user_id) === String(user.id)
    );

    const payload = {
      room_id: roomId,
      user_id: user.id,
      emoji_src: emoji.src,
      emoji_id: emoji.id,
      emoji_flip: emoji.flip ?? false,
      emoji_animation: emoji.animation,
      is_on_seat: isOnSeat,
      ts: Date.now(),
    };

    setShowEmojiPanel(false);
    showEmojiEffect(user.id, emoji.src, isOnSeat, emoji.flip, emoji.animation);

    if (channelRef.current) {
      await channelRef.current.send({
        type: "broadcast",
        event: "room_emoji",
        payload,
      });
    }
  };

  const restartRepeatHideTimer = () => {
    if (repeatHideTimerRef.current) {
      clearTimeout(repeatHideTimerRef.current);
    }
    setShowRepeatButton(true);
    repeatHideTimerRef.current = setTimeout(() => {
      if (mountedRef.current) {
        setShowRepeatButton(false);
      }
    }, 4000);
  };

  const getSeatScreenPosition = (userId) => {
    if (!userId) return null;
    const uid = String(userId);
    let el = micSeatRefs.current[uid];
    if ((!el || !el.isConnected) && typeof document !== 'undefined') {
      const escapedUid = uid.replace(/"/g, '\\"');
      el = document.querySelector(`[data-seat-user-id="${escapedUid}"]`);
    }
    if (!el || typeof el.getBoundingClientRect !== 'function') return null;
    const avatarEl =
      typeof el.querySelector === 'function'
        ? el.querySelector('[data-seat-avatar="true"]') || el.querySelector('img') || el
        : el;
    const rect =
      typeof avatarEl.getBoundingClientRect === 'function'
        ? avatarEl.getBoundingClientRect()
        : el.getBoundingClientRect();
    const targetRect = rect && rect.width > 0 && rect.height > 0 ? rect : el.getBoundingClientRect();
    if (!targetRect || !(targetRect.width > 0 && targetRect.height > 0)) return null;
    return {
      x: targetRect.left + targetRect.width / 2,
      y: targetRect.top + targetRect.height / 2,
    };
  };

  const triggerSeatGiftVisuals = useCallback(({
    recipientIds = [],
    receiverId = null,
    giftIcon = null,
    tier = 'small',
    coinsSpent = 0,
  } = {}) => {
    const rawTargets = Array.isArray(recipientIds) && recipientIds.length > 0
      ? recipientIds
      : receiverId
        ? [receiverId]
        : [];
    const uniqueTargets = [...new Set(rawTargets.map((id) => String(id)).filter(Boolean))];
    if (!uniqueTargets.length) return;

    const flightTargets = uniqueTargets
      .map((uid) => getSeatScreenPosition(uid))
      .filter((pt) => pt && Number.isFinite(pt.x) && Number.isFinite(pt.y));

    if (flightTargets.length > 0) {
      const flightId = `flight-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setGiftFlights((prev) =>
        [...(prev || []), { id: flightId, giftIcon, targets: flightTargets, tier }].slice(-6)
      );
      setTimeout(() => {
        if (!mountedRef.current) return;
        setGiftFlights((prev) => (prev || []).filter((f) => f.id !== flightId));
      }, 960);
    }

    const glowStamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setActiveGiftSeats((prev) => {
      const next = { ...(prev || {}) };
      for (const uid of uniqueTargets) {
        next[uid] = { key: glowStamp, tier, giftIcon, coins: coinsSpent };
      }
      return next;
    });

    for (const uid of uniqueTargets) {
      const prevTimer = seatGlowTimersRef.current.get(uid);
      if (prevTimer) clearTimeout(prevTimer);
      const timerId = setTimeout(() => {
        seatGlowTimersRef.current.delete(uid);
        if (!mountedRef.current) return;
        setActiveGiftSeats((prev) => {
          if (!prev?.[uid] || prev[uid].key !== glowStamp) return prev;
          const next = { ...prev };
          delete next[uid];
          return next;
        });
      }, 4500);
      seatGlowTimersRef.current.set(uid, timerId);
    }
  }, []);

  const triggerSeatSlapBurst = useCallback(({
    comboKey = null,
    senderId = null,
    giftId = null,
    giftCode = null,
    animationUrl = '',
    fallbackIconUrl = '',
    soundUrl = null,
    durationMs = 2000,
    recipientIds = [],
    isRepeat = false,
    repeatSound,
  } = {}) => {
    const uniqueRecipients = [
      ...new Set((Array.isArray(recipientIds) ? recipientIds : []).map((id) => String(id)).filter(Boolean)),
    ];
    if (!uniqueRecipients.length) return;

    const now = Date.now();
    const mapKey = comboKey ? String(comboKey) : null;
    const lastSoundAt = mapKey ? seatSlapSoundAtByComboRef.current.get(mapKey) || 0 : 0;
    const allowRepeatSound =
      typeof repeatSound === 'boolean'
        ? repeatSound
        : shouldPlayGiftRepeatSound({ gift_id: giftId, gift_code: giftCode });
    const playAudio = allowRepeatSound
      ? true
      : !isRepeat && (!mapKey || now - lastSoundAt > 10000);
    if (mapKey) {
      if (playAudio || isRepeat) {
        seatSlapSoundAtByComboRef.current.set(mapKey, now);
      }
      while (seatSlapSoundAtByComboRef.current.size > 200) {
        seatSlapSoundAtByComboRef.current.delete(seatSlapSoundAtByComboRef.current.keys().next().value);
      }
    }

    const burst = {
      id: `slap-${now}-${Math.random().toString(36).slice(2, 7)}`,
      senderId: senderId ? String(senderId) : '',
      giftId,
      giftCode: giftCode || null,
      animationUrl: animationUrl || '',
      fallbackIconUrl: fallbackIconUrl || '',
      soundUrl: soundUrl || null,
      durationMs: Math.max(1200, Number(durationMs) || 2000),
      recipientIds: uniqueRecipients,
      playAudio,
      startedAt: now,
    };

    const recipientSet = new Set(uniqueRecipients);
    setSeatSlapBursts((prev) => {
      const filtered = (prev || []).filter((existing) => {
        if (!existing) return false;
        const sameSenderAndGift =
          existing.senderId === burst.senderId &&
          String(existing.giftId) === String(burst.giftId);
        if (!sameSenderAndGift) return true;
        const overlapsSeat = (existing.recipientIds || []).some((uid) => recipientSet.has(String(uid)));
        return !overlapsSeat;
      });
      return [...filtered, burst].slice(-6);
    });
  }, []);

  const handleSeatSlapBurstComplete = useCallback((burstId) => {
    setSeatSlapBursts((prev) => (prev || []).filter((b) => b && b.id !== burstId));
  }, []);

  const openGiftPanelForUser = (targetUser) => {
    if (!targetUser?.id && !targetUser?.user_id) return;
    const uid = String(targetUser.user_id || targetUser.id);
    if (targetUser?.is_demo_visitor || activeDemoVisitors.some((v) => String(v.user_id) === uid)) {
      toast(t("s2.liveRoom.cannotGiftDemoVisitor"), 1600);
      return;
    }
    const stillActive = (activeParticipantsRef.current || []).find(
      (p) => String(p.user_id || p.id) === uid
    );
    if (!stillActive) {
      toast(t("s2.liveRoom.receiverLeftRoom"), 1600);
      return;
    }
    setGiftTarget(stillActive);
    setGiftPanelTarget(uid);
    setGiftSelectedRecipient({
      id: uid,
      name: stillActive.name || targetUser.name || targetUser.username || targetUser.display_name || targetUser.full_name || t("s2.liveRoom.defaultUser"),
      isHost: uid === String(room?.owner_user_id),
      avatar_url: stillActive.avatar_url || targetUser.avatar_url || targetUser.photo_url || targetUser.profile_image || targetUser.image || targetUser.avatar || null
    });
    setGiftTargetMode("single");
    setGiftPanelOpen(true);
  };

  const openGiftPanelForAll = () => {
    const allLabel = t('s2.liveRoom.everyoneInRoom');
    setGiftTarget(null);
    setGiftPanelTarget(null);
    setGiftSelectedRecipient({
      id: 'all_users_virtual',
      user_id: 'all_users_virtual',
      name: allLabel,
      display_name: allLabel,
      username: allLabel,
      full_name: allLabel,
      avatar_url: null,
    });
    setGiftTargetMode("all");
    setGiftPanelOpen(true);
  };

  const schedulePkScoreSync = useCallback((pkSessionId, delayMs = 150) => {
    if (!pkSessionId) return;
    if (pkScoreSyncTimerRef.current) {
      clearTimeout(pkScoreSyncTimerRef.current);
    }
    pkScoreSyncTimerRef.current = setTimeout(async () => {
      pkScoreSyncTimerRef.current = null;
      const activePk = pkSessionRef.current;
      if (!mountedRef.current || !activePk?.id || String(activePk.id) !== String(pkSessionId)) return;
      if (activePk.status !== "live") return;
      try {
        if (import.meta.env.VITE_STAFF_POLICY_V1 === 'true') {
          const refreshedPk = await loadCurrentPkSession();
          if (refreshedPk && mountedRef.current && channelRef.current) {
            await channelRef.current.send({
              type: "broadcast",
              event: "pk_score_updated",
              payload: {
                room_id: roomId,
                pk_session_id: pkSessionId,
                score_a: Number(refreshedPk?.score_a || 0),
                score_b: Number(refreshedPk?.score_b || 0),
                ts: Date.now(),
              },
            }).catch(() => {});
          }
          return;
        }
        const { data: pkScoreRes, error: pkScoreErr } = await supabase.rpc(
          "get_live_room_pk_score",
          { p_pk_session_id: pkSessionId }
        );
        if (pkScoreErr) {
          console.error("[PK_SCORE_RPC_ERROR]", pkScoreErr);
          return;
        }
        if (pkScoreRes?.success && mountedRef.current) {
          const nextScores = {
            A: Number(pkScoreRes?.score_a || 0),
            B: Number(pkScoreRes?.score_b || 0),
          };
          setPkScores(nextScores);
          if (channelRef.current) {
            await channelRef.current.send({
              type: "broadcast",
              event: "pk_score_updated",
              payload: {
                room_id: roomId,
                pk_session_id: pkSessionId,
                score_a: nextScores.A,
                score_b: nextScores.B,
                ts: Date.now(),
              },
            });
          }
        }
      } catch (err) {
        console.error("[PK_SCORE_SYNC_ERROR]", err);
      }
    }, delayMs);
  }, [roomId]);

  const handleIncomingRoomGiftEvent = async (eventId, attempt = 0, overrideQuantity = null, shouldAffectPkDb = true, skipChatMessage = false, skipEffects = false) => {
    if (!eventId) return;

    const alreadyProcessedVisual = processedRoomGiftIdsRef.current.has(eventId);
    const alreadyScoredPk = pkScoredGiftIdsRef.current.has(eventId);
    if (alreadyProcessedVisual && (alreadyScoredPk || !shouldAffectPkDb)) {
      return;
    }

    if (processingRoomGiftIdsRef.current.has(eventId)) {
      return;
    }

    processingRoomGiftIdsRef.current.add(eventId);

    try {
      const fullEvent = await fetchLiveRoomGiftEventFull(eventId);

      if (!fullEvent) {
        processingRoomGiftIdsRef.current.delete(eventId);
        if (attempt < 5) {
          setTimeout(() => {
            handleIncomingRoomGiftEvent(eventId, attempt + 1, overrideQuantity, shouldAffectPkDb, skipChatMessage, skipEffects);
          }, 350);
        }
        return;
      }

      const effect = buildLiveRoomGiftEffect(fullEvent, i18n.language?.startsWith("ar") ? "ar" : "en");
      const finalQty = overrideQuantity || fullEvent?.quantity || 1;
      const enrichedEvent = {
        ...fullEvent,
        quantity: finalQty,
      };
      const addedCoins = getEventTotalCoins(enrichedEvent, finalQty);
      const receiverId = fullEvent?.receiver_id;

      if (!alreadyProcessedVisual) {
        processedRoomGiftIdsRef.current.add(eventId);
        if (receiverId && addedCoins > 0) {
          setMicGiftTotalsReady(true);
          micGiftTotalsHydratedRef.current = true;
          setMicGiftTotals(prev => ({
            ...prev,
            [receiverId]: (prev[receiverId] || 0) + addedCoins,
          }));
        }
      }

      const currentPkSession = pkSessionRef.current;
      const currentPkParticipantsRaw = pkParticipantsRef.current || [];
      const currentPkDisplaySides = pkDisplaySidesRef.current || { A: [], B: [] };

      const effectivePkParticipants =
        currentPkParticipantsRaw.length > 0
          ? currentPkParticipantsRaw
          : [
            ...(currentPkDisplaySides.A || []),
            ...(currentPkDisplaySides.B || []),
          ];

      const receiverIdStr = fullEvent?.receiver_id ? String(fullEvent.receiver_id) : null;
      const participant = (effectivePkParticipants || []).find(
        (p) => String(p.user_id) === receiverIdStr
      );

      if (!alreadyScoredPk && participant && currentPkSession?.status === "live") {
        pkScoredGiftIdsRef.current.add(eventId);
        const nowMs = Date.now();
        const endsMs = currentPkSession?.ends_at
          ? new Date(currentPkSession.ends_at).getTime()
          : 0;

        if (!endsMs || nowMs <= endsMs) {
          const pkAddedCoins = getPkEventCoins(enrichedEvent);
          if (pkAddedCoins > 0) {
            const isSender = Boolean(user?.id && String(fullEvent?.sender_id) === String(user.id));
            // Only the gift sender triggers immediate debounced RPC + broadcast;
            // room owner has a gentle 900ms backup if sender broadcast is missed.
            if (isSender) {
              schedulePkScoreSync(currentPkSession.id, 120);
            } else if (isOwner) {
              schedulePkScoreSync(currentPkSession.id, 950);
            }
          }
        }
      }

      processingRoomGiftIdsRef.current.delete(eventId);

      if (alreadyProcessedVisual) {
        return;
      }

      const seatTarget = getSeatScreenPosition(fullEvent?.receiver_id);
      const batchMeta = recentBatchMetaRef.current.get(String(eventId)) || null;
      const comboKey =
        batchMeta?.comboKey ||
        buildGiftComboKey({
          senderId: fullEvent.sender_id,
          giftId: fullEvent.gift_id,
          recipientMode: batchMeta?.recipientMode || 'specific',
          receiverId: fullEvent.receiver_id,
          batchId: batchMeta?.batchId || null,
        });

      const resolvedGiftName =
        effect?.gift_name ||
        (i18n.language?.startsWith("ar")
          ? fullEvent.gift_name_ar || fullEvent.gift_name_en
          : fullEvent.gift_name_en || fullEvent.gift_name_ar) ||
        t("s2.liveRoom.defaultGift");
      const resolvedGiftIcon = effect?.icon_url || fullEvent.icon_url || null;

      if (effect && !skipEffects && effect.show_in_room_overlay !== false && !admittedGiftVisualsRef.current.has(String(eventId))) {
        admittedGiftVisualsRef.current.add(String(eventId));
        while (admittedGiftVisualsRef.current.size > 500) admittedGiftVisualsRef.current.delete(admittedGiftVisualsRef.current.values().next().value);
        const resolvedTier = resolveStageGiftTier({
          display_size: effect.display_size,
          effect_level: effect.effect_level,
          animation_type: effect.animation_type,
          cost: effect.cost ?? fullEvent.gift_cost ?? addedCoins,
        });
        const effectToAdd = {
          ...effect,
          metadata: fullEvent.metadata,
          quantity: finalQty,
          targetPosition: seatTarget || null,
          startMotion: false,
        };

        const slapRecipientIds = batchMeta?.recipientIds || [fullEvent.receiver_id].filter(Boolean);
        const isSlapGift = isSeatSlapGift(effectToAdd);

        if (isSlapGift) {
          triggerSeatSlapBurst({
            comboKey,
            senderId: fullEvent.sender_id,
            giftId: fullEvent.gift_id,
            giftCode: effectToAdd.gift_code || fullEvent.gift_code || null,
            animationUrl: effectToAdd.animation_asset_url || effectToAdd.icon_url || '',
            fallbackIconUrl: resolvedGiftIcon || '',
            soundUrl: effectToAdd.sound_key || effectToAdd.metadata?.sound_url || null,
            durationMs: effectToAdd.animation_duration_ms || 2000,
            recipientIds: slapRecipientIds,
            isRepeat: false,
            repeatSound: shouldPlayGiftRepeatSound(effectToAdd),
          });
        } else {
          triggerSeatGiftVisuals({
            recipientIds: slapRecipientIds,
            receiverId: fullEvent.receiver_id,
            giftIcon: resolvedGiftIcon,
            tier: resolvedTier,
            coinsSpent: addedCoins,
          });
        }

        setActiveGiftCombos((prev) =>
          upsertComboBanner(
            prev,
            {
              comboKey,
              batchId: batchMeta?.batchId || null,
              eventId,
              senderId: fullEvent.sender_id,
              senderName: fullEvent.sender_name || t("s2.liveRoom.defaultUser"),
              senderAvatar: fullEvent.sender_avatar || null,
              receiverId: fullEvent.receiver_id,
              receiverName: fullEvent.receiver_name || t("s2.liveRoom.defaultUser"),
              recipientMode: batchMeta?.recipientMode || 'specific',
              recipientIds: slapRecipientIds,
              recipientCount: batchMeta?.recipientCount || 1,
              giftId: fullEvent.gift_id,
              giftName: resolvedGiftName,
              giftIcon: resolvedGiftIcon,
              tier: resolvedTier,
              quantity: finalQty,
              coinsSpent: addedCoins,
            },
            Date.now()
          )
        );

        if (!isSlapGift) {
          enqueueStageItemSafe({
            id: effectToAdd.id,
            kind: 'gift',
            priority: resolveStagePriority('gift', effectToAdd),
            comboKey,
            batchId: batchMeta?.batchId || null,
            senderId: fullEvent.sender_id,
            giftId: fullEvent.gift_id,
            recipientMode: batchMeta?.recipientMode || 'specific',
            receiverId: fullEvent.receiver_id,
            recipientIds: slapRecipientIds,
            recipientCount: batchMeta?.recipientCount || 1,
            quantity: finalQty,
            coinsSpent: addedCoins,
            payload: effectToAdd,
          });
        }
      }

      const giftMsg = {
        id: `gift-${eventId}`,
        type: "gift",
        content_type: "gift",
        created_at: fullEvent.created_at || new Date().toISOString(),
        sender_id: fullEvent.sender_id,
        sender_name: fullEvent.sender_name || t("s2.liveRoom.defaultUser"),
        sender_avatar: fullEvent.sender_avatar,
        receiver_id: fullEvent.receiver_id,
        receiver_name: fullEvent.receiver_name || t("s2.liveRoom.defaultUser"),
        receiver_avatar: fullEvent.receiver_avatar,
        gift_id: fullEvent.gift_id,
        gift_name: resolvedGiftName,
        gift_icon: resolvedGiftIcon,
        overlay_image_url: effect?.overlay_image_url,
        ticker_image_url: effect?.ticker_image_url,
        animation_asset_url: effect?.animation_asset_url,
        animation_asset_type: effect?.animation_asset_type,
        message: fullEvent.message,
        coins_spent: fullEvent.coins_spent,
        gems_awarded: fullEvent.gems_awarded,
        quantity: finalQty,
        total_coins: addedCoins,
      };

      setRoomGiftMessages((prev) => {
        const list = prev || [];
        let next = list.some((m) => m.id === giftMsg.id) ? list : [...list, giftMsg];
        if (!skipChatMessage && effect?.show_in_room_chat !== false && !batchMeta?.chatRecorded) {
          next = mergeAggregatedGiftChatMessage(
            next,
            {
              id: `gift_notif_${batchMeta?.batchId || eventId}`,
              type: 'gift_notification',
              event_id: eventId,
              event_ids: batchMeta?.eventIds || [eventId],
              batch_id: batchMeta?.batchId || null,
              comboKey,
              sender_id: fullEvent.sender_id,
              sender_name: fullEvent.sender_name || t("s2.liveRoom.defaultUser"),
              sender_avatar: fullEvent.sender_avatar,
              receiver_id: fullEvent.receiver_id,
              receiver_name: fullEvent.receiver_name || t("s2.liveRoom.defaultUser"),
              is_to_all: batchMeta?.recipientMode === 'all',
              recipient_mode: batchMeta?.recipientMode || 'specific',
              recipient_ids: batchMeta?.recipientIds || [fullEvent.receiver_id].filter(Boolean),
              recipient_count: batchMeta?.recipientCount || 1,
              gift_id: fullEvent.gift_id,
              gift_name: resolvedGiftName,
              gift_icon: resolvedGiftIcon,
              quantity: finalQty,
              total_coins: addedCoins,
              coins_spent: addedCoins,
              created_at: fullEvent.created_at || new Date().toISOString(),
            },
            Date.now()
          );
        }
        return next;
      });
      scheduleLeaderboardRefresh(400);
    } catch (err) {
      console.error("[ROOM_GIFT_EVENT_ERROR]", err);
      processingRoomGiftIdsRef.current.delete(eventId);

      if (attempt < 5) {
        setTimeout(() => {
          handleIncomingRoomGiftEvent(eventId, attempt + 1, overrideQuantity, shouldAffectPkDb, skipChatMessage, skipEffects);
        }, 350);
      }
    }
  };

  const resolveGiftTargetMode = (explicitMode, selectedUser) => {
    const selectedId = String(
      selectedUser?.id ||
      selectedUser?.user_id ||
      ''
    ).toLowerCase();

    if (explicitMode === 'all' || selectedId === 'all_users_virtual') {
      return 'all';
    }

    if (explicitMode === 'mic' || selectedId === 'mic_users_virtual') {
      return 'mic';
    }

    return 'single';
  };

  const handleRoomGiftSend = async (payload) => {
    try {
      const resolvedGiftId = payload?.gift_id || payload?.giftId || null;
      const resolvedMessage = payload?.message || null;

      const selectedRecipientId =
        giftSelectedRecipient?.id ||
        giftSelectedRecipient?.user_id ||
        null;

      const effectiveTargetMode = resolveGiftTargetMode(
        payload?.target_mode || giftTargetMode,
        giftSelectedRecipient
      );

      let resolvedReceiverId =
        payload?.receiver_id ||
        payload?.recipient_id ||
        selectedRecipientId ||
        hostUser?.id ||
        null;

      if (
        String(resolvedReceiverId || '').toLowerCase() === 'all_users_virtual' ||
        String(resolvedReceiverId || '').toLowerCase() === 'mic_users_virtual'
      ) {
        resolvedReceiverId = null;
      }

      console.log('[ROOM_GIFT_SEND_MODE]', {
        payloadTargetMode: payload?.target_mode,
        giftTargetMode,
        effectiveTargetMode,
        giftSelectedRecipient,
        resolvedReceiverId,
        quantity: giftQuantity || 1,
        roomUsersCount: roomUsersForGift?.length || 0,
        micUsersCount: micUsersForGift?.length || 0,
      });

      if (!resolvedGiftId) {
        toast(t('s2.liveRoom.giftIdMissing'), 1400);
        return;
      }

      if (effectiveTargetMode === 'all') {
        const targets = (roomUsersForGift || []).filter(Boolean);

        if (!targets.length) {
          toast(t('s2.liveRoom.noUsersInRoom'), 1400);
          return;
        }

        for (const roomUser of targets) {
          const targetReceiverId = roomUser?.id || roomUser?.user_id;
          if (!targetReceiverId) continue;

          const result = await sendLiveRoomGift({
            roomId: roomId,
            receiverId: targetReceiverId,
            giftId: resolvedGiftId,
            message: resolvedMessage,
            quantity: giftQuantity || 1,
          });

          if (result?.success && result?.event_id) {
            const displayQuantity = result?.quantity_sent || result?.quantity_requested || giftQuantity || 1;

            if (channelRef.current) {
              await channelRef.current.send({
                type: "broadcast",
                event: "gift",
                payload: {
                  event_id: result.event_id,
                  room_id: roomId,
                  sender_id: user.id,
                  quantity: displayQuantity,
                  effect_level: result.effect_level || null,
                  animation_type: result.animation_type || null,
                  ts: Date.now()
                }
              });
            }
          }
          scheduleLeaderboardRefresh(400);
        }

        const fallbackReceiverId = hostUser?.id || targets[0]?.id || resolvedReceiverId;
        const selectedGift = payload?.gift || payload;
        setLastSentGift({
          roomId: roomId,
          receiverId: fallbackReceiverId,
          giftId: resolvedGiftId,
          message: resolvedMessage || '',
          quantity: giftQuantity || 1,
          targetMode: 'all',
          receiverName: giftSelectedRecipient?.name || giftTarget?.name || t('s2.liveRoom.everyoneInRoom'),
          giftName: getGiftDisplayName(payload?.gift) !== t('s2.liveRoom.defaultGift') ? getGiftDisplayName(payload?.gift) : (payload?.gift?.code || payload?.giftName || t('s2.liveRoom.defaultGift')),
          giftIconUrl: selectedGift?.icon_url || selectedGift?.iconUrl || selectedGift?.image || payload?.giftIconUrl || '',
          giftEmoji: selectedGift?.emoji || ''
        });

        restartRepeatHideTimer();

        if (user?.id) {
          fetchUserWallet(user.id).catch(console.error);
        }

        if (typeof setGiftPanelOpen === "function") {
          setGiftPanelOpen(false);
        }
        return;
      }

      if (effectiveTargetMode === 'mic') {
        const targets = (micUsersForGift || []).filter(Boolean);

        if (!targets.length) {
          toast(t('s2.liveRoom.noUsersOnMic'), 1400);
          return;
        }

        for (const micUser of targets) {
          const targetReceiverId = micUser?.id || micUser?.user_id;
          if (!targetReceiverId) continue;

          const result = await sendLiveRoomGift({
            roomId: roomId,
            receiverId: targetReceiverId,
            giftId: resolvedGiftId,
            message: resolvedMessage,
            quantity: giftQuantity || 1,
          });

          if (result?.success && result?.event_id) {
            const displayQuantity = result?.quantity_sent || result?.quantity_requested || giftQuantity || 1;

            if (channelRef.current) {
              await channelRef.current.send({
                type: "broadcast",
                event: "gift",
                payload: {
                  event_id: result.event_id,
                  room_id: roomId,
                  sender_id: user.id,
                  quantity: displayQuantity,
                  ts: Date.now()
                }
              });
            }
          }
        }

        const fallbackReceiverId = hostUser?.id || targets[0]?.id || resolvedReceiverId;
        const selectedGift = payload?.gift || payload;
        setLastSentGift({
          roomId: roomId,
          receiverId: fallbackReceiverId,
          giftId: resolvedGiftId,
          message: resolvedMessage || '',
          quantity: giftQuantity || 1,
          targetMode: 'mic',
          receiverName: giftSelectedRecipient?.name || giftTarget?.name || t('s2.liveRoom.everyoneOnMic'),
          giftName: getGiftDisplayName(payload?.gift) !== t('s2.liveRoom.defaultGift') ? getGiftDisplayName(payload?.gift) : (payload?.gift?.code || payload?.giftName || t('s2.liveRoom.defaultGift')),
          giftIconUrl: selectedGift?.icon_url || selectedGift?.iconUrl || selectedGift?.image || payload?.giftIconUrl || '',
          giftEmoji: selectedGift?.emoji || ''
        });

        restartRepeatHideTimer();

        if (user?.id) {
          fetchUserWallet(user.id).catch(console.error);
        }

        if (typeof setGiftPanelOpen === "function") {
          setGiftPanelOpen(false);
        }
        return;
      }

      if (!resolvedReceiverId) {
        toast(t('s2.liveRoom.receiverIdMissing'), 1400);
        return;
      }

      const result = await sendLiveRoomGift({
        roomId: roomId,
        receiverId: resolvedReceiverId,
        giftId: resolvedGiftId,
        message: resolvedMessage,
        quantity: giftQuantity || 1,
      });

      const displayQuantity = result?.quantity_sent || result?.quantity_requested || 1;

      if (result?.success && result?.event_id) {
        if (channelRef.current) {
          await channelRef.current.send({
            type: "broadcast",
            event: "gift",
            payload: {
              event_id: result.event_id,
              room_id: roomId,
              sender_id: user.id,
              quantity: displayQuantity,
              ts: Date.now()
            }
          });
        }

        const selectedGift = payload?.gift || payload;
        setLastSentGift({
          roomId: roomId,
          receiverId: resolvedReceiverId,
          giftId: resolvedGiftId,
          message: resolvedMessage || '',
          quantity: giftQuantity || 1,
          targetMode: 'single',
          receiverName: giftSelectedRecipient?.name || giftTarget?.name || null,
          giftName: getGiftDisplayName(payload?.gift) !== t('s2.liveRoom.defaultGift') ? getGiftDisplayName(payload?.gift) : (payload?.gift?.code || payload?.giftName || t('s2.liveRoom.defaultGift')),
          giftIconUrl: selectedGift?.icon_url || selectedGift?.iconUrl || selectedGift?.image || payload?.giftIconUrl || '',
          giftEmoji: selectedGift?.emoji || ''
        });

        restartRepeatHideTimer();
      }

      if (user?.id) {
        fetchUserWallet(user.id).catch(console.error);
      }

      if (typeof setGiftPanelOpen === "function") {
        setGiftPanelOpen(false);
      }

    } catch (err) {
      console.error("ROOM_GIFT_EXCEPTION", err);
      toast(getLocalizedGiftError(err), 3500);
    }
  };

  const handleRepeatLastGift = async () => {
    if (!lastSentGift) return;

    setRepeatSending(true);
    restartRepeatHideTimer();

    console.log('[ROOM_GIFT_REPEAT_SEND]', lastSentGift);

    try {
      const repeatMode = lastSentGift?.targetMode || 'single';
      const repeatQuantity = Number(lastSentGift?.quantity || 1);

      console.log('[ROOM_GIFT_REPEAT_MODE]', {
        repeatMode: repeatMode,
        quantity: repeatQuantity,
        roomUsersCount: roomUsersForGift?.length || 0,
        micUsersCount: micUsersForGift?.length || 0
      });

      if (repeatMode === 'all') {
        const targets = (roomUsersForGift || []).filter(Boolean);

        if (!targets.length) {
          toast(t('s2.liveRoom.noUsersInRoom'), 1400);
          return;
        }

        for (const roomUser of targets) {
          const targetReceiverId = roomUser?.id || roomUser?.user_id;
          if (!targetReceiverId) continue;

          const result = await sendLiveRoomGift({
            roomId: lastSentGift.roomId,
            receiverId: targetReceiverId,
            giftId: lastSentGift.giftId,
            message: lastSentGift.message,
            quantity: repeatQuantity,
          });

          const displayQuantity =
            result?.quantity_sent ||
            result?.quantity_requested ||
            repeatQuantity;

          if (result?.success && result?.event_id) {
            if (channelRef.current) {
              await channelRef.current.send({
                type: "broadcast",
                event: "gift",
                payload: {
                  event_id: result.event_id,
                  room_id: lastSentGift.roomId,
                  sender_id: user.id,
                  quantity: displayQuantity,
                  ts: Date.now()
                }
              });
            }
          }
        }

        if (user?.id) {
          fetchUserWallet(user.id).catch(console.error);
        }

        return;
      }

      if (repeatMode === 'mic') {
        const targets = (micUsersForGift || []).filter(Boolean);

        if (!targets.length) {
          toast(t('s2.liveRoom.noUsersOnMic'), 1400);
          return;
        }

        for (const micUser of targets) {
          const targetReceiverId = micUser?.id || micUser?.user_id;
          if (!targetReceiverId) continue;

          const result = await sendLiveRoomGift({
            roomId: lastSentGift.roomId,
            receiverId: targetReceiverId,
            giftId: lastSentGift.giftId,
            message: lastSentGift.message,
            quantity: repeatQuantity,
          });

          const displayQuantity =
            result?.quantity_sent ||
            result?.quantity_requested ||
            repeatQuantity;

          if (result?.success && result?.event_id) {
            if (channelRef.current) {
              await channelRef.current.send({
                type: "broadcast",
                event: "gift",
                payload: {
                  event_id: result.event_id,
                  room_id: lastSentGift.roomId,
                  sender_id: user.id,
                  quantity: displayQuantity,
                  ts: Date.now()
                }
              });
            }
          }
        }

        if (user?.id) {
          fetchUserWallet(user.id).catch(console.error);
        }

        return;
      }

      if (!lastSentGift.receiverId) {
        toast(t('s2.liveRoom.receiverIdMissing'), 1400);
        return;
      }

      const result = await sendLiveRoomGift({
        roomId: lastSentGift.roomId,
        receiverId: lastSentGift.receiverId,
        giftId: lastSentGift.giftId,
        message: lastSentGift.message,
        quantity: repeatQuantity,
      });

      const displayQuantity =
        result?.quantity_sent ||
        result?.quantity_requested ||
        repeatQuantity;

      if (result?.success && result?.event_id) {
        if (channelRef.current) {
          await channelRef.current.send({
            type: "broadcast",
            event: "gift",
            payload: {
              event_id: result.event_id,
              room_id: lastSentGift.roomId,
              sender_id: user.id,
              quantity: displayQuantity,
              ts: Date.now()
            }
          });
        }
      }

      if (user?.id) {
        fetchUserWallet(user.id).catch(console.error);
      }
    } catch (err) {
      console.error("ROOM_GIFT_REPEAT_EXCEPTION", err);
      toast(getLocalizedGiftError(err), 3500);
    } finally {
      setRepeatSending(false);
    }
  };

  const startVoice = async () => {
    if (!roomId || !user?.id) return;
    if (livekitRoomRef.current || voiceConnectingRef.current) return;
    if (voiceContextRequestRef.current) {
      // A canceled token request can still commit on the server. Never mint a
      // replacement until it settles, or the older request may retire the new one.
      const attempt = voiceAttemptRef.current;
      await voiceContextRequestRef.current.catch(() => {});
      if (attempt === voiceAttemptRef.current) return latestVoiceStartRef.current?.();
      return;
    }
    voiceConnectingRef.current = true;
    const attempt = ++voiceAttemptRef.current;

    try {
      setVoiceError(null);
      setVoiceStatus("connecting");

      const tokenRequest = requestVoiceContext(supabase, roomId, user.id);
      voiceContextRequestRef.current = tokenRequest;
      let data;
      try { data = await tokenRequest; }
      finally { if (voiceContextRequestRef.current === tokenRequest) voiceContextRequestRef.current = null; }
      if (attempt !== voiceAttemptRef.current) {
        await supabase.rpc('voice_media_close', { p_context_id: data.context.context_id });
        return;
      }
      voiceContextIdRef.current = data?.context?.context_id || null;
      const token = data.token;

      const roomUrl = data?.url || import.meta.env.VITE_LIVEKIT_URL;
      if (!roomUrl) throw new Error("Missing VITE_LIVEKIT_URL");

      const lkRoom = await connectVoice(roomUrl, token, {
        client: supabase, context: data.context,
        speakerMuted: isSpeakerMutedRef.current,
        onReconnecting: () => {
          if (attempt !== voiceAttemptRef.current) return;
          setVoiceStatus('reconnecting');
        },
        onReconnected: () => {
          if (attempt !== voiceAttemptRef.current) return;
          setVoiceStatus('connected');
        },
        onMicrophoneFailure: (error) => {
          if (attempt !== voiceAttemptRef.current) return;
          setIsMicMuted(true);
          setVoiceError(error);
          toast(getLocalizedVoiceFailure(error), 4000);
        },
        onRetire: (error) => {
          if (attempt !== voiceAttemptRef.current) return;
          voiceContextIdRef.current = null;
          livekitRoomRef.current = null;
          setIsMicMuted(true);
          setVoiceError(error || new Error('voice_context_retired'));
          setVoiceStatus('error');
        },
      });

      if (attempt !== voiceAttemptRef.current) { lkRoom.disconnect(); return; }
      livekitRoomRef.current = lkRoom;
      if (isSpeakerMutedRef.current && typeof lkRoom.setSpeakerMuted === "function") {
        lkRoom.setSpeakerMuted(true);
      }
      roomMusicPlayer.bindSpeakingDucking?.(lkRoom);
      const updateAudioPlayback = () => {
        if (livekitRoomRef.current === lkRoom) setVoiceAudioBlocked(!lkRoom.canPlaybackAudio);
      };
      lkRoom.on('audioPlaybackChanged', updateAudioPlayback);
      updateAudioPlayback();
      setVoiceStatus("connected");

    } catch (e) {
      if (attempt !== voiceAttemptRef.current) return;
      console.error("[VOICE] startVoice failed", e);
      setVoiceStatus("error");
      setVoiceError(e || new Error("voice_connection_failed"));
    } finally { if (attempt === voiceAttemptRef.current) voiceConnectingRef.current = false; }
  };
  latestVoiceStartRef.current = startVoice;

  const stopVoice = async () => {
    voiceAttemptRef.current += 1;
    voiceConnectingRef.current = false;
    voiceReconnectRef.current?.cancel();
    voiceContextIdRef.current = null;
    try {
      setVoiceError(null);
      roomMusicPlayer.unbindSpeakingDucking?.();
      const lkRoom = livekitRoomRef.current;
      void cleanupLiveKitVoiceFilter(lkRoom).catch(() => {});
      cleanupFilters();
      if (rawMicStreamRef.current) {
        rawMicStreamRef.current.getTracks().forEach((tr) => tr.stop());
        rawMicStreamRef.current = null;
      }
      setActiveFilter('none');

      if (lkRoom) {
        lkRoom.disconnect();
      }

      livekitRoomRef.current = null;
      setVoiceAudioBlocked(false);
      setVoiceStatus("idle");
    } catch (e) {
      console.error("Voice stop error:", e);
      setVoiceStatus("error");
      setVoiceError(e || new Error("voice_stop_failed"));
    }
  };

  const openProfile = (userId) => {
  if (!userId) return;
  openUserCard(userId, user);
};

 const goToProfilePage = (userId) => {
  if (!userId) return;
  closeUserCard();
  if (roomId && room) {
    setLeaveRoomOpen(false);
    isMinimizedRef.current = true;
    miniRoomActiveRef.current = true;
    minimizeRoom(roomId, {
      id: roomId,
      name: room?.title || t("s2.liveRoom.defaultRoomTitle"),
      title: room?.title || t("s2.liveRoom.defaultRoomTitle"),
      avatar_url: room?.avatar_url || null,
      cover_image: room?.avatar_url || room?.background_url || null,
      host_name: hostUser?.name || hostUser?.display_name || "",
      host_avatar: hostUser?.avatar_url || null,
      participant_count: visibleParticipants.length,
    });
  }
  if (user?.id && String(userId) === String(user.id)) {
    navigate("/profile");
    return;
  }
  navigate(`/user/${userId}`);
};

  const copyRoomId = async () => {
    try {
      const copyText = room?.public_room_id ? `#${room.public_room_id}` : `#${String(roomId).slice(0, 8)}`;
      await navigator.clipboard.writeText(copyText);
      toast(t("s2.liveRoom.roomIdCopied"), 1200);
    } catch {
      toast(t("s2.liveRoom.failedCopy"), 1200);
    }
  };

  const fetchProfilesMap = async (ids) => {
    const unique = Array.from(new Set((ids || []).filter(Boolean)));
    if (unique.length === 0) return new Map();

    const m = new Map();
    for (let i = 0; i < unique.length; i += 50) {
      const batch = unique.slice(i, i + 50);
      const { data, error } = await supabase
        .from("v_user_profile_public")
        .select("id,name,avatar_url,gender,age,country,living_in,plan,verified,is_vip,vip_until,vip_number,occupation")
        .in("id", batch);

      if (error) throw error;

      (data || []).forEach((p) => {
        const normalized = {
          ...p,
          name: p?.name || t("s2.liveRoom.defaultUser"),
          avatar_url: p?.avatar_url || null,
        };
        m.set(p.id, normalized);
        profilesCacheRef.current.set(p.id, normalized);
      });
    }
    return m;
  };

  const fetchProfileOne = async (userId) => {
    if (!userId) return null;

    const cached = profilesCacheRef.current.get(userId);
    if (cached) return cached;

    const { data, error } = await supabase
      .from("v_user_profile_public")
      .select("id,name,avatar_url,gender,age,country,living_in,plan,verified,is_vip,vip_until,vip_number,occupation")
      .eq("id", userId)
      .maybeSingle();

    if (error) throw error;

    const normalized = data
      ? {
        ...data,
        name: data?.name || t("s2.liveRoom.defaultUser"),
        avatar_url: data?.avatar_url || null,
      }
      : null;

    if (normalized?.id) profilesCacheRef.current.set(normalized.id, normalized);
    return normalized;
  };

  const openUserCard = async (userId, seedProfile = null) => {
  if (!userId) return;

  console.log("OPEN CARD userId:", userId);
  console.log("OPEN CARD moderatorsMap:", moderatorsMap);
  console.log("OPEN CARD has mod?:", 
    moderatorsMap?.has?.(userId),
    moderatorsMap?.has?.(String(userId)),
    moderatorsMap?.has?.(Number(userId))
  );

  const seedIsMod = !!(
    moderatorsMap?.has?.(userId) ||
    moderatorsMap?.has?.(String(userId)) ||
    moderatorsMap?.has?.(Number(userId)) ||
    seedProfile?.is_moderator ||
    seedProfile?.isModerator ||
    seedProfile?.is_mod ||
    seedProfile?.role === "moderator" ||
    seedProfile?.role === "mod" ||
    seedProfile?.room_role === "moderator" ||
    seedProfile?.room_role === "mod" ||
    seedProfile?.badge === "mod"
  );

  console.log("seedIsMod:", seedIsMod);

  const normalizedSeed = seedProfile
    ? {
        ...seedProfile,
        is_mod: seedIsMod || !!seedProfile?.is_mod,
        is_moderator: seedIsMod || !!seedProfile?.is_moderator,
      }
    : seedIsMod
    ? {
        id: userId,
        is_mod: true,
        is_moderator: true,
      }
    : null;

  setIsUserCardOpen(true);
  setSelectedUserId(userId);
  setSelectedUserIsMod(seedIsMod);
  setSelectedUserProfile(normalizedSeed);
  setCardLoading(true);

  try {
    const profileData = await fetchProfileCardData(userId);

    const finalIsMod = !!(
      moderatorsMap?.has?.(userId) ||
      moderatorsMap?.has?.(String(userId)) ||
      moderatorsMap?.has?.(Number(userId)) ||
      normalizedSeed?.is_mod ||
      normalizedSeed?.is_moderator ||
      profileData?.is_moderator ||
      profileData?.isModerator ||
      profileData?.is_mod ||
      profileData?.role === "moderator" ||
      profileData?.role === "mod" ||
      profileData?.room_role === "moderator" ||
      profileData?.room_role === "mod" ||
      profileData?.badge === "mod"
    );

    console.log("profileData:", profileData);
    console.log("finalIsMod:", finalIsMod);

    const merged = {
      ...(normalizedSeed || {}),
      ...(profileData || {}),
      is_mod: finalIsMod,
      is_moderator: finalIsMod,
    };

    setSelectedUserIsMod(finalIsMod);
    setSelectedUserProfile(merged);
  } catch (err) {
    console.error("openUserCard error:", err);
  } finally {
    setCardLoading(false);
  }
};

 const closeUserCard = () => {
  setIsUserCardOpen(false);
  setSelectedUserId(null);
  setSelectedUserProfile(null);
  setSelectedUserIsMod(false);
};

  const mentionUser = (profile) => {
    const name = profile?.name || profile?.display_name || profile?.full_name || t("s2.liveRoom.defaultUser");
    setText((prev) => {
      const prefix = prev?.trim().length ? prev + " " : "";
      return `${prefix}@${name} `;
    });
    closeUserCard();
  };

  const broadcastKick = async ({ targetUserId, untilIso, isBan }) => {
    try {
      const ch = channelRef.current;
      if (!ch) return;

      await ch.send({
        type: "broadcast",
        event: "kick",
        payload: {
          room_id: roomId,
          user_id: targetUserId,
          until: untilIso || null,
          isBan: !!isBan,
          ts: Date.now(),
        },
      });
    } catch {
    }
  };

  const openKickConfirm = (targetUserId) => {
    if (!targetUserId) return;
    setKickTargetId(targetUserId);
    setKickMinutes(10);
    setKickOpen(true);
  };

  const closeKickConfirm = () => {
    setKickOpen(false);
    setKickTargetId(null);
    setKickBusy(false);
  };

  const kickUserNow = async () => {
    if (!kickTargetId || !roomId || !user?.id) return;
    const targetIdStr = String(kickTargetId);
    const isTargetOwnerOrAdminOrMod =
      (room?.owner_user_id && targetIdStr === String(room.owner_user_id)) ||
      roomAdminsMap.has(targetIdStr) ||
      moderatorsMap.has(targetIdStr);
    if (!canManageSettings && isTargetOwnerOrAdminOrMod) {
      toast(t("s2.liveRoom.notAllowed"), 1400);
      closeKickConfirm();
      return;
    }
    if (!isOwner && room?.owner_user_id && targetIdStr === String(room.owner_user_id)) {
      toast(t("s2.liveRoom.notAllowed"), 1400);
      closeKickConfirm();
      return;
    }
    setKickBusy(true);

    try {
      const bannedUntilIso = new Date(Date.now() + kickMinutes * 60 * 1000).toISOString();

      const { error: banErr } = await supabase.from("live_room_bans").upsert(
        {
          room_id: roomId,
          user_id: kickTargetId,
          banned_by: user.id,
          banned_until: bannedUntilIso,
          reason: null,
          is_active: true,
          revoked_at: null,
        },
        { onConflict: "room_id,user_id" }
      );
      if (banErr) throw banErr;

      const { error: partErr } = await supabase
        .from("live_room_participants")
        .update({ left_at: new Date().toISOString(), last_seen_at: new Date().toISOString() })
        .eq("room_id", roomId)
        .eq("user_id", kickTargetId)
        .is("left_at", null);
      if (partErr) throw partErr;

      await supabase
        .from("live_room_presence")
        .delete()
        .eq("room_id", roomId)
        .eq("user_id", kickTargetId)
        .catch(() => {});

      try {
        await supabase.rpc("remove_user_from_mic", { p_room_id: roomId, p_user_id: kickTargetId });
      } catch { }

      await broadcastKick({ targetUserId: kickTargetId, untilIso: bannedUntilIso, isBan: false });
      await Promise.all([loadActiveParticipants(), loadMicSeats()]);

      closeKickConfirm();
      toast(t("s2.liveRoom.kickedForMinutes", { minutes: kickMinutes }), 1400);
    } catch (e) {
      console.error(e);
      toast(getLocalizedRpcError(e, "s2.liveRoom.failedKickUser"), 1800);
      setKickBusy(false);
    }
  };

  const openBanConfirm = (targetUserId) => {
    if (!targetUserId) return;
    setBanTargetId(targetUserId);
    setBanReason("");
    setBanOpen(true);
  };

  const closeBanConfirm = () => {
    setBanOpen(false);
    setBanTargetId(null);
    setBanBusy(false);
    setBanReason("");
  };

  const banUserNow = async () => {
    if (!banTargetId || !user?.id || !roomId) return;
    const targetIdStr = String(banTargetId);
    const isTargetOwnerOrAdminOrMod =
      (room?.owner_user_id && targetIdStr === String(room.owner_user_id)) ||
      roomAdminsMap.has(targetIdStr) ||
      moderatorsMap.has(targetIdStr);

    if ((!isOwner && room?.owner_user_id && targetIdStr === String(room.owner_user_id)) || (!canManageSettings && isTargetOwnerOrAdminOrMod)) {
      toast(t("s2.liveRoom.notAllowed"), 1400);
      closeBanConfirm();
      return;
    }

    setBanBusy(true);

    try {
      const reasonClean = (banReason || "").trim() || null;

      const { error: banErr } = await supabase.from("live_room_bans").upsert(
        {
          room_id: roomId,
          user_id: banTargetId,
          banned_by: user.id,
          reason: reasonClean,
          banned_until: null,
          is_active: true,
          revoked_at: null,
        },
        { onConflict: "room_id,user_id" }
      );
      if (banErr) throw banErr;

      const { error: partErr } = await supabase
        .from("live_room_participants")
        .update({ left_at: new Date().toISOString(), last_seen_at: new Date().toISOString() })
        .eq("room_id", roomId)
        .eq("user_id", banTargetId)
        .is("left_at", null);
      if (partErr) console.warn('[BAN_PARTICIPANT_UPDATE]', partErr);

      await supabase
        .from("live_room_presence")
        .delete()
        .eq("room_id", roomId)
        .eq("user_id", banTargetId)
        .catch(() => {});

      try {
        await supabase.rpc("remove_user_from_mic", { p_room_id: roomId, p_user_id: banTargetId });
      } catch { }

      await broadcastKick({ targetUserId: banTargetId, untilIso: null, isBan: true });
      await Promise.all([loadActiveParticipants(), loadMicSeats()]);

      closeBanConfirm();
      toast(t("s2.liveRoom.userBanned"), 1400);

      if (showSettings && settingsTab === "bans") {
        const list = await fetchBans();
        if (mountedRef.current) setBannedList(list);
      }
    } catch (e) {
      console.error(e);
      toast(getLocalizedRpcError(e, "s2.liveRoom.failedBanUser"), 1800);
      setBanBusy(false);
    }
  };

  const fetchBans = async () => {
    if (!roomId) return [];
    setLoadingBans(true);

    try {
      const { data, error } = await supabase
        .from("live_room_bans")
        .select("room_id,user_id,banned_until,is_active,created_at,banned_by,revoked_at,reason")
        .eq("room_id", roomId)
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(200);

      if (error) throw error;

      const rows = data || [];
      const ids = rows.map((r) => r.user_id);

      const { data: profilesData } = await supabase
        .from("v_user_profile_public")
        .select("id, name, avatar_url")
        .in("id", ids);

      const profilesMap = new Map((profilesData || []).map((p) => [p.id, p]));
      const map = { get: (id) => profilesMap.get(id) };

      return rows.map((r) => {
        const p = map.get(r.user_id);
        return {
          ...r,
          display_name: p?.name || t("s2.liveRoom.defaultUser"),
          avatar_url: p?.avatar_url || null,
        };
      });
    } catch (e) {
      console.error(e);
      setErr(e?.message || t("s2.liveRoom.failedLoadBans"));
      return [];
    } finally {
      setLoadingBans(false);
    }
  };

  const unbanUser = async (targetUserId) => {
    if (!targetUserId || !user?.id || !roomId) return;
    setSettingsBusy(true);

    try {
      const { error } = await supabase
        .from("live_room_bans")
        .update({ is_active: false, revoked_at: new Date().toISOString() })
        .eq("room_id", roomId)
        .eq("user_id", targetUserId);

      if (error) throw error;

      const list = await fetchBans();
      if (mountedRef.current) setBannedList(list);

      toastSuccess(t("s2.liveRoom.unbanned"), 1200);
    } catch (e) {
      console.error(e);
      setErr(e?.message || t("s2.liveRoom.failedUnbanUser"));
    } finally {
      setSettingsBusy(false);
    }
  };

  const loadRoomCore = async () => {
    try {
      const { data, error } = await supabase
        .from("voice_rooms_public")
        .select("*")
        .eq("id", roomId)
        .single();

      if (error) throw error;
      if (!data) throw new Error(t("s2.liveRoom.roomNotFound"));

      if (data?.is_locked && data?.lock_expires_at) {
        const lockExpiresAtMs = new Date(data.lock_expires_at).getTime();
        if (Number.isFinite(lockExpiresAtMs) && lockExpiresAtMs <= Date.now()) {
          try {
            const { data: expired, error: unlockErr } = await supabase.rpc('expire_room_lock', { p_room_id: roomId });

            if (!unlockErr && expired) {
              data.is_locked = false;
              data.lock_expires_at = null;
            }
          } catch {
            // Keep original lock state if auto-unlock fails.
          }
        }
      }

      const planExpMs = data?.mic_plan_expires_at ? new Date(data.mic_plan_expires_at).getTime() : NaN;
      const shouldExpireMicPlan =
        (Number.isFinite(planExpMs) && planExpMs <= Date.now()) ||
        (Number(data?.max_mics || 6) > 6 && !Number.isFinite(planExpMs));
      if (shouldExpireMicPlan) {
        try {
          const { data: planExpired, error: planErr } = await supabase.rpc('expire_room_mic_plan', {
            p_room_id: roomId,
          });
          if (!planErr && planExpired) {
            data.max_mics = Math.min(Math.max(Number(data.max_mics || 6), 2), 6);
            data.mic_plan_seats = 6;
            data.mic_plan_expires_at = null;
          }
        } catch {
          // Keep fetched state if expiry RPC is unavailable.
        }
      }

      if (mountedRef.current) {
        roomResetAtRef.current = data?.gift_counters_reset_at || null;
        roomRef.current = data;
        setRoom(data);
        setMicMode(data?.mic_mode === "open" ? "open" : "requests");
      }
      return data;
    } catch (e) {
      if (mountedRef.current) {
        setErr(t("s2.liveRoom.roomNotFound"));
        setRoom(null);
      }
      return null;
    }
  };

  const loadRoomRole = async (ownerId) => {
    if (!roomId || !user?.id) return;

    let checkOwnerId = ownerId;
    if (!checkOwnerId) {
      checkOwnerId = room?.owner_user_id;
      if (!checkOwnerId) {
        try {
          const { data: rData } = await supabase.from('live_rooms').select('owner_user_id').eq('id', roomId).single();
          checkOwnerId = rData?.owner_user_id;
        } catch (e) { }
      }
    }

    if (checkOwnerId && String(checkOwnerId) === String(user.id)) {
      if (mountedRef.current) setRoomRole('host');
      return;
    }

    try {
      const { data, error } = await supabase
        .from("live_room_roles")
        .select("role")
        .eq("room_id", roomId)
        .eq("user_id", user.id)
        .eq("is_active", true)
        .is("revoked_at", null)
        .limit(1)
        .maybeSingle();

      if (error) throw error;

      const role = data?.role || 'guest';
      if (mountedRef.current) setRoomRole(role);
    } catch (err) {
      if (mountedRef.current) setRoomRole('guest');
    }
  };

  const loadModerators = async () => {
    if (!roomId) return;

    try {
      const { data, error } = await supabase
        .from("live_room_roles")
        .select("user_id, role")
        .eq("room_id", roomId)
        .in("role", ["mod", "admin"])
        .eq("is_active", true)
        .is("revoked_at", null);

      if (error) throw error;

      const modRows = (data || []).filter((r) => String(r.role).toLowerCase() === "mod");
      const adminRows = (data || []).filter((r) => String(r.role).toLowerCase() === "admin");

      const nextModsMap = buildModeratorsMap(modRows);
      const nextAdminsMap = buildModeratorsMap(adminRows);

      if (mountedRef.current) {
        setModeratorsMap(nextModsMap);
        setRoomAdminsMap(nextAdminsMap);
      }
    } catch (err) {
      console.error("[MODERATORS_LOAD_ERROR]", err);
    }
  };

  const cleanupStaleMicSeats = async () => {
    await seatCleanupGateRef.current.cleanup(supabase, roomId, user?.id);
  };

  const roomReadScope = `${roomId || ''}:${user?.id || ''}`;
  const roomReadScopeRef = useRef(roomReadScope);
  roomReadScopeRef.current = roomReadScope;
  const seatReadQueueRef = useRef(null);
  const participantReadQueueRef = useRef(null);
  const requestReadQueueRef = useRef(null);
  if (!seatReadQueueRef.current) seatReadQueueRef.current = createRoomReadQueue();
  if (!participantReadQueueRef.current) participantReadQueueRef.current = createRoomReadQueue();
  if (!requestReadQueueRef.current) requestReadQueueRef.current = createRoomReadQueue();
  seatReadQueueRef.current.setScope(roomReadScope);
  participantReadQueueRef.current.setScope(roomReadScope);
  requestReadQueueRef.current.setScope(roomReadScope);
  const micSeatLoadRef = useRef(0);
  const micSeatRoomRef = useRef(roomId);
  micSeatRoomRef.current = roomId;
  const readMicSeats = async () => {
    const scope = roomReadScope;
    const request = ++micSeatLoadRef.current;
    const requestedRoom = roomId;
    try {
      // Maintenance must not delay ordinary seat rendering. Its own gate and
      // the server still validate admission and bound cleanup frequency.
      void cleanupStaleMicSeats();

      let { data, error } = await supabase
        .from("live_room_mic_seats")
        .select("*")
        .eq("room_id", roomId)
        .order("seat_no", { ascending: true });

      if (error) {
        const fallbackRes = await supabase
          .from("live_room_mic_seats")
          .select("*")
          .eq("room_id", roomId)
          .order("id", { ascending: true });
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error) throw error;

      let result = data || [];

      result = result.map((s, index) => ({
        ...s,
        seat_no: s.seat_no || (index + 1),
        locked: !!s.locked
      }));

      const occupiedUserIds = result.filter(s => s.user_id).map(s => s.user_id);
      if (occupiedUserIds.length > 0) {
        const { data: participantsData, error: participantError } = await supabase
          .from("live_room_participants")
          .select("user_id, left_at")
          .eq("room_id", roomId)
          .in("user_id", occupiedUserIds);

        // A failed read is not evidence that everyone left their seat.
        if (participantError) throw participantError;
        const activeUsers = new Set(
          (participantsData || []).filter(p => p.left_at === null).map(p => p.user_id)
        );

        for (let i = 0; i < result.length; i++) {
          const seat = result[i];
          if (seat.user_id && !activeUsers.has(seat.user_id)) {
            seat.user_id = null;
          }
        }
      }

      if (result.length === 0) {
        const fallbackCount = Math.max(2, Math.min(12, Number(roomRef.current?.max_mics || 6)));
        result = Array.from({ length: fallbackCount }, (_, idx) => ({
          seat_no: idx + 1,
          user_id: null,
          locked: false,
        }));
      }

      if (mountedRef.current && request === micSeatLoadRef.current && requestedRoom === micSeatRoomRef.current && scope === roomReadScopeRef.current) {
        setMicSeats((prev) => {
          const prevMap = new Map(
            (prev || []).map(u => [u.user_id || u.id, u])
          );

          const nextSeats = (result || []).map(seat => {
            const id = seat.user_id || seat.id;
            const existing = prevMap.get(id);

            return {
              ...seat,
              is_self_muted: existing?.is_self_muted ?? false,
              is_forced_muted: existing?.is_forced_muted ?? false,
            };
          });

          return areSeatsEqual(prev, nextSeats) ? prev : nextSeats;
        });
      }
      return result;
    } catch (err) {
      console.error('[MIC_SEATS_ERROR]', err);
      // Keep the last successful UI snapshot. Server audio authority still
      // independently revokes a removed seat, mute or expired admission.
      return null;
    }
  };

  const loadMicSeats = () => roomReadScopeRef.current === roomReadScope
    ? seatReadQueueRef.current.run(readMicSeats) : Promise.resolve(null);
  const participantReadVersionRef = useRef(0);
  const readActiveParticipants = async () => {
    if (!roomId) return [];
    const scope = roomReadScope;
    const version = ++participantReadVersionRef.current;
    const isCurrent = () => mountedRef.current && scope === roomReadScopeRef.current && version === participantReadVersionRef.current;
    try {
      const { data: participantsData, error: participantsError } = await supabase
        .from('live_room_participants')
        .select('*')
        .eq('room_id', roomId)
        .is('left_at', null)
        .or('is_banned.eq.false,is_banned.is.null');

      if (participantsError) throw participantsError;

      const rows = participantsData || [];

      if (rows.length === 0) {
        if (isCurrent()) {
          setActiveParticipants([]);
          setParticipantsMap({});
        }
        return [];
      }

      const ids = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
      const profilesData = [];
      for (let i = 0; i < ids.length; i += 50) {
        const batch = ids.slice(i, i + 50);
        const { data: batchProfiles, error: profilesError } = await supabase
          .from('v_user_profile_public')
          .select('id,profile_id,name,gender,age,from,bio,interests,plan,verified,last_seen,avatar_url,occupation,lookingfor,living_in,country,marital_status,from_country_code,living_in_country_code,living_in_code,from_code,marital,is_active_at,vip_number,is_vip,vip_until,last_seen_at,level,xp,public_badge,room_badge')
          .in('id', batch);
        if (profilesError) throw profilesError;
        if (Array.isArray(batchProfiles)) profilesData.push(...batchProfiles);
      }

      const profilesMap = new Map(profilesData.map(p => [p.id, p]));
      const newParticipantsMap = {};

      const combined = rows.map((r) => {
        const p = profilesMap.get(r.user_id) || {};
        const participantObj = {
          id: p.id || r.user_id,
          user_id: r.user_id,
          name: p.name || p.username || p.display_name || p.full_name || t('s2.liveRoom.defaultUser'),
          full_name: p.full_name || p.display_name || p.username || p.name || t('s2.liveRoom.defaultUser'),
          username: p.username || null,
          display_name: p.display_name || p.full_name || p.username || p.name || t('s2.liveRoom.defaultUser'),
          avatar_url: p.avatar_url || p.photo_url || p.profile_image || p.image || p.avatar || null,
          joined_at: r.joined_at || null,
          raw_profile: p,
          raw_participant: r
        };
        newParticipantsMap[r.user_id] = participantObj;
        return participantObj;
      });

      if (isCurrent()) {
        setActiveParticipants((prev) => (areParticipantsEqual(prev, combined) ? prev : combined));
        setParticipantsMap((prev) => {
          const prevKeys = Object.keys(prev || {});
          const nextKeys = Object.keys(newParticipantsMap);
          if (
            prevKeys.length === nextKeys.length &&
            nextKeys.every((k) => prev?.[k]?.name === newParticipantsMap[k]?.name && prev?.[k]?.avatar_url === newParticipantsMap[k]?.avatar_url)
          ) {
            return prev;
          }
          return newParticipantsMap;
        });
      }
      return combined;
    } catch (err) {
      console.error('[ROOM_ACTIVE_PARTICIPANTS_ERROR]', err);
      return [];
    }
  };

  const loadActiveParticipants = () => roomReadScopeRef.current === roomReadScope
    ? participantReadQueueRef.current.run(readActiveParticipants) : Promise.resolve(null);

  const chatInvalidatorRef = useRef(null);
  useEffect(() => {
    if (!roomId || !user?.id || !isJoinedToRoom || admittedContext !== `${roomId}:${user.id}`) return;
    let active = true;
    const invalidator = createChatInvalidator({
      roomId, isCurrent: () => active,
      read: async () => {
        const state = await readCanonicalChat(supabase, roomId, sessionChatSinceIso);
        if (active) await messageReaderRef.current?.refresh();
        return state;
      },
      apply: state => {
        setRoom(prev => prev ? { ...prev, chat_disabled: state.chat_disabled } : prev);
        const floorMs = Math.max(lastChatClearedAtRef.current || 0, sessionChatSinceMsRef.current || 0);
        const filteredGifts = (state.gifts || []).filter(
          (g) => !floorMs || new Date(g.created_at).getTime() >= floorMs
        );
        const canonicalGifts = normalizeGiftHistoryForRoomMessages(filteredGifts);
        setRoomGiftMessages(prev => [...prev.filter(row => row.type !== 'gift' && row.content_type !== 'gift'), ...canonicalGifts]);
      },
    });
    chatInvalidatorRef.current = invalidator;
    return () => {
      active = false;
      invalidator.stop();
      if (chatInvalidatorRef.current === invalidator) chatInvalidatorRef.current = null;
    };
  }, [roomId, user?.id, isJoinedToRoom, admittedContext, sessionChatSinceIso]);

  const fetchMessages = async () => {
    await messageReaderRef.current?.refresh();
  };

  useEffect(() => {
    if (!roomId || !user?.id || !isJoinedToRoom || admittedContext !== `${roomId}:${user.id}` || !sessionChatSinceIso) {
      setMessages((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const reader = createRoomMessageReader({
      client: supabase,
      roomId,
      sinceIso: sessionChatSinceIso,
      onMessages: (rows) => setMessages((prev) => (areRoomMessagesEqual(prev, rows) ? prev : rows)),
    });
    messageReaderRef.current = reader;
    void reader.start();
    return () => {
      if (messageReaderRef.current === reader) messageReaderRef.current = null;
      reader.stop();
    };
  }, [roomId, user?.id, isJoinedToRoom, admittedContext, sessionChatSinceIso]);

  const fetchGiftHistory = async (overrideResetAt = undefined) => {
    if (!roomId) return [];

    const effectiveResetAt =
      overrideResetAt !== undefined
        ? overrideResetAt
        : (roomResetAtRef.current ?? room?.gift_counters_reset_at);
    const cacheKey = `${roomId}:${effectiveResetAt || ''}`;
    const cached = giftHistoryCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < 5000) {
      return cached.data;
    }
    const inFlight = giftHistoryInFlightRef.current.get(cacheKey);
    if (inFlight) {
      return inFlight;
    }

    const req = (async () => {
      try {
        let all = [];
        let from = 0;
        const pageSize = 1000;

        while (true) {
          let query = supabase
            .from("v_live_room_gift_events_full")
            .select("*")
            .eq("room_id", roomId)
            .order("created_at", { ascending: false });

          if (effectiveResetAt) {
            query = query.gte("created_at", effectiveResetAt);
          }

          const { data, error } = await query.range(from, from + pageSize - 1);

          if (error) throw error;
          if (!data || data.length === 0) break;

          all = [...all, ...data];

          if (data.length < pageSize) break;
          from += pageSize;
        }

        giftHistoryCacheRef.current.set(cacheKey, { data: all, fetchedAt: Date.now() });
        return all;
      } catch (err) {
        console.error("[FETCH_GIFT_HISTORY_ERROR]", err);
        return [];
      } finally {
        giftHistoryInFlightRef.current.delete(cacheKey);
      }
    })();

    giftHistoryInFlightRef.current.set(cacheKey, req);
    return req;
  };

  const fetchMutes = async () => {
    try {
      const { data, error } = await supabase.from("live_room_mutes").select("*").eq("room_id", roomId);
      if (error) throw error;
      const m = new Map();
      (data || []).forEach((row) => row?.user_id && m.set(row.user_id, row));
      return m;
    } catch {
      return new Map();
    }
  };

  const fetchMyRole = async () => {
    if (!user?.id || !roomId) return null;

    try {
      const { data, error } = await supabase
        .from("live_room_roles")
        .select("role,is_active")
        .eq("room_id", roomId)
        .eq("user_id", user.id)
        .eq("is_active", true)
        .is("revoked_at", null)
        .maybeSingle();

      if (error) throw error;
      return data?.role || null;
    } catch {
      return null;
    }
  };

  const fetchModerators = async () => {
    try {
      const { data, error } = await supabase
        .from("live_room_roles")
        .select("user_id, role")
        .eq("room_id", roomId)
        .in("role", ["mod", "admin"])
        .eq("is_active", true)
        .is("revoked_at", null);
      if (error) throw error;
      const mods = new Map();
      const admins = new Map();
      (data || []).forEach((row) => {
        const r = String(row.role || "").toLowerCase();
        if (r === "admin") admins.set(String(row.user_id), "admin");
        else mods.set(String(row.user_id), "mod");
      });
      if (mountedRef.current) setRoomAdminsMap(admins);
      return mods;
    } catch {
      return new Map();
    }
  };

  const isInviteRow = (row) => String(row?.note || "").startsWith("invite|");

  const micRequestReadVersionRef = useRef(0);
  const completedMicRequestsRef = useRef({ scope: null, ids: new Set() });
  if (completedMicRequestsRef.current.scope !== roomReadScope) {
    completedMicRequestsRef.current = { scope: roomReadScope, ids: new Set() };
  }
  const readMicRequestsState = async () => {
    if (!roomId || !user?.id) return null;
    const scope = roomReadScope;
    const version = ++micRequestReadVersionRef.current;
    try {
      const { data, error } = await supabase.from("v_live_room_mic_requests")
        .select("*").eq("room_id", roomId).eq("status", "pending");
      if (error) throw error;
      if (!mountedRef.current || scope !== roomReadScopeRef.current || version !== micRequestReadVersionRef.current) return null;
      const rows = (data || []).filter(row => !completedMicRequestsRef.current.ids.has(String(row.id)));
      const requests = rows.filter(row => !isInviteRow(row));
      const invites = rows.filter(row => isInviteRow(row) &&
        [row.target_user_id, row.invited_user_id, row.receiver_user_id, row.to_user_id, row.user_id]
          .some(id => String(id || '') === String(user.id)));
      setMicRequests(requests);
      setMyMicInvites(invites);
      return { requests, invites };
    } catch (error) {
      console.error('[MIC_REQUESTS_ERROR]', error);
      return null; // A failed read does not mean every pending request disappeared.
    }
  };
  const refreshMicRequestsState = () => roomReadScopeRef.current === roomReadScope
    ? requestReadQueueRef.current.run(readMicRequestsState) : Promise.resolve(null);
  const loadMicRequests = async () => (await refreshMicRequestsState())?.requests ?? null;
  const loadMyMicInvites = async () => (await refreshMicRequestsState())?.invites ?? null;
  const completeMicRequest = (requestId) => {
    micRequestReadVersionRef.current += 1;
    completedMicRequestsRef.current.ids.add(String(requestId));
    setMicRequests(rows => rows.filter(row => String(row.id) !== String(requestId)));
    setMyMicInvites(rows => rows.filter(row => String(row.id) !== String(requestId)));
  };

  const handleAcceptMyInvite = async (invite) => {
    if (!invite || !roomId) return;
    try {
      const { data, error } = await supabase.rpc('frontend_accept_mic_invite', {
        p_room_id: roomId,
        p_request_id: invite.id
      });
      if (error) throw error;
      if (data && data.success === false) {
        throw new Error(data.error || 'failed_accept_invite');
      }

      toastSuccess(t("s2.liveRoom.inviteAccepted"), 1200);
      await loadMyMicInvites();
      await loadMicSeats();
      await loadMicRequests();
      await loadActiveParticipants();
    } catch (err) {
      toast(getLocalizedRpcError(err, "s2.liveRoom.failedAcceptInvite"), 1400);
    }
  };

  const handleRejectMyInvite = async (invite) => {
    if (!invite || !roomId) return;
    try {
      const { data, error } = await supabase.rpc('frontend_reject_mic_invite', {
        p_room_id: roomId,
        p_request_id: invite.id
      });
      if (error) throw error;
      if (data && data.success === false) {
        throw new Error(data.error || 'failed_reject_invite');
      }

      toast(t("s2.liveRoom.inviteRejected"), 1200);
      await loadMyMicInvites();
      await loadMicSeats();
      await loadMicRequests();
      await loadActiveParticipants();
    } catch (err) {
      toast(getLocalizedRpcError(err, "s2.liveRoom.failedRejectInvite"), 1400);
    }
  };

  const computePkMvpsForSession = useCallback((session, players, eventsSource) => {
    if (!session?.started_at || !Array.isArray(players) || !players.length) {
      return { A: [], B: [] };
    }
    const startMs = new Date(session.started_at).getTime();
    const endMs = session?.ends_at ? new Date(session.ends_at).getTime() : Date.now();
    const receiverSide = new Map();
    players.forEach((p) => {
      if (p?.user_id && p?.side) receiverSide.set(String(p.user_id), p.side);
    });
    const buckets = { A: new Map(), B: new Map() };
    (eventsSource || []).forEach((ev) => {
      const ts = ev?.created_at ? new Date(ev.created_at).getTime() : 0;
      if (!ts || ts < startMs || (Number.isFinite(endMs) && ts > endMs + 5000)) return;
      const side = ev?.receiver_id ? receiverSide.get(String(ev.receiver_id)) : null;
      if (!side || !ev?.sender_id) return;
      const coins = getPkEventCoins(ev);
      if (coins <= 0) return;
      const sid = String(ev.sender_id);
      const prev = buckets[side].get(sid) || {
        user_id: ev.sender_id,
        name: ev.sender_name || t("s2.liveRoom.defaultUser"),
        avatar_url: ev.sender_avatar || null,
        coins: 0,
      };
      prev.coins += coins;
      if (!prev.avatar_url && ev.sender_avatar) prev.avatar_url = ev.sender_avatar;
      buckets[side].set(sid, prev);
    });
    const sortTop3 = (map) =>
      Array.from(map.values())
        .sort((a, b) => b.coins - a.coins)
        .slice(0, 3);
    return {
      A: sortTop3(buckets.A),
      B: sortTop3(buckets.B),
    };
  }, [t]);

  const livePkMvps = useMemo(() => {
    if (!pkSession?.id) return { A: [], B: [] };
    const effectivePlayers =
      (pkParticipants || []).length > 0
        ? pkParticipants
        : [...(pkDisplaySides?.A || []), ...(pkDisplaySides?.B || [])];
    return computePkMvpsForSession(pkSession, effectivePlayers, roomGiftMessages);
  }, [pkSession, pkParticipants, pkDisplaySides, roomGiftMessages, computePkMvpsForSession]);

  const loadCurrentPkSession = async (isCurrent = pkReadFenceRef.current.begin()) => {
    if (!roomId) return null;

    try {
      let { data, error } = await supabase
        .from("live_room_pk_sessions")
        .select("*")
        .eq("room_id", roomId)
        .in("status", ["pending", "live", "finished", "cancelled"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      if (import.meta.env.VITE_STAFF_POLICY_V1 === 'true') data = await withCanonicalPkScores(supabase, data);

      if (!isCurrent() || !mountedRef.current) return undefined;

      if (data?.status === 'finished' && pkShownResultRef.current !== data.id &&
          (pkSessionRef.current?.id === data.id || Date.now() - new Date(data.ends_at).getTime() < 30000)) {
        const players = await loadPkParticipants(data.id, isCurrent);
        if (!isCurrent() || !mountedRef.current) return undefined;
        pkShownResultRef.current = data.id;
        const finalScoreA = Number(data.score_a || 0);
        const finalScoreB = Number(data.score_b || 0);
        const resolvedWinner =
          data.winner_side ||
          (finalScoreA === finalScoreB ? "draw" : finalScoreA > finalScoreB ? "A" : "B");
        const mvps = computePkMvpsForSession(data, players, roomGiftMessagesRef.current || []);
        if (mountedRef.current) {
          setPkResultData({
            winnerSide: resolvedWinner,
            scoreA: finalScoreA,
            scoreB: finalScoreB,
            session: data,
            sideAPlayers: players.filter(p => p.side === 'A'),
            sideBPlayers: players.filter(p => p.side === 'B'),
            topSupportersA: mvps.A,
            topSupportersB: mvps.B,
            sideAMvps: mvps.A,
            sideBMvps: mvps.B,
          });
          setPkResultOpen(true);
        }
      }
      const active = data && ['pending', 'live'].includes(data.status) ? data : null;
      if (mountedRef.current) {
        setPkSession(active);
        if (!data) {
          setPkDisplaySides({ A: [], B: [] });
          setPkScores({ A: 0, B: 0 });
        } else {
          setPkScores({
            A: Number(data?.score_a || 0),
            B: Number(data?.score_b || 0),
          });
        }
      }

      return active;
    } catch (err) {
      if (!isCurrent() || !mountedRef.current) return undefined;
      console.error("[PK_LOAD_SESSION_ERROR]", err);
      if (mountedRef.current) {
        setPkSession(null);
        setPkDisplaySides({ A: [], B: [] });
      }
      return null;
    }
  };

  const loadPkParticipants = async (pkSessionId, isCurrent = () => true) => {
    if (!pkSessionId) {
      if (mountedRef.current && isCurrent()) setPkParticipants([]);
      return [];
    }

    try {
      let { data, error } = await supabase
        .from("live_room_pk_participants")
        .select("*")
        .eq("pk_session_id", pkSessionId)
        .order("seat_no", { ascending: true });

      if (error) {
        console.warn("[PK_PARTICIPANTS_SEAT_ORDER_FAILED]", error);
        const fallbackRes = await supabase
          .from("live_room_pk_participants")
          .select("*")
          .eq("pk_session_id", pkSessionId);

        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error) throw error;

      const rows = data || [];

      let profilesMap = new Map();
      const ids = rows.map((r) => r.user_id).filter(Boolean);

      try {
        const { data: identities, error: identityError } = await supabase
          .from('v_user_profile_public').select('id,name,avatar_url').in('id', ids);
        if (identityError) throw identityError;
        profilesMap = new Map((identities || []).map(profile => [profile.id, profile]));
      } catch (err) {
        console.warn("[PK_FETCH_PROFILES_MAP_FAILED]", err);
        profilesMap = new Map();
      }

      const merged = rows.map((r) => {
        const p = profilesMap.get(r.user_id);

        const matchingSeat = (effectiveSeats || []).find(
          (s) =>
            String(s.user_id) === String(r.user_id) ||
            String(s.occupant?.user_id) === String(r.user_id)
        );

        const seatOccupant = matchingSeat?.occupant || null;

        return {
          ...r,
          display_name:
            p?.name ||
            p?.full_name ||
            p?.username ||
            seatOccupant?.display_name ||
            seatOccupant?.name ||
            matchingSeat?.display_name ||
            matchingSeat?.name ||
            t("s2.liveRoom.defaultUser"),
          avatar_url:
            p?.avatar_url ||
            seatOccupant?.avatar_url ||
            matchingSeat?.avatar_url ||
            FALLBACK_AVATAR,
        };
      });

      if (mountedRef.current && isCurrent()) {
        setPkParticipants(merged);

        const hasRealMergedData = merged.some(
          (p) =>
            (p?.display_name && p.display_name !== t("s2.liveRoom.defaultUser")) ||
            (p?.avatar_url && p.avatar_url !== FALLBACK_AVATAR)
        );

        if (hasRealMergedData) {
          setPkDisplaySides({
            A: merged.filter((p) => p.side === "A"),
            B: merged.filter((p) => p.side === "B"),
          });
        }
      }

      console.log("[PK_PARTICIPANTS_LOADED]", {
        pkSessionId,
        count: merged.length,
        participants: merged.map((p) => ({
          user_id: p.user_id,
          side: p.side,
          seat_no: p.seat_no,
          display_name: p.display_name,
        })),
      });

      return merged;
    } catch (err) {
      console.error("[PK_LOAD_PARTICIPANTS_ERROR]", err);
      if (mountedRef.current && isCurrent()) {
        setPkParticipants([]);
      }
      return [];
    }
  };

  const loadPkState = async () => {
    setPkLoading(true);
    try {
      const isCurrent = pkReadFenceRef.current.begin();
      const session = await loadCurrentPkSession(isCurrent);
      if (session === undefined || !isCurrent()) return;
      if (session?.id) {
        await loadPkParticipants(session.id, isCurrent);
      } else {
        if (mountedRef.current) setPkParticipants([]);
      }
      console.log("[PK_STATE_LOADED]", {
        session: session,
        participantsCount: session?.id ? undefined : 0
      });

      setTimeout(() => {
        if (!mountedRef.current) return;

        const rebuilt = rebuildPkScoresNow({
          session: pkSessionRef.current,
          participants: pkParticipantsRef.current,
          roomGiftMessagesSource: roomGiftMessagesRef.current || [],
        });

        // setPkScores(rebuilt); // REMOVED to use DB score

        console.log("[PK_SCORE_REBUILD_AFTER_LOADPKSTATE]", {
          sessionId: pkSessionRef.current?.id || null,
          participantsCount: (pkParticipantsRef.current || []).length,
          displaySidesCount:
            (pkDisplaySidesRef.current?.A || []).length +
            (pkDisplaySidesRef.current?.B || []).length,
          roomGiftMessagesCount: (roomGiftMessagesRef.current || []).length,
          rebuiltA: rebuilt?.A || 0,
          rebuiltB: rebuilt?.B || 0,
        });
      }, 0);
    } finally {
      if (mountedRef.current) setPkLoading(false);
    }
  };

  const hydrateRoomSecondaryData = async (activeRoom) => {
    if (!activeRoom || !roomId || !mountedRef.current) return;
    try {
      const spinQuery = supabase
        .from('room_spin_sessions')
        .select('*')
        .eq('room_id', roomId)
        .eq('is_staff_practice', false)
        .in('status', ['waiting', 'spinning'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const [
        ,
        ,
        ,
        spinRes,
        raceRes,
        ludoRes,
        triviaRes,
        ,
        mutes,
        role,
        mods,
        giftHistory,
        ,
      ] = await Promise.all([
        fetchRoomFollowState(),
        loadPkState(),
        fetchPlaylist(),
        spinQuery,
        supabase
          .from('room_race_sessions')
          .select('*')
          .eq('room_id', roomId)
          .eq('is_staff_practice', false)
          .in('status', ['waiting', 'playing'])
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('room_ludo_sessions')
          .select('*')
          .eq('room_id', roomId)
          .eq('is_staff_practice', false)
          .in('status', ['waiting', 'playing'])
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('room_trivia_sessions')
          .select('*')
          .eq('room_id', roomId)
          .eq('is_staff_practice', false)
          .in('status', ['waiting', 'active'])
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        loadMicRequests(),
        fetchMutes(),
        fetchMyRole(),
        fetchModerators(),
        fetchGiftHistory(activeRoom?.gift_counters_reset_at ?? null),
        loadMyMicInvites(),
      ]);

      if (!mountedRef.current) return;

      setActiveSpinSession(spinRes?.data || null);
      setActiveRaceSession(raceRes?.data || null);
      setActiveLudoSession(ludoRes?.data || null);
      setActiveTriviaSession(triviaRes?.data || null);
      setMutesMap((prev) => (areMutesMapsEqual(prev, mutes) ? prev : mutes));
      setMyRoomRole(role);
      setModeratorsMap(mods);

      const rebuiltTotals = rebuildMicGiftTotalsFromEvents(giftHistory);
      const chatFloorMs = Math.max(lastChatClearedAtRef.current || 0, sessionChatSinceMsRef.current || 0);
      const sessionGifts = (giftHistory || []).filter((g) => {
        if (!chatFloorMs) return true;
        const ts = Date.parse(g?.created_at || '');
        return !Number.isFinite(ts) || ts >= chatFloorMs;
      });
      const normalizedGiftHistory = normalizeGiftHistoryForRoomMessages(sessionGifts);
      setRoomGiftMessages(normalizedGiftHistory);

      setMicGiftTotals((prev) => {
        const next = { ...(prev || {}) };
        Object.entries(rebuiltTotals || {}).forEach(([userId, total]) => {
          next[userId] = Math.max(Number(next[userId] || 0), Number(total || 0));
        });
        return next;
      });

      setMicGiftTotalsReady(true);
      micGiftTotalsHydratedRef.current = true;
      processedRoomGiftIdsRef.current.clear();
    } catch (innerErr) {
      console.error('[ROOM_NON_CORE_LOAD_ERROR]', innerErr);
    }
  };

  const hydrateJoinedRoomData = async (roomDataArg = null) => {
    const activeRoom = roomDataArg || roomRef.current;
    if (!activeRoom || !roomId) return;

    await fetchMessages();
    void hydrateRoomSecondaryData(activeRoom);
  };

  const fetchAll = async () => {
    setErr("");
    setAccessDeniedMessage("");
    setLoading(true);

    try {
      const [profileRes, walletRes, roomData] = await Promise.all([
        user?.id
          ? supabase
              .from('v_user_profile_public')
              .select('is_vip, vip_until, vip_number')
              .eq('id', user.id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        user?.id
          ? supabase
              .from('wallets')
              .select('coins')
              .eq('user_id', user.id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        loadRoomCore(),
      ]);

      if (mountedRef.current) {
        if (user?.id) {
          setCurrentUserProfile(profileRes?.data || null);
          if (walletRes?.data) setUserWalletCoins(walletRes.data.coins || 0);
        } else {
          setCurrentUserProfile(null);
        }
      }

      if (!roomData) {
        return;
      }

      const [, joined] = await Promise.all([
        loadRoomRole(roomData.owner_user_id),
        ensureJoinedToRoom(null, roomData),
      ]);
      if (!joined) {
        return;
      }

      void hydrateJoinedRoomData(roomData);
    } catch (e) {
      console.error(e);
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  };

  const bootstrapMicGiftTotals = async () => {
    if (!roomId) return;

    try {
      const giftHistory = await fetchGiftHistory();
      const rebuiltTotals = rebuildMicGiftTotalsFromEvents(giftHistory);

      setMicGiftTotals((prev) => {
        const next = { ...(prev || {}) };
        Object.entries(rebuiltTotals || {}).forEach(([userId, total]) => {
          next[userId] = Math.max(Number(next[userId] || 0), Number(total || 0));
        });
        return next;
      });

      setMicGiftTotalsReady(true);
      micGiftTotalsHydratedRef.current = true;
    } catch (err) {
      console.error('[MIC_GIFT_TOTALS_BOOTSTRAP_ERROR]', err);
      setMicGiftTotalsReady(true);
      micGiftTotalsHydratedRef.current = true;
    }
  };

  const ensureJoinedToRoom = async (candidatePin = null, roomDataArg = null) => {
    if (!roomId || !user?.id) return false;
    const scope = `${roomId}:${user.id}`;
    const gate = admissionAttemptRef.current;
    if (gate.scope !== scope || gate.leaving) return false;
    const pin = candidatePin ? String(candidatePin).trim() : null;
    if (pin && !/^\d{4}$/.test(pin)) {
      setShowJoinPinModal(true);
      setJoinPinError(t("s2.liveRoom.enterValid4DigitPin"));
      return false;
    }
    const activeInviteToken =
      inviteTokenRef.current?.roomId === roomId ? inviteTokenRef.current.token : null;
    if (gate.pending?.pin === pin && gate.pending?.invite === activeInviteToken) {
      return gate.pending.promise;
    }
    const epoch = ++gate.epoch;
    const isCurrent = () => mountedRef.current && admissionAttemptRef.current === gate && gate.epoch === epoch && !gate.leaving;
    const cleanupTicket = seatCleanupGateRef.current.begin(roomId, user.id);
    const operation = (async () => {
    try {
      let rpcRes = null;
      if (!pin && !activeInviteToken) {
        const { data: accessOk, error: accessErr } = await supabase.rpc('room_admission_access', { p_room_id: roomId });
        if (!accessErr && accessOk === true) {
          const resumed = await supabase.rpc('touch_live_room_presence', { p_room_id: roomId });
          if (!resumed.error && resumed.data?.success === true) {
            rpcRes = resumed;
          }
        }
      }
      if (!rpcRes) {
        rpcRes = await supabase.rpc('join_live_room', {
          p_room_id: roomId,
          p_pin: pin || '',
          p_invite_token: activeInviteToken || null,
        });
      }
      const { data, error } = rpcRes;
      if (error) throw error;
      if (data?.success !== true) {
        throw Object.assign(new Error(data?.error || 'failed_join_room'), {
          admissionDenied: true,
          rpcData: data,
        });
      }
      if (!isCurrent()) return false;
      gate.accepted = scope;
      if (!sessionChatSinceMsRef.current) {
        const rawServerTs = data?.admitted_at || data?.joined_at || data?.server_now || null;
        const parsedMs = rawServerTs ? Date.parse(rawServerTs) : NaN;
        const baseMs = Number.isFinite(parsedMs)
          ? parsedMs
          : Date.now() + (serverOffsetMsRef.current || 0);
        const floorMs = Math.max(0, baseMs - 1500);
        sessionChatSinceMsRef.current = floorMs;
        setSessionChatSinceIso(new Date(floorMs).toISOString());
      }
      setAccessDeniedMessage("");
      setIsJoinedToRoom(true);
      seatCleanupGateRef.current.accept(cleanupTicket);
      setShowJoinPinModal(false); setJoinPinInput(""); setJoinPinError("");
      await Promise.all([loadActiveParticipants(), loadMicSeats()]);
      if (!isCurrent()) return false;
      setAdmittedContext(scope);
      setTimeout(() => {
        if (mountedRef.current) {
          void loadStageGiftCatalog(supabase).catch(() => {});
        }
      }, 800);
      if (pin) {
        await hydrateJoinedRoomData(roomDataArg || roomRef.current);
      }
      if (selfEntranceTriggeredRef.current !== scope) {
        selfEntranceTriggeredRef.current = scope;
        void triggerRoomVehicleEntrance(
          user.id,
          currentUserProfile?.name || user?.name || t("s2.liveRoom.defaultUser"),
          currentUserProfile?.avatar_url || user?.avatar_url || FALLBACK_AVATAR
        );
      }
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      const denied = error?.admissionDenied === true || ['42501', '28000', '28P01', 'PGRST301', 'PGRST302'].includes(error?.code)
        || [401, 403].includes(error?.status);
      if (gate.accepted === scope && !denied) {
        seatCleanupGateRef.current.accept(cleanupTicket);
        console.warn('[ROOM_ADMISSION_REFRESH_FAILED]', error?.code || error?.name || 'network');
        return true;
      }
      gate.accepted = null;
      seatCleanupGateRef.current.reject(cleanupTicket);
      setIsJoinedToRoom(false);
      setAdmittedContext(null);
      const parsed = getLocalizedJoinError(error?.rpcData || error);
      if (parsed.needsPin) {
        setShowJoinPinModal(true);
        setJoinPinError(parsed.message);
        setErr("");
        setAccessDeniedMessage("");
      } else {
        setShowJoinPinModal(false);
        setAccessDeniedMessage(parsed.message);
        setErr(parsed.message);
      }
      return false;
    }
    })();
    gate.pending = { pin, invite: activeInviteToken, promise: operation };
    try { return await operation; }
    finally { if (gate.epoch === epoch && gate.pending?.promise === operation) gate.pending = null; }
  };

  const lastPresenceTouchMsRef = useRef(0);
  const touchPresence = async (force = false) => {
    if (!user?.id || !roomId) return;
    const now = Date.now();
    if (!force && now - lastPresenceTouchMsRef.current < 8000) return;
    lastPresenceTouchMsRef.current = now;

    try {
      const { data: touched, error } = await supabase.rpc("touch_live_room_presence", { p_room_id: roomId });
      if (error) {
        await supabase
          .from("live_room_presence")
          .update({ last_seen: new Date().toISOString() })
          .eq("user_id", user.id)
          .eq("room_id", roomId);
      } else if (
        touched?.success === false &&
        touched?.error === "room_admission_required" &&
        mountedRef.current &&
        !admissionAttemptRef.current.leaving
      ) {
        void ensureJoinedToRoom();
      }
    } catch { }
  };

  const leaveRoomPresence = async () => {
    const admission = admissionAttemptRef.current;
    if (admission.scope === `${roomId}:${user?.id}`) {
      admission.epoch += 1;
      admission.pending = null;
      admission.accepted = null;
      admission.leaving = true;
    }
    seatCleanupGateRef.current.leave(roomId, user?.id);
    chatInvalidatorRef.current?.stop();
    messageReaderRef.current?.stop();
    sessionChatSinceMsRef.current = 0;
    setSessionChatSinceIso(null);
    setMessages([]);
    setRoomGiftMessages([]);
    setAdmittedContext(null);
    setIsJoinedToRoom(false);
    if (!user?.id || !roomId) return;

    // If the player is in an active Ludo game, resign so the turn passes
    // to the next player and the game doesn't freeze for other participants.
    try {
      const { data: ludoSession } = await supabase
        .from("room_ludo_sessions")
        .select("id")
        .eq("room_id", roomId)
        .eq("is_staff_practice", false)
        .eq("status", "playing")
        .maybeSingle();
      if (ludoSession?.id) {
        await supabase.rpc("resign_ludo_game", {
          p_session_id: ludoSession.id,
          p_user_id: user.id,
        });
      }
    } catch (_) {}

    try {
      const { data: raceSession } = await supabase
        .from("room_race_sessions")
        .select("id")
        .eq("room_id", roomId)
        .eq("is_staff_practice", false)
        .eq("status", "playing")
        .maybeSingle();
      if (raceSession?.id) {
        await supabase.rpc("resign_race_game", {
          p_session_id: raceSession.id,
          p_user_id: user.id,
        });
      }
    } catch (_) {}

    try {
      const { error: rpcErr } = await supabase.rpc("leave_live_room", {
        p_room_id: roomId
      });

      if (rpcErr) {
        await supabase
          .from("live_room_participants")
          .update({
            left_at: new Date().toISOString(),
            last_seen_at: new Date().toISOString()
          })
          .eq("room_id", roomId)
          .eq("user_id", user.id);

        await supabase
          .from("live_room_presence")
          .delete()
          .eq("user_id", user.id)
          .eq("room_id", roomId);
      }

      setDemoVisitors([]);
      pkScoredGiftIdsRef.current.clear();
      await cleanupStaleMicSeats();
    } catch (e) {
      console.error('[ROOM_LEAVE_ERROR]', e);
    }
  };

  const sendText = async () => {
    if (!isJoinedToRoom) {
      showTransientErr(t('s2.liveRoom.notInRoomError'), 3200);
      return;
    }

    const v = text.trim();
    if (!v || !user?.id || !roomId) return;

    setSending(true);
    clearErr();

    try {
      const { data, error } = await supabase.rpc('send_live_room_message', {
        p_room_id: roomId,
        p_content_type: 'text',
        p_content: v,
        p_attachment_url: null
      });

      if (error) throw error;
      if (data?.success === false) {
        throw new Error(getLocalizedRpcError({ message: data?.error }, 's2.liveRoom.failedSendMessage'));
      }

      setText('');
      void loadRoomEngagementSummary();
    } catch (e) {
      showTransientErr(getLocalizedRpcError(e, 's2.liveRoom.failedSendMessage'), 3200);
    } finally {
      setSending(false);
    }
  };

  const takeSeat = async (seatNo = null) => {
    if (!user?.id) return;

    const myParticipant = participantsMap[user.id] || activeParticipants.find(p => String(p.user_id) === String(user.id));
    if (!myParticipant && !isJoinedToRoom && admittedContext !== `${roomId}:${user.id}`) {
      showTransientErr(t("s2.liveRoom.notActiveInRoom"), 2800);
      return;
    }

    if (seatNo) {
      const seat = micSeats.find((s) => Number(s.seat_no) === Number(seatNo));
      if (seat?.locked) {
        toast(getLocalizedRpcError({ message: "seat_locked" }, "s2.liveRoom.failedTakeSeat"), 1400);
        return;
      }
    }

    try {
      const useModTakeRpc = Boolean(
        isRoomHostOrMod ||
        (isStaff && (user?.isadmin === true || user?.staff_role === "super_admin" || user?.staff_role === "admin" || staffBenefits?.can_manage_rooms))
      );
      const rpcName = useModTakeRpc ? "take_mic_seat_mod_or_owner" : "take_mic_seat";
      const rpcArgs = useModTakeRpc
        ? { p_room_id: roomId, p_seat_no: seatNo }
        : { p_room_id: roomId, p_user_id: user.id, p_seat_no: seatNo };

      const { data, error } = await supabase.rpc(rpcName, rpcArgs);

      if (error) throw error;

      const ok = data?.success ?? data?.success === true;
      if (data && ok === false) {
        throw new Error(data?.error || "failed_take_seat");
      }

      clearErr();
      await loadMicSeats();
    } catch (e) {
      const localized = getLocalizedRpcError(e, "s2.liveRoom.failedTakeSeat");
      if (localized.startsWith("🔒 ")) {
        toast(localized, 1400);
      } else {
        showTransientErr(localized, 3200);
      }
    }
  };

  const takeMicSeat = async (seatNo) => {
    if (!user?.id || !roomId || !seatNo) return;

    const myParticipant = participantsMap[user.id] || activeParticipants.find(p => String(p.user_id) === String(user.id));
    if (!myParticipant) {
      throw new Error(t("s2.liveRoom.notActiveInRoom"));
    }

    const seat = micSeats.find((s) => Number(s.seat_no) === Number(seatNo));
    if (seat?.locked) {
      throw new Error(getLocalizedRpcError({ message: "seat_locked" }, "s2.liveRoom.failedTakeSeat"));
    }

    try {
      const rpcName = canModerate ? "take_mic_seat_mod_or_owner" : "take_mic_seat";
      const rpcArgs = canModerate
        ? { p_room_id: roomId, p_seat_no: seatNo }
        : { p_room_id: roomId, p_user_id: user.id, p_seat_no: seatNo };

      const { data, error } = await supabase.rpc(rpcName, rpcArgs);

      if (error) throw error;
      const ok = data?.success ?? data?.success === true;
      if (data && ok === false) {
        throw new Error(data?.error || "failed_take_seat");
      }

      clearErr();
      await loadMicSeats();
    } catch (err) {
      throw new Error(getLocalizedRpcError(err, "s2.liveRoom.failedTakeSeat"));
    }
  };

  const setRoomMicMode = async (mode) => {
    if (!roomId || !canManageSettings) return;
    const normalizedMode = String(mode || "").toLowerCase() === "open" ? "open" : "requests";
    const { data, error } = await supabase.rpc("set_live_room_mic_mode", {
      p_room_id: roomId,
      p_mode: normalizedMode,
    });
    if (error) throw new Error(getLocalizedRpcError(error, "s2.liveRoom.failedUpdateMicMode"));
    if (!data?.success) throw new Error(getLocalizedRpcError({ message: data?.error }, "s2.liveRoom.failedUpdateMicMode"));
    setMicMode(normalizedMode);
    setRoom((prev) => (prev ? { ...prev, mic_mode: normalizedMode } : prev));
    if (channelRef.current) {
      void channelRef.current.send({
        type: "broadcast",
        event: "room_updated",
        payload: { room_id: roomId, mic_mode: normalizedMode, ts: Date.now() },
      }).catch(() => {});
    }
  };

  const setSeatLocked = async (seatNo, locked) => {
    if (!roomId || !seatNo || !canModerate) return;

    const { data, error } = await supabase.rpc("set_mic_seat_locked", {
      p_room_id: roomId,
      p_seat_no: seatNo,
      p_locked: !!locked,
    });

    if (error) throw new Error(getLocalizedRpcError(error, "s2.liveRoom.failedUpdateSeatLock"));
    if (!data?.success) throw new Error(getLocalizedRpcError({ message: data?.error }, "s2.liveRoom.failedUpdateSeatLock"));
  };

  const moveMicSeat = async (toSeatNo) => {
    if (!user?.id || !roomId || !toSeatNo) return;

    const myParticipant = participantsMap[user.id] || activeParticipants.find(p => String(p.user_id) === String(user.id));
    if (!myParticipant) {
      throw new Error(t("s2.liveRoom.notActiveInRoom"));
    }

    const mySeat = (micSeats || []).find(s => String(s.user_id) === String(user.id));
    if (!mySeat) throw new Error(t("s2.liveRoom.notOnMic"));

    const { data, error } = await supabase.rpc("move_mic_seat", {
      p_room_id: roomId,
      p_to_seat_no: Number(toSeatNo),
    });

    if (error) throw new Error(getLocalizedRpcError(error, "s2.liveRoom.failedMoveSeat"));
    if (!data?.success) throw new Error(getLocalizedRpcError({ message: data?.error }, "s2.liveRoom.failedMoveSeat"));

    await loadMicSeats();
  };

  const requestMic = async () => {
    if (!user?.id) return;

    const myParticipant = participantsMap[user.id] || activeParticipants.find(p => String(p.user_id) === String(user.id));
    if (!myParticipant && !isJoinedToRoom && admittedContext !== `${roomId}:${user.id}`) {
      showTransientErr(t("s2.liveRoom.notActiveInRoom"), 2800);
      return;
    }

    if (micMode === "open" || isRoomHostOrMod) {
      await takeSeat();
      return;
    }

    try {
      const { data, error } = await supabase.rpc("request_live_room_mic", {
        p_room_id: roomId,
        p_note: null
      });

      if (!mountedRef.current || roomReadScopeRef.current !== roomReadScope) return;
      if (data?.error === 'already_on_mic' || data?.already_on_mic) {
        void Promise.all([loadMicSeats(), loadActiveParticipants(), refreshMicRequestsState()]);
        toast(t("s2.liveRoom.alreadyOnMic"), 1600);
        return;
      }
      if (error) {
        if (error.message?.toLowerCase().includes('duplicate') || error.message?.toLowerCase().includes('already exists') || error.code === '23505') {
          throw new Error(t("s2.liveRoom.pendingMicRequestExists"));
        }
        throw error;
      }

      const ok = data?.success ?? data?.success === true;
      if (data && ok === false) {
        if (data?.error?.toLowerCase().includes('duplicate') || data?.error?.toLowerCase().includes('already exists')) {
          throw new Error(t("s2.liveRoom.pendingMicRequestExists"));
        }
        throw new Error(getLocalizedRpcError({ message: data?.error }, "s2.liveRoom.failedRequestMic"));
      }

      void refreshMicRequestsState();
      if (channelRef.current) {
        void channelRef.current.send({
          type: "broadcast",
          event: "mic_requests_updated",
          payload: { room_id: roomId, user_id: user.id, action: "requested", ts: Date.now() },
        }).catch(() => {});
      }
      toastSuccess(t("s2.liveRoom.micRequestSent"), 1400);
    } catch (e) {
      if (!mountedRef.current || roomReadScopeRef.current !== roomReadScope) return;
      showTransientErr(getLocalizedRpcError(e, "s2.liveRoom.failedRequestMic"), 3200);
    }
  };

  const cancelMicRequest = async () => {
    if (!user?.id || !roomId) return;
    try {
      const { data, error } = await supabase.rpc("cancel_live_room_mic_request", {
        p_room_id: roomId,
      });
      if (error) {
        const { error: fallbackErr } = await supabase
          .from("live_room_mic_requests")
          .update({ status: "canceled" })
          .eq("room_id", roomId)
          .eq("user_id", user.id)
          .eq("status", "pending");
        if (fallbackErr) throw fallbackErr;
      } else if (data?.success === false) {
        throw new Error(getLocalizedRpcError({ message: data?.error }, "s2.liveRoom.failedCancelMicRequest"));
      }
      if (!mountedRef.current || roomReadScopeRef.current !== roomReadScope) return;
      await refreshMicRequestsState();
      if (channelRef.current) {
        void channelRef.current.send({
          type: "broadcast",
          event: "mic_requests_updated",
          payload: { room_id: roomId, user_id: user.id, action: "canceled", ts: Date.now() },
        }).catch(() => {});
      }
      toast(t("s2.liveRoom.micRequestCancelled"), 1400);
    } catch (e) {
      if (!mountedRef.current || roomReadScopeRef.current !== roomReadScope) return;
      toast(getLocalizedRpcError(e, "s2.liveRoom.failedCancelMicRequest"), 1600);
    }
  };

  const removeFromMic = async (targetUserId) => {
    if (!targetUserId || !canModerate) return;
    const targetIdStr = String(targetUserId);
    const isTargetOwnerOrPrivileged =
      (room?.owner_user_id && targetIdStr === String(room.owner_user_id)) ||
      roomAdminsMap.has(targetIdStr) ||
      moderatorsMap.has(targetIdStr);

    if ((!isOwner && room?.owner_user_id && targetIdStr === String(room.owner_user_id)) || (!canManageSettings && isTargetOwnerOrPrivileged)) {
      toast(t("s2.liveRoom.notAllowed"), 1200);
      return;
    }

    try {
      const { data, error } = await supabase.rpc("remove_user_from_mic", {
        p_room_id: roomId,
        p_user_id: targetUserId,
      });
      if (error) throw error;
      if (!data?.success) throw new Error(getLocalizedRpcError({ message: data?.error }, "s2.liveRoom.failedGeneric"));

      await loadMicSeats();
    } catch (e) {
      showTransientErr(getLocalizedRpcError(e, "s2.liveRoom.failedRemoveFromMic"), 3200);
    }
  };

  const leaveSeatPendingRef = useRef(null);
  const [leaveSeatPending, setLeaveSeatPending] = useState(false);
  useEffect(() => {
    leaveSeatPendingRef.current = null;
    setLeaveSeatPending(false);
  }, [roomReadScope]);
  const leaveMySeat = async (seatNo) => {
    if (!user?.id || !roomId || leaveSeatPendingRef.current?.scope === roomReadScope) return;
    const leavingUser = user.id;
    const leavingRoom = roomId;
    const operation = { scope: roomReadScope };
    leaveSeatPendingRef.current = operation;
    setLeaveSeatPending(true);

    try {
      const { data, error } = await supabase.rpc("leave_mic_seat", { p_room_id: leavingRoom });
      if (error) throw error;
      if (data?.success !== true) throw new Error(getLocalizedRpcError({ message: data?.error }, "s2.liveRoom.failedLeaveSeat"));
      if (!mountedRef.current || micSeatRoomRef.current !== leavingRoom || admissionAttemptRef.current.scope !== `${leavingRoom}:${leavingUser}`) return;
      // The server has committed. Invalidate reads begun before that commit so
      // an older response cannot put the departed user back onto their seat.
      micSeatLoadRef.current += 1;
      setMicSeats(previous => previous.map(seat => String(seat.user_id) === String(leavingUser)
        ? { ...seat, user_id: null, is_self_muted: false, is_forced_muted: false } : seat));
      setIsMicMuted(true);
      void livekitRoomRef.current?.setVoiceMicrophoneEnabled(false).catch(() => {});
      void cleanupLiveKitVoiceFilter(livekitRoomRef.current).catch(() => {});
      cleanupFilters();
      setActiveFilter('none');
      if (rawMicStreamRef.current) {
        rawMicStreamRef.current.getTracks().forEach(t => t.stop());
        rawMicStreamRef.current = null;
      }

      void loadMicSeats();
    } catch (e) {
      if (!mountedRef.current || roomReadScopeRef.current !== operation.scope || leaveSeatPendingRef.current !== operation) return;
      showTransientErr(getLocalizedRpcError(e, "s2.liveRoom.failedLeaveSeat"), 3200);
    } finally {
      if (leaveSeatPendingRef.current === operation) {
        leaveSeatPendingRef.current = null;
        if (mountedRef.current && roomReadScopeRef.current === operation.scope) setLeaveSeatPending(false);
      }
    }
  };

  const muteUser = async (targetUserId) => {
    if (!targetUserId || !user?.id || !canModerate) return;
    const targetIdStr = String(targetUserId);
    const isTargetOwner = Boolean(room?.owner_user_id && targetIdStr === String(room.owner_user_id));
    const isTargetModOrAdmin = roomAdminsMap.has(targetIdStr) || moderatorsMap.has(targetIdStr);
    if ((!isOwner && isTargetOwner) || (!canManageSettings && isTargetModOrAdmin)) {
      toast(t("s2.liveRoom.notAllowed"), 1200);
      return;
    }

    try {
      const { data, error } = await supabase.rpc("mute_room_user", {
        p_room_id: roomId,
        p_user_id: targetUserId,
        p_minutes: null,
        p_reason: null,
      });
      if (error) throw error;
      if (data?.success === false) {
        throw new Error(data?.error || "not_allowed");
      }
      const nextMutes = await fetchMutes();
      if (mountedRef.current) setMutesMap(nextMutes);
      toastSuccess(t("s2.liveRoom.userMutedToast"), 1200);
    } catch (e) {
      showTransientErr(getLocalizedRpcError(e, "s2.liveRoom.failedMuteUser"), 3200);
    }
  };

  const unmuteUser = async (targetUserId) => {
    if (!targetUserId || !user?.id || !canModerate) return;
    const targetIdStr = String(targetUserId);
    const isTargetOwner = Boolean(room?.owner_user_id && targetIdStr === String(room.owner_user_id));
    const isTargetModOrAdmin = roomAdminsMap.has(targetIdStr) || moderatorsMap.has(targetIdStr);
    if ((!isOwner && isTargetOwner) || (!canManageSettings && isTargetModOrAdmin)) {
      toast(t("s2.liveRoom.notAllowed"), 1200);
      return;
    }

    try {
      const { data, error } = await supabase.rpc("unmute_room_user", {
        p_room_id: roomId,
        p_user_id: targetUserId,
      });
      if (error) throw error;
      if (data?.success === false) {
        throw new Error(data?.error || "not_allowed");
      }
      const nextMutes = await fetchMutes();
      if (mountedRef.current) setMutesMap(nextMutes);
      toastSuccess(t("s2.liveRoom.userUnmutedToast"), 1200);
    } catch (e) {
      showTransientErr(getLocalizedRpcError(e, "s2.liveRoom.failedUnmuteUser"), 3200);
    }
  };

  const assignModerator = async (targetUserId, role = "mod") => {
    if (!canManageSettings || !targetUserId) return;
    const targetIdStr = String(targetUserId);
    if (room?.owner_user_id && targetIdStr === String(room.owner_user_id)) return;
    const normalizedRole = role === "admin" && (isOwner || isStaff) ? "admin" : "mod";
    try {
      const { data, error } = await supabase.rpc("set_live_room_role", {
        p_room_id: roomId,
        p_target_user_id: targetUserId,
        p_role: normalizedRole,
      });
      if (error) throw error;
      if (data?.success === false) {
        throw new Error(data?.error || "not_allowed");
      }

      await loadRoomRole();
      await loadModerators();
      await loadActiveParticipants();

      if (channelRef.current) {
        void channelRef.current.send({
          type: "broadcast",
          event: "role_updated",
          payload: { room_id: roomId, user_id: targetUserId, role: normalizedRole, ts: Date.now() },
        }).catch(() => {});
      }

      toastSuccess(
        normalizedRole === "admin"
          ? t("s2.liveRoom.roomAdminAssigned")
          : t("s2.liveRoom.moderatorAssigned"),
        1200
      );
    } catch (e) {
      showTransientErr(getLocalizedRpcError(e, "s2.liveRoom.failedAssignModerator"), 3200);
    }
  };

  const removeModerator = async (targetUserId) => {
    if (!canManageSettings || !targetUserId) return;
    const targetIdStr = String(targetUserId);
    if (room?.owner_user_id && targetIdStr === String(room.owner_user_id)) return;
    if (roomAdminsMap.has(targetIdStr) && !isOwner && !isStaff) {
      toast(t("s2.liveRoom.notAllowed"), 1200);
      return;
    }
    try {
      const { data, error } = await supabase.rpc("revoke_live_room_role", {
        p_room_id: roomId,
        p_target_user_id: targetUserId,
      });
      if (error) throw error;
      if (data?.success === false) {
        throw new Error(data?.error || "not_allowed");
      }
      await loadRoomRole();
      await loadModerators();
      await loadActiveParticipants();
      if (channelRef.current) {
        void channelRef.current.send({
          type: "broadcast",
          event: "role_updated",
          payload: { room_id: roomId, user_id: targetUserId, role: null, ts: Date.now() },
        }).catch(() => {});
      }
      toastSuccess(t("s2.liveRoom.moderatorRemoved"), 1200);
    } catch (e) {
      showTransientErr(getLocalizedRpcError(e, "s2.liveRoom.failedRemoveModerator"), 3200);
    }
  };

  const inviteUserToMic = async (selectedInviteUserId) => {
    if (!user?.id || !roomId || !canModerate) return;

    const initialTargetUserId = inviteTargetUserId || selectedInviteUserId;

    if (!initialTargetUserId) { toast(t("s2.liveRoom.selectUserFirst"), 1200); return; }
    if (!seatMenuSeatNo) { toast(t("s2.liveRoom.selectSeatFirst"), 1200); return; }

    if (String(initialTargetUserId).startsWith("demo:")) {
      toast(t("s2.liveRoom.userNoLongerActive"), 1200);
      return;
    }

    const targetUser = participantsMap[initialTargetUserId] || activeParticipants.find(p => String(p.user_id) === String(initialTargetUserId));
    if (!targetUser || targetUser?.is_demo_visitor) {
      toast(t("s2.liveRoom.userNoLongerActive"), 1200);
      setInviteOpen(false);
      setInviteTargetUserId(null);
      closeSeatMenu();
      return;
    }

    const finalTargetUserId = targetUser?.user_id || targetUser?.id || initialTargetUserId;
    const selectedSeatNo = seatMenuSeatNo;

    const targetAlreadyOnMic = (micSeats || []).some(
      (s) => s.user_id && String(s.user_id) === String(finalTargetUserId)
    );
    if (targetAlreadyOnMic) {
      toast(t("s2.liveRoom.userAlreadyOnMic"), 1200);
      setInviteOpen(false);
      setInviteTargetUserId(null);
      closeSeatMenu();
      return;
    }

    if (isMicOpenMode) {
      const seat = micSeats.find(s => s.seat_no === selectedSeatNo);
      if (seat && !seat.user_id) {
        try {
          const { data, error } = await supabase.rpc("take_mic_seat_mod_or_owner", {
            p_room_id: roomId,
            p_seat_no: selectedSeatNo,
            p_target_user_id: finalTargetUserId
          });
          if (error) throw error;
          if (data && data?.success === false) {
            throw new Error(data?.error || "failed_take_seat");
          }

          await loadMicSeats();

          toastSuccess(t("s2.liveRoom.invitedUserToMic"), 1200);
          setInviteOpen(false);
          setInviteTargetUserId(null);
          closeSeatMenu();
          return;
        } catch (err) {
          toast(getLocalizedRpcError(err, "s2.liveRoom.failedSendInvite"), 1400);
          return;
        }
      }
    }

    const existing = micRequests.find(r =>
      String(r.user_id) === String(finalTargetUserId) &&
      String(r.status).toLowerCase() === "pending" &&
      String(r.note || "").startsWith("invite|")
    );

    if (existing) { toast(t("s2.liveRoom.inviteAlreadySent"), 1200); return; }

    try {
      const { data, error } = await supabase.rpc('send_mic_invite', {
        p_room_id: roomId,
        p_target_user_id: finalTargetUserId,
        p_seat_no: selectedSeatNo
      });

      if (error) {
        throw error;
      }

      if (!data?.success) {
        throw new Error(getLocalizedRpcError({ message: data?.error }, 's2.liveRoom.failedSendInvite'));
      }

      await loadMicRequests();

      toastSuccess(t("s2.liveRoom.micInviteSent"), 1200);
      setInviteOpen(false);
      setInviteTargetUserId(null);
      closeSeatMenu();
    } catch (err) {
      toast(getLocalizedRpcError(err, "s2.liveRoom.failedSendInvite"), 1400);
    }
  };

  const acceptRequest = async (requestId) => {
    // The RPC verifies current admission. Profile presentation can lag behind
    // a real request and is not a reliable permission or presence check.
    try {
      const { data, error } = await supabase.rpc("approve_mic_request", {
        p_room_id: roomId,
        p_request_id: requestId,
        p_seat_no: null,
      });
      if (error) throw error;
      if (!data?.success) throw new Error(getLocalizedRpcError({ message: data?.error }, "s2.liveRoom.failedApprove"));
      if (!mountedRef.current || roomReadScopeRef.current !== roomReadScope) return;
      completeMicRequest(requestId);
      void Promise.all([loadMicSeats(), loadActiveParticipants(), refreshMicRequestsState()]);
      toastSuccess(data.already_on_mic ? t("s2.liveRoom.alreadyOnMicCleared") : t("s2.liveRoom.micRequestApproved"), 1600);
    } catch (e) {
      if (!mountedRef.current || roomReadScopeRef.current !== roomReadScope) return;
      showTransientErr(getLocalizedRpcError(e, "s2.liveRoom.failedApproveMicRequest"), 3200);
    }
  };

  const rejectRequest = async (requestId) => {
    try {
      const { data, error } = await supabase.rpc('frontend_reject_live_room_mic_request', {
        p_request_id: requestId,
        p_reason: t('s2.liveRoom.rejectedByHostReason')
      });

      if (error) {
        throw error;
      }

      if (!data?.success) {
        throw new Error(getLocalizedRpcError({ message: data?.error }, 's2.liveRoom.failedRejectMicRequest'));
      }

      if (!mountedRef.current || roomReadScopeRef.current !== roomReadScope) return;
      completeMicRequest(requestId);
      void Promise.all([loadMicSeats(), loadActiveParticipants(), refreshMicRequestsState()]);
      toast(t("s2.liveRoom.micRequestRejected"), 1400);
    } catch (e) {
      if (!mountedRef.current || roomReadScopeRef.current !== roomReadScope) return;
      showTransientErr(getLocalizedRpcError(e, "s2.liveRoom.failedRejectMicRequest"), 3200);
    }
  };

  const openSettings = async () => {
    if (!canModerate) return;
    setShowSettings(true);
    setSettingsTab("general");
  };

  const closeSettings = () => {
    setShowSettings(false);
    setSettingsBusy(false);
    setRoomAvatarUploading(false);
    setRoomAvatarVipUploading(false);
  };

  const persistUploadedRoomMedia = async (targetRoomId, field, value) => {
    const { data, error } = await supabase.rpc('update_live_room_settings_secure', {
      p_room_id: targetRoomId,
      p_patch: { [field]: value },
    });
    if (error) throw error;
    if (data?.success === false) {
      throw new Error(getLocalizedRpcError({ message: data?.error }, 's2.liveRoom.uploadFailedGeneric'));
    }
    const mergedValue = data?.room?.[field] ?? value;
    setRoom((prev) => (prev ? { ...prev, [field]: mergedValue } : prev));
    if (channelRef.current) {
      void channelRef.current.send({
        type: 'broadcast',
        event: 'room_updated',
        payload: { room_id: targetRoomId, [field]: mergedValue, ts: Date.now() },
      }).catch(() => {});
    }
    return mergedValue;
  };

  const handleRoomAvatarUpload = async (e) => {
    if (!canManageSettings) {
      toast(t("s2.liveRoom.onlyManagersAvatar"));
      return;
    }

    const file = e.target.files?.[0];
    if (!file) return;

    const maxSize = 5 * 1024 * 1024; // 5MB
    if (file.size > maxSize) {
      toast(t("s2.liveRoom.fileTooLarge5MB"));
      if (roomAvatarInputRef.current) roomAvatarInputRef.current.value = '';
      return;
    }

    setRoomAvatarUploading(true);

    try {
      const ext = getExt(file);
      const path = `${roomId}/avatar.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('room_avatars')
        .upload(path, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type,
        });

      if (uploadError) {
        if (uploadError.message?.includes('not found') || uploadError.message?.includes('does not exist')) {
          throw new Error(t('s2.liveRoom.storageBucketMissing', { bucket: 'room_avatars' }));
        }
        throw new Error(t('s2.liveRoom.uploadFailedGeneric'));
      }

      const { data: publicUrlData } = supabase.storage
        .from('room_avatars')
        .getPublicUrl(path);

      const baseAvatarUrl = publicUrlData?.publicUrl;
      if (!baseAvatarUrl) throw new Error(t('s2.liveRoom.uploadFailedGeneric'));
      const avatarUrl = `${baseAvatarUrl}${baseAvatarUrl.includes('?') ? '&' : '?'}v=${Date.now()}`;

      await persistUploadedRoomMedia(roomId, 'avatar_url', avatarUrl);
      toastSuccess(t("s2.liveRoom.roomAvatarUpdated"));
    } catch (error) {
      console.error('[ROOM_AVATAR_UPLOAD] Error:', error);
      toast(t("s2.liveRoom.failedUploadAvatar", { error: error.message || t('s2.liveRoom.uploadFailedGeneric') }));
    } finally {
      setRoomAvatarUploading(false);
      if (roomAvatarInputRef.current) {
        roomAvatarInputRef.current.value = '';
      }
    }
  };

  const handleRoomAvatarVipUpload = async (e) => {
    if (!canManageSettings) {
      toast(t("s2.liveRoom.onlyManagersAvatar"));
      return;
    }

    if (!isVipActive(currentUserProfile) && !isStaff) {
      toast(t("s2.liveRoom.vipOnlyFeature"), 1400);
      if (roomAvatarVipInputRef.current) {
        roomAvatarVipInputRef.current.value = '';
      }
      return;
    }

    const file = e.target.files?.[0];
    if (!file) return;

    const hardMaxSize = 50 * 1024 * 1024;
    if (file.size > hardMaxSize) {
      toast(t("s2.liveRoom.fileTooLarge50MB"));
      if (roomAvatarVipInputRef.current) {
        roomAvatarVipInputRef.current.value = '';
      }
      return;
    }

    setRoomAvatarVipUploading(true);

    try {
      const ext = getExt(file);
      const path = `${roomId}/avatar.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('room_avatars')
        .upload(path, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type,
        });

      if (uploadError) {
        if (uploadError.message?.includes('not found') || uploadError.message?.includes('does not exist')) {
          throw new Error(t('s2.liveRoom.storageBucketMissing', { bucket: 'room_avatars' }));
        }
        throw new Error(t('s2.liveRoom.uploadFailedGeneric'));
      }

      const { data: publicUrlData } = supabase.storage
        .from('room_avatars')
        .getPublicUrl(path);

      const baseAvatarUrl = publicUrlData?.publicUrl;
      if (!baseAvatarUrl) throw new Error(t('s2.liveRoom.uploadFailedGeneric'));
      const avatarUrl = `${baseAvatarUrl}${baseAvatarUrl.includes('?') ? '&' : '?'}v=${Date.now()}`;

      await persistUploadedRoomMedia(roomId, 'avatar_url', avatarUrl);
      toastSuccess(t("s2.liveRoom.roomAvatarUpdated"));
    } catch (error) {
      toast(t("s2.liveRoom.failedUploadAvatar", { error: error.message || t('s2.liveRoom.uploadFailedGeneric') }));
    } finally {
      setRoomAvatarVipUploading(false);
      if (roomAvatarVipInputRef.current) {
        roomAvatarVipInputRef.current.value = '';
      }
    }
  };

  const handleRoomBackgroundUpload = async (e) => {
    if (!canManageSettings) {
      toast(t("s2.liveRoom.onlyManagersBackground"));
      return;
    }

    const file = e.target.files?.[0];
    if (!file) return;

    const fileType = String(file.type || '').toLowerCase();
    const isStaticImage = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/avif", "image/gif"].includes(fileType);

    if (!isStaticImage) {
      toast(t("s2.liveRoom.unsupportedBackgroundFormat"));
      if (roomBackgroundInputRef.current) {
        roomBackgroundInputRef.current.value = '';
      }
      return;
    }

    const recommendedMaxSize = 10 * 1024 * 1024; // 10MB recommended
    const hardMaxSize = 50 * 1024 * 1024; // 50MB hard limit

    if (file.size > hardMaxSize) {
      toast(t("s2.liveRoom.fileTooLarge50MB"));
      if (roomBackgroundInputRef.current) {
        roomBackgroundInputRef.current.value = '';
      }
      return;
    }

    if (file.size > recommendedMaxSize) {
      toast(t("s2.liveRoom.recommendedMax10MB"));
    }

    setRoomBackgroundUploading(true);

    try {
      const targetRoomId = room?.id;
      const currentUserId = user?.id;
      if (!targetRoomId) {
        throw new Error(t('s2.liveRoom.roomNotFound'));
      }
      if (!currentUserId) {
        throw new Error(t('s2.liveRoom.userNotFound'));
      }

      const ext = getExt(file);
      const filePath = `${targetRoomId}/${currentUserId}/background.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('room_backgrounds')
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type,
        });

      if (uploadError) {
        console.error('[ROOM_BACKGROUND_UPLOAD] Upload error:', uploadError);
        if (uploadError.message?.includes('not found') || uploadError.message?.includes('does not exist')) {
          throw new Error(t('s2.liveRoom.storageBucketMissing', { bucket: 'room_backgrounds' }));
        }
        throw new Error(t('s2.liveRoom.uploadFailedGeneric'));
      }

      const { data: publicUrlData } = supabase.storage
        .from('room_backgrounds')
        .getPublicUrl(filePath);

      const baseBgUrl = publicUrlData?.publicUrl;
      if (!baseBgUrl) {
        throw new Error(t('s2.liveRoom.uploadFailedGeneric'));
      }
      const newUrl = `${baseBgUrl}${baseBgUrl.includes('?') ? '&' : '?'}v=${Date.now()}`;

      const savedUrl = await persistUploadedRoomMedia(targetRoomId, 'background_url', newUrl);
      setRoomBackgroundMediaFailed(false);
      await handleBackgroundChanged(savedUrl);
      toastSuccess(t("s2.liveRoom.roomBackgroundUpdated"));
    } catch (error) {
      console.error('[ROOM_BACKGROUND_UPLOAD] Error:', error);
      toast(t("s2.liveRoom.failedUploadBackground", { error: error.message || t('s2.liveRoom.uploadFailedGeneric') }));
    } finally {
      setRoomBackgroundUploading(false);
      if (roomBackgroundInputRef.current) {
        roomBackgroundInputRef.current.value = '';
      }
    }
  };

  const handleBackgroundChanged = useCallback(async (newUrl) => {
    if (!channelRef.current) return;
    await Promise.all([
      channelRef.current.send({
        type: "broadcast",
        event: "background_changed",
        payload: {
          room_id: roomId,
          background_url: newUrl,
          ts: Date.now(),
        },
      }),
      channelRef.current.send({
        type: "broadcast",
        event: "room_updated",
        payload: {
          room_id: roomId,
          background_url: newUrl,
          ts: Date.now(),
        },
      }),
    ]).catch(() => {});
  }, [roomId]);

  const handleRoomBackgroundVipUpload = async (e) => {
    if (!canManageSettings) {
      toast(t("s2.liveRoom.onlyManagersBackground"));
      return;
    }

    if (!isVipActive(currentUserProfile) && !isStaff) {
      toast(t("s2.liveRoom.vipOnlyFeature"), 1400);
      if (roomBackgroundVipInputRef.current) {
        roomBackgroundVipInputRef.current.value = '';
      }
      return;
    }

    const file = e.target.files?.[0];
    if (!file) return;

    const recommendedMaxSize = 10 * 1024 * 1024; // 10MB recommended
    const hardMaxSize = 50 * 1024 * 1024; // 50MB hard limit

    if (file.size > hardMaxSize) {
      toast(t("s2.liveRoom.fileTooLarge50MB"));
      if (roomBackgroundVipInputRef.current) {
        roomBackgroundVipInputRef.current.value = '';
      }
      return;
    }

    if (file.size > recommendedMaxSize) {
      toast(t("s2.liveRoom.recommendedMax10MB"));
    }

    setRoomBackgroundUploading(true);

    try {
      const targetRoomId = room?.id;
      const currentUserId = user?.id;
      if (!targetRoomId) {
        throw new Error(t('s2.liveRoom.roomNotFound'));
      }
      if (!currentUserId) {
        throw new Error(t('s2.liveRoom.userNotFound'));
      }

      const ext = getExt(file);
      const filePath = `${targetRoomId}/${currentUserId}/background.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('room_backgrounds')
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type,
        });

      if (uploadError) {
        console.error('[ROOM_BACKGROUND_VIP_UPLOAD] Upload error:', uploadError);
        if (uploadError.message?.includes('not found') || uploadError.message?.includes('does not exist')) {
          throw new Error(t('s2.liveRoom.storageBucketMissing', { bucket: 'room_backgrounds' }));
        }
        throw new Error(t('s2.liveRoom.uploadFailedGeneric'));
      }

      const { data: publicUrlData } = supabase.storage
        .from('room_backgrounds')
        .getPublicUrl(filePath);

      const baseBgUrl = publicUrlData?.publicUrl;
      if (!baseBgUrl) {
        throw new Error(t('s2.liveRoom.uploadFailedGeneric'));
      }
      const newUrl = `${baseBgUrl}${baseBgUrl.includes('?') ? '&' : '?'}v=${Date.now()}`;

      const savedUrl = await persistUploadedRoomMedia(targetRoomId, 'background_url', newUrl);
      setRoomBackgroundMediaFailed(false);
      await handleBackgroundChanged(savedUrl);
      toastSuccess(t("s2.liveRoom.roomBackgroundUpdated"));
    } catch (error) {
      console.error('[ROOM_BACKGROUND_VIP_UPLOAD] Error:', error);
      toast(t("s2.liveRoom.failedUploadBackground", { error: error.message || t('s2.liveRoom.uploadFailedGeneric') }));
    } finally {
      setRoomBackgroundUploading(false);
      if (roomBackgroundVipInputRef.current) {
        roomBackgroundVipInputRef.current.value = '';
      }
    }
  };

  const openBansTab = async () => {
    setSettingsTab("bans");
    const list = await fetchBans();
    if (mountedRef.current) setBannedList(list);
  };

  const openSeatMenu = (seatNo) => {
    setInviteOnlyMode(false);
    setInviteTargetUserId(null);
    setSeatMenuSeatNo(seatNo);
    setSeatMenuOpen(true);
  };

  const closeSeatMenu = () => {
    setSeatMenuOpen(false);
    setSeatMenuSeatNo(null);
    setInviteOpen(false);
    setInviteTargetUserId(null);
    setInviteOnlyMode(false);
  };

  const performFullRoomExit = useCallback(async ({ navigateToRooms = true } = {}) => {
    if (exitPromiseRef.current) return exitPromiseRef.current;
    exitCompletedRef.current = true;
    const operation = (async () => {
      setLeaveRoomOpen(false);
      setShowSpinGame(false);
      setShowRaceGame(false);
      setShowLudoGame(false);
      setShowTriviaGame(false);
      setShowCrackGame(false);
      setShowSlotGame(false);
      setSpinMinimized(false);
      setRaceMinimized(false);
      setLudoMinimized(false);
      setTriviaMinimized(false);
      setCrackMinimized(false);
      setSlotMinimized(false);
      setActiveSpinSession(null);
      setActiveRaceSession(null);
      setActiveLudoSession(null);
      setActiveTriviaSession(null);
      setDismissedSpinSessionId(null);
      setDismissedRaceSessionId(null);
      setDismissedLudoSessionId(null);
      setDismissedTriviaSessionId(null);
      setTriviaAutoOpenSetup(false);
      selfEntranceTriggeredRef.current = "";
      recentJoinAnnouncedRef.current.clear();
      isMinimizedRef.current = false;
      miniRoomActiveRef.current = false;
      if (pkScoreSyncTimerRef.current) {
        clearTimeout(pkScoreSyncTimerRef.current);
        pkScoreSyncTimerRef.current = null;
      }
      if (largeGiftBannerTimerRef.current) {
        clearTimeout(largeGiftBannerTimerRef.current);
        largeGiftBannerTimerRef.current = null;
      }
      const cleanupWork = Promise.allSettled([
        stopVoice(),
        Promise.resolve().then(() => roomMusicPlayer.cleanup()),
        leaveRoomPresence(),
        Promise.resolve().then(() => retireChannelsRef.current?.()),
      ]);
      await Promise.race([
        cleanupWork,
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
      try {
        await closeAndExitRoom?.({ skipExitHandler: true });
      } catch {}
      if (navigateToRooms) {
        navigate("/rooms", { replace: true });
      }
    })();
    exitPromiseRef.current = operation;
    try {
      await operation;
    } finally {
      if (exitPromiseRef.current === operation) {
        exitPromiseRef.current = null;
      }
    }
  }, [closeAndExitRoom, navigate]);

  const handleMinimizeRoom = useCallback(() => {
    if (!roomId || !room) return;
    setLeaveRoomOpen(false);
    isMinimizedRef.current = true;
    miniRoomActiveRef.current = true;
    minimizeRoom(roomId, {
      id: roomId,
      name: room?.title || t("s2.liveRoom.defaultRoomTitle"),
      title: room?.title || t("s2.liveRoom.defaultRoomTitle"),
      avatar_url: room?.avatar_url || null,
      cover_image: room?.avatar_url || room?.background_url || null,
      host_name: hostUser?.name || hostUser?.display_name || "",
      host_avatar: hostUser?.avatar_url || null,
      participant_count: visibleParticipants.length,
    });
    navigate("/");
  }, [roomId, room, hostUser, visibleParticipants.length, minimizeRoom, navigate, t]);

  const handleExitRoom = async () => {
    await performFullRoomExit({ navigateToRooms: true });
  };

  const executeResetMicGiftCounters = async () => {
    if (!roomId || !canModerate) return;

    try {
      const { data, error } = await supabase.rpc("reset_live_room_gift_counters", {
        p_room_id: roomId
      });

      if (error) throw error;
      if (!data?.success) {
        throw new Error(getLocalizedRpcError({ message: data?.error }, "s2.liveRoom.failedResetCounters"));
      }

      const resetAt = data?.reset_at || new Date().toISOString();
      roomResetAtRef.current = resetAt;

      setMicGiftTotals({});
      setMicGiftTotalsReady(true);
      setRoomGiftMessages((prev) =>
        (prev || []).filter((row) => row.type !== "gift" && row.content_type !== "gift")
      );
      setRoom((prev) => ({
        ...(prev || {}),
        gift_counters_reset_at: resetAt
      }));

      try {
        sessionStorage.removeItem(getMicGiftTotalsStorageKey(roomId));
      } catch { }

      if (channelRef.current) {
        await channelRef.current.send({
          type: "broadcast",
          event: "gift_counters_reset",
          payload: {
            room_id: roomId,
            reset_at: resetAt,
            ts: Date.now()
          }
        });
      }

      scheduleLeaderboardRefresh(200);
      toastSuccess(t("s2.liveRoom.supportCountersReset"), 1400);
    } catch (err) {
      console.error("[RESET_GIFT_COUNTERS_ERROR]", err);
      toast(getLocalizedRpcError(err, "s2.liveRoom.failedResetCounters"), 1600);
    }
  };

  const handleResetMicGiftCounters = async () => {
    if (!roomId || !canModerate) return;
    setInAppDialog({ type: "reset_gift_counters" });
  };

  const handleClearChat = async () => {
    if (!roomId || !canModerate) return;
    try {
      const { error } = await supabase.rpc("clear_live_room_messages", {
        p_room_id: roomId,
      });

      if (error) throw error;

      const clearedAtIso = new Date().toISOString();
      lastChatClearedAtRef.current = Date.now();
      setMessages([]);
      setRoomGiftMessages([]);
      clearCoinDropHistoryRef.current?.();

      if (channelRef.current) {
        await channelRef.current.send({
          type: "broadcast",
          event: "chat_cleared",
          payload: { room_id: roomId, cleared_at: clearedAtIso, ts: Date.now() },
        });
      }

      toastSuccess(t("s2.liveRoom.chatCleared"), 1400);
    } catch (err) {
      toast(getLocalizedRpcError(err, "s2.liveRoom.failedClearChat"), 1600);
    }
  };

  const handleUpdateRoomSettings = async (patch) => {
    if (!canManageSettings || !roomId || !patch || typeof patch !== "object") return false;
    const { data, error } = await supabase.rpc("update_live_room_settings_secure", {
      p_room_id: roomId,
      p_patch: patch,
    });
    if (error) throw new Error(getLocalizedRpcError(error, "s2.liveRoom.failedGeneric"));
    if (data?.success === false) {
      throw new Error(getLocalizedRpcError({ message: data?.error }, "s2.liveRoom.failedGeneric"));
    }

    const updatedRoom = data?.room || patch;
    if (updatedRoom?.mic_mode) {
      setMicMode(String(updatedRoom.mic_mode).toLowerCase() === "open" ? "open" : "requests");
    }
    if (updatedRoom?.background_url !== undefined) {
      setRoomBackgroundMediaFailed(false);
    }
    setRoom((prev) => (prev ? { ...prev, ...updatedRoom } : prev));
    if (updatedRoom?.max_mics !== undefined) {
      void loadMicSeats();
    }
    if (channelRef.current) {
      void channelRef.current.send({
        type: "broadcast",
        event: "room_updated",
        payload: {
          room_id: roomId,
          ...updatedRoom,
          ts: Date.now(),
        },
      }).catch(() => {});
    }
    return updatedRoom;
  };

  const handleToggleChat = async () => {
    if (!roomId || !canModerate) return;
    try {
      const newChatDisabled = !room?.chat_disabled;

      const { data, error } = await supabase.rpc("toggle_live_room_chat_disabled", {
        p_room_id: roomId,
        p_disabled: newChatDisabled,
      });

      if (error) throw error;
      if (data?.success === false) {
        throw new Error(data?.error || "failed_update_chat_status");
      }

      const verifiedDisabled =
        typeof data?.chat_disabled === "boolean" ? data.chat_disabled : newChatDisabled;

      setRoom((prev) => (prev ? { ...prev, chat_disabled: verifiedDisabled } : prev));

      if (channelRef.current) {
        await channelRef.current.send({
          type: "broadcast",
          event: "chat_toggled",
          payload: { room_id: roomId, chat_disabled: verifiedDisabled },
        });
      }

      toast(verifiedDisabled ? t("s2.liveRoom.chatDisabledToast") : t("s2.liveRoom.chatEnabledToast"), 1400);
    } catch (err) {
      toast(getLocalizedRpcError(err, "s2.liveRoom.failedUpdateChatStatus"), 1600);
    }
  };

  const handleSetRoomPin = async (lockPin, isLocked = true) => {
    if (!canManageSettings || !roomId) return;
    if (!/^\d{4}$/.test(String(lockPin || ""))) {
      toast(t("s2.liveRoom.enterValid4DigitPin"), 1400);
      return;
    }
    const { data, error } = await supabase.rpc("set_room_pin_secure", {
      p_room_id: roomId,
      p_pin: String(lockPin),
      p_is_locked: Boolean(isLocked),
    });
    if (error) throw error;
    if (data?.success === false) throw new Error(data?.error || "invalid_lock_pin");

    const nextLocked = data?.is_locked ?? Boolean(isLocked);
    const nextExpiresAt = data?.lock_expires_at ?? (nextLocked ? room?.lock_expires_at ?? null : null);
    setRoom((prev) =>
      prev ? { ...prev, is_locked: nextLocked, lock_expires_at: nextExpiresAt } : prev
    );

    if (channelRef.current) {
      void channelRef.current.send({
        type: "broadcast",
        event: nextLocked ? "room_locked" : "room_unlocked",
        payload: {
          room_id: roomId,
          is_locked: nextLocked,
          lock_expires_at: nextExpiresAt,
          ts: Date.now(),
        },
      }).catch(() => {});
    }

    const globalChannel = supabase.channel("rooms_lobby_lock_rt");
    void Promise.resolve()
      .then(() =>
        globalChannel.send({
          type: "broadcast",
          event: nextLocked ? "room_locked" : "room_unlocked",
          payload: { room_id: roomId, is_locked: nextLocked, lock_expires_at: nextExpiresAt },
        })
      )
      .finally(() => supabase.removeChannel(globalChannel).catch(() => {}));

    toastSuccess(t("s2.liveRoom.roomLockedSuccess"), 1400);
  };

  const handleCreateDirectInvite = async (validHours = 24) => {
    if (!canManageSettings || !roomId) return null;
    const { data, error } = await supabase.rpc("create_room_direct_invite", {
      p_room_id: roomId,
      p_valid_hours: Number(validHours) || 24,
    });
    if (error) throw new Error(getLocalizedRpcError(error, "s2.liveRoom.failedGeneric"));
    if (!data?.success || !data?.token) {
      throw new Error(getLocalizedRpcError({ message: data?.error }, "s2.liveRoom.failedGeneric"));
    }
    return data;
  };

  const handleRevokeDirectInvites = async () => {
    if (!canManageSettings || !roomId) return;
    const { data, error } = await supabase.rpc("revoke_room_direct_invites", {
      p_room_id: roomId,
    });
    if (error) throw new Error(getLocalizedRpcError(error, "s2.liveRoom.failedGeneric"));
    if (data?.success === false) {
      throw new Error(getLocalizedRpcError({ message: data?.error }, "s2.liveRoom.failedGeneric"));
    }
  };

  const handleLockRoom = async (durationHours, _coinsCost, lockPin) => {
    try {
      if (!user?.id || !roomId || !canManageSettings) return;

      if (!/^\d{4}$/.test(String(lockPin || ""))) {
        toast(t("s2.liveRoom.enterValid4DigitPin"), 1400);
        return;
      }

      const duration = Number(durationHours || 0);
      if (duration <= 0) {
        await handleSetRoomPin(String(lockPin), true);
        return;
      }

      const request = await roomLockRequest(user.id, roomId, true, duration, String(lockPin));
      const { data: result, error } = await supabase.rpc('set_room_lock_secure', {
        p_room_id: roomId, p_locked: true, p_duration_hours: duration,
        p_pin: String(lockPin), p_request_id: request.id,
      });
      if (error || !result?.success) throw error || new Error(result?.error || 'lock_not_confirmed');
      request.confirm();
      const cost = Number(result.coins_spent || 0);
      const nextLockExpiresAtForBroadcast = result.lock_expires_at;
      setRoom(prev => ({ ...prev, is_locked: result.is_locked, lock_expires_at: result.lock_expires_at }));

      if (channelRef.current) {
        await Promise.resolve().then(() => channelRef.current.send({
          type: "broadcast",
          event: "room_locked",
          payload: {
            room_id: roomId,
            is_locked: result.is_locked,
            lock_expires_at: nextLockExpiresAtForBroadcast,
            ts: Date.now(),
          },
        })).catch(() => {});
      }

      const globalChannel = supabase.channel('rooms_lobby_lock_rt');
      await Promise.resolve().then(() => globalChannel.send({
        type: "broadcast",
        event: "room_locked",
        payload: { room_id: roomId, is_locked: result.is_locked },
      })).catch(() => {});
      supabase.removeChannel(globalChannel).catch(() => {});

      if (cost > 0) {
        fetchUserWallet(user.id).catch(() => {});
      }
      toastSuccess(result.is_locked ? t("s2.liveRoom.roomLockedSuccess") : t("s2.liveRoom.roomLockConfirmed"), 1400);
    } catch (err) {
      toast(roomLockError(err, t), 2500);
    }
  };

  const handleUnlockRoom = async () => {
    try {
      if (!roomId || !canManageSettings) return;

      const { data: result, error } = await supabase.rpc("unlock_live_room_secure", {
        p_room_id: roomId,
      });
      if (error || result?.success === false) {
        throw error || new Error(result?.error || "unlock_not_confirmed");
      }

      setRoom((prev) =>
        prev ? { ...prev, is_locked: false, lock_expires_at: null } : prev
      );

      if (channelRef.current) {
        await channelRef.current.send({
          type: "broadcast",
          event: "room_unlocked",
          payload: {
            room_id: roomId,
            is_locked: false,
            lock_expires_at: null,
            ts: Date.now(),
          },
        }).catch(() => {});
      }

      const globalChannel = supabase.channel('rooms_lobby_lock_rt');
      await globalChannel.send({
        type: "broadcast",
        event: "room_unlocked",
        payload: { room_id: roomId, is_locked: false, lock_expires_at: null },
      }).catch(() => {});
      supabase.removeChannel(globalChannel).catch(() => {});

      toastSuccess(t("s2.liveRoom.roomUnlocked"), 1400);
    } catch (err) {
      toast(roomLockError(err, t), 1600);
    }
  };

  const handleFinishPkNow = async () => {
    if (!pkSession?.id || !canModerate || pkBusy) return;
    setPkBusy(true);
    try {
      const winnerSide =
        pkScores.A > pkScores.B ? "A" : pkScores.B > pkScores.A ? "B" : null;
      const { data, error } = await supabase.rpc("finish_live_room_pk_session", {
        p_pk_session_id: pkSession.id,
        p_winner_side: winnerSide,
        p_winner_user_id: null,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data?.error || "pk_finish_failed");
      pkScoredGiftIdsRef.current.clear();
      await loadPkState();
      await loadCurrentPkSession();
      if (channelRef.current) {
        void channelRef.current.send({
          type: "broadcast",
          event: "pk_result",
          payload: { room_id: roomId, pk_session_id: pkSession.id, ts: Date.now() },
        }).catch(() => {});
      }
    } catch (err) {
      toast(getLocalizedPkError(err, t), 1600);
    } finally {
      setPkBusy(false);
    }
  };

  const confirmStartPkSession = async (pkSessionId, rawMinutes) => {
    const targetSessionId = pkSessionId || pkSession?.id;
    if (!targetSessionId || !canModerate) return;

    const minutes = Number(rawMinutes || 0);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 60) {
      toast(t("s2.liveRoom.invalidPkDuration"), 1400);
      return;
    }

    setPkBusy(true);
    try {
      const { data, error } = await supabase.rpc("start_live_room_pk_session", {
        p_pk_session_id: targetSessionId,
        p_duration_seconds: Math.round(minutes) * 60,
      });

      if (error) throw error;
      if (!data?.success) {
        throw new Error(data?.error || "pk_start_failed");
      }

      setPkError("");
      setPkResultData(null);
      setPkResultOpen(false);
      pkScoredGiftIdsRef.current.clear();
      toastSuccess(t("s2.liveRoom.pkStarted"), 1400);
      await loadPkState();

      if (channelRef.current) {
        await channelRef.current.send({
          type: "broadcast",
          event: "pk_updated",
          payload: {
            room_id: roomId,
            pk_session_id: targetSessionId,
            ts: Date.now(),
          }
        });
      }
    } catch (err) {
      console.error("[PK_START_ERROR]", err);
      toast(getLocalizedPkError(err, t), 1600);
    } finally {
      setPkBusy(false);
    }
  };

  const handleStartPkSession = async () => {
    if (!pkSession?.id || !canModerate) return;
    setInAppPromptValue("5");
    setInAppDialog({ type: "pk_start", pkSessionId: pkSession.id });
  };

  const confirmCancelPkSession = async (pkSessionId) => {
    const targetSessionId = pkSessionId || pkSession?.id;
    if (!targetSessionId || !canModerate) return;

    setPkBusy(true);
    try {
      const { data, error } = await supabase.rpc("cancel_live_room_pk_session", {
        p_pk_session_id: targetSessionId,
        p_reason: t("s2.liveRoom.cancelledFromRoomUi")
      });

      if (error) throw error;
      if (!data?.success) {
        throw new Error(data?.error || "pk_cancel_failed");
      }

      pkScoredGiftIdsRef.current.clear();
      toast(t("s2.liveRoom.pkCancelled"), 1400);
      await loadPkState();

      if (channelRef.current) {
        await channelRef.current.send({
          type: "broadcast",
          event: "pk_updated",
          payload: {
            room_id: roomId,
            pk_session_id: targetSessionId,
            ts: Date.now(),
          }
        });
      }
    } catch (err) {
      console.error("[PK_CANCEL_ERROR]", err);
      toast(getLocalizedPkError(err, t), 1600);
    } finally {
      setPkBusy(false);
    }
  };

  const handleCancelPkSession = async () => {
    if (!pkSession?.id || !canModerate) return;
    setInAppDialog({ type: "pk_cancel", pkSessionId: pkSession.id });
  };

  const handleCreatePk = async (minutesFromModal) => {
    if (pkBusy || !canModerate) return;
    setPkError("");
    const requiredCount = getRequiredPkTeamSize(pkMode);
    const effectiveMinutes = Math.round(Number(minutesFromModal || pkDuration || 5));
    if (!Number.isInteger(effectiveMinutes) || effectiveMinutes < 1 || effectiveMinutes > 60) {
      const msg = t("s2.liveRoom.invalidPkDuration");
      setPkError(msg);
      toast(msg, 1400);
      return;
    }

    const selectedSeatsA =
      pkSeatsA && pkSeatsA.length > 0
        ? pkSeatsA
        : pkSeatA
          ? [String(pkSeatA)]
          : [];

    const selectedSeatsB =
      pkSeatsB && pkSeatsB.length > 0
        ? pkSeatsB
        : pkSeatB
          ? [String(pkSeatB)]
          : [];

    if (selectedSeatsA.length !== requiredCount || selectedSeatsB.length !== requiredCount) {
      const msg = t("s2.liveRoom.selectExactSeatsEachSide", { count: requiredCount });
      setPkError(msg);
      toast(msg, 1400);
      return;
    }

    const overlap = selectedSeatsA.some((seat) => selectedSeatsB.includes(seat));
    if (overlap) {
      const msg = t("s2.liveRoom.sameSeatBothSides");
      setPkError(msg);
      toast(msg, 1400);
      return;
    }

    const selectedA = occupiedPkEligibleSeats.filter((s) =>
      selectedSeatsA.includes(String(s.seat_no))
    );
    const selectedB = occupiedPkEligibleSeats.filter((s) =>
      selectedSeatsB.includes(String(s.seat_no))
    );

    if (selectedA.length !== requiredCount || selectedB.length !== requiredCount) {
      const msg = t("s2.liveRoom.selectedSeatsNeedUsers");
      setPkError(msg);
      toast(msg, 1400);
      return;
    }

    setPkBusy(true);

    try {
      const { data, error } = await supabase.rpc('create_and_start_live_room_pk', {
        p_room_id: roomId,
        p_mode: pkMode,
        p_duration_seconds: effectiveMinutes * 60,
        p_participants: [
          ...selectedA.map(s => ({ user_id: s.user_id, side: 'A', seat_no: Number(s.seat_no) })),
          ...selectedB.map(s => ({ user_id: s.user_id, side: 'B', seat_no: Number(s.seat_no) })),
        ],
      });
      if (error) throw error;
      if (!data?.success) {
        throw new Error(data?.error || "pk_create_failed");
      }
      const session = { id: data.pk_session_id };

      const nextDisplaySides = {
        A: selectedA.map((s) => ({
          user_id: s.occupant?.user_id || s.user_id,
          display_name: s.occupant?.display_name || s.occupant?.name || t("s2.liveRoom.defaultUser"),
          avatar_url: s.occupant?.avatar_url || FALLBACK_AVATAR,
          seat_no: s.seat_no,
          side: "A",
        })),
        B: selectedB.map((s) => ({
          user_id: s.occupant?.user_id || s.user_id,
          display_name: s.occupant?.display_name || s.occupant?.name || t("s2.liveRoom.defaultUser"),
          avatar_url: s.occupant?.avatar_url || FALLBACK_AVATAR,
          seat_no: s.seat_no,
          side: "B",
        })),
      };

      setPkError("");
      setPkResultData(null);
      setPkResultOpen(false);
      pkScoredGiftIdsRef.current.clear();
      setPkDisplaySides(nextDisplaySides);
      setShowPkModal(false);
      setPkSeatA("");
      setPkSeatB("");
      setPkSeatsA([]);
      setPkSeatsB([]);
      setPkMode("1v1");
      setPkScores({ A: 0, B: 0 });

      toastSuccess(t("s2.liveRoom.pkStartedExclaim"), 1400);

      await loadPkState();

      if (channelRef.current) {
        await channelRef.current.send({
          type: "broadcast",
          event: "pk_updated",
          payload: {
            room_id: roomId,
            pk_session_id: session.id,
            display_sides: nextDisplaySides,
            ts: Date.now(),
          },
        });
      }
    } catch (err) {
      console.error("[PK_CREATE_ERROR]", err);
      const msg = getLocalizedPkError(err, t);
      setPkError(msg);
      toast(msg, 1600);
    } finally {
      setPkBusy(false);
    }
  };

  const renderRoleBadge = (uid) => {
    if (!uid) return null;
    const uidStr = String(uid);
    if (room?.owner_user_id && uidStr === String(room.owner_user_id)) {
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-white shadow-sm">{t("s2.liveRoom.roleHost")}</span>;
    }
    if (roomAdminsMap.has(uidStr)) {
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-500 text-white shadow-sm">{t("s2.liveRoom.roleAdmin")}</span>;
    }
    if (moderatorsMap.has(uidStr)) {
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-500 text-white shadow-sm">{t("s2.liveRoom.roleMod")}</span>;
    }
    return null;
  };

  const showConfetti = () => {
    const colors = [
      '#fbbf24', '#f59e0b', '#ef4444', '#8b5cf6',
      '#06b6d4', '#10b981', '#f97316', '#ec4899'
    ];
    const count = 80;

    for (let i = 0; i < count; i++) {
      setTimeout(() => {
        if (!mountedRef.current) return;

        const piece = document.createElement('div');
        const color = colors[Math.floor(Math.random() * colors.length)];
        const size = 6 + Math.random() * 10;
        const startX = Math.random() * window.innerWidth;
        const rotation = Math.random() * 360;
        const isCircle = Math.random() > 0.5;

        piece.style.cssText = `
          position: fixed;
          z-index: 10001;
          pointer-events: none;
          left: ${startX}px;
          top: -20px;
          width: ${size}px;
          height: ${size}px;
          background: ${color};
          border-radius: ${isCircle ? '50%' : '2px'};
          transform: rotate(${rotation}deg);
          opacity: 1;
        `;

        document.body.appendChild(piece);

        const duration = 2000 + Math.random() * 2000;
        const endY = window.innerHeight + 20;
        const drift = (Math.random() - 0.5) * 200;

        piece.animate([
          {
            transform: `rotate(${rotation}deg) translateX(0px)`,
            top: '-20px',
            opacity: 1,
          },
          {
            transform: `rotate(${rotation + 360 * (Math.random() > 0.5 ? 1 : -1)}deg) translateX(${drift}px)`,
            top: `${endY}px`,
            opacity: 0,
          }
        ], {
          duration,
          easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)',
          fill: 'forwards',
        }).onfinish = () => {
          if (document.body.contains(piece)) {
            document.body.removeChild(piece);
          }
        };

      }, i * 40);
    }
  };

const syncServerClock = async () => {
  try {
    const { data } = await supabase.rpc('get_server_time_ms');
    serverOffsetMsRef.current = Number(data) - Date.now();
  } catch (err) {
    console.error('syncServerClock error:', err);
    serverOffsetMsRef.current = 0;
  }
};
useEffect(() => {
  syncServerClock();
}, []);

useEffect(() => {
  if (!pkSession?.id) return;
  if (pkSession?.status !== 'live') return;
  if (!pkSession?.ends_at) return;

  const updateRemaining = () => {
    const now = Date.now() + serverOffsetMsRef.current;
    const end = new Date(pkSession.ends_at).getTime();
    setPkRemainingMs(Math.max(0, end - now));
  };

  updateRemaining();

  if (pkTimerIntervalRef.current) {
    clearInterval(pkTimerIntervalRef.current);
  }

  pkTimerIntervalRef.current = setInterval(updateRemaining, 100);

  return () => {
    clearInterval(pkTimerIntervalRef.current);
    pkTimerIntervalRef.current = null;
  };
}, [pkSession?.id, pkSession?.status, pkSession?.ends_at]);

  useEffect(() => {
    console.log("[PK_MULTI_STATE]", {
      pkMode,
      pkSeatsA,
      pkSeatsB,
      required: getRequiredPkTeamSize(pkMode),
    });
  }, [pkMode, pkSeatsA, pkSeatsB]);

  // ==========================================
  // 7. Effects
  // ==========================================
 useEffect(() => {
  const audio = new Audio();
  audio.preload = 'auto';
  countdownAudioRef.current = audio;

  const unlockAudio = async () => {
    if (!countdownAudioRef.current || audioUnlockedRef.current) return;

    try {
      // نستخدم أي ملف فقط لفتح صلاحية الصوت في المتصفح
      countdownAudioRef.current.src = PK_AUDIO_TRACKS[0];
      countdownAudioRef.current.muted = true;
      countdownAudioRef.current.currentTime = 0;

      await countdownAudioRef.current.play();

      countdownAudioRef.current.pause();
      countdownAudioRef.current.currentTime = 0;
      countdownAudioRef.current.muted = false;

      audioUnlockedRef.current = true;
    } catch (err) {}
  };

  window.addEventListener('click', unlockAudio, { passive: true });
  window.addEventListener('touchstart', unlockAudio, { passive: true });

  return () => {
    window.removeEventListener('click', unlockAudio);
    window.removeEventListener('touchstart', unlockAudio);

    if (countdownAudioRef.current) {
      countdownAudioRef.current.pause();
      countdownAudioRef.current.currentTime = 0;
      countdownAudioRef.current.src = '';
    }
  };
}, []);

useEffect(() => {
  if (!pkSession?.id) return;
  if (pkSession?.status !== 'live') return;
  if (pkRemainingMs == null) return;

  const secondsLeft = Math.ceil(pkRemainingMs / 1000);

  // أول ما تبدأ جولة جديدة نختار ملف عشوائي واحد للجولة كلها
  if (selectedPkSessionIdRef.current !== pkSession.id) {
    selectedPkSessionIdRef.current = pkSession.id;
    selectedPkAudioRef.current =
      PK_AUDIO_TRACKS[Math.floor(Math.random() * PK_AUDIO_TRACKS.length)];

    countdownStartedRef.current = false;

    if (countdownAudioRef.current) {
      countdownAudioRef.current.pause();
      countdownAudioRef.current.currentTime = 0;
      countdownAudioRef.current.src = selectedPkAudioRef.current;
    }
  }

  // لو رجعنا قبل آخر 10 ثواني نعمل reset فقط
  if (secondsLeft > 10) {
    countdownStartedRef.current = false;

    if (countdownAudioRef.current) {
      countdownAudioRef.current.pause();
      countdownAudioRef.current.currentTime = 0;
    }

    return;
  }

  // عند دخول آخر 10 ثواني: شغل المقطع من بدايته
  // وطوله 15 ثانية، فيكمل تلقائيًا 5 ثواني مع كارت النتيجة
  if (secondsLeft <= 10 && secondsLeft > 0 && !countdownStartedRef.current) {
    countdownStartedRef.current = true;

    if (
      countdownAudioRef.current &&
      audioUnlockedRef.current &&
      selectedPkAudioRef.current
    ) {
      countdownAudioRef.current.src = selectedPkAudioRef.current;
      countdownAudioRef.current.currentTime = 0;
      countdownAudioRef.current.play().catch(() => {});
    }
  }
}, [pkSession?.id, pkSession?.status, pkRemainingMs]);

  useEffect(() => {
    activeParticipantsRef.current = activeParticipants || [];
  }, [activeParticipants]);

  useEffect(() => {
    participantsMapRef.current = participantsMap || {};
  }, [participantsMap]);

  useEffect(() => {
  if (!roomId) return;

  loadModerators();
}, [roomId]);

  useEffect(() => {
    pkSessionRef.current = pkSession;
  }, [pkSession]);

  useEffect(() => {
    pkParticipantsRef.current = pkParticipants;
  }, [pkParticipants]);

  const combinedMessages = useMemo(
    () =>
      [...messages, ...roomGiftMessages].sort(
        (a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0)
      ),
    [messages, roomGiftMessages]
  );

  const visibleMessages = useMemo(() => {
    const clearedFloorMs = lastChatClearedAtRef.current || 0;
    const sessionFloorMs = sessionChatSinceMsRef.current || 0;
    return combinedMessages.filter((m) => {
      if (m?.type === "gift" || m?.content_type === "gift") return false;
      const isSessionEvent =
        m?.type === "join_notification" ||
        m?.type === "vehicle_join_notification" ||
        m?.type === "gift_notification" ||
        m?.type === "spin_result";
      const floorMs = isSessionEvent
        ? clearedFloorMs
        : Math.max(clearedFloorMs, sessionFloorMs);
      if (!floorMs) return true;
      const ts = m?.created_at ? new Date(m.created_at).getTime() : 0;
      return !Number.isFinite(ts) || ts === 0 || ts >= floorMs;
    });
  }, [combinedMessages]);

  const roomCosmeticTargetKey = useMemo(() => {
    const ids = [];
    const seen = new Set();
    const pushId = (val) => {
      if (!val) return;
      const s = String(val);
      if (!seen.has(s)) {
        seen.add(s);
        ids.push(s);
      }
    };
    (effectiveSeats || []).forEach((s) => pushId(s?.user_id));
    pushId(room?.owner_user_id);
    pushId(user?.id);
    (activeParticipants || []).forEach((p) => {
      if (!p?.is_demo_visitor) pushId(p?.user_id || p?.id);
    });
    (visibleMessages || []).forEach((m) => {
      pushId(m?.sender_user_id || m?.user_id || m?.sender_id);
    });
    return ids.slice(0, 50).sort().join("|");
  }, [effectiveSeats, room?.owner_user_id, user?.id, activeParticipants, visibleMessages]);

  const roomCosmeticTargets = useMemo(
    () => (roomCosmeticTargetKey ? roomCosmeticTargetKey.split("|") : []),
    [roomCosmeticTargetKey]
  );

  const roomAppearanceMap = useCosmeticAppearance({
    surface: "room",
    contextId: roomId,
    targets: roomCosmeticTargets,
    enabled: Boolean(isJoinedToRoom && roomId),
  });

  const lastVisibleMessageId = visibleMessages.length
    ? visibleMessages[visibleMessages.length - 1]?.id
    : null;

  useEffect(() => {
    if (userScrolledUpRef.current) return undefined;

    const timer = setTimeout(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    }, 50);
    return () => clearTimeout(timer);
  }, [visibleMessages.length, lastVisibleMessageId]);

  useEffect(() => {
    if (!pkSession?.id) return;
    if (!(pkParticipants || []).length) return;
    if (!(effectiveSeats || []).length) return;

    const rebuiltParticipants = (pkParticipants || []).map((p) => {
      const matchingSeat = (effectiveSeats || []).find(
        (s) =>
          String(s.user_id) === String(p.user_id) ||
          String(s.occupant?.user_id) === String(p.user_id)
      );

      const occ = matchingSeat?.occupant || null;

      return {
        ...p,
        display_name:
          p?.display_name && p.display_name !== t("s2.liveRoom.defaultUser")
            ? p.display_name
            : occ?.display_name || occ?.name || matchingSeat?.display_name || matchingSeat?.name || t("s2.liveRoom.defaultUser"),
        avatar_url:
          p?.avatar_url && p.avatar_url !== FALLBACK_AVATAR
            ? p.avatar_url
            : occ?.avatar_url || matchingSeat?.avatar_url || FALLBACK_AVATAR,
      };
    });

    const hasBetterData = rebuiltParticipants.some(
      (p) =>
        (p?.display_name && p.display_name !== t("s2.liveRoom.defaultUser")) ||
        (p?.avatar_url && p.avatar_url !== FALLBACK_AVATAR)
    );

    if (!hasBetterData) return;

    const changed = rebuiltParticipants.some((p, i) => {
      const oldP = (pkParticipants || [])[i];
      return (
        oldP?.display_name !== p.display_name ||
        oldP?.avatar_url !== p.avatar_url
      );
    });

    if (!changed) return;

    setPkParticipants(rebuiltParticipants);
    setPkDisplaySides({
      A: rebuiltParticipants.filter((p) => p.side === "A"),
      B: rebuiltParticipants.filter((p) => p.side === "B"),
    });
  }, [pkSession?.id, pkParticipants, effectiveSeats]);

  useEffect(() => {
    const nextSides = {
      A: (pkParticipants || []).filter((p) => p.side === "A"),
      B: (pkParticipants || []).filter((p) => p.side === "B"),
    };

    const nextTotal = (nextSides.A?.length || 0) + (nextSides.B?.length || 0);
    const currentTotal =
      (pkDisplaySides?.A?.length || 0) + (pkDisplaySides?.B?.length || 0);

    // لا تصفر، ولا تستبدل إلا لو المشاركين أكثر أو مساويين
    if (nextTotal === 0) return;
    if (nextTotal < currentTotal) return;

    setPkDisplaySides(nextSides);
  }, [pkParticipants]);

  useEffect(() => {
    pkDisplaySidesRef.current = pkDisplaySides || { A: [], B: [] };
  }, [pkDisplaySides]);


  useEffect(() => {
    roomGiftMessagesRef.current = roomGiftMessages || [];
  }, [roomGiftMessages]);

  useEffect(() => {
    micGiftTotalsHydratedRef.current = false;
    setMicGiftTotalsReady(false);
  }, [roomId]);

  useEffect(() => {
    if (!roomId || !user?.id || admittedContext !== `${roomId}:${user.id}`) return;
    let active = true;
    const recovery = createVoiceReconnect({
      retry: () => latestVoiceStartRef.current?.(),
      isActive: () => active && document.visibilityState !== 'hidden' && navigator.onLine !== false && !livekitRoomRef.current && !voiceConnectingRef.current,
    });
    voiceReconnectRef.current = recovery;
    const resume = () => {
      if (!livekitRoomRef.current) {
        recovery.reset();
        recovery.schedule();
      }
    };
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => { active=false; recovery.dispose(); window.removeEventListener('online',resume); document.removeEventListener('visibilitychange',resume); if(voiceReconnectRef.current===recovery)voiceReconnectRef.current=null; };
  }, [roomId,user?.id,admittedContext]);

  useEffect(() => {
    const recovery=voiceReconnectRef.current;
    if(voiceStatus==='error') recovery?.schedule();
    else recovery?.cancel();
    // A brief reconnect must not create an unbounded retry loop.
    const stable=voiceStatus==='connected'?setTimeout(()=>recovery?.reset(),30000):null;
    return ()=>{if(stable)clearTimeout(stable);};
  }, [voiceStatus,roomId,user?.id,admittedContext]);

  useEffect(() => {
    if (!roomId || !user?.id || admittedContext !== `${roomId}:${user.id}`) return;

    startVoice();

    return () => {
      stopVoice();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, user?.id, admittedContext]);

  const voiceHasSeat = (micSeats || []).some(s => s.user_id && String(s.user_id) === String(user?.id));
  const previousVoiceSeat = useRef({ admission: null, hasSeat: voiceHasSeat });
  useEffect(() => {
    const previous = previousVoiceSeat.current;
    previousVoiceSeat.current = { admission: admittedContext, hasSeat: voiceHasSeat };
    const changed = previous.admission === admittedContext && previous.hasSeat !== voiceHasSeat;
    if (!changed || !roomId || !user?.id || admittedContext !== `${roomId}:${user.id}`) return;
    // Stop invalidates old attempts synchronously. A new context always rechecks
    // server admission and seat authority; it never grants a seat itself.
    stopVoice();
    setIsMicMuted(true);
    startVoice();
  }, [voiceHasSeat, roomId, user?.id, admittedContext]);

  const performFullRoomExitRef = useRef(performFullRoomExit);
  performFullRoomExitRef.current = performFullRoomExit;
  const toggleMicMuteRef = useRef(toggleMicMute);
  toggleMicMuteRef.current = toggleMicMute;
  const toggleSpeakerMuteRef = useRef(toggleSpeakerMute);
  toggleSpeakerMuteRef.current = toggleSpeakerMute;

  useEffect(() => {
    if (!roomId) return undefined;
    registerExitHandler?.(() => performFullRoomExitRef.current?.({ navigateToRooms: false }));
    registerControlActions?.({
      toggleMicMute: () => toggleMicMuteRef.current?.(),
      toggleSpeakerMute: () => toggleSpeakerMuteRef.current?.(),
    });
    return () => {
      registerExitHandler?.(null);
      registerControlActions?.(null);
    };
  }, [roomId, registerExitHandler, registerControlActions]);

  useEffect(() => {
    if (!roomId) return;
    updateRoomControls?.({
      isOnMic: voiceHasSeat,
      isMicMuted,
      isSpeakerMuted,
      participantCount: visibleParticipants.length,
    });
  }, [roomId, voiceHasSeat, isMicMuted, isSpeakerMuted, visibleParticipants.length, updateRoomControls]);

  useEffect(() => {
    if (!roomId || !room?.id) return;
    setRoomData?.((prev) => ({
      ...(prev || {}),
      id: roomId,
      name: room?.title || t("s2.liveRoom.defaultRoomTitle"),
      title: room?.title || t("s2.liveRoom.defaultRoomTitle"),
      avatar_url: room?.avatar_url || null,
      cover_image: room?.avatar_url || room?.background_url || null,
      host_name: hostUser?.name || hostUser?.display_name || prev?.host_name || "",
      host_avatar: hostUser?.avatar_url || prev?.host_avatar || null,
      participant_count: visibleParticipants.length,
    }));
  }, [roomId, room?.id, room?.title, room?.avatar_url, room?.background_url, hostUser?.name, hostUser?.display_name, hostUser?.avatar_url, visibleParticipants.length, setRoomData, t]);

  useEffect(() => {
    if (!roomId || !user?.id || !isJoinedToRoom) {
      setDemoVisitors([]);
      return undefined;
    }

    let cancelled = false;
    let lastCleanupMs = 0;
    const syncDemoAndStale = async () => {
      try {
        const res = await tickSurfaceDemoVisitors("voice_room", roomId);
        if (!cancelled) {
          const nextVisitors = Array.isArray(res)
            ? res
            : Array.isArray(res?.visitors)
              ? res.visitors
              : [];
          setDemoVisitors(nextVisitors);
        }
      } catch { }

      const now = Date.now();
      if (now - lastCleanupMs >= 60000) {
        lastCleanupMs = now;
        try {
          const { data: cleanedCount, error: cleanErr } = await supabase.rpc(
            "cleanup_stale_live_room_participants",
            { p_room_id: roomId, p_idle_seconds: 1800 }
          );
          if (!cancelled && !cleanErr && Number(cleanedCount || 0) > 0) {
            await loadActiveParticipants();
          }
        } catch { }
      }
    };

    void syncDemoAndStale();
    const interval = setInterval(syncDemoAndStale, 30000);
    const pruneInterval = setInterval(() => {
      const nowMs = Date.now();
      setDemoVisitors((prev) => {
        if (!Array.isArray(prev) || prev.length === 0) return prev;
        const filtered = prev.filter((v) => {
          if (!v?.leave_after) return true;
          const leaveMs = Date.parse(v.leave_after);
          return !Number.isFinite(leaveMs) || leaveMs > nowMs;
        });
        return filtered.length === prev.length ? prev : filtered;
      });
    }, 5000);
    const realtimeChannel = supabase
      .channel(`demo-visitors-room-${roomId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'demo_visitor_settings' },
        () => {
          void syncDemoAndStale();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'demo_targeted_visits',
          filter: `context_id=eq.${roomId}`,
        },
        () => {
          void syncDemoAndStale();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      clearInterval(interval);
      clearInterval(pruneInterval);
      void supabase.removeChannel(realtimeChannel);
    };
  }, [roomId, user?.id, isJoinedToRoom]);

  useEffect(() => {
    if (!isJoinedToRoom || !(activeParticipants || []).length) return;
    const activeIds = new Set(
      (activeParticipants || []).map((p) => String(p.user_id || p.id))
    );
    if (giftPanelTarget && !activeIds.has(String(giftPanelTarget))) {
      setGiftPanelTarget(null);
      if (giftPanelOpen) {
        toast(t("s2.liveRoom.receiverLeftRoom"), 1400);
      }
    }
    if (
      floatingRepeat?.recipientMode === "specific" &&
      floatingRepeat?.recipientId &&
      !activeIds.has(String(floatingRepeat.recipientId))
    ) {
      setFloatingRepeat(null);
    }
  }, [isJoinedToRoom, activeParticipants, giftPanelTarget, giftPanelOpen, floatingRepeat, t]);

  useEffect(() => {
    const lkRoom = livekitRoomRef.current;
    if (!lkRoom || voiceStatus !== "connected") return;

    let mounted = true;

    const tick = () => {
      if (!mounted || document.hidden || spinStageExpandedRef.current) return;

      const levels = {};

      try {
        const lp = lkRoom.localParticipant;
        if (lp?.identity) {
          const level = Number(lp.audioLevel || 0);
          const speakingBoost = lp.isSpeaking ? Math.max(level, 0.18) : level;
          const actor = lkRoom.resolveVoiceActor(lp.identity);
          if (actor) levels[actor] = speakingBoost;
        }

        lkRoom.remoteParticipants.forEach((p) => {
          const level = Number(p?.audioLevel || 0);
          const speakingBoost = p?.isSpeaking ? Math.max(level, 0.18) : level;
          const actor = lkRoom.resolveVoiceActor(p.identity);
          if (actor) levels[actor] = speakingBoost;
        });
      } catch { }

      setActiveSpeakers((prev) => {
        const next = {};
        const prevKeys = Object.keys(prev || {});
        const ids = new Set([
          ...prevKeys,
          ...Object.keys(levels || {}),
        ]);

        ids.forEach((id) => {
          const prevLevel = Number(prev?.[id] || 0);
          const rawLevel = Number(levels?.[id] || 0);

          const smoothed =
            rawLevel > prevLevel
              ? prevLevel * 0.35 + rawLevel * 0.65
              : prevLevel * 0.82 + rawLevel * 0.18;

          if (smoothed > 0.02) {
            next[id] = smoothed;
          }
        });

        const nextKeys = Object.keys(next);
        if (prevKeys.length === 0 && nextKeys.length === 0) return prev;
        if (
          prevKeys.length === nextKeys.length &&
          nextKeys.every((k) => Math.abs(Number(prev[k] || 0) - Number(next[k] || 0)) <= 0.04)
        ) {
          return prev;
        }
        return next;
      });
    };

    tick();
    const interval = setInterval(tick, 250);

    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [voiceStatus]);

  useEffect(() => {
    const lkRoom = livekitRoomRef.current;
    if (!lkRoom || !user?.id) return;

    const mySeat = (micSeats || []).find(
      (s) => s.user_id && String(s.user_id) === String(user.id)
    );

    const shouldEnableMic = !!mySeat && !isMicMuted;

    if (lkRoom.localParticipant) {
      lkRoom.setVoiceMicrophoneEnabled(shouldEnableMic).catch((e) => {
        if (livekitRoomRef.current === lkRoom && shouldEnableMic) setIsMicMuted(true);
        console.error("[VOICE] sync mic state failed", e);
      });
    }
  }, [voiceStatus, user?.id, isMicMuted, voiceHasSeat]);

  useEffect(() => {
    const lkRoom = livekitRoomRef.current;
    if (!lkRoom || voiceStatus !== "connected") return;

    const syncMutedState = () => {
      const next = {};

      try {
        const localMicPub = lkRoom.localParticipant?.getTrackPublication?.("microphone");
        if (lkRoom.localParticipant?.identity) {
          const actor = lkRoom.resolveVoiceActor(lkRoom.localParticipant.identity);
          if (actor) next[actor] = !localMicPub || !!localMicPub.isMuted;
        }

        lkRoom.remoteParticipants.forEach((p) => {
          const micPub = p?.getTrackPublication?.("microphone");
          if (p?.identity) {
            const actor = lkRoom.resolveVoiceActor(p.identity);
            if (actor) next[actor] = !micPub || !!micPub.isMuted;
          }
        });
      } catch (e) {
        console.error("[VOICE] sync muted users failed", e);
      }

      setMutedUsers((prev) => {
        const prevKeys = Object.keys(prev || {});
        const nextKeys = Object.keys(next);
        if (
          prevKeys.length === nextKeys.length &&
          nextKeys.every((k) => Boolean(prev[k]) === Boolean(next[k]))
        ) {
          return prev;
        }
        return next;
      });
    };

    syncMutedState();

    lkRoom.on("localTrackPublished", syncMutedState);
    lkRoom.on("localTrackUnpublished", syncMutedState);
    lkRoom.on("trackPublished", syncMutedState);
    lkRoom.on("trackUnpublished", syncMutedState);
    lkRoom.on("participantConnected", syncMutedState);
    lkRoom.on("participantDisconnected", syncMutedState);
    lkRoom.on("trackMuted", syncMutedState);
    lkRoom.on("trackUnmuted", syncMutedState);

    const interval = setInterval(() => {
      if (!document.hidden) syncMutedState();
    }, 5000);

    return () => {
      lkRoom.off("localTrackPublished", syncMutedState);
      lkRoom.off("localTrackUnpublished", syncMutedState);
      lkRoom.off("trackPublished", syncMutedState);
      lkRoom.off("trackUnpublished", syncMutedState);
      lkRoom.off("participantConnected", syncMutedState);
      lkRoom.off("participantDisconnected", syncMutedState);
      lkRoom.off("trackMuted", syncMutedState);
      lkRoom.off("trackUnmuted", syncMutedState);
      clearInterval(interval);
    };
  }, [voiceStatus]);

  useEffect(() => {
    const onVis = async () => {
      if (!user?.id || !roomId) return;
      if (document.visibilityState === "visible") {
        if (admissionAttemptRef.current.accepted === `${roomId}:${user.id}`) {
          try {
            const { data: touched, error: touchErr } = await supabase.rpc(
              "touch_live_room_presence",
              { p_room_id: roomId }
            );
            if (!touchErr && touched?.success === true) return;
          } catch {}
        }
        ensureJoinedToRoom();
      } else {
        touchPresence();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, user?.id]);

  useEffect(() => {
    if (!roomId || !user?.id) {
      return () => {
        mountedRef.current = false;
        if (repeatHideTimerRef.current) clearTimeout(repeatHideTimerRef.current);
        if (pkScoreSyncTimerRef.current) clearTimeout(pkScoreSyncTimerRef.current);
        roomMusicPlayer.cleanup();
        clearInterval(musicProgressIntervalRef.current);
      };
    }

    mountedRef.current = true;
    unloadSentRef.current = false;
    exitCompletedRef.current = false;

    const init = async () => {
      await fetchAll();
      await fetchActiveGlobalMessage();
    };

    init();

    // Web Worker timer avoids browser background-tab interval throttling without duplicating main-thread heartbeats
    let heartbeatWorker = null;
    let heartbeatWorkerUrl = null;
    try {
      if (
        typeof Worker !== "undefined" &&
        typeof Blob !== "undefined" &&
        typeof URL !== "undefined" &&
        typeof URL.createObjectURL === "function"
      ) {
        const blob = new Blob(
          ['setInterval(() => postMessage("tick"), 20000);'],
          { type: "application/javascript" }
        );
        heartbeatWorkerUrl = URL.createObjectURL(blob);
        heartbeatWorker = new Worker(heartbeatWorkerUrl);
        heartbeatWorker.onmessage = () => {
          if (mountedRef.current && !exitCompletedRef.current) {
            void touchPresence();
          }
        };
      }
    } catch {
      heartbeatWorker = null;
    }

    const heartbeat = heartbeatWorker
      ? null
      : setInterval(async () => {
          await touchPresence();
        }, 20000);

    const sendKeepaliveExit = () => {
      if (unloadSentRef.current) return;
      unloadSentRef.current = true;

      const supaUrl = import.meta.env.VITE_SUPABASE_URL;
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
      const token = accessTokenRef.current;

      if (supaUrl && anonKey && token) {
        const headers = {
          apikey: anonKey,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        };

        if (activeLudoSessionIdRef.current && user?.id) {
          fetch(`${supaUrl}/rest/v1/rpc/resign_ludo_game`, {
            method: "POST",
            keepalive: true,
            headers,
            body: JSON.stringify({
              p_session_id: activeLudoSessionIdRef.current,
              p_user_id: user.id,
            }),
          }).catch(() => {});
        }

        if (voiceContextIdRef.current) {
          fetch(`${supaUrl}/rest/v1/rpc/voice_media_close`, {
            method: "POST",
            keepalive: true,
            headers,
            body: JSON.stringify({
              p_context_id: voiceContextIdRef.current,
            }),
          }).catch(() => {});
        }

        if (roomId) {
          fetch(`${supaUrl}/rest/v1/rpc/leave_live_room`, {
            method: "POST",
            keepalive: true,
            headers,
            body: JSON.stringify({
              p_room_id: roomId,
            }),
          }).catch(() => {});
        }
      }
    };

    const onBeforeUnload = () => {
      sendKeepaliveExit();
    };
    const onPageHide = (e) => {
      if (e?.persisted) return;
      sendKeepaliveExit();
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      mountedRef.current = false;
      if (repeatHideTimerRef.current) clearTimeout(repeatHideTimerRef.current);
      if (pkScoreSyncTimerRef.current) clearTimeout(pkScoreSyncTimerRef.current);
      roomMusicPlayer.cleanup();
      clearInterval(musicProgressIntervalRef.current);
      if (heartbeat) clearInterval(heartbeat);
      if (heartbeatWorker) {
        try { heartbeatWorker.terminate(); } catch {}
      }
      if (heartbeatWorkerUrl) {
        try { URL.revokeObjectURL(heartbeatWorkerUrl); } catch {}
      }
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", onPageHide);
      if (!exitCompletedRef.current) {
        exitCompletedRef.current = true;
        leaveRoomPresence();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, user?.id]);

  useEffect(() => {
    if (!roomId) return;
    if (!micGiftTotalsHydratedRef.current) return;

    try {
      sessionStorage.setItem(
        getMicGiftTotalsStorageKey(roomId),
        JSON.stringify(micGiftTotals || {})
      );
    } catch { }
  }, [roomId, micGiftTotals]);

  useEffect(() => {
    if (!roomId) return;

    try {
      const raw = sessionStorage.getItem(getMicGiftTotalsStorageKey(roomId));
      if (!raw) {
        micGiftTotalsHydratedRef.current = true;
        return;
      }

      const parsed = JSON.parse(raw);

      if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
        setMicGiftTotals(parsed);
        console.log('[MIC_GIFT_TOTALS_LOADED_FROM_SESSION]', parsed);
      }

      micGiftTotalsHydratedRef.current = true;
    } catch {
      micGiftTotalsHydratedRef.current = true;
    }
  }, [roomId]);

  useEffect(() => {
    if (!roomId) return;
    if (!isJoinedToRoom) return;
    if (!room?.id) return;

    bootstrapMicGiftTotals();
  }, [roomId, isJoinedToRoom, room?.id, room?.gift_counters_reset_at]);

  useEffect(() => {
    const effectivePkParticipants =
      (pkParticipants || []).length > 0
        ? pkParticipants
        : [
          ...(pkDisplaySides?.A || []),
          ...(pkDisplaySides?.B || []),
        ];

    console.log("[PK_REBUILD_SOURCE]", {
      sessionId: pkSession?.id || null,
      participantsCount: (pkParticipants || []).length,
      displaySidesCount: ((pkDisplaySides?.A || []).length + (pkDisplaySides?.B || []).length),
      effectiveCount: effectivePkParticipants.length
    });

    if (!pkSession?.id || !effectivePkParticipants.length) return;

    const normalizedEventsSource = roomGiftMessages || [];

    const rebuilt = getPkScoreFromEvents(
      normalizedEventsSource,
      pkSession,
      effectivePkParticipants
    );

    console.log("[PK_SCORE_REBUILD_ON_LOAD]", {
      sessionId: pkSession?.id || null,
      participantsCount: effectivePkParticipants.length,
      roomGiftMessagesCount: (roomGiftMessages || []).length,
      rebuiltA: rebuilt?.A || 0,
      rebuiltB: rebuilt?.B || 0
    });

    // setPkScores(rebuilt); // REMOVED to use DB score
  }, [pkSession?.id, pkSession?.started_at, pkSession?.ends_at, pkSession?.status, pkParticipants, pkDisplaySides, roomGiftMessages]);

  useEffect(() => {
    if (!pkSession?.id) {
      setPkScores({ A: 0, B: 0 });
    }
  }, [pkSession?.id]);

  useEffect(() => {
  if (!pkSession?.id) return;
  const t = setTimeout(() => {
    pkFinishTriggeredRef.current = false;
  }, 500); // 500ms كافية إن الـ timer يبدأ
  return () => clearTimeout(t);

}, [pkSession?.id]);
 useEffect(() => {
  if (!pkSession?.id) return;

  // اقفل النتيجة فقط عند بداية PK جديدة أو أثناء التحضير
  if (
    (pkSession?.status === "pending" || pkSession?.status === "live") &&
    !pkResultData
  ) {
    setPkResultOpen(false);
  }
}, [pkSession?.id, pkSession?.status, pkResultData]);

 useEffect(() => {
  if (!pkSession?.id || pkSession.status !== 'live' || !canModerate || pkFinishTriggeredRef.current) return;
  if (Date.parse(pkSession.ends_at) > Date.now() + (serverOffsetMsRef.current || 0)) return;
  pkFinishTriggeredRef.current = true;
  supabase.rpc('finish_live_room_pk_session', { p_pk_session_id: pkSession.id, p_winner_side: null, p_winner_user_id: null })
    .then(({ error }) => { if (error) console.warn('[PK_FINISH_ERROR]', error); return loadPkState(); })
    .catch(error => console.warn('[PK_FINISH_ERROR]', error));
}, [pkSession?.id, pkSession?.status, pkSession?.ends_at, pkRemainingMs, canModerate]);

  const pkActiveRef = useRef(false);
  pkActiveRef.current = Boolean(pkSession?.id && (pkSession.status === 'live' || pkSession.status === 'pending'));

  useEffect(() => {
    if (!roomId) return;
    // Reconcile authoritative cron/manual results even when the initiating client has left.
    let busy = false;
    let lastPkPollAt = 0;
    const timer = setInterval(async () => {
      if (busy || document.hidden || spinStageExpandedRef.current) return;
      const now = Date.now();
      const pollIntervalMs = pkActiveRef.current ? 5000 : 20000;
      if (lastPkPollAt && now - lastPkPollAt < pollIntervalMs) return;
      busy = true;
      lastPkPollAt = now;
      try { await loadPkState(); } finally { busy = false; }
    }, 5000);
    return () => clearInterval(timer);
  }, [roomId]);

  useEffect(() => {
    if (!roomId || !user?.id || admittedContext !== `${roomId}:${user.id}`) return;
    let active = true;
    const stop = startRoomMicReconciliation({
      intervalMs: 10000,
      isVisible: () => active && document.visibilityState !== 'hidden',
      read: () => Promise.all([loadMicSeats(), loadActiveParticipants(), refreshMicRequestsState()]),
    });
    return () => { active = false; stop(); };
  }, [roomId, user?.id, admittedContext]);

  useEffect(() => {
    if (!roomId || !user?.id) return;

    mountedRef.current = true;
    let active = true;
    let polling = null;
    const generation = ++rtGenerationRef.current;
    const ownedChannels = new Set();
    const isCurrent = () => active && rtGenerationRef.current === generation &&
      roomReadScopeRef.current === roomReadScope;
    const channelRefs = [channelRef, participantsChannelRef, micSeatsChannelRef,
      micRequestsChannelRef, roomSongsChannelRef];
    const retireChannels = (channels) => {
      // Detach synchronously. A late unsubscribe must never remove the next
      // room/account effect's channel by reading a mutable shared ref again.
      for (const ref of channelRefs) if (channels.has(ref.current)) ref.current = null;
      return Promise.all([...channels].map(async channel => {
        try { await channel.unsubscribe(); } catch { }
        try { await supabase.removeChannel(channel); } catch { }
      }));
    };
    retireChannelsRef.current = () => retireChannels(ownedChannels);

    const stopPolling = () => {
      if (polling) {
        clearInterval(polling);
        if (pollRef.current === polling) pollRef.current = null;
        polling = null;
      }
    };

    const startPolling = () => {
      if (!isCurrent() || polling) return;
      polling = setInterval(async () => {
        if (!isCurrent()) return;
        try {
          const ppl = await loadActiveParticipants();
          const [, , mutes] = await Promise.all([
            loadMicSeats(),
            loadMicRequests(),
            fetchMutes(),
          ]);
          if (!mountedRef.current || !isCurrent()) return;

          setMutesMap((prev) => (areMutesMapsEqual(prev, mutes) ? prev : mutes));

          const currentIds = new Set((ppl || []).map((x) => String(x.user_id)));
          const prevIds = lastJoinIdsRef.current || new Set();

          if (prevIds.size > 0) {
            (ppl || []).forEach((p) => {
              const id = String(p.user_id);
              if (!prevIds.has(id)) {
                if (user?.id && String(user.id) !== id) {
                  try { void announceParticipantJoin(p); } catch { }
                }
              }
            });
          }

          lastJoinIdsRef.current = currentIds;
        } catch {
        }
      }, 8000);
      pollRef.current = polling;
    };

    const run = async () => {
      if (rtRoomIdRef.current !== roomId) {
        rtRoomIdRef.current = roomId;
        lastJoinIdsRef.current = new Set();
      }
      startPolling();
      // Cleanup belongs to the effect which created those channel objects.
      // Wait before using the same channel topics after an auth change/replay.
      await rtCleanupRef.current;
      if (!isCurrent()) return;
      const retained = new Set(channelRefs.map(ref => ref.current).filter(Boolean));
      if (retained.size) {
        rtCleanupRef.current = Promise.all([rtCleanupRef.current, retireChannels(retained)]);
        await rtCleanupRef.current;
      }
      if (!isCurrent()) return;

      console.log('[CHANNEL_SETUP]', roomId);
      const ch = supabase.channel(`lr_${roomId}`, {
        config: {
          broadcast: { self: true },
        },
      });

      ownedChannels.add(ch);

      console.log("[ROOM_GIFT_RT_MODE]", {
        mode: "broadcast_only",
        roomId
      });

      console.log("[ROOM_GIFT_PK_MODE]", {
        roomId,
        giftBroadcastMode: "ui_only_for_receivers",
        localSendMode: "authoritative_pk_write",
      });

      ch.on("broadcast", { event: "kick" }, async ({ payload }) => {
        try {
          const targetId = payload?.user_id;
          if (!targetId || !user?.id) return;
          if (String(targetId) !== String(user.id)) return;

          await leaveRoomPresence();

          if (payload?.isBan) setErr(t("s2.liveRoom.bannedFromRoom"));
          else if (payload?.until) setErr(t("s2.liveRoom.kickedUntil", { time: new Date(payload.until).toLocaleString(i18n.resolvedLanguage || i18n.language || undefined) }));
          else setErr(t("s2.liveRoom.kickedFromRoom"));

          setTimeout(() => navigate("/rooms", { replace: true }), 600);
        } catch { }
      });

      ch.on("broadcast", { event: "gift" }, async ({ payload }) => {
        try {
          const eventId = payload?.event_id;
          const payloadRoomId = payload?.room_id;
          const qty = payload?.quantity || 1;

          if (!eventId) return;
          if (payloadRoomId && String(payloadRoomId) !== String(roomId)) return;

          await handleIncomingRoomGiftEvent(eventId, 0, qty, true, true, false);
        } catch (err) {
          console.error("[ROOM_GIFT_BROADCAST_ERROR]", err);
        }
      });

      ch.on("broadcast", { event: "gift_counters_reset" }, async ({ payload }) => {
        try {
          if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;

          const resetAt = payload?.reset_at || new Date().toISOString();
          roomResetAtRef.current = resetAt;

          setMicGiftTotals({});
          setMicGiftTotalsReady(true);
          setRoomGiftMessages((prev) =>
            (prev || []).filter((row) => row.type !== "gift" && row.content_type !== "gift")
          );
          setRoom((prev) => ({
            ...(prev || {}),
            gift_counters_reset_at: resetAt
          }));

          try {
            sessionStorage.removeItem(getMicGiftTotalsStorageKey(roomId));
          } catch { }

          scheduleLeaderboardRefresh(200);
        } catch (err) {
          console.error("[ROOM_GIFT_COUNTERS_RESET_BROADCAST_ERROR]", err);
        }
      });

      ch.on("broadcast", { event: "gift_sent" }, ({ payload }) => {
        try {
          if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;

          const eventIds = [
            ...(Array.isArray(payload?.event_ids) ? payload.event_ids : []),
            ...(payload?.event_id ? [payload.event_id] : []),
          ].filter(Boolean);
          const batchId = payload?.batch_id || payload?.event_id || null;
          if (batchId) {
            if (seenGiftBatchIdsRef.current.has(String(batchId))) return;
            seenGiftBatchIdsRef.current.add(String(batchId));
            while (seenGiftBatchIdsRef.current.size > 300) {
              seenGiftBatchIdsRef.current.delete(seenGiftBatchIdsRef.current.values().next().value);
            }
          }

          const recipientMode =
            payload?.recipient_mode || (payload?.is_to_all ? 'all' : 'specific');
          const recipientIds = [
            ...(Array.isArray(payload?.recipient_ids) ? payload.recipient_ids : []),
            ...(payload?.receiver_id ? [payload.receiver_id] : []),
          ]
            .map(String)
            .filter(Boolean);
          const uniqueRecipientIds = [...new Set(recipientIds)];
          const recipientCount = Math.max(
            uniqueRecipientIds.length,
            Number(payload?.recipient_count || 0) || 0,
            1
          );
          const comboKey =
            payload?.combo_key ||
            buildGiftComboKey({
              senderId: payload?.sender_id,
              giftId: payload?.gift_id,
              recipientMode,
              receiverId: payload?.receiver_id,
              batchId,
            });

          const batchMeta = {
            batchId,
            recipientMode,
            recipientIds: uniqueRecipientIds,
            recipientCount,
            comboKey,
            eventIds,
            chatRecorded: payload?.show_in_room_chat !== false,
          };
          for (const eid of eventIds) {
            recentBatchMetaRef.current.set(String(eid), batchMeta);
          }
          while (recentBatchMetaRef.current.size > 500) {
            recentBatchMetaRef.current.delete(recentBatchMetaRef.current.keys().next().value);
          }

          const resolvedTier = resolveStageGiftTier({
            display_size: payload?.display_size,
            effect_level: payload?.effect_level,
            animation_type: payload?.gift_animation_type || payload?.animation_type,
            cost: payload?.cost ?? payload?.coins_spent,
          });
          const batchQuantity = Math.max(1, Number(payload?.quantity || 1) || 1);
          const totalCoins = Number(payload?.coins_spent || 0) || 0;

          const allEventsAdmitted =
            eventIds.length > 0 &&
            eventIds.every((eid) => admittedGiftVisualsRef.current.has(String(eid)));
          for (const eid of eventIds) {
            admittedGiftVisualsRef.current.add(String(eid));
          }
          while (admittedGiftVisualsRef.current.size > 500) {
            admittedGiftVisualsRef.current.delete(admittedGiftVisualsRef.current.values().next().value);
          }

          if (!allEventsAdmitted) {
            const isSlapGift = isSeatSlapGift({
              gift_id: payload?.gift_id,
              gift_code: payload?.gift_code,
            });
            const animMediaUrl =
              payload?.animation_asset_url || payload?.gift_animation_url || payload?.gift_icon || '';

            if (isSlapGift) {
              if (payload?.show_in_room_overlay !== false && animMediaUrl) {
                triggerSeatSlapBurst({
                  comboKey,
                  senderId: payload?.sender_id,
                  giftId: payload?.gift_id,
                  giftCode: payload?.gift_code || null,
                  animationUrl: payload?.animation_asset_url || payload?.gift_animation_url || '',
                  fallbackIconUrl: payload?.gift_icon || '',
                  soundUrl: payload?.sound_key || payload?.metadata?.sound_url || null,
                  durationMs: Number(payload?.animation_duration_ms || 2000),
                  recipientIds: uniqueRecipientIds,
                  isRepeat: Boolean(payload?.is_repeat),
                  repeatSound: shouldPlayGiftRepeatSound(payload),
                });
              }
            } else {
              triggerSeatGiftVisuals({
                recipientIds: uniqueRecipientIds,
                receiverId: payload?.receiver_id,
                giftIcon: payload?.gift_icon,
                tier: resolvedTier,
                coinsSpent: totalCoins,
              });
            }

            setActiveGiftCombos((prev) =>
              upsertComboBanner(
                prev,
                {
                  comboKey,
                  batchId,
                  eventId: eventIds[0] || null,
                  eventIds,
                  senderId: payload?.sender_id,
                  senderName: payload?.sender_name || t('s2.liveRoom.defaultUser'),
                  senderAvatar: payload?.sender_avatar || null,
                  receiverId: payload?.receiver_id,
                  receiverName: payload?.receiver_name || t('s2.liveRoom.defaultUser'),
                  recipientMode,
                  recipientIds: uniqueRecipientIds,
                  recipientCount,
                  giftId: payload?.gift_id,
                  giftName: payload?.gift_name,
                  giftIcon: payload?.gift_icon,
                  tier: resolvedTier,
                  quantity: batchQuantity,
                  coinsSpent: totalCoins,
                },
                Date.now()
              )
            );

            if (!isSlapGift && payload?.show_in_room_overlay !== false && animMediaUrl) {
              const seatTarget =
                recipientMode === 'specific' ? getSeatScreenPosition(payload?.receiver_id) : null;
              const stageGiftPayload = {
                id: `room-gift-batch-${batchId || eventIds[0] || payload?.ts || Date.now()}`,
                event_id: eventIds[0] || null,
                room_id: roomId,
                recipient_mode: recipientMode,
                receiver_id: payload?.receiver_id || null,
                targetPosition: seatTarget || null,
                gift_id: payload?.gift_id,
                gift_code: payload?.gift_code || null,
                gift_name: payload?.gift_name,
                name_en: payload?.gift_name,
                name_ar: payload?.gift_name,
                icon_url: payload?.gift_icon || null,
                animation_type: payload?.gift_animation_type || payload?.animation_type || 'floating',
                animation_asset_url: payload?.animation_asset_url || payload?.gift_animation_url || null,
                animation_asset_type: payload?.animation_asset_type || '',
                animation_duration_ms: Number(payload?.animation_duration_ms || 4000),
                display_size: payload?.display_size || null,
                effect_level: payload?.effect_level || 'small',
                cost: Number(payload?.cost ?? payload?.coins_spent ?? 0) || 0,
                show_in_room_overlay: payload?.show_in_room_overlay !== false,
                show_in_global_ticker: Boolean(payload?.show_in_global_ticker),
                sound_key: payload?.sound_key || null,
                repeat_sound: shouldPlayGiftRepeatSound(payload),
                metadata: payload?.metadata || null,
                quantity: batchQuantity,
                coins_spent: totalCoins,
              };
              enqueueStageItemSafe({
                id: stageGiftPayload.id,
                kind: 'gift',
                priority: resolveStagePriority('gift', stageGiftPayload),
                comboKey,
                batchId,
                senderId: payload?.sender_id,
                giftId: payload?.gift_id,
                recipientMode,
                receiverId: payload?.receiver_id,
                recipientIds: uniqueRecipientIds,
                recipientCount,
                quantity: batchQuantity,
                coinsSpent: totalCoins,
                payload: stageGiftPayload,
              });
            }
          }

          // Add ONE aggregated gift notification to room chat
          if (payload?.show_in_room_chat !== false) {
            const giftNotifMsg = {
              id: `gift_notif_${batchId || `${payload?.ts || Date.now()}_${payload?.sender_id}`}`,
              type: 'gift_notification',
              event_id: eventIds[0] || null,
              event_ids: eventIds,
              batch_id: batchId,
              comboKey,
              sender_id: payload?.sender_id,
              sender_name: payload?.sender_name,
              sender_avatar: payload?.sender_avatar,
              receiver_id: payload?.receiver_id,
              receiver_name: payload?.receiver_name || t('s2.liveRoom.defaultUser'),
              is_to_all: recipientMode === 'all' || Boolean(payload?.is_to_all),
              recipient_mode: recipientMode,
              recipient_ids: uniqueRecipientIds,
              recipient_count: recipientCount,
              gift_id: payload?.gift_id,
              gift_name: payload?.gift_name,
              gift_icon: payload?.gift_icon,
              quantity: batchQuantity,
              total_coins: totalCoins,
              coins_spent: totalCoins,
              created_at: new Date(payload?.ts || Date.now()).toISOString(),
            };
            setRoomGiftMessages((prev) => mergeAggregatedGiftChatMessage(prev, giftNotifMsg, Date.now()));
          }

          const tier = getGiftTier(totalCoins);
          if (
            totalCoins >= 5000 &&
            (payload?.show_in_global_ticker ||
              resolvedTier === 'royal' ||
              ['large', 'global'].includes(tier))
          ) {
            const globalEventKey = batchId
              ? 'room:' + roomId + ':batch:' + batchId
              : payload?.event_id
                ? 'room:' + roomId + ':' + payload.event_id
                : undefined;
            const globalPayload = {
              ...payload,
              coins_spent: totalCoins,
              event_id: globalEventKey,
              animation_url: payload.gift_animation_url || payload.animation_asset_url || payload.gift_icon,
              is_global: tier === 'global' || resolvedTier === 'royal' || Boolean(payload?.show_in_global_ticker),
            };
            receiveGlobalGiftRef.current?.({ payload: globalPayload });
            const publicationId =
              globalPayload.event_id || [roomId, payload.ts, payload.sender_id, payload.gift_id].join(':');
            if (String(payload.sender_id) === String(user?.id) && !publishedGlobalGiftIdsRef.current.has(publicationId)) {
              publishedGlobalGiftIdsRef.current.add(publicationId);
              while (publishedGlobalGiftIdsRef.current.size > 200) {
                publishedGlobalGiftIdsRef.current.delete(publishedGlobalGiftIdsRef.current.values().next().value);
              }
              void supabase.channel('global_large_gifts').send({
                type: 'broadcast',
                event: 'large_gift_banner',
                payload: globalPayload,
              });
            }
          }

          // Schedule leaderboard refresh
          scheduleLeaderboardRefresh(400);
          void loadRoomEngagementSummaryRef.current?.();
        } catch (err) {
          console.error("[GIFT_SENT_BROADCAST_ERROR]", err);
        }
      });

      ch.on("broadcast", { event: "trivia_session_created" }, ({ payload }) => {
        if (String(payload.room_id) !== String(roomId)) return;
        // Auto-open trivia for all users in room (unless another game stage is expanded)
        if (spinStageExpandedRef.current) {
          setTriviaMinimized(true);
        } else {
          setTriviaMinimized(false);
          setShowTriviaGame(true);
        }
      });

      ch.on("broadcast", { event: "trivia_question" }, ({ payload }) => {
        if (String(payload.room_id) !== String(roomId)) return;
        if (!spinStageExpandedRef.current && String(dismissedTriviaSessionIdRef.current) !== String(payload.session_id || '')) {
          setTriviaMinimized(false);
          setShowTriviaGame(true);
        }
      });

      ch.on("broadcast", { event: "spin_result" }, ({ payload }) => {
        if (!payload) return;
        if (String(payload.room_id) !== String(roomId)) return;

        const resultMsg = {
          id: payload.id || `result_${payload.winner_id}_${payload.room_id}`,
          type: 'spin_result',
          winner_name: payload.winner_name,
          winner_avatar: payload.winner_avatar,
          winner_id: payload.winner_id,
          winner_coins: payload.winner_coins,
          total_players: payload.total_players,
          game_type: payload.game_type || 'spin',
          team_mode: !!payload.team_mode,
          winner_team: payload.winner_team || null,
          winning_team_names: payload.winning_team_names || null,
          winning_team_avatars: payload.winning_team_avatars || null,
          per_player_prize: payload.per_player_prize || null,
          total_team_prize: payload.total_team_prize || null,
          announcement_text: payload.announcement_text || null,
          entry_cost: payload.entry_cost,
          slot_result_type: payload.slot_result_type || null,
          egg_order: payload.egg_order ?? null,
          egg_group: payload.egg_group || null,
          gift_name: payload.gift_name || null,
          gift_code: payload.gift_code || null,
          gift_icon: payload.gift_icon || null,
          gift_gems: payload.gift_gems ?? null,
          bet_amount: payload.bet_amount ?? null,
          created_at: new Date((payload.ts || Date.now()) + 1000).toISOString(),
        };

        setRoomGiftMessages(prev => {
          if (prev.some(m => m.id === resultMsg.id)) return prev;
          return [...prev, resultMsg];
        });
      });

      ch.on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'live_room_gift_events',
          filter: `room_id=eq.${roomId}`,
        },
        async (payload) => {
          try {
            if (!payload?.new) return;
            const event = payload.new;
            await handleIncomingRoomGiftEvent(event.id, 0, null, true);
          } catch (err) {
            console.error('[GIFT_EVENT_RT_ERROR]', err);
          }
        }
      );

      ch.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_spin_sessions',
          filter: `room_id=eq.${roomId}`,
        },
        async (payload) => {
          const session = payload?.new;
          if (session?.id && Boolean(session.is_staff_practice)) return;
          const raceExpandedNow =
            Boolean(showRaceGameRef.current && !raceMinimizedRef.current) ||
            Boolean(
              activeRaceSessionRef.current?.id &&
                !raceMinimizedRef.current &&
                String(dismissedRaceSessionIdRef.current) !== String(activeRaceSessionRef.current.id)
            );
          if (session?.status === 'waiting' ||
              session?.status === 'spinning') {
            if (raceExpandedNow) {
              setSpinMinimized(true);
            }
            setActiveSpinSession(session);
          } else if (session?.status === 'cancelled') {
            const currentId = activeSpinSessionRef.current?.id;
            if (!currentId || (session?.id && String(session.id) === String(currentId))) {
              setActiveSpinSession(null);
              setSpinMinimized(false);
              setDismissedSpinSessionId(null);
            }
          } else {
            const currentId = activeSpinSessionRef.current?.id;
            const eventSessionId = session?.id || payload?.old?.id;
            const matchesCurrent =
              Boolean(eventSessionId) &&
              Boolean(currentId) &&
              String(currentId) === String(eventSessionId);
            if (
              session?.status === 'finished' &&
              !spinMinimizedRef.current &&
              !raceExpandedNow &&
              String(dismissedSpinSessionIdRef.current) !== String(session.id) &&
              (matchesCurrent || Boolean(showSpinGameRef.current))
            ) {
              setShowSpinGame(true);
            }
            if (!currentId || !eventSessionId || matchesCurrent) {
              setActiveSpinSession(null);
              setSpinMinimized(false);
              setDismissedSpinSessionId(null);
            }
          }
        }
      );

      ch.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_race_sessions',
          filter: `room_id=eq.${roomId}`,
        },
        async (payload) => {
          const session = payload?.new;
          if (session?.id && Boolean(session.is_staff_practice)) return;
          const spinExpandedNow =
            Boolean(showSpinGameRef.current && !spinMinimizedRef.current) ||
            Boolean(
              activeSpinSessionRef.current?.id &&
                !spinMinimizedRef.current &&
                String(dismissedSpinSessionIdRef.current) !== String(activeSpinSessionRef.current.id)
            );
          if (session?.status === 'waiting' || session?.status === 'playing') {
            if (spinExpandedNow) {
              setRaceMinimized(true);
            }
            setActiveRaceSession(session);
          } else {
            if (
              session?.status === 'finished' &&
              !raceMinimizedRef.current &&
              !spinExpandedNow &&
              String(dismissedRaceSessionIdRef.current) !== String(session.id) &&
              String(activeRaceSessionRef.current?.id || '') === String(session.id)
            ) {
              setShowRaceGame(true);
            }
            setActiveRaceSession(null);
            setRaceMinimized(false);
            setDismissedRaceSessionId(null);
          }
        }
      );

      ch.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_ludo_sessions',
          filter: `room_id=eq.${roomId}`,
        },
        async (payload) => {
          const session = payload?.new;
          if (session?.id && Boolean(session.is_staff_practice)) return;
          const otherGameExpandedNow =
            Boolean(showSpinGameRef.current && !spinMinimizedRef.current) ||
            Boolean(
              activeSpinSessionRef.current?.id &&
                !spinMinimizedRef.current &&
                String(dismissedSpinSessionIdRef.current) !== String(activeSpinSessionRef.current.id)
            ) ||
            Boolean(showRaceGameRef.current && !raceMinimizedRef.current) ||
            Boolean(
              activeRaceSessionRef.current?.id &&
                !raceMinimizedRef.current &&
                String(dismissedRaceSessionIdRef.current) !== String(activeRaceSessionRef.current.id)
            );
          if (session?.status === 'waiting' || session?.status === 'playing') {
            if (otherGameExpandedNow) {
              setLudoMinimized(true);
            }
            setActiveLudoSession(session);
          } else if (session?.status === 'cancelled') {
            const currentId = activeLudoSessionRef.current?.id;
            if (!currentId || (session?.id && String(session.id) === String(currentId))) {
              setActiveLudoSession(null);
              setLudoMinimized(false);
              setDismissedLudoSessionId(null);
            }
          } else {
            const currentId = activeLudoSessionRef.current?.id;
            const eventSessionId = session?.id || payload?.old?.id;
            const matchesCurrent =
              Boolean(eventSessionId) &&
              Boolean(currentId) &&
              String(currentId) === String(eventSessionId);
            if (
              session?.status === 'finished' &&
              !ludoMinimizedRef.current &&
              !otherGameExpandedNow &&
              String(dismissedLudoSessionIdRef.current) !== String(session.id) &&
              (matchesCurrent || Boolean(showLudoGameRef.current))
            ) {
              setShowLudoGame(true);
            }
            if (!currentId || !eventSessionId || matchesCurrent) {
              setActiveLudoSession(null);
              setLudoMinimized(false);
              setDismissedLudoSessionId(null);
            }
          }
        }
      );

      ch.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_trivia_sessions',
          filter: `room_id=eq.${roomId}`,
        },
        async (payload) => {
          const session = payload?.new;
          if (session?.id && Boolean(session.is_staff_practice) !== Boolean(staffPracticeRef.current)) return;
          if (session?.status === 'waiting' || session?.status === 'active') {
            if (spinStageExpandedRef.current) {
              setTriviaMinimized(true);
            }
            setActiveTriviaSession(session);
          } else if (session?.status === 'cancelled') {
            const currentId = activeTriviaSessionRef.current?.id;
            if (!currentId || (session?.id && String(session.id) === String(currentId))) {
              setActiveTriviaSession(null);
              setTriviaMinimized(false);
              setDismissedTriviaSessionId(null);
            }
          } else {
            const currentId = activeTriviaSessionRef.current?.id;
            const eventSessionId = session?.id || payload?.old?.id;
            const matchesCurrent =
              Boolean(eventSessionId) &&
              Boolean(currentId) &&
              String(currentId) === String(eventSessionId);
            if (
              session?.status === 'finished' &&
              !triviaMinimizedRef.current &&
              !spinStageExpandedRef.current &&
              String(dismissedTriviaSessionIdRef.current) !== String(session.id) &&
              (matchesCurrent || Boolean(showTriviaGameRef.current))
            ) {
              setShowTriviaGame(true);
            }
            if (!currentId || !eventSessionId || matchesCurrent) {
              setActiveTriviaSession(null);
              setTriviaMinimized(false);
              setDismissedTriviaSessionId(null);
            }
          }
        }
      );

      ch.on("broadcast", { event: "pk_score_updated" }, async ({ payload }) => {
        try {
          if (payload?.room_id && String(payload.room_id) === String(roomId)) {
            setPkScores({
              A: Number(payload?.score_a || 0),
              B: Number(payload?.score_b || 0),
            });
            if (import.meta.env.VITE_STAFF_POLICY_V1 === 'true') {
              await loadCurrentPkSession();
            }

            if (showLeaderboard) {
              scheduleLeaderboardRefresh(300);
            }
          }
        } catch (err) {
          console.error("[PK_SCORE_UPDATED_BROADCAST_ERROR]", err);
        }
      });

      ch.on("broadcast", { event: "pk_updated" }, async ({ payload }) => {
        try {
          if (payload?.room_id && String(payload.room_id) === String(roomId)) {
            if (payload?.display_sides) {
              setPkDisplaySides(payload.display_sides);
            }
            await loadPkState();
            await loadCurrentPkSession();
          }
        } catch (err) {
          console.error("[PK_UPDATED_BROADCAST_ERROR]", err);
        }
      });

      ch.on("broadcast", { event: "pk_result" }, async ({ payload }) => {
        if (String(payload?.room_id) === String(roomId)) {
          await loadPkState();
          await loadCurrentPkSession();
        }
      });

      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "live_room_mic_seats", filter: `room_id=eq.${roomId}` },
        async () => {
          if (!isCurrent()) return;
          try {
            await loadMicSeats();
          } catch { }
        }
      );

      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "live_room_presence", filter: `room_id=eq.${roomId}` },
        async (payload) => {
          if (!isCurrent()) return;
          try {
            const ppl = await loadActiveParticipants();
            if (!isCurrent()) return;

            if (payload?.eventType === "INSERT") {
              const uid = payload?.new?.user_id;
              if (uid) {
                const joined = ppl.find((x) => String(x.user_id) === String(uid));
                if (joined) void announceParticipantJoin(joined);
              }
            }
          } catch { }
        }
      );

      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "live_room_mutes", filter: `room_id=eq.${roomId}` },
        async () => {
          if (!isCurrent()) return;
          try {
            const m = await fetchMutes();
            if (mountedRef.current && isCurrent()) {
              setMutesMap((prev) => (areMutesMapsEqual(prev, m) ? prev : m));
            }
          } catch { }
        }
      );

      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "live_room_roles", filter: `room_id=eq.${roomId}` },
        async () => {
          try {
            await Promise.all([loadRoomRole(), loadModerators()]);
          } catch { }
        }
      );

      ch.on("broadcast", { event: "role_updated" }, async ({ payload }) => {
        if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;
        try {
          await Promise.all([loadRoomRole(), loadModerators(), loadActiveParticipants()]);
        } catch { }
      });

      ch.on("broadcast", { event: "mic_requests_updated" }, async ({ payload }) => {
        if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;
        try {
          await refreshMicRequestsState();
        } catch { }
      });

      ch.on("broadcast", { event: "room_updated" }, async ({ payload }) => {
        if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;
        const allowedPatch = {};
        [
          "title",
          "topic",
          "welcome_message",
          "description",
          "avatar_url",
          "background_url",
          "mic_mode",
          "max_mics",
          "mic_plan_seats",
          "mic_plan_expires_at",
          "room_type",
          "business_account_id",
          "is_locked",
          "lock_expires_at",
          "chat_disabled",
        ].forEach((k) => {
          if (payload && payload[k] !== undefined) allowedPatch[k] = payload[k];
        });
        if (Object.keys(allowedPatch).length > 0) {
          if (allowedPatch.background_url !== undefined) {
            setRoomBackgroundMediaFailed(false);
          }
          if (allowedPatch.mic_mode !== undefined) {
            setMicMode(String(allowedPatch.mic_mode).toLowerCase() === "open" ? "open" : "requests");
          }
          setRoom((prev) => (prev ? { ...prev, ...allowedPatch } : prev));
          if (allowedPatch.max_mics !== undefined) {
            void loadMicSeats();
          }
        }
      });

      ch.on("broadcast", { event: "chat_cleared" }, ({ payload }) => {
        if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;
        const clearedMs = payload?.cleared_at ? new Date(payload.cleared_at).getTime() : Date.now();
        lastChatClearedAtRef.current = Number.isFinite(clearedMs) ? clearedMs : Date.now();
        setMessages([]);
        setRoomGiftMessages([]);
        clearCoinDropHistoryRef.current?.();
        void chatInvalidatorRef.current?.hint(payload);
      });

      ch.on("broadcast", { event: "chat_toggled" }, ({ payload }) => {
        if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;
        if (typeof payload?.chat_disabled === "boolean") {
          setRoom((prev) => (prev ? { ...prev, chat_disabled: payload.chat_disabled } : prev));
        }
        void chatInvalidatorRef.current?.hint(payload);
      });

      ch.on("broadcast", { event: "room_heart_tap" }, ({ payload }) => {
        if (!payload || (payload?.room_id && String(payload.room_id) !== String(roomId))) return;
        if (payload?.sender_id && String(payload.sender_id) === String(user?.id)) return;
        const count = Math.max(1, Math.min(4, Number(payload?.count || 1)));
        roomHeartsRef.current?.spawn(count);
        if (typeof payload?.total_points === 'number') {
          setRoomLikeCount((prev) => Math.max(prev, Number(payload.total_points)));
        }
      });

      ch.on("broadcast", { event: "room_locked" }, ({ payload }) => {
  if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;
  setRoom((prev) => ({
    ...prev,
    is_locked: payload?.is_locked ?? true,
    lock_expires_at: payload?.lock_expires_at ?? prev?.lock_expires_at,
  }));
});

      ch.on("broadcast", { event: "room_unlocked" }, ({ payload }) => {
  if (String(payload?.room_id) === String(roomId)) {
    setRoom((prev) => ({
      ...prev,
      is_locked: false,
      lock_expires_at: payload?.lock_expires_at ?? prev?.lock_expires_at,
    }));
  }
});

      ch.on("broadcast", { event: "admin_room_update" }, ({ payload }) => {
  if (!payload || String(payload.room_id) !== String(roomId)) return;
  setRoom(prev => prev ? { ...prev, ...roomBroadcastFields(payload) } : prev);
  void chatInvalidatorRef.current?.hint(payload);
  if (payload.action === 'ban' || payload.is_active === false) {
    toast(t('s2.liveRoom.roomClosedByAdmin'));
    setTimeout(() => navigate('/rooms', { replace: true }), 2000);
  }
  if (payload.action === 'clear_background') {
    setRoom(prev => prev ? { ...prev, background_url: null } : prev);
  }
});

      ch.on("broadcast", { event: "background_changed" }, ({ payload }) => {
        if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;
        if (payload?.background_url !== undefined) {
          setRoomBackgroundMediaFailed(false);
          setRoom(prev => prev ? { ...prev, background_url: payload.background_url } : prev);
        }
      });

      ch.on("broadcast", { event: "room_emoji" }, ({ payload }) => {
        if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;
        if (payload?.user_id && String(payload.user_id) === String(user?.id)) return;
        if (payload?.emoji_src) {
          showEmojiEffect(
            payload.user_id,
            payload.emoji_src,
            payload.is_on_seat,
            payload.emoji_flip,
            payload.emoji_animation
          );
        }
      });

      ch.on("broadcast", { event: "room_follow_changed" }, ({ payload }) => {
        if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;

        if (payload?.action === 'follow') {
          setFollowsCount((prev) => prev + 1);

          if (payload?.profile) {
            setFollowersList((prev) => {
              const exists = prev.some(
                (f) => String(f.user_id) === String(payload.user_id)
              );
              if (exists) return prev;
              return [{
                user_id: payload.user_id,
                name: payload.profile.name || t('s2.liveRoom.defaultUser'),
                avatar_url: payload.profile.avatar_url || null,
                is_vip: !!payload.profile.is_vip,
                vip_number: payload.profile.vip_number || null,
                followed_at: new Date().toISOString(),
              }, ...prev];
            });
          }

          if (String(payload.user_id) === String(user?.id)) {
            setIsFollowingRoom(true);
          }
        }

        if (payload?.action === 'unfollow') {
          setFollowsCount((prev) => Math.max(0, prev - 1));

          setFollowersList((prev) =>
            prev.filter((f) =>
              String(f.user_id) !== String(payload.user_id)
            )
          );

          if (String(payload.user_id) === String(user?.id)) {
            setIsFollowingRoom(false);
          }
        }
      });

      ch.on('broadcast', { event: 'music_playing' }, ({ payload }) => {
        if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;
        const fromOtherUser = String(payload?.started_by) !== String(user?.id);

        if (payload?.action === 'stop') {
          void roomMusicPlayer.stop();
          setMusicPlaying(false);
          setMusicStartedBy(null);
          setCurrentSongIndex(null);
          setActiveLicensedTrack(null);
          setMusicProgress(0);
          clearInterval(musicProgressIntervalRef.current);
          toast(t('s2.liveRoom.musicStopped'), 1200);
          return;
        }

        if (payload?.action === 'pause') {
          if (fromOtherUser) {
            if (typeof payload?.position_sec === 'number') {
              roomMusicPlayer.seekTo?.(payload.position_sec);
            }
            roomMusicPlayer.pause();
          }
          setMusicPlaying(false);
          return;
        }

        if (payload?.action === 'resume') {
          if (fromOtherUser) {
            if (typeof roomMusicPlayer.syncPlayback === 'function' && payload?.file_url) {
              void roomMusicPlayer.syncPlayback({
                action: 'resume',
                fileUrl: payload.file_url,
                positionSec: payload?.position_sec || 0,
                startedAtMs: payload?.started_at_ms || payload?.ts || Date.now(),
                lkRoom: livekitRoomRef.current,
              });
            } else {
              if (typeof payload?.position_sec === 'number') {
                roomMusicPlayer.seekTo?.(payload.position_sec);
              }
              void roomMusicPlayer.resume();
            }
          }
          setMusicPlaying(true);
          return;
        }

        if (payload?.action === 'seek') {
          if (fromOtherUser && typeof payload?.position_sec === 'number') {
            roomMusicPlayer.seekTo?.(payload.position_sec);
          }
          return;
        }

        if (payload?.action === 'sfx') {
          if (fromOtherUser && payload?.file_url) {
            void roomMusicPlayer.playSfx(payload.file_url);
          }
          return;
        }

        if (payload?.action === 'play') {
          setMusicPlaying(true);
          setCurrentSongIndex(payload?.song_index ?? null);
          setMusicStartedBy(payload?.started_by ?? null);
          if (payload?.file_url) {
            const meta =
              getLicensedTrackMeta({
                file_url: payload.file_url,
                title: payload.song_title,
              }) || {
                title: payload.song_title || t('s2.liveRoom.licensedAudio'),
                file_url: payload.file_url,
                audio_url: payload.file_url,
                artist_name: payload.artist_name || t('s2.liveRoom.studioFallback'),
                license_type: payload.license_type || 'royalty_free',
              };
            setActiveLicensedTrack(meta);
            if (fromOtherUser) {
              if (typeof roomMusicPlayer.syncPlayback === 'function') {
                void roomMusicPlayer.syncPlayback({
                  action: 'play',
                  fileUrl: payload.file_url,
                  title: meta.title,
                  artistName: meta.artist_name,
                  licenseType: meta.license_type,
                  positionSec: payload?.position_sec || 0,
                  startedAtMs: payload?.started_at_ms || payload?.ts || Date.now(),
                  track: meta,
                  lkRoom: livekitRoomRef.current,
                });
              } else {
                void roomMusicPlayer.playSong(payload.file_url);
              }
            }
          }
          if (fromOtherUser) {
            toast(t('s2.liveRoom.nowPlaying', { title: payload?.song_title || '' }), 2000);
          }
        }
      });

      ch.on(
  "postgres_changes",
  { event: "UPDATE", schema: "public", table: "live_rooms", filter: `id=eq.${roomId}` },
  (payload) => {
    if (!payload?.new) return;
    const updated = publicVoiceRoomFields(payload.new);

    setRoom(prev => prev ? { ...prev, ...updated } : prev);
    if (updated.mic_mode) {
      setMicMode(String(updated.mic_mode).toLowerCase() === "open" ? "open" : "requests");
    }

    if (updated.is_active === false) {
      setTimeout(() => navigate('/rooms', { replace: true }), 2000);
    }
  }
);

      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "live_room_pk_sessions", filter: `room_id=eq.${roomId}` },
        async (payload) => {
          const row = payload?.new;
          if (!row?.id || !mountedRef.current) return;
          const activePk = pkSessionRef.current;
          if (activePk?.id && String(activePk.id) === String(row.id)) {
            setPkScores({
              A: Number(row.score_a || 0),
              B: Number(row.score_b || 0),
            });
            setPkSession((prev) =>
              prev && String(prev.id) === String(row.id)
                ? { ...prev, ...row }
                : prev
            );
          }
          if (payload.eventType === "INSERT" || (activePk?.status && row.status && row.status !== activePk.status)) {
            await loadPkState();
            await loadCurrentPkSession();
          }
        }
      );

      channelRef.current = ch;

      ch.subscribe((status) => {
        if (!mountedRef.current || !isCurrent()) return;

        if (status === "SUBSCRIBED") {
          setRtStatus("SUBSCRIBED");
          stopPolling();
        } else if (status === "CLOSED") {
          setRtStatus("CLOSED");
          startPolling();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setRtStatus("ERROR");
          startPolling();
        }
      });

      const participantsChannel = supabase
        .channel(`live-room-participants-${roomId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'live_room_participants',
            filter: `room_id=eq.${roomId}`
          },
          async (payload) => {
            if (!isCurrent()) return;
            const userId = payload.new?.user_id;
            await loadActiveParticipants();
            if (!isCurrent()) return;

            let displayName = t("s2.liveRoom.defaultUser");
            let avatarUrl = null;

            if (userId) {
              const joinedUser =
                participantsMapRef.current?.[String(userId)] ||
                activeParticipantsRef.current.find(p => String(p.user_id) === String(userId)) ||
                null;

              let profileRow = null;
              if (!joinedUser) {
                const { data } = await supabase
                  .from('v_user_profile_public')
                  .select('id, name, avatar_url')
                  .eq('id', userId)
                  .limit(1)
                  .maybeSingle();
                profileRow = data;
              }

              displayName =
                joinedUser?.display_name ||
                joinedUser?.full_name ||
                joinedUser?.raw_profile?.name ||
                profileRow?.name ||
                t('s2.liveRoom.defaultUser');

              avatarUrl =
                joinedUser?.avatar_url ||
                joinedUser?.raw_profile?.avatar_url ||
                profileRow?.avatar_url ||
                null;
            }

            if (!isCurrent()) return;
            if (userId && (!user?.id || String(userId) !== String(user.id))) {
                void announceParticipantJoin({ user_id: userId, display_name: displayName, avatar_url: avatarUrl });
              }
            }
          )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'live_room_participants',
            filter: `room_id=eq.${roomId}`
          },
          async (payload) => {
            if (!isCurrent()) return;
            if (payload.new?.left_at === null && payload.old?.left_at !== null) {
              const userId = payload.new?.user_id;
              await loadActiveParticipants();
              if (!isCurrent()) return;

              let displayName = t("s2.liveRoom.defaultUser");
              let avatarUrl = null;

              if (userId) {
                const joinedUser =
                  participantsMapRef.current?.[String(userId)] ||
                  activeParticipantsRef.current.find(p => String(p.user_id) === String(userId)) ||
                  null;

                let profileRow = null;
                if (!joinedUser) {
                  const { data } = await supabase
                    .from('v_user_profile_public')
                    .select('id, name, avatar_url')
                    .eq('id', userId)
                    .limit(1)
                    .maybeSingle();
                  profileRow = data;
                }

                displayName =
                  joinedUser?.display_name ||
                  joinedUser?.full_name ||
                  joinedUser?.raw_profile?.name ||
                  profileRow?.name ||
                  t('s2.liveRoom.defaultUser');

                avatarUrl =
                  joinedUser?.avatar_url ||
                  joinedUser?.raw_profile?.avatar_url ||
                  profileRow?.avatar_url ||
                  null;
              }

              if (!isCurrent()) return;
            if (userId && (!user?.id || String(userId) !== String(user.id))) {
                void announceParticipantJoin({ user_id: userId, display_name: displayName, avatar_url: avatarUrl });
              }
            } else if (payload.new?.left_at || payload.new?.is_banned) {
              await loadActiveParticipants();
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'live_room_participants',
            filter: `room_id=eq.${roomId}`
          },
          async () => {
            if (!isCurrent()) return;
            await loadActiveParticipants();
          }
        )
        .subscribe();

      ownedChannels.add(participantsChannel);
      participantsChannelRef.current = participantsChannel;

      // Mic-seat changes already share the primary room channel above, whose
      // failure handler also enables polling. Do not subscribe a second time.

      const micRequestsChannel = supabase
        .channel(`live-room-mic-requests-${roomId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'live_room_mic_requests',
            filter: `room_id=eq.${roomId}`
          },
          async () => {
            if (!isCurrent()) return;
            await refreshMicRequestsState();
          }
        )
        .subscribe();

      ownedChannels.add(micRequestsChannel);
      micRequestsChannelRef.current = micRequestsChannel;

      const roomSongsChannel = supabase
        .channel(`live-room-songs-${roomId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'room_songs',
            filter: `room_id=eq.${roomId}`
          },
          async () => {
            try {
              await fetchPlaylist();
            } catch {}
          }
        )
        .subscribe();

      ownedChannels.add(roomSongsChannel);
      roomSongsChannelRef.current = roomSongsChannel;
    };

    run();

    return () => {
      active = false;
      mountedRef.current = false;
      retireChannelsRef.current = null;
      stopPolling();
      seatGlowTimersRef.current.forEach((timerId) => clearTimeout(timerId));
      seatGlowTimersRef.current.clear();
      if (largeGiftBannerTimerRef.current) {
        clearTimeout(largeGiftBannerTimerRef.current);
      }
      rtCleanupRef.current = Promise.all([rtCleanupRef.current, retireChannels(ownedChannels)]);
    };
  }, [roomId, user?.id]);



  useEffect(() => {
    if (!user?.id) return;
    const msgChannel = supabase
      .channel(`private_msgs_notif_${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'unread_messages',
          filter: `user_id=eq.${user.id}`,
        },
        async (payload) => {
          console.log('[MINI_CHAT_NOTIF_PAYLOAD]', payload);
          if (!payload?.new) return;

          if ((payload.new.unread_count || 0) <=
            (payload.old?.unread_count || 0)) return;

          const threadId = payload.new.thread_id;
          if (!threadId) return;

          const { data: threadData } = await supabase
            .from('threads')
            .select('user_a, user_b')
            .eq('id', threadId)
            .maybeSingle();

          console.log('[MINI_CHAT_NOTIF_THREAD]', threadData);

          if (!threadData) return;

          const senderId =
            String(threadData.user_a) === String(user.id)
              ? threadData.user_b
              : threadData.user_a;

          if (!senderId) return;

          const { data: profile } = await supabase
            .from('v_user_profile_public')
            .select('id, name, avatar_url')
            .eq("id", senderId)
            .maybeSingle();

          console.log('[MINI_CHAT_NOTIF_PROFILE]', profile);

          const { data: lastMsg } = await supabase
            .from('messages')
            .select('body')
            .eq('thread_id', threadId)
            .order('inserted_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          console.log('[MINI_CHAT_NOTIF_LAST_MSG]', lastMsg);

          if (String(lastMsg?.body || '').startsWith('SENT_GIFT_JSON:')) return;

          const notif = {
            senderId,
            senderName: profile?.name || t('s2.liveRoom.defaultUser'),
            senderAvatar: profile?.avatar_url || null,
            threadId,
            preview: String(lastMsg?.body || '').slice(0, 50),
          };


          // Check if this thread is muted
          const isMuted = localStorage.getItem(`muted_thread_${threadId}`) === 'true';
          if (isMuted) return; // Don't show notification if muted

          setInRoomMsgNotif(notif);
          console.log('[MINI_CHAT_NOTIF_SET]', notif);

          if (inRoomMsgTimerRef.current) {
            clearTimeout(inRoomMsgTimerRef.current);
          }
          inRoomMsgTimerRef.current = setTimeout(() => {
            setInRoomMsgNotif(null);
          }, 5000);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(msgChannel);
      if (inRoomMsgTimerRef.current) {
        clearTimeout(inRoomMsgTimerRef.current);
      }
    };
  }, [user?.id]);

  useEffect(() => {
    // Reset immediately and synchronously
    setInRoomChatMessages([]);
    setInRoomChatLoading(false);
    
    if (!inRoomChatOpen || !inRoomChatThreadId) return;
    
    setInRoomChatLoading(true);
    
    supabase
      .from('messages')
      .select('id, thread_id, sender_id, body, created_at')
      .eq('thread_id', inRoomChatThreadId)
      .eq('deleted_for_user_a', false)
      .eq('deleted_for_user_b', false)
      .order('created_at', { ascending: true })
      .limit(50)
      .then(({ data, error }) => {
        console.log('[MINI_CHAT_FETCH]', data?.length, error);
        setInRoomChatMessages(data || []);
        setInRoomChatLoading(false);
        setTimeout(() => {
          inRoomChatBottomRef.current?.scrollIntoView({ 
            behavior: 'auto' 
          });
        }, 150);
      });

    const channel = supabase
      .channel(`mini_chat_${inRoomChatThreadId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `thread_id=eq.${inRoomChatThreadId}`,
        },
        (payload) => {
          if (payload?.new) {
            setInRoomChatMessages((prev) => {
              const exists = prev.some((m) =>
                String(m.id) === String(payload.new.id)
              );
              if (exists) return prev;
              return [...prev, payload.new].sort((a, b) =>
                Number(a.id) - Number(b.id)
              );
            });
            setTimeout(() => {
              inRoomChatBottomRef.current?.scrollIntoView({
                behavior: 'smooth'
              });
            }, 50);
          }
        }
      )
      .subscribe();

    inRoomChatChannelRef.current = channel;

    return () => {
      if (inRoomChatChannelRef.current) {
        supabase.removeChannel(inRoomChatChannelRef.current);
        inRoomChatChannelRef.current = null;
      }
      setInRoomChatMessages([]);
    };
  }, [inRoomChatOpen, inRoomChatThreadId]);

  const sendInRoomChatMessage = async () => {
    const text = inRoomChatText.trim();
    if (!text || !inRoomChatThreadId || !user?.id) return;

    setInRoomChatSending(true);
    const savedText = text;
    setInRoomChatText('');

    try {
      console.log('[MINI_CHAT_SENDING]', {
        threadId: inRoomChatThreadId,
        userId: user?.id,
        text: savedText
      });

      const { data, error } = await supabase
        .from('messages')
        .insert({
          thread_id: inRoomChatThreadId,
          sender_id: user.id,
          body: savedText,
          created_at: new Date().toISOString(),
        })
        .select()
        .single();

      console.log('[MINI_CHAT_SEND]', data, error);

      if (error) throw error;

      if (data) {
        setInRoomChatMessages((prev) => {
          const exists = prev.some((m) =>
            String(m.id) === String(data.id)
          );
          if (exists) return prev;
          return [...prev, data].sort((a, b) =>
            Number(a.id) - Number(b.id)
          );
        });
        setTimeout(() => {
          inRoomChatBottomRef.current?.scrollIntoView({
            behavior: 'smooth'
          });
        }, 50);
      }

    } catch (err) {
      console.error('[MINI_CHAT_SEND_ERROR]', err);
      toast(err?.message || t('s2.liveRoom.failedSend'), 1400);
      setInRoomChatText(savedText);
    } finally {
      setInRoomChatSending(false);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined" || isMinimized) return undefined;

    const html = document.documentElement;
    const body = document.body;

    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;

    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";

    return () => {
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, [isMinimized]);

  const handleRepeatFloatingGift = async () => {
    if (!floatingRepeat || repeatSending) return;
    if (!isJoinedToRoom || !user?.id || !room?.id) {
      toast(t('s2.liveRoom.notInRoomError'), 1400);
      return;
    }

    const { gift, quantity, recipientMode, recipientId } = floatingRepeat;
    setRepeatSending(true);

    try {
      let targets = [];

      if (recipientMode === 'all') {
        targets = (activeParticipants || [])
          .filter((p) => !p?.is_demo_visitor && p?.user_id && String(p.user_id) !== String(user.id))
          .map((p) => p.user_id);
      } else if (recipientMode === 'mic') {
        targets = (seatedUsers || [])
          .filter((su) => !su?.is_demo_visitor && su?.user_id && String(su.user_id) !== String(user.id))
          .map((su) => su.user_id);
      } else if (recipientId && String(recipientId) !== String(user.id)) {
        const targetActive = (activeParticipants || []).find(
          (p) => !p?.is_demo_visitor && String(p.user_id || p.id) === String(recipientId)
        );
        if (!targetActive) {
          setFloatingRepeat(null);
          toast(t('s2.liveRoom.receiverLeftRoom'), 1400);
          return;
        }
        targets = [recipientId];
      }

      if (!targets.length) {
        toast(t('s2.liveRoom.noRecipientsFound'), 1400);
        return;
      }

      let sentCount = 0;
      const deliveredRecipients = [];
      const deliveredEventIds = [];
      let totalCoinsSpent = 0;

      for (const targetId of targets) {
        const { data, error } = await giftRequest(
          supabase,
          user.id,
          'frontend_send_live_room_gift',
          {
            p_room_id: room.id,
            p_receiver_id: targetId,
            p_gift_id: gift.id,
            p_message: null,
            p_quantity: quantity,
          }
        );

        if (error || !data?.success) {
          if (targets.length === 1) {
            toast(getLocalizedGiftError(error || data?.error), 1600);
          }
          continue;
        }
        sentCount += 1;
        deliveredRecipients.push(targetId);
        if (Array.isArray(data?.event_ids) && data.event_ids.length) {
          deliveredEventIds.push(...data.event_ids);
        } else if (data?.event_id) {
          deliveredEventIds.push(data.event_id);
        }
        totalCoinsSpent += Number(data?.total_coins_spent ?? (gift.cost || 0) * quantity);
      }

      if (sentCount > 0) {
        const { data: walletData } = await supabase
          .from('wallets').select('coins')
          .eq('user_id', user.id).maybeSingle();
        if (walletData) setUserWalletCoins(walletData.coins || 0);

        if (channelRef.current) {
          const myParticipant = participantsMap[user.id];
          const primaryTargetId = deliveredRecipients[0] || recipientId || null;
          const receiverProfile = primaryTargetId ? participantsMap[primaryTargetId] : null;
          const batchId =
            crypto.randomUUID?.() ||
            `repeat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          const totalQuantity = quantity * sentCount;

          await channelRef.current.send({
            type: 'broadcast',
            event: 'gift_sent',
            payload: {
              batch_id: batchId,
              event_id: deliveredEventIds[0] || null,
              event_ids: deliveredEventIds,
              room_id: roomId,
              sender_id: user.id,
              sender_name: myParticipant?.name || myParticipant?.display_name || t('s2.liveRoom.defaultUser'),
              sender_avatar: myParticipant?.avatar_url || null,
              receiver_id: primaryTargetId,
              receiver_name:
                recipientMode === 'all'
                  ? t('s2.liveRoom.everyone')
                  : recipientMode === 'mic'
                    ? t('s2.liveRoom.everyoneOnMic')
                    : receiverProfile?.name || receiverProfile?.display_name || t('s2.liveRoom.defaultUser'),
              receiver_avatar: receiverProfile?.avatar_url || null,
              is_to_all: recipientMode === 'all',
              recipient_mode: recipientMode || (targets.length > 1 ? 'all' : 'specific'),
              recipient_ids: deliveredRecipients,
              recipient_count: deliveredRecipients.length,
              gift_id: gift.id,
              gift_code: gift.code || null,
              gift_name: getGiftDisplayName(gift),
              gift_icon: gift.icon_url,
              gift_animation_url: gift.animation_asset_url,
              animation_asset_url: gift.animation_asset_url,
              animation_asset_type: gift.animation_asset_type || null,
              animation_duration_ms: gift.animation_duration_ms,
              gift_animation_type: gift.animation_type || null,
              display_size: gift.display_size || null,
              effect_level: gift.effect_level || null,
              cost: gift.cost || 0,
              show_in_room_overlay: gift.show_in_room_overlay,
              show_in_room_chat: gift.show_in_room_chat,
              show_in_global_ticker: Boolean(gift.show_in_global_ticker),
              sound_key: gift.sound_key || null,
              repeat_sound: shouldPlayGiftRepeatSound(gift),
              is_repeat: true,
              metadata: gift.metadata || null,
              quantity: totalQuantity,
              unit_quantity: quantity,
              coins_spent: totalCoinsSpent,
              ts: Date.now(),
            },
          });

          if (deliveredEventIds[0]) {
            await channelRef.current.send({
              type: 'broadcast',
              event: 'gift',
              payload: {
                event_id: deliveredEventIds[0],
                event_ids: deliveredEventIds,
                room_id: roomId,
                sender_id: user.id,
                quantity,
                ts: Date.now(),
              },
            });
          }
        }

        if (pkSessionRef.current?.status === 'live') {
          schedulePkScoreSync(pkSessionRef.current.id, 80);
        }
        if (showLeaderboard) {
          scheduleLeaderboardRefresh(200);
        }
        if (floatingRepeatTimerRef.current) {
          clearTimeout(floatingRepeatTimerRef.current);
        }
        floatingRepeatTimerRef.current = setTimeout(() => {
          setFloatingRepeat(null);
        }, 10000);
      }
    } catch (err) {
      console.error('[REPEAT_GIFT_ERROR]', err);
      toast(getLocalizedGiftError(err), 1400);
    } finally {
      setRepeatSending(false);
    }
  };

  // ==========================================
  // 8. Early Returns
  // ==========================================
  if (loading) {
    if (isMinimized) {
      return <div className="hidden pointer-events-none" aria-hidden="true" />;
    }
    return (
      <div className="fixed inset-0 z-40 w-screen h-[100dvh] max-h-[100dvh] overflow-hidden overscroll-none bg-[#090d1a] flex flex-col items-center justify-center p-6">
        <div className="bg-white border rounded-xl p-10 flex items-center justify-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-slate-600">{t("s2.liveRoom.loadingRoom")}</span>
        </div>
      </div>
    );
  }

  if (!room || (accessDeniedMessage && !showJoinPinModal)) {
    if (isMinimized) {
      return <div className="hidden pointer-events-none" aria-hidden="true" />;
    }
    return (
      <div className="fixed inset-0 z-40 w-screen h-[100dvh] max-h-[100dvh] overflow-hidden overscroll-none bg-[#090d1a] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white border border-rose-200 rounded-2xl p-6 text-center shadow-sm space-y-4">
          <div className="text-rose-700 font-semibold text-sm">
            {accessDeniedMessage || t("s2.liveRoom.roomNotFound")}
          </div>
          <Button
            variant="outline"
            className="w-full"
            onClick={() => navigate("/rooms", { replace: true })}
          >
            {t("s2.liveRoom.backToRooms")}
          </Button>
        </div>
      </div>
    );
  }

  // ==========================================
  // 9. Render Variables
  // ==========================================
  const isSelfCard = !!(user?.id && selectedUserId && String(user.id) === String(selectedUserId));
  const isTargetOwner = !!(selectedUserId && room?.owner_user_id && String(selectedUserId) === String(room.owner_user_id));
  const canShowOwnerTools = canModerate && !isSelfCard && (isOwner || !isTargetOwner);

  const cardName = selectedUserProfile?.name || selectedUserProfile?.display_name || selectedUserProfile?.full_name || t("s2.liveRoom.defaultUser");
  const cardAvatar = selectedUserProfile?.avatar_url || FALLBACK_AVATAR;
  const cardVip = isVipActive(selectedUserProfile);
  const cardVerified = !!selectedUserProfile?.verified;
  const cardPlan = selectedUserProfile?.plan || "free";
  const cardIsMod = !!selectedUserIsMod;
  const cardAge = selectedUserProfile?.age ?? null;
  const cardGender = selectedUserProfile?.gender ?? null;
  const cardCountry = selectedUserProfile?.country ?? null;
  const cardLiving = selectedUserProfile?.living_in ?? null;
  const cardOcc = selectedUserProfile?.occupation ?? null;

  const targetMute = selectedUserId ? mutesMap.get(selectedUserId) : null;
  const targetMutedActive =
    !!targetMute?.is_active && (!targetMute?.muted_until || new Date(targetMute.muted_until).getTime() > Date.now());

  const myMute = user?.id ? mutesMap.get(user.id) : null;
  const myMutedActive =
    !!myMute?.is_active && (!myMute?.muted_until || new Date(myMute.muted_until).getTime() > Date.now());

  const seatMenuSeatLocked = !!effectiveSeats.find(s => s.seat_no === seatMenuSeatNo)?.locked;

  const myIncomingInvites = (myMicInvites || []).filter(invite =>
    String(invite.user_id) === String(user?.id) &&
    String(invite.status || '').toLowerCase() === 'pending' &&
    String(invite.note || '').startsWith('invite|')
  );

  // ==========================================
  // 10. Return JSX
  // ==========================================

  if (showJoinPinModal && room?.is_locked && !canManageSettings) {
    if (isMinimized) {
      return <div className="hidden pointer-events-none" aria-hidden="true" />;
    }
    const submitPinJoin = async () => {
      if (!/^\d{4}$/.test(joinPinInput)) {
        setJoinPinError(t("s2.liveRoom.enterValid4DigitPin"));
        return;
      }
      setJoinPinError("");
      await ensureJoinedToRoom(joinPinInput, room);
    };

    return (
      <div className="fixed inset-0 z-40 w-screen h-[100dvh] max-h-[100dvh] overflow-hidden overscroll-none bg-[#090d1a] flex items-center justify-center p-4">
        <div className="fixed inset-0 bg-black/65" />
        <div className="relative w-full max-w-sm bg-white rounded-2xl shadow-xl border p-5">
          <div className="text-4xl text-center">🔒</div>
          <div className="text-lg font-semibold text-slate-900 text-center mt-2">{t("s2.liveRoom.roomLockedTitle")}</div>
          <p className="mt-1.5 text-xs text-slate-500 text-center leading-relaxed">
            {t("s2.liveRoom.lockedRoomInviteHint")}
          </p>

          <input
            type="text"
            inputMode="numeric"
            autoFocus
            maxLength={4}
            value={joinPinInput}
            onChange={(e) => {
              setJoinPinInput(String(e.target.value || "").replace(/\D/g, "").slice(0, 4));
              setJoinPinError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submitPinJoin();
              }
            }}
            placeholder={t("s2.liveRoom.enter4DigitPin")}
            className="mt-4 w-full border rounded-xl px-3 py-2 text-sm text-center tracking-[0.4em] font-semibold"
          />

          {joinPinError ? (
            <div className="mt-2 text-sm text-red-600 text-center">{joinPinError}</div>
          ) : null}

          <div className="mt-4 flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => navigate("/rooms", { replace: true })}
            >
              {t("s2.liveRoom.cancel")}
            </Button>
            <Button
              type="button"
              className="flex-1"
              onClick={submitPinJoin}
            >
              {t("s2.liveRoom.enter")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <GiftAudioProvider surface="room" contextId={roomId} isHost={isOwner} userId={user?.id}>
    <div
      className={
        isMinimized
          ? "hidden pointer-events-none"
          : "fixed inset-0 z-40 w-screen h-[100dvh] max-h-[100dvh] overflow-hidden overscroll-none bg-[#090d1a] flex flex-col"
      }
      aria-hidden={isMinimized ? "true" : undefined}
      style={{
        backgroundImage: room?.background_url && !isVideoBackground(room.background_url) && !roomBackgroundMediaFailed ? `url(${resolveRoomBackgroundUrl(room.background_url)})` : undefined,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      }}>
      <style>{SPARKLE_CSS}</style>
      <RoomCoverReminder room={room} userId={user?.id} onChoose={() => setShowSettings(true)} />
      {inRoomMsgNotif && (
        <div className="fixed top-16 left-2 right-2 z-[95] animate-in slide-in-from-top duration-300">
          <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-white/20 p-3 flex items-center gap-3 max-w-sm mx-auto">
            <img
              src={inRoomMsgNotif.senderAvatar || FALLBACK_AVATAR}
              onError={(e) => {
                e.currentTarget.src = FALLBACK_AVATAR;
              }}
              alt={inRoomMsgNotif.senderName}
              className="w-10 h-10 rounded-full object-cover border-2 border-slate-200 shrink-0"
            />

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-xs font-black text-slate-900 truncate">
                  {inRoomMsgNotif.senderName}
                </span>
                <span className="text-[10px] text-slate-400 shrink-0">
                  • {t("s2.liveRoom.privateMessage")}
                </span>
              </div>
              <div className="text-xs text-slate-600 truncate mt-0.5">
                {inRoomMsgNotif.preview || t("s2.liveRoom.sentYouMessage")}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => {
                  console.log('[MINI_CHAT_OPEN]', {
                    threadId: inRoomMsgNotif.threadId,
                    senderId: inRoomMsgNotif.senderId,
                  });
                  setInRoomChatOpen(false);
                  setInRoomChatMessages([]);
                  setInRoomChatThreadId(null);
                  
                  setTimeout(() => {
                    setInRoomChatThreadId(inRoomMsgNotif.threadId);
                    setInRoomChatUser({
                      id: inRoomMsgNotif.senderId,
                      name: inRoomMsgNotif.senderName,
                      avatar: inRoomMsgNotif.senderAvatar,
                    });
                    setInRoomChatOpen(true);
                    setInRoomMsgNotif(null);
                  }, 50);
                }}
                className="px-2 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-bold"
              >
                {t("s2.liveRoom.reply")}
              </button>
              <button
                onClick={() => setInRoomMsgNotif(null)}
                className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 hover:bg-slate-200"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      )}
      {inRoomChatOpen && inRoomChatThreadId && (
        <div key={inRoomChatThreadId} className="fixed inset-0 z-[95]">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => {
              setInRoomChatOpen(false);
              setInRoomChatMessages([]);
              setInRoomChatThreadId(null);
              setInRoomChatUser(null);
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 top-20 bg-white rounded-t-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b flex items-center justify-between shrink-0 bg-white">
              <div className="flex items-center gap-3">
                <img
                  src={inRoomChatUser?.avatar || FALLBACK_AVATAR}
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_AVATAR;
                  }}
                  alt={inRoomChatUser?.name}
                  className="w-9 h-9 rounded-full object-cover border"
                />
                <div>
                  <div className="font-bold text-slate-900 text-sm">
                    {inRoomChatUser?.name}
                  </div>
                  <div className="text-[10px] text-emerald-500 font-medium">
                    🔒 {t("s2.liveRoom.privateMessage")}
                  </div>
                </div>
              </div>
              <button
                onClick={() => {
                  setInRoomChatOpen(false);
                  setInRoomChatMessages([]);
                  setInRoomChatThreadId(null);
                  setInRoomChatUser(null);
                }}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
              {inRoomChatLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                </div>
              ) : inRoomChatMessages.length === 0 ? (
                <div className="text-center text-slate-400 text-sm py-8">
                  {t("s2.liveRoom.noMessagesYetSayHi")}
                </div>
              ) : (
                inRoomChatMessages.map((msg) => {
                  const isMe = String(msg.sender_id) === String(user?.id);
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}
                    >
                      <div className={`max-w-[75%] px-3 py-2 rounded-2xl text-sm ${
                        isMe
                          ? 'bg-slate-900 text-white rounded-br-sm'
                          : 'bg-white text-slate-900 border rounded-bl-sm shadow-sm'
                      }`}>
                        {msg.body}
                        <div className={`text-[10px] mt-1 ${
                          isMe ? 'text-white/50' : 'text-slate-400'
                        }`}>
                          {new Date(msg.created_at).toLocaleTimeString(i18n.resolvedLanguage || i18n.language || undefined, {
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={inRoomChatBottomRef} />
            </div>

            <div className="px-3 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] border-t bg-white flex items-center gap-2 shrink-0">
              <input
                type="text"
                value={inRoomChatText}
                onChange={(e) => setInRoomChatText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendInRoomChatMessage();
                  }
                }}
                placeholder={t("s2.liveRoom.typeMessagePlaceholder")}
                className="flex-1 bg-slate-100 rounded-full px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-slate-300"
              />
              <button
                onClick={sendInRoomChatMessage}
                disabled={!inRoomChatText.trim() || inRoomChatSending}
                className="w-9 h-9 rounded-full bg-slate-900 text-white flex items-center justify-center shrink-0 disabled:opacity-40 transition active:scale-95"
              >
                {inRoomChatSending
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : <Send className="w-4 h-4" />
                }
              </button>
            </div>
          </div>
        </div>
      )}
      {!isMinimized && room?.background_url && isVideoBackground(room.background_url) && !roomBackgroundMediaFailed ? (
        <video
          ref={bgVideoRef}
          src={resolveRoomBackgroundUrl(room.background_url)}
          className="fixed inset-0 w-full h-full object-cover pointer-events-none z-0 transition-opacity duration-300"
          style={{
            opacity: spinStageExpanded ? 0 : bgVisible ? 1 : 0,
            visibility: spinStageExpanded ? 'hidden' : 'visible',
            transition: 'opacity 0.3s ease',
          }}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          onError={() => setRoomBackgroundMediaFailed(true)}
        />
      ) : null}
      {room?.background_url ? (
        <div
          className={`fixed inset-0 pointer-events-none z-0 ${
            spinStageExpanded && isVideoBackground(room.background_url)
              ? 'bg-slate-950/90'
              : 'bg-black/45'
          }`}
          style={{ opacity: bgVisible ? 1 : 0, transition: 'opacity 0.3s ease' }}
        />
      ) : null}
      {!room?.background_url || roomBackgroundMediaFailed ? (
        <div
          data-testid="room-default-dark-backdrop"
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-0"
          style={{
            background:
              'radial-gradient(ellipse 85% 58% at 50% 16%, rgba(49, 46, 129, 0.42) 0%, rgba(15, 23, 42, 0.94) 56%, #060913 100%), linear-gradient(180deg, #0d1326 0%, #090d1a 54%, #060913 100%)',
          }}
        />
      ) : null}
      {!isMinimized && stageState.active?.kind === 'gift' && (
        <Suspense fallback={null}>
          <GiftPresentation
            key={stageState.active.id}
            gift={stageState.active.payload}
            surface="room"
            onComplete={() => handleStageItemComplete(stageState.active?.id)}
          />
        </Suspense>
      )}
      {!isMinimized && stageState.active?.kind === 'vehicle' && (
        <Suspense fallback={null}>
          <VehicleEntranceOverlay
            key={stageState.active.id}
            entrance={stageState.active.payload}
            appearance={roomAppearanceMap?.[String(stageState.active.payload.user_id)] || null}
            paused={spinStageExpanded || isMinimized}
            onComplete={() => handleStageItemComplete(stageState.active?.id)}
          />
        </Suspense>
      )}

      {!isMinimized && <RoomFloatingHearts ref={roomHeartsRef} />}

      <div className="relative z-10 flex flex-col h-full overflow-hidden">
      <RoomHeader
        room={room}
        showGiftAudioPill
        roomLikeCount={roomLikeCount}
        onRoomHeartTap={handleRoomHeartTap}
        isRoomEngagementManager={isRoomHostOrMod}
        hostUser={hostUser}
        setLeaveRoomOpen={setLeaveRoomOpen}
        onLeave={() => setLeaveRoomOpen(true)}
        onMinimize={handleMinimizeRoom}
        openUserCard={openUserCard}
        copyRoomId={copyRoomId}
        isFollowingRoom={isFollowingRoom}
        followsCount={followsCount}
        toggleFollowRoom={toggleFollowRoom}
        onOpenFollowersModal={() => setShowFollowersModal(true)}
        currentPeopleRanked={currentPeopleRanked}
        setShowPeople={setShowPeople}
        canModerate={canModerate}
        pendingRequests={pendingRequests}
        setRequestsOpen={setRequestsOpen}
        pkSession={pkSession}
        pkBusy={pkBusy}
        setShowPkModal={setShowPkModal}
        setShowLeaderboard={setShowLeaderboard}
        showMusicPanel={showMusicPanel}
        setShowMusicPanel={setShowMusicPanel}
        musicPlaying={musicPlaying}
        openSettings={openSettings}
        myIncomingInvites={myIncomingInvites}
        handleAcceptMyInvite={handleAcceptMyInvite}
        handleRejectMyInvite={handleRejectMyInvite}
        largeGiftBanner={largeGiftBanner}
        onLargeGiftBannerClick={(banner) => {
          const targetRoomId = banner?.roomId || banner?.room_id;
          const targetBroadcastId = banner?.broadcastId || banner?.broadcast_id;
          if (!targetRoomId && targetBroadcastId) {
            navigate(`/live/${targetBroadcastId}`);
            return;
          }
          if (!targetRoomId || String(targetRoomId) === String(roomId)) return;
          const subjectName = isGameWinBanner(banner)
            ? resolveGameBannerParts(t, banner, i18n.language).subjectName
            : banner.senderName;
          setRoomJumpTarget({
            roomId: targetRoomId,
            senderName: subjectName || t("s2.liveRoom.defaultUser"),
            senderAvatar: banner.senderAvatar || null,
            message: formatBannerJumpMessage(t, banner, i18n.language),
          });
          setShowRoomJoinConfirm(true);
        }}
        activeGlobalMsg={activeGlobalMsg}
        pauseBackdropBlur={spinStageExpanded}
        onGlobalMsgClick={() => {
          const targetRoomId = activeGlobalMsg?.room_id || activeGlobalMsg?.roomId;
          if (!targetRoomId || String(targetRoomId) === String(roomId)) return;
          setRoomJumpTarget({
            roomId: targetRoomId,
            senderName: activeGlobalMsg.senderName || t("s2.liveRoom.defaultUser"),
            senderAvatar: activeGlobalMsg.senderAvatar || null,
            message: activeGlobalMsg.message || "",
          });
          setShowRoomJoinConfirm(true);
        }}
      />

      <VoiceConnectionStatus status={voiceStatus} error={voiceError} onRetry={startVoice} audioBlocked={voiceAudioBlocked} pauseBackdropBlur={spinStageExpanded} onEnableAudio={async () => {
        const currentRoom = livekitRoomRef.current;
        if (!currentRoom) return;
        try { await currentRoom.startAudio(); }
        catch { toast(t('s2.liveRoom.audioCouldNotStart'), 3000); }
        finally { if (livekitRoomRef.current === currentRoom) setVoiceAudioBlocked(!currentRoom.canPlaybackAudio); }
      }} />

      {showMusicPanel && (
        <Suspense fallback={null}>
          <RoomMusicPanel
            setShowMusicPanel={setShowMusicPanel}
            playlist={playlist}
            musicPlaying={musicPlaying}
            currentSongIndex={currentSongIndex}
            activeTrack={activeLicensedTrack}
            canModerate={canModerate}
            playSong={playSong}
            playLicensedTrack={playLicensedTrack}
            pauseRoomMusic={pauseRoomMusic}
            resumeRoomMusic={resumeRoomMusic}
            seekRoomMusic={seekRoomMusic}
            stopMusic={stopMusic}
            musicProgress={musicProgress}
            roomMusicPlayer={roomMusicPlayer}
            musicVolume={musicVolume}
            changeMusicVolume={changeMusicVolume}
            addLicensedTrackToPlaylist={handleAddLicensedTrack}
            addingTrackUrl={addingTrackUrl}
            setMusicPlaying={setMusicPlaying}
            moveSong={moveSong}
            deleteSong={deleteSong}
            roomId={roomId}
          />
        </Suspense>
      )}

      <div
        className="relative flex-1 min-h-0 flex flex-col bg-transparent sm:border sm:rounded-xl sm:mx-4 sm:mb-4 overflow-hidden"
        data-testid="room-screen-tap-surface"
        onPointerDown={handleRoomStagePointerDown}
        onClick={handleRoomStageClick}
      >

        {err ? (
          <div
            role="alert"
            data-testid="room-error-banner"
            className="shrink-0 px-4 py-2 text-sm border-b bg-rose-50 text-rose-700 flex items-center justify-between gap-3"
          >
            <span className="min-w-0 flex-1">{err}</span>
            <button
              type="button"
              data-testid="room-error-dismiss"
              onClick={clearErr}
              aria-label={t("common.close", { defaultValue: "Close" })}
              className="shrink-0 inline-flex items-center justify-center w-6 h-6 rounded-full text-rose-600 hover:bg-rose-100 transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}
        {successMsg ? (
          <div className="shrink-0 px-4 py-2 text-sm border-b bg-emerald-50 text-emerald-700">
            {successMsg}
          </div>
        ) : null}

        {pkSession ? (
          <PkHudCard
            pkSession={pkSession}
            pkScores={pkScores}
            pkSideA={pkSideA}
            pkSideB={pkSideB}
            pkRemainingLabel={pkRemainingLabel}
            pkRemainingMs={pkRemainingMs}
            mvpA={livePkMvps.A[0] || null}
            mvpB={livePkMvps.B[0] || null}
            canModerate={canModerate}
            pkBusy={pkBusy}
            onStartPendingPk={(mins) => void confirmStartPkSession(pkSession?.id, mins)}
            onCancelPk={() => void confirmCancelPkSession(pkSession?.id)}
            onFinishPk={handleFinishPkNow}
            onOpenUserCard={openUserCard}
            onSendGiftToUser={openGiftPanelForUser}
            fallbackAvatar={FALLBACK_AVATAR}
          />
        ) : null}

        <div className="shrink-0 px-2 sm:px-3 pt-1.5 flex items-center justify-start z-20 empty:hidden">
          <VoiceRoomPromoMissionPill
            roomId={roomId}
            currentUserId={user?.id}
            onRefreshWallet={handlePromoMissionWalletRefresh}
          />
        </div>

        <div className="flex-1 min-h-0 flex flex-col lg:flex-row relative overflow-hidden">
          <RoomSeats
            loading={loading}
            effectiveSeats={effectiveSeats}
            user={user}
            mutedUsers={mutedUsers}
            activeSpeakers={activeSpeakers}
            pkUserSideMap={pkUserSideMap}
            canModerate={canModerate}
            canDirectSeatManage={isRoomHostOrMod}
            isOwner={isOwner}
            room={room}
            pauseBackdropBlur={spinStageExpanded || (isMobileViewport && Boolean(room?.background_url && isVideoBackground(room.background_url) && !roomBackgroundMediaFailed))}
            micSeatRefs={micSeatRefs}
            removeFromMic={removeFromMic}
            leaveMySeat={leaveMySeat}
            leaveSeatPending={leaveSeatPending}
            toggleMicMute={toggleMicMute}
            isMicMuted={isMicMuted}
            micChangePending={micChangePending}
            openSeatMenu={openSeatMenu}
            openUserCard={openUserCard}
            toast={toast}
            micMode={micMode}
            takeSeat={takeSeat}
            requestMic={requestMic}
            myPendingRequest={myPendingRequest}
            onCancelMicRequest={cancelMicRequest}
            renderRoleBadge={renderRoleBadge}
            micGiftTotals={micGiftTotals}
            micGiftTotalsReady={micGiftTotalsReady}
            seatEmojiEffects={seatEmojiEffects}
            appearanceMap={roomAppearanceMap}
            activeGiftSeats={activeGiftSeats}
          />

          {/* Side action column (raised above gift repeat pill clearance) */}
          <div
            data-testid="room-side-actions"
            className="absolute end-2 sm:end-3 bottom-[calc(env(safe-area-inset-bottom,0px)+8.75rem)] z-30 flex flex-col gap-2"
          >
            {/* Follow */}
            <button
              onClick={toggleFollowRoom}
              className="flex flex-col items-center gap-0.5 group"
              title={isFollowingRoom ? t('s2.liveRoom.unfollowRoom') : t('s2.liveRoom.followRoom')}
            >
              <div className={`w-10 h-10 rounded-full flex items-center justify-center text-xl transition active:scale-90 shadow-lg ${
                isFollowingRoom
                  ? 'bg-rose-500 text-white shadow-rose-500/40'
                  : spinStageExpanded
                    ? 'bg-slate-900/70 border border-white/20 text-white/85'
                    : 'bg-white/15 backdrop-blur-sm border border-white/20 text-white/80'
              }`}>
                {isFollowingRoom ? '❤️' : '🤍'}
              </div>
              <span className="text-white/60 text-[9px] font-bold">
                {followsCount > 0 ? followsCount : ''}
              </span>
            </button>

            {/* Music */}
            <button
              onClick={() => setShowMusicPanel(true)}
              className={`w-10 h-10 rounded-full flex items-center justify-center text-xl transition active:scale-90 shadow-lg ${
                musicPlaying
                  ? spinStageExpanded
                    ? 'bg-emerald-500 text-white'
                    : 'bg-emerald-500 text-white shadow-emerald-500/40 animate-pulse'
                  : spinStageExpanded
                    ? 'bg-slate-900/70 border border-white/20 text-white/85'
                    : 'bg-white/15 backdrop-blur-sm border border-white/20 text-white/80'
              }`}
              title={t('s2.liveRoom.licensedMusicSfx')}
            >
              🎵
            </button>

            {/* Games */}
            <button
              onClick={() => {
                if (activeSpinSession?.id) {
                  openSpinStage();
                  return;
                }
                if (activeRaceSession?.id) {
                  openRaceStage();
                  return;
                }
                if (activeLudoSession?.id) {
                  openLudoStage();
                  return;
                }
                if (activeTriviaSession?.id) {
                  openTriviaStage();
                  return;
                }
                setShowGamesLobby(true);
              }}
              className={`w-10 h-10 rounded-full flex items-center justify-center text-xl transition active:scale-90 shadow-lg ${
                activeSpinSession
                  ? 'bg-amber-500/90 text-white shadow-amber-500/40 ring-2 ring-amber-300/70'
                  : activeRaceSession
                    ? 'bg-emerald-500/90 text-white shadow-emerald-500/40 ring-2 ring-emerald-300/70'
                    : activeLudoSession
                      ? 'bg-rose-500/90 text-white shadow-rose-500/40 ring-2 ring-rose-300/70'
                      : activeTriviaSession
                        ? 'bg-violet-500/90 text-white shadow-violet-500/40 ring-2 ring-violet-300/70'
                        : spinStageExpanded
                          ? 'bg-slate-900/70 border border-white/20 text-white/85'
                          : 'bg-white/15 backdrop-blur-sm border border-white/20 text-white/80'
              }`}
              title={
                activeSpinSession
                  ? t('s2.spinGame.title')
                  : activeRaceSession
                    ? t('s2.raceGame.title')
                    : activeLudoSession
                      ? t('s2.ludoGame.title')
                      : activeTriviaSession
                        ? t('s2.gamesLobby.triviaName')
                        : t('s2.liveRoom.games')
              }
            >
              {activeSpinSession ? (
                <SpinWheelIcon className="w-7 h-7" live flat />
              ) : activeRaceSession ? (
                <RaceGameIcon className="w-7 h-7" live />
              ) : activeLudoSession ? (
                <LudoGameIcon className="w-7 h-7" live />
              ) : activeTriviaSession ? (
                <TriviaGameIcon className="w-7 h-7" live />
              ) : (
                '🎮'
              )}
            </button>
          </div>

          <RoomChat
            chatScrollRef={chatScrollRef}
            chatBottomRef={chatBottomRef}
            visibleMessages={visibleMessages}
            onUserScrolledUpChange={(isScrolledUp) => {
              userScrolledUpRef.current = isScrolledUp;
            }}
            participantsMap={participantsMap}
            moderatorsMap={moderatorsMap}
            openUserCard={openUserCard}
            renderRoleBadge={renderRoleBadge}
            lastSentGift={lastSentGift}
            showRepeatButton={showRepeatButton}
            handleRepeatLastGift={handleRepeatLastGift}
            floatingRepeat={floatingRepeat}
            onRepeatFloatingGift={handleRepeatFloatingGift}
            onDismissFloatingRepeat={() => setFloatingRepeat(null)}
            giftPanelOpen={giftPanelOpen}
            getGiftDisplayName={getGiftDisplayName}
            isJoinedToRoom={isJoinedToRoom}
            repeatSending={repeatSending}
            myMutedActive={myMutedActive}
            effectiveSeats={effectiveSeats}
            user={user}
            toggleMicMute={toggleMicMute}
            isMicMuted={isMicMuted}
            micChangePending={micChangePending}
            voiceConnecting={voiceStatus === "connecting"}
            requestMic={requestMic}
            myPendingRequest={myPendingRequest}
            onCancelMicRequest={cancelMicRequest}
            text={text}
            setText={setText}
            sendText={sendText}
            openGiftPanelForAll={openGiftPanelForAll}
            sending={sending}
            canModerate={canModerate}
            canDirectTakeMic={isRoomHostOrMod}
            room={room}
            showEmojiPanel={showEmojiPanel}
            setShowEmojiPanel={setShowEmojiPanel}
            sendRoomEmoji={sendRoomEmoji}
            chatEmojiEffects={chatEmojiEffects}
            activeFilter={activeFilter}
            showFilterPanel={showFilterPanel}
            setShowFilterPanel={setShowFilterPanel}
            changeVoiceFilter={changeVoiceFilter}
            isOnSeat={effectiveSeats.some(s => s.user_id && String(s.user_id) === String(user?.id))}
            isGlobalMsgMode={isGlobalMsgMode}
            setIsGlobalMsgMode={setIsGlobalMsgMode}
            globalMsgText={globalMsgText}
            setGlobalMsgText={setGlobalMsgText}
            sendingGlobalMsg={sendingGlobalMsg}
            sendGlobalMessage={sendGlobalMessage}
            showTemplates={showTemplates}
            setShowTemplates={setShowTemplates}
            globalMsgCooldown={globalMsgCooldown}
            globalMsgCooldownSeconds={globalMsgCooldownSeconds}
            onOpenSpinGame={() => setShowGamesLobby(true)}
            activeSpinSession={activeSpinSession}
            pauseWelcomeAnim={spinStageExpanded}
            pauseBackdropBlur={spinStageExpanded || (isMobileViewport && Boolean(room?.background_url && isVideoBackground(room.background_url) && !roomBackgroundMediaFailed))}
            externalAppearanceMap={roomAppearanceMap}
            settledCoinDrops={coinDrops.settledDrops}
            coinDropTierConfigs={coinDropTierConfigs}
            onOpenCoinDropDetails={coinDrops.setSelectedDropId}
          />
        </div>

      </div>
      
      {(() => {
        if (
          showPeople ||
          seatMenuOpen ||
          showSettings ||
          requestsOpen ||
          leaveRoomOpen ||
          showLeaderboard ||
          showPkModal ||
          pkResultOpen ||
          isUserCardOpen ||
          inviteOpen
        ) {
          roomModalsActivatedRef.current = true;
        }
        return roomModalsActivatedRef.current ? (
          <Suspense fallback={null}>
            <RoomModals
              userCoins={userWalletCoins}
              onCoinsUpdated={handleRefreshRoomWallet}
              appearanceMap={roomAppearanceMap}
        activeFilter={activeFilter}
        changeVoiceFilter={changeVoiceFilter}
        onBackgroundChanged={handleBackgroundChanged}
        onRoomUpdated={(patch) => {
          if (!patch) return;
          if (patch.mic_mode) {
            setMicMode(String(patch.mic_mode).toLowerCase() === "open" ? "open" : "requests");
          }
          setRoom((prev) => (prev ? { ...prev, ...patch } : prev));
        }}
        onUpdateRoomSettings={handleUpdateRoomSettings}
        onSetMicMode={setRoomMicMode}
        onSetRoomPin={handleSetRoomPin}
        onCreateDirectInvite={handleCreateDirectInvite}
        onRevokeDirectInvites={handleRevokeDirectInvites}
        isVIP={isVipActive(currentUserProfile)}
        hasAnimatedBackgroundAccess={user?.features?.background_video === true}
        handleResetMicGiftCounters={handleResetMicGiftCounters}
        handleClearChat={handleClearChat}
        onLockRoom={handleLockRoom}
        onUnlockRoom={handleUnlockRoom}
        showPeople={showPeople}
        setRoom={setRoom}
        setShowPeople={setShowPeople}
        currentPeopleRanked={currentPeopleRanked}
        openUserCard={openUserCard}
        seatMenuOpen={seatMenuOpen}
        closeSeatMenu={closeSeatMenu}
        effectiveSeats={effectiveSeats}
        user={user}
        seatMenuSeatNo={seatMenuSeatNo}
        setSeatMenuSeatNo={setSeatMenuSeatNo}
        canModerate={canModerate}
        canManageSettings={canManageSettings}
        isRoomAdmin={isRoomAdmin}
        isStaff={isStaff}
        roomRole={effectiveRole}
        micMode={micMode}
        toggleMicMute={toggleMicMute}
        isMicMuted={isMicMuted}
        micChangePending={micChangePending}
        leaveMySeat={leaveMySeat}
        inviteOnlyMode={inviteOnlyMode}
        setInviteOnlyMode={setInviteOnlyMode}
        inviteTargetUserId={inviteTargetUserId}
        setInviteTargetUserId={setInviteTargetUserId}
        inviteOpen={inviteOpen}
        setInviteOpen={setInviteOpen}
        takeMicSeat={takeMicSeat}
        moveMicSeat={moveMicSeat}
        setSeatLocked={setSeatLocked}
        seatMenuSeatLocked={seatMenuSeatLocked}
        activeParticipants={activeParticipants}
        inviteUserToMic={inviteUserToMic}
        toast={toast}
        toastSuccess={toastSuccess}
        showSettings={showSettings}
        closeSettings={closeSettings}
        settingsTab={settingsTab}
        setSettingsTab={setSettingsTab}
        onToggleChat={handleToggleChat}
        openBansTab={openBansTab}
        room={room}
        hostUser={hostUser}
        isOwner={isOwner}
        roomAvatarInputRef={roomAvatarInputRef}
        handleRoomAvatarUpload={handleRoomAvatarUpload}
        roomAvatarUploading={roomAvatarUploading}
        roomAvatarVipInputRef={roomAvatarVipInputRef}
        handleRoomAvatarVipUpload={handleRoomAvatarVipUpload}
        roomAvatarVipUploading={roomAvatarVipUploading}
        roomBackgroundInputRef={roomBackgroundInputRef}
        handleRoomBackgroundUpload={handleRoomBackgroundUpload}
        roomBackgroundVipInputRef={roomBackgroundVipInputRef}
        handleRoomBackgroundVipUpload={handleRoomBackgroundVipUpload}
        roomBackgroundUploading={roomBackgroundUploading}
        loadingBans={loadingBans}
        bannedList={bannedList}
        setBannedList={setBannedList}
        settingsBusy={settingsBusy}
        fetchBans={fetchBans}
        mountedRef={mountedRef}
        unbanUser={unbanUser}
        requestsOpen={requestsOpen}
        setRequestsOpen={setRequestsOpen}
        pendingRequests={pendingRequests}
        acceptRequest={acceptRequest}
        rejectRequest={rejectRequest}
        cancelMyMicRequest={cancelMicRequest}
        leaveRoomOpen={leaveRoomOpen}
        setLeaveRoomOpen={setLeaveRoomOpen}
        onMinimize={handleMinimizeRoom}
        roomId={roomId}
        setRoomData={setRoomData}
        miniRoomActiveRef={miniRoomActiveRef}
        setMiniRoomActive={setMiniRoomActive}
        navigate={navigate}
        handleExitRoom={handleExitRoom}
        showLeaderboard={showLeaderboard}
        setShowLeaderboard={setShowLeaderboard}
        leaderboardTab={leaderboardTab}
        setLeaderboardTab={setLeaderboardTab}
        leaderboardData={leaderboardData}
        showPkModal={showPkModal}
        setShowPkModal={setShowPkModal}
        pkBusy={pkBusy}
        pkError={pkError}
        pkMode={pkMode}
        setPkMode={setPkMode}
        pkSeatsA={pkSeatsA}
        setPkSeatsA={setPkSeatsA}
        pkSeatsB={pkSeatsB}
        setPkSeatsB={setPkSeatsB}
        pkSeatA={pkSeatA}
        setPkSeatA={setPkSeatA}
        pkSeatB={pkSeatB}
        setPkSeatB={setPkSeatB}
        pkDuration={pkDuration}
        setPkDuration={setPkDuration}
        occupiedPkEligibleSeats={occupiedPkEligibleSeats}
        togglePkSeat={togglePkSeat}
        getRequiredPkTeamSize={getRequiredPkTeamSize}
        handleCreatePk={handleCreatePk}
        pkResultOpen={pkResultOpen}
        pkResultData={pkResultData}
        setPkResultOpen={setPkResultOpen}
        setPkResultData={setPkResultData}
        isUserCardOpen={isUserCardOpen}
        closeUserCard={closeUserCard}
        cardLoading={cardLoading}
        selectedUserProfile={selectedUserProfile}
        selectedUserId={selectedUserId}
        selectedUserIsMod={selectedUserIsMod}
        isSelfCard={isSelfCard}
        canShowOwnerTools={canShowOwnerTools}
        targetMutedActive={targetMutedActive}
        moderatorsMap={moderatorsMap}
        mentionUser={mentionUser}
        openGiftPanelForUser={openGiftPanelForUser}
        goToProfilePage={goToProfilePage}
        removeFromMic={removeFromMic}
        muteUser={muteUser}
        unmuteUser={unmuteUser}
        openKickConfirm={openKickConfirm}
        openBanConfirm={openBanConfirm}
        assignModerator={assignModerator}
        removeModerator={removeModerator}
        setSeatMenuOpen={setSeatMenuOpen}
            />
          </Suspense>
        ) : null;
      })()}

      {showRoomEngagement && isRoomHostOrMod && (
        <RoomEngagementModal
          roomId={roomId}
          onClose={() => setShowRoomEngagement(false)}
          onSelectUser={(uid) => {
            setShowRoomEngagement(false);
            openProfile(uid);
          }}
        />
      )}

      {showFollowersModal && (
        <div className="fixed inset-0 z-[95]" onClick={() => setShowFollowersModal(false)}>
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
          <div className="absolute inset-0 flex items-end justify-center p-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]">
            <div
              className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[70vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Heart className="w-4 h-4 text-rose-500" fill="currentColor" />
                  <span className="font-bold text-slate-900">
                    {t("s2.liveRoom.followersTitle", { count: followsCount })}
                  </span>
                </div>
                <button
                  onClick={() => setShowFollowersModal(false)}
                  className="text-sm text-slate-500 hover:text-slate-900"
                >
                  {t("s2.liveRoom.close")}
                </button>
              </div>

              <div className="overflow-y-auto flex-1 p-3 space-y-2">
                {followersList.length === 0 ? (
                  <div className="text-center py-8 text-slate-500 text-sm">
                    {t("s2.liveRoom.noFollowersYet")}
                  </div>
                ) : (
                  followersList.map((follower) => (
                    <button
                      key={follower.user_id}
                      type="button"
                      onClick={() => {
                        setShowFollowersModal(false);
                        openUserCard(follower.user_id, {
                          id: follower.user_id,
                          name: follower.name,
                          avatar_url: follower.avatar_url,
                          is_vip: follower.is_vip,
                        });
                      }}
                      className="w-full flex items-center gap-3 p-2.5 rounded-2xl border border-slate-100 hover:bg-slate-50 transition text-start"
                    >
                      <div className="relative shrink-0">
                        <img
                          src={follower.avatar_url || FALLBACK_AVATAR}
                          onError={(e) => (e.currentTarget.src = FALLBACK_AVATAR)}
                          alt={follower.name}
                          className="w-11 h-11 rounded-full object-cover border-2 border-white shadow-sm"
                        />
                        {follower.is_vip && (
                          <div className="absolute -top-1 -end-1 text-xs">👑</div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className={`font-semibold text-sm truncate ${
                          follower.is_vip
                            ? 'bg-gradient-to-r from-amber-500 to-yellow-400 bg-clip-text text-transparent'
                            : 'text-slate-900'
                        }`}>
                          {follower.name}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {follower.is_vip ? <VipBadge tier={follower.vip_number} compact /> : t('s2.liveRoom.member')}
                        </div>
                      </div>

                      <div className="text-slate-300 text-xs rtl:rotate-180">›</div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      </div>

      <RoomGiftInteractionLayer
        combos={activeGiftCombos}
        flights={giftFlights}
        appearanceMap={roomAppearanceMap}
        pauseBackdropBlur={spinStageExpanded}
      />

      {!isMinimized && (
        <Suspense fallback={null}>
          <SeatSlapGiftLayer
            bursts={seatSlapBursts}
            micSeatRefs={micSeatRefs}
            onBurstComplete={handleSeatSlapBurstComplete}
          />
        </Suspense>
      )}

      {giftPanelOpen && (
        <div
          className="fixed inset-0 z-[80]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGiftPanelOpen(false);
          }}
        >
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div className="absolute inset-x-0 bottom-0 pb-[env(safe-area-inset-bottom,0px)]">
            <Suspense fallback={null}>
              <GiftPanel
                user={user}
                room={room}
                targetUserId={giftPanelTarget}
                coinDropContext={room?.id ? { surface: 'room', contextId: room.id } : null}
                onCoinDropCreated={(res) => {
                  if (Number.isFinite(Number(res?.new_balance))) {
                    setUserWalletCoins(Number(res.new_balance));
                  }
                  void coinDrops.refreshDrops();
                  if (res?.drop && Number(res.drop.total_coins || 0) >= COIN_DROP_GLOBAL_BANNER_MIN_COINS) {
                    const isArLang = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
                    void publishCoinDropGlobalBanner(res.drop, {
                      tierConfigs: coinDropTierConfigs,
                      isAr: isArLang,
                      channel: globalGiftChannelRef.current,
                    })
                      .then((payload) => {
                        if (payload) receiveGlobalGiftRef.current?.({ payload });
                      })
                      .catch(() => {});
                  }
                }}
                onClose={() => setGiftPanelOpen(false)}
                onGiftSent={async ({
                  gift,
                  quantity,
                  recipientMode,
                  recipientId,
                  recipientIds,
                  recipientCount,
                  batchId,
                  eventIds,
                  totalCoins,
                  totalQuantity,
                  result,
                }) => {
                  const normalizedRecipients = Array.isArray(recipientIds) && recipientIds.length > 0
                    ? recipientIds
                    : recipientId
                      ? [recipientId]
                      : [];
                  const resolvedCount = Math.max(normalizedRecipients.length, Number(recipientCount || 0) || 0, 1);
                  const normalizedEventIds = [
                    ...new Set(
                      [
                        ...(Array.isArray(eventIds) ? eventIds : []),
                        ...(Array.isArray(result?.event_ids) ? result.event_ids : []),
                        ...(result?.event_id ? [result.event_id] : []),
                      ].filter(Boolean)
                    ),
                  ];
                  const resolvedTotalQty = Number(totalQuantity || quantity * resolvedCount || 1) || 1;
                  const resolvedTotalCoins =
                    Number(totalCoins ?? result?.total_coins_spent ?? (gift.cost || 0) * resolvedTotalQty) || 0;

                  if (resolvedTotalCoins > 0) {
                    setUserWalletCoins((prev) => Math.max(0, Number(prev || 0) - resolvedTotalCoins));
                  }
                  if (user?.id) {
                    void supabase
                      .from('wallets')
                      .select('coins')
                      .eq('user_id', user.id)
                      .maybeSingle()
                      .then(({ data: walletData }) => {
                        if (mountedRef.current && walletData) {
                          setUserWalletCoins(walletData.coins || 0);
                        }
                      })
                      .catch(() => {});
                  }

                  if (channelRef.current) {
                    const myParticipant = participantsMap[user.id] ||
                      activeParticipants.find(p => String(p.user_id) === String(user.id));
                    const isToAll = recipientMode === 'all';
                    const primaryReceiverId = recipientId || normalizedRecipients[0] || null;
                    const receiverProfile = primaryReceiverId ? participantsMap?.[primaryReceiverId] : null;
                    const receiverName = isToAll
                      ? t('s2.liveRoom.everyone')
                      : recipientMode === 'mic'
                        ? t('s2.liveRoom.everyoneOnMic')
                        : receiverProfile?.name ||
                          receiverProfile?.display_name ||
                          t('s2.liveRoom.defaultUser');

                    const broadcastTasks = [
                      channelRef.current.send({
                        type: 'broadcast',
                        event: 'gift_sent',
                        payload: {
                          batch_id:
                            batchId ||
                            crypto.randomUUID?.() ||
                            `gift-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                          event_id: normalizedEventIds[0] || result?.event_id || null,
                          event_ids: normalizedEventIds,
                          room_id: roomId,
                          sender_id: user.id,
                          sender_name: myParticipant?.name || myParticipant?.display_name || t('s2.liveRoom.defaultUser'),
                          sender_avatar: myParticipant?.avatar_url || null,
                          receiver_id: primaryReceiverId,
                          receiver_name: receiverName,
                          receiver_avatar: receiverProfile?.avatar_url || null,
                          is_to_all: isToAll,
                          recipient_mode: recipientMode || 'specific',
                          recipient_ids: normalizedRecipients,
                          recipient_count: resolvedCount,
                          gift_id: gift.id,
                          gift_code: gift.code || null,
                          gift_name: getGiftDisplayName(gift),
                          gift_icon: gift.icon_url,
                          gift_animation_url: gift.animation_asset_url,
                          animation_asset_url: gift.animation_asset_url,
                          animation_asset_type: gift.animation_asset_type || null,
                          animation_duration_ms: gift.animation_duration_ms,
                          gift_animation_type: gift.animation_type || null,
                          display_size: gift.display_size || null,
                          effect_level: gift.effect_level || null,
                          cost: gift.cost || 0,
                          show_in_room_overlay: gift.show_in_room_overlay,
                          show_in_room_chat: gift.show_in_room_chat,
                          show_in_global_ticker: Boolean(gift.show_in_global_ticker),
                          sound_key: gift.sound_key || null,
                          repeat_sound: shouldPlayGiftRepeatSound(gift),
                          is_repeat: false,
                          metadata: gift.metadata || null,
                          quantity: resolvedTotalQty,
                          unit_quantity: quantity,
                          coins_spent: resolvedTotalCoins,
                          ts: Date.now(),
                        },
                      }),
                    ];

                    if (normalizedEventIds[0]) {
                      broadcastTasks.push(
                        channelRef.current.send({
                          type: 'broadcast',
                          event: 'gift',
                          payload: {
                            event_id: normalizedEventIds[0],
                            event_ids: normalizedEventIds,
                            room_id: roomId,
                            sender_id: user.id,
                            quantity,
                            ts: Date.now(),
                          },
                        })
                      );
                    }

                    await Promise.allSettled(broadcastTasks);
                  }

                  if (pkSessionRef.current?.status === 'live') {
                    schedulePkScoreSync(pkSessionRef.current.id, 80);
                  }
                  if (showLeaderboard) {
                    scheduleLeaderboardRefresh(200);
                  }

                  setFloatingRepeat({ gift, quantity, recipientMode, recipientId });
                  if (floatingRepeatTimerRef.current) {
                    clearTimeout(floatingRepeatTimerRef.current);
                  }
                  floatingRepeatTimerRef.current = setTimeout(() => {
                    setFloatingRepeat(null);
                  }, 10000);
                }}
                isVIP={staffBenefits.vip_gift_catalog === true || isVipActive(currentUserProfile)}
                userCoins={userWalletCoins}
                seatedUsers={seatedUsers}
                allParticipants={
                  (activeParticipants || [])
                    .filter((p) => !p?.is_demo_visitor)
                    .map((p) => {
                      const prof = participantsMap[String(p.user_id)] || p;
                      return {
                        user_id: p.user_id || prof.id,
                        name: prof.name || prof.display_name || t('s2.liveRoom.defaultUser'),
                        avatar_url: prof.avatar_url || null,
                      };
                    })
                }
                roomOwnerId={room?.owner_user_id}
                initialRecipientId={giftPanelTarget}
                initialRecipientMode={giftPanelTarget ? 'specific' : 'all'}
              />
            </Suspense>
          </div>
        </div>
      )}

      {showRoomJoinConfirm && roomJumpTarget && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => {
              setShowRoomJoinConfirm(false);
              setRoomJumpTarget(null);
            }} />
          <div className="relative bg-white rounded-2xl shadow-2xl
            p-6 mx-4 max-w-sm w-full">
            <div className="text-center">
              <img
                src={roomJumpTarget.senderAvatar || FALLBACK_AVATAR}
                onError={(e) => { e.currentTarget.src = FALLBACK_AVATAR; }}
                alt={roomJumpTarget.senderName}
                className="w-16 h-16 rounded-full object-cover
                  mx-auto mb-3 border-2 border-amber-400"
              />
              <h3 className="text-lg font-bold text-gray-900 mb-1">
                {roomJumpTarget.senderName}
              </h3>
              {roomJumpTarget.message ? (
                <p className="text-sm text-gray-600 mb-4 italic">
                  "{roomJumpTarget.message}"
                </p>
              ) : null}
              <p className="text-sm text-gray-500 mb-6">
                {t('s2.liveRoom.visitTheirRoomPrompt')}
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowRoomJoinConfirm(false);
                    setRoomJumpTarget(null);
                  }}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200
                    text-gray-700 font-semibold hover:bg-gray-50 transition"
                >
                  {t('s2.liveRoom.stayHere')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetId = roomJumpTarget.roomId;
                    setShowRoomJoinConfirm(false);
                    setRoomJumpTarget(null);
                    if (targetId && String(targetId) !== String(roomId)) {
                      navigate(`/rooms/${targetId}`);
                    }
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500
                    text-white font-semibold hover:bg-amber-600 transition"
                >
                  {t('s2.liveRoom.visitRoom')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showGamesLobby && (
        <Suspense fallback={null}>
          <GamesLobby
            staffPractice={staffPractice}
            open={showGamesLobby}
            onClose={() => setShowGamesLobby(false)}
            activeSpinSession={activeSpinSession}
            activeRaceSession={activeRaceSession}
            activeLudoSession={activeLudoSession}
            activeTriviaSession={activeTriviaSession}
            canModerate={canManageRoomGames}
            onOpenArcade={() => {
              setShowGamesLobby(false);
              navigate('/games');
            }}
            onSelectGame={(gameId) => {
              setShowGamesLobby(false);
              if (gameId === 'spin') openSpinStage();
              if (gameId === 'race') openRaceStage();
              if (gameId === 'ludo') openLudoStage();
              if (gameId === 'crack') openCrackStage();
              if (gameId === 'slot') openSlotStage();
              if (gameId === 'slots') openSlotStage();
              if (gameId === 'trivia') openTriviaStage();
              if (gameId === 'pk') setShowPkModal(true);
            }}
          />
        </Suspense>
      )}

      {(spinStageOpen || Boolean(activeSpinSession)) && (
        <Suspense fallback={null}>
          <SpinGame
            key={`spin:${user?.id || 'guest'}`}
            staffPractice={false}
            roomJoined={isJoinedToRoom}
            open={spinStageOpen}
            onClose={handleSpinClose}
            roomId={roomId}
            user={user}
            canModerate={canManageRoomGames}
            activeParticipants={nonDemoParticipants}
            participantsMap={participantsMap}
            userCoins={userWalletCoins}
            initialSession={activeSpinSession}
            inlineStage
            minimized={spinMinimized}
            onMinimizeChange={handleSpinMinimizeChange}
            onSessionChange={handleSpinSessionChange}
            onSpinResult={handleSpinResultBroadcast}
            onCoinsUpdated={handleRefreshRoomWallet}
          />
        </Suspense>
      )}

      {(raceStageOpen || Boolean(activeRaceSession)) && (
        <Suspense fallback={null}>
          <RaceGame
            key={`race:${user?.id || 'guest'}`}
            staffPractice={false}
            roomJoined={isJoinedToRoom}
            open={raceStageOpen}
            onClose={handleRaceClose}
            roomId={roomId}
            user={user}
            canModerate={canManageRoomGames}
            activeParticipants={nonDemoParticipants}
            participantsMap={participantsMap}
            userCoins={userWalletCoins}
            initialSession={activeRaceSession}
            inlineStage
            minimized={raceMinimized}
            onMinimizeChange={handleRaceMinimizeChange}
            onSessionChange={handleRaceSessionChange}
            onCoinsUpdated={handleRefreshRoomWallet}
            onRaceResult={handleRaceResultBroadcast}
          />
        </Suspense>
      )}

      {(ludoStageOpen || Boolean(activeLudoSession)) && (
        <Suspense fallback={null}>
          <LudoGame
            key={`ludo:${user?.id || 'guest'}`}
            staffPractice={false}
            roomJoined={isJoinedToRoom}
            open={ludoStageOpen}
            onClose={handleLudoClose}
            roomId={roomId}
            user={user}
            canModerate={canManageRoomGames}
            activeParticipants={nonDemoParticipants}
            participantsMap={participantsMap}
            userCoins={userWalletCoins}
            initialSession={activeLudoSession}
            inlineStage
            minimized={ludoMinimized}
            onMinimizeChange={handleLudoMinimizeChange}
            onSessionChange={handleLudoSessionChange}
            onCoinsUpdated={handleRefreshRoomWallet}
            onLudoResult={handleLudoResultBroadcast}
          />
        </Suspense>
      )}

      {showCrackGame && (
        <Suspense fallback={null}>
          <CrackGame
            open={showCrackGame}
            onClose={handleCrackClose}
            roomId={roomId}
            user={user}
            userCoins={userWalletCoins}
            inlineStage={true}
            standalone={false}
            minimized={crackMinimized}
            onMinimizeChange={handleCrackMinimizeChange}
            onCoinsUpdated={handleRefreshRoomWallet}
            onCrackResult={handleCrackResultBroadcast}
          />
        </Suspense>
      )}

      {showSlotGame && (
        <Suspense fallback={null}>
          <SlotGame
            open={showSlotGame}
            onClose={handleSlotClose}
            roomId={roomId}
            user={user}
            userCoins={userWalletCoins}
            inlineStage={true}
            standalone={false}
            minimized={slotMinimized}
            onMinimizeChange={handleSlotMinimizeChange}
            onCoinsUpdated={handleRefreshRoomWallet}
            onSlotResult={handleSlotResultBroadcast}
          />
        </Suspense>
      )}

      {kickOpen && (
  <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
    <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-5" onClick={(e) => e.stopPropagation()}>
      <div className="text-lg font-bold text-slate-900 mb-1">{t('s2.liveRoom.kickUserTitle')}</div>
      <div className="text-sm text-slate-500 mb-4">{t('s2.liveRoom.selectKickDuration')}</div>
      <div className="space-y-2">
        {KICK_OPTIONS.map((opt) => (
          <button
            key={opt.minutes}
            onClick={() => setKickMinutes(opt.minutes)}
            className={`w-full py-2.5 rounded-xl text-sm font-semibold border transition ${
              kickMinutes === opt.minutes
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {t(`s2.liveRoom.${opt.key}`)}
          </button>
        ))}
      </div>
      <div className="flex gap-3 mt-5">
        <button
          onClick={closeKickConfirm}
          className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 transition"
        >
          {t('s2.liveRoom.cancel')}
        </button>
        <button
          onClick={kickUserNow}
          disabled={kickBusy}
          className="flex-1 py-2.5 rounded-xl bg-orange-500 text-white font-semibold hover:bg-orange-600 transition disabled:opacity-50"
        >
          {kickBusy
            ? t('s2.liveRoom.kicking')
            : t('s2.liveRoom.kickWithDuration', {
                duration: t(`s2.liveRoom.${KICK_OPTIONS.find(o => o.minutes === kickMinutes)?.key}`),
              })}
        </button>
      </div>
    </div>
  </div>
)}

{banOpen && (
  <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
    <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-5" onClick={(e) => e.stopPropagation()}>
      <div className="text-lg font-bold text-slate-900 mb-1">{t('s2.liveRoom.banUserTitle')}</div>
      <div className="text-sm text-slate-500 mb-4">{t('s2.liveRoom.banUserConfirmDesc')}</div>
      <textarea
        value={banReason}
        onChange={(e) => setBanReason(e.target.value)}
        placeholder={t('s2.liveRoom.banReasonPlaceholder')}
        rows={3}
        className="w-full border rounded-xl px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-slate-300"
      />
      <div className="flex gap-3 mt-4">
        <button
          onClick={closeBanConfirm}
          className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 transition"
        >
          {t('s2.liveRoom.cancel')}
        </button>
        <button
          onClick={banUserNow}
          disabled={banBusy}
          className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white font-semibold hover:bg-rose-700 transition disabled:opacity-50"
        >
          {banBusy ? t('s2.liveRoom.banning') : t('s2.liveRoom.banUserButton')}
        </button>
      </div>
    </div>
  </div>
)}

      {inAppDialog && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={() => setInAppDialog(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border p-5"
            onClick={(e) => e.stopPropagation()}
          >
            {inAppDialog.type === "pk_start" ? (
              <>
                <div className="text-lg font-bold text-slate-900 mb-1">
                  {t("s2.liveRoom.startPk")}
                </div>
                <p className="text-sm text-slate-500 mb-4">
                  {t("s2.liveRoom.promptPkDuration")}
                </p>
                <Input
                  type="number"
                  min={1}
                  max={60}
                  inputMode="numeric"
                  autoFocus
                  value={inAppPromptValue}
                  onChange={(e) => setInAppPromptValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const pkId = inAppDialog.pkSessionId;
                      setInAppDialog(null);
                      void confirmStartPkSession(pkId, inAppPromptValue);
                    }
                  }}
                />
                <div className="flex gap-3 mt-4">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => setInAppDialog(null)}
                  >
                    {t("s2.liveRoom.cancel")}
                  </Button>
                  <Button
                    type="button"
                    className="flex-1 bg-slate-900 text-white hover:bg-slate-800"
                    disabled={pkBusy}
                    onClick={() => {
                      const pkId = inAppDialog.pkSessionId;
                      setInAppDialog(null);
                      void confirmStartPkSession(pkId, inAppPromptValue);
                    }}
                  >
                    {t("s2.liveRoom.startPk")}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="text-lg font-bold text-slate-900 mb-2">
                  {inAppDialog.type === "reset_gift_counters"
                    ? t("s2.liveRoom.confirmResetGiftCountersTitle")
                    : t("s2.liveRoom.cancelPk")}
                </div>
                <p className="text-sm text-slate-600 mb-5">
                  {inAppDialog.type === "reset_gift_counters"
                    ? t("s2.liveRoom.confirmResetGiftCounters")
                    : t("s2.liveRoom.confirmCancelPk")}
                </p>
                <div className="flex gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => setInAppDialog(null)}
                  >
                    {t("s2.liveRoom.cancel")}
                  </Button>
                  <Button
                    type="button"
                    className="flex-1 bg-rose-600 hover:bg-rose-700 text-white"
                    onClick={() => {
                      const dialog = inAppDialog;
                      setInAppDialog(null);
                      if (dialog.type === "reset_gift_counters") {
                        void executeResetMicGiftCounters();
                      } else if (dialog.type === "pk_cancel") {
                        void confirmCancelPkSession(dialog.pkSessionId);
                      }
                    }}
                  >
                    {t("s2.liveRoom.confirm")}
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {(triviaStageOpen || Boolean(activeTriviaSession)) && (
        <Suspense fallback={null}>
          <TriviaGame
            key={`trivia:${user?.id || 'guest'}:${staffPractice}`}
            staffPractice={staffPractice}
            open={triviaStageOpen}
            onClose={handleTriviaClose}
            roomId={roomId}
            surface="room"
            inlineStage={true}
            minimized={triviaMinimized}
            onMinimizeChange={handleTriviaMinimizeChange}
            onSessionChange={handleTriviaSessionChange}
            autoOpenSetup={triviaAutoOpenSetup}
            user={user}
            canModerate={canManageRoomGames}
            userCoins={userWalletCoins}
            channelRef={channelRef}
            isVIP={isVipActive(currentUserProfile)}
            onCoinsUpdated={() => {
              if (user?.id) {
                fetchUserWallet(user.id)
                  .then(({ data }) => {
                    if (data) setUserWalletCoins(data.coins || 0);
                  })
                  .catch(console.error);
              }
            }}
            onTriviaResult={({ winnerName, winnerAvatar, winnerId, winnerCoins, totalPlayers }) => {
              const now = Date.now();
              const resultMsg = {
                id: `result_trivia_${winnerId}_${roomId}`,
                type: 'spin_result',
                winner_name: winnerName,
                winner_avatar: winnerAvatar,
                winner_id: winnerId,
                winner_coins: winnerCoins,
                total_players: totalPlayers,
                game_type: 'trivia',
                created_at: new Date(now + 1000).toISOString(),
              };

              setRoomGiftMessages(prev => {
                if (prev.some(m => m.id === resultMsg.id)) return prev;
                return [...prev, resultMsg];
              });

              if (channelRef.current) {
                channelRef.current.send({
                  type: 'broadcast',
                  event: 'spin_result',
                  payload: { room_id: roomId, ...resultMsg, ts: now },
                });
              }

              if (winnerCoins >= 5000) {
                const banner = buildGameWinBanner({
                  gameType: 'trivia',
                  senderName: winnerName,
                  senderAvatar: winnerAvatar,
                  coinsWon: winnerCoins,
                  roomId,
                  isGlobal: winnerCoins >= 50000,
                  eventId: `trivia:${roomId}:${winnerId || 'winner'}:${now}`,
                  t,
                  language: i18n.language,
                });
                enqueueLargeGiftBanner(banner);

                if (globalGiftChannelRef.current) {
                  globalGiftChannelRef.current.send({
                    type: 'broadcast',
                    event: 'large_gift_banner',
                    payload: toGlobalBannerBroadcastPayload(banner),
                  });
                }
              }
            }}
          />
        </Suspense>
      )}


    </div>
      <CoinDropOverlay
        drops={coinDrops.activeDrops}
        surface="room"
        userId={user?.id}
        nowMs={coinDrops.nowMs}
        claimingDropId={coinDrops.claimingDropId}
        hiddenRainDropIds={coinDrops.hiddenRainDropIds}
        tierConfigs={coinDropTierConfigs}
        onClaim={coinDrops.claimDrop}
        onOpenDetails={coinDrops.setSelectedDropId}
        onDismissRain={coinDrops.dismissRain}
      />
      <CoinDropDetailsModal
        drop={coinDrops.selectedDrop}
        tierConfigs={coinDropTierConfigs}
        open={Boolean(coinDrops.selectedDrop)}
        onOpenChange={(open) => {
          if (!open) coinDrops.setSelectedDropId(null);
        }}
      />
    </GiftAudioProvider>
  );
}

