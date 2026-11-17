import useStaffPractice from '@/hooks/useStaffPractice';
import {createVoiceReconnect} from '@/lib/voiceReconnect.mjs';
import VoiceConnectionStatus from '@/components/room/VoiceConnectionStatus';
import {changeVoiceMicrophone} from '@/lib/voiceMicrophone.mjs';
import { withCanonicalPkScores, createPkReadFence } from '@/lib/staffPkScores';
import GiftPresentation from '@/components/gifts/GiftPresentation';
import { createChatInvalidator, readCanonicalChat, roomBroadcastFields } from '@/lib/messageAuthority';
import { createRoomReadQueue, startRoomMicReconciliation } from '@/lib/roomMicSync.mjs';
import { createVoiceSeatCleanupGate } from '@/lib/voiceSeatCleanup';
import { createRoomMessageReader } from '@/lib/roomMessageReader';
import { admitVoiceRoom, publicVoiceRoomFields } from '@/lib/voiceRoomAdmission';
import {getGiftTier} from '@/lib/roomGiftTier';
import RoomMusicPanel from '@/components/room/RoomMusicPanel';
import { giftRequest } from '@/lib/giftRequest';
import { communityMessageRequest } from '@/lib/communityGlobalMessage';
import { roomLockRequest } from '@/lib/roomLockRequest';
import VipBadge from '@/components/VipBadge';
import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import i18n from "@/i18n";
import { supabase } from "@/lib/supabaseClient";
import { ROOM_EMOJIS } from "@/lib/roomEmojis";
import { useAuth } from "@/contexts/AuthContext";
import useStaffBenefits from '@/hooks/useStaffBenefits';
import { useMiniRoom } from "@/contexts/MiniRoomContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import GiftPanel from "@/components/room/GiftPanel";
import { isGiftRecipientUnavailable } from '@/lib/roomGiftErrors';
import { getLevelFromXp } from "@/lib/xpLevelUtils";
import PeopleInRoomButton from "@/components/room/PeopleInRoomButton";
import PeopleInRoomModal from "@/components/room/PeopleInRoomModal";
import MicRequestsButton from "@/components/room/MicRequestsButton";
import MicRequestsModal from "@/components/room/MicRequestsModal";
import PkButton from "@/components/room/PkButton";
import PkModal from "@/components/room/PkModal";
import UserCardModal from "@/components/room/UserCardModal";
import { fetchUserWallet } from "@/lib/walletUtils";
import { connectVoice } from "@/lib/livekit";
import { requestVoiceContext } from "@/lib/voiceContextProtocol.mjs";
import { VOICE_FILTERS, applyVoiceFilter, cleanupFilters, setFilterMuted } from "@/lib/voiceFilters";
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
import LeaderboardModal from "@/components/LeaderboardModal";
import RoomHeader from "@/components/room/RoomHeader";
import RoomSeats from "@/components/room/RoomSeats";
import RoomChat from "@/components/room/RoomChat";
import VehicleEntranceOverlay from "@/components/cosmetics/VehicleEntranceOverlay";
import { GiftAudioProvider, GiftAudioControlPill } from "@/contexts/GiftAudioContext";
import RoomModals from "@/components/room/RoomModals";
import GamesLobby from "@/components/room/GamesLobby";
import SpinGame from "@/components/room/SpinGame";
import RaceGame from "@/components/room/RaceGame";
import LudoGame from "@/components/room/LudoGame";
import CrackGame from "@/components/room/CrackGame";
import SlotGame from "@/components/room/SlotGame";
import TriviaGame from "@/components/room/TriviaGame";
import RoomCoverReminder from '@/components/RoomCoverReminder';

import { FALLBACK_AVATAR } from "@/components/room/ludoUtils";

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

export default function LiveRoomPage() {
  // ==========================================
  // 1. Contexts & Router
  // ==========================================
  const { t } = useTranslation();
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const staffPractice = useStaffPractice(user?.id);
  const staffPracticeRef = useRef(staffPractice);
  staffPracticeRef.current = staffPractice;
  const staffBenefits = useStaffBenefits(user?.id);
  const { setMiniRoomActive, setRoomData, miniRoomActive } = useMiniRoom();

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

  const getLocalizedRoomLockError = useCallback(
    (error) => {
      const message = String(error?.message || "");
      if (message.includes("insufficient_coins")) return t("s2.liveRoom.lockErrInsufficientCoins");
      if (message.includes("room_management_required")) return t("s2.liveRoom.lockErrManagementRequired");
      if (message.includes("active_lock_plan_required")) return t("s2.liveRoom.lockErrPlanRequired");
      if (message.includes("invalid_lock_pin")) return t("s2.liveRoom.lockErrInvalidPin");
      return t("s2.liveRoom.lockErrUnconfirmed");
    },
    [t]
  );

  const getLocalizedGiftError = useCallback(
    (error) => {
      if (isGiftRecipientUnavailable(error)) return t("s2.liveRoom.giftErrHostUnavailable");
      const code = error?.error_code || error?.error || error?.message || error;
      if (code === "not_authenticated") return t("s2.liveRoom.giftErrNotAuth");
      if (code === "cannot_gift_yourself") return t("s2.liveRoom.giftErrSelf");
      if (code === "insufficient_coins") return t("s2.liveRoom.giftErrInsufficientCoins");
      if (code === "gift_not_found") return t("s2.liveRoom.giftErrNotFound");
      if (code === "gift_not_available_in_room") return t("s2.liveRoom.giftErrNotAvailableInRoom");
      if (String(code || "").startsWith("Gift not in bag")) return t("s2.liveRoom.giftErrOutOfStock");
      return t("s2.liveRoom.giftErrDeliveryFailed");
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

  const miniRoomActiveRef = useRef(false);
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
  const [currentUserProfile, setCurrentUserProfile] = useState(null);
  const [micMode, setMicMode] = useState("request");
  const [activeSpeakers, setActiveSpeakers] = useState({});
  const [voiceStatus, setVoiceStatus] = useState("idle");
  const [voiceAudioBlocked, setVoiceAudioBlocked] = useState(false);
  const [voiceError, setVoiceError] = useState(null);
  const [isMicMuted, setIsMicMuted] = useState(true);
  const [mutedUsers, setMutedUsers] = useState({});
  const [micSeats, setMicSeats] = useState([]);
  const [micRequests, setMicRequests] = useState([]);
  const [myMicInvites, setMyMicInvites] = useState([]);
  const [activeParticipants, setActiveParticipants] = useState([]);
  const [participantsMap, setParticipantsMap] = useState({});
  const [showPeople, setShowPeople] = useState(false);
  const [currentPeopleRanked, setCurrentPeopleRanked] = useState([]);
  const [messages, setMessages] = useState([]);
  const [roomGiftMessages, setRoomGiftMessages] = useState([]);
  const [roomGiftEffects, setRoomGiftEffects] = useState([]);
  const [vehicleEntrances, setVehicleEntrances] = useState([]);
  const vehicleCooldownRef = useRef(new Map());
  const selfEntranceTriggeredRef = useRef('');
  const admittedGiftVisualsRef = useRef(new Set());
  useEffect(() => {
    setRoomGiftEffects([]);
    setVehicleEntrances([]);
    vehicleCooldownRef.current.clear();
  }, [roomId]);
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
  const [successMsg, setSuccessMsg] = useState("");
  const [joinNotifs, setJoinNotifs] = useState([]);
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
  const globalRequestRef = useRef(null);
  const globalSendingRef = useRef(false);
  const globalCooldownTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(globalCooldownTimerRef.current), []);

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

  // Cache the active Ludo session ID so it's available synchronously in beforeunload
  const [showLudoGame, setShowLudoGame] = useState(false);
  const [showTriviaGame, setShowTriviaGame] = useState(false);
  useEffect(() => {
    if (!showLudoGame || !roomId) return;
    supabase
      .from('room_ludo_sessions')
      .select('id')
      .eq('room_id', roomId)
        .eq('is_staff_practice', staffPracticeRef.current)
      .eq('status', 'playing')
      .maybeSingle()
      .then(({ data }) => {
        if (data?.id) activeLudoSessionIdRef.current = data.id;
      });
  }, [showLudoGame, roomId, staffPractice]);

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
      }, 8000);

      return rest;
    });
  }, []);

  const addToGlobalMsgQueue = useCallback((notif) => {
    setGlobalMsgQueue(prev => {
      const newRepeated = Array(10).fill({ ...notif });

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
    const sixtySecsAgo = new Date(Date.now() - 60000).toISOString();

    const { data } = await supabase
      .from('global_messages')
      .select('*')
      .gte('created_at', sixtySecsAgo)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    console.log('[GLOBAL_MSG_FETCH_RESULT]', data);

    if (!data) return;

    const { data: profile } = await supabase
      .from('v_user_profile_public')
      .select('name, avatar_url')
      .eq('id', data.user_id)
      .maybeSingle();

    const timeLeft = 60000 - (Date.now() - new Date(data.created_at).getTime());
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

    const repeatsLeft = Math.max(1, Math.floor(timeLeft / 8000));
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

          const isGlobal = payload.is_global || false;
          const animUrl = payload.animation_url || '';

          // Global announcements retain their price rules. Media from this room
          // is already admitted by its confirmed event; never play it twice.
          if (animUrl && String(payload.room_id) !== String(roomId)) {
            const id = 'global:' + (payload.event_id || payload.ts || Date.now());
            setRoomGiftEffects(prev => [...prev, { id, animation_asset_url: animUrl,
              icon_url: payload.gift_icon, gift_name: payload.gift_name, gift_id: payload.gift_id,
              gift_code: payload.gift_code, metadata: payload.metadata,
              animation_duration_ms: payload.animation_duration_ms }].slice(-20));
          }

          // Show banner
          if (largeGiftBannerTimerRef.current) {
            clearTimeout(largeGiftBannerTimerRef.current);
          }
          setLargeGiftBanner({
            senderName: payload.sender_name,
            senderAvatar: payload.sender_avatar,
            receiverName: payload.receiver_name,
            receiverAvatar: payload.receiver_avatar,
            giftName: payload.gift_name,
            giftIcon: payload.gift_icon,
            teamWinnerNames: payload.team_winner_names || null,
            teamWinnerAvatars: payload.team_winner_avatars || null,
            isToAll: payload.is_to_all,
            roomId: payload.room_id,
            isGlobal,
          });
          largeGiftBannerTimerRef.current = setTimeout(() => {
            setLargeGiftBanner(null);
          }, 10000);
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
  }, [roomId]);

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
          .from('v_user_profile_with_wallet')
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
  new Map(rows.map((row) => [String(row.user_id), true]));
  const [kickOpen, setKickOpen] = useState(false);
  const [kickTargetId, setKickTargetId] = useState(null);
  const [kickBusy, setKickBusy] = useState(false);
  async function fetchCurrentPeopleRanked(targetRoomId) {
  if (!targetRoomId) {
    setCurrentPeopleRanked([]);
    return;
  }

  const onlineUsers = Array.isArray(activeParticipants) ? activeParticipants : [];
  const onlineIds = [...new Set(onlineUsers.map((p) => p.user_id).filter(Boolean))];

  if (!onlineIds.length) {
    setCurrentPeopleRanked([]);
    return;
  }

  const { data: sendersRows, error } = await supabase
    .from("v_room_top_senders_alltime")
    .select("*")
    .eq("room_id", targetRoomId);

  if (error) {
    console.error("current people ranking error:", error);
    setCurrentPeopleRanked([]);
    return;
  }

  const sendersMap = new Map(
    (sendersRows || []).map((row) => [row.sender_id, Number(row.total_coins || 0)])
  );

  const merged = onlineUsers.map((p) => ({
    user_id: p.user_id,
    name: p.display_name || t("s2.liveRoom.defaultUser"),
    avatar: p.avatar_url || "",
    is_host: p.user_id === room?.owner_user_id,
    support_coins: sendersMap.get(p.user_id) || 0,
    identity: p.raw_profile, // Reuse already-loaded profile for visual badges only.
  }));

  merged.sort((a, b) => {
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
}, [roomId, activeParticipants, room?.owner_user_id]);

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
  const bgInitializedRef = useRef(false);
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
    if (!bgInitializedRef.current) {
      bgInitializedRef.current = true;
      return;
    }

    setBgVisible(false);
    const timer = setTimeout(() => {
      setBgVisible(true);
    }, 300);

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
  const [miniRoomMode, setMiniRoomMode] = useState(false);
  const [giftPanelOpen, setGiftPanelOpen] = useState(false);
  const [giftPanelTarget, setGiftPanelTarget] = useState(null);
  const [userWalletCoins, setUserWalletCoins] = useState(0);
  const [giftOverlay, setGiftOverlay] = useState(null);
  const giftOverlayTimerRef = useRef(null);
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
  const [micGiftTotals, setMicGiftTotals] = useState({});
  const [micGiftTotalsReady, setMicGiftTotalsReady] = useState(false);

  // PK States
  const [pkSession, setPkSession] = useState(null);
  const [pkParticipants, setPkParticipants] = useState([]);
  const [pkDisplaySides, setPkDisplaySides] = useState({ A: [], B: [] });
  const [pkLoading, setPkLoading] = useState(false);
  const [pkBusy, setPkBusy] = useState(false);
  const [pkRemainingMs, setPkRemainingMs] = useState(0);
  const [showPkModal, setShowPkModal] = useState(false);
  const [showGamesLobby, setShowGamesLobby] = useState(false);
  const [showSpinGame, setShowSpinGame] = useState(false);
  const [showRaceGame, setShowRaceGame] = useState(false);
  const [showCrackGame, setShowCrackGame] = useState(false);
  const [showSlotGame, setShowSlotGame] = useState(false);
  const [activeSpinSession, setActiveSpinSession] = useState(null);
  useEffect(() => {
    if (!roomId) return;
    let active = true;
    setActiveSpinSession(null);
    supabase.from('room_spin_sessions').select('*').eq('room_id', roomId)
      .eq('is_staff_practice', staffPractice).in('status', ['waiting', 'spinning'])
      .order('created_at', {ascending:false}).limit(1).maybeSingle()
      .then(({data}) => { if (active) setActiveSpinSession(data || null); });
    return () => { active = false; };
  }, [roomId, staffPractice]);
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
      if (seat.user_id && seat.user_id !== user?.id && !seen.has(seat.user_id)) {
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
      const uid = p.user_id || p.id;
      if (uid && uid !== user?.id && !seen.has(uid)) {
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
    return [allOption, micOption, ...activeParticipants];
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
      if (!roomId || !targetUserId) return;
      const nowMs = Date.now();
      const last = vehicleCooldownRef.current.get(String(targetUserId)) || 0;
      if (nowMs - last < 8000) return;
      vehicleCooldownRef.current.set(String(targetUserId), nowMs);

      try {
        const { data, error } = await supabase.rpc("cosmetic_appearance_read", {
          p_surface: "room",
          p_context: roomId,
          p_targets: [targetUserId],
        });
        if (error || !Array.isArray(data?.items)) return;
        const veh = data.items.find((x) => x.slot === "vehicle");
        if (!veh || !mountedRef.current) return;
        setVehicleEntrances((prev) =>
          [
            ...prev,
            {
              ...veh,
              key: `${targetUserId}_${nowMs}`,
              user_id: targetUserId,
              user_name: displayName || t("s2.liveRoom.defaultUser"),
              user_avatar: avatarUrl || FALLBACK_AVATAR,
            },
          ].slice(-5)
        );
      } catch {
        /* non-blocking entrance presentation */
      }
    },
    [roomId, t]
  );

  const pushJoinNotif = useCallback(
    (p) => {
      if (!p?.user_id) return;
      const name = p?.display_name || t("s2.liveRoom.defaultUser");
      const avatar = p?.avatar_url || FALLBACK_AVATAR;

      void triggerRoomVehicleEntrance(p.user_id, name, avatar);

      if (user?.id && String(p.user_id) === String(user.id)) return;

      const id = `${p.user_id}_${Date.now()}`;

      setJoinNotifs((prev) => {
        const next = [{ id, user_id: p.user_id, name, avatar_url: avatar, ts: Date.now() }, ...prev];
        return next.slice(0, 5);
      });

      setTimeout(() => {
        if (!mountedRef.current) return;
        setJoinNotifs((prev) => prev.filter((x) => x.id !== id));
      }, 3500);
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

  // ==========================================
  // 5. Derived Variables
  // ==========================================
  const effectiveRole = String(roomRole || myRoomRole || "").toLowerCase();
  const canModerate =
    isOwner ||
    effectiveRole === "host" ||
    effectiveRole === "mod";
  const isMicOpenMode = micMode === "open";

  const pendingRequests = micRequests.filter((r) => String(r.status || "").toLowerCase() === "pending");
  const myPendingRequest = user?.id ? pendingRequests.find((r) => String(r.user_id) === String(user.id)) : null;

  const invites = pendingRequests.filter((r) => String(r.note || "").toLowerCase().startsWith("invite|") && user?.id && String(r.user_id) === String(user.id) && (() => { const note = String(r.note || ""); const m = note.match(/by:([0-9a-f-]+)/i); const by = m?.[1] || null; return !(by && String(by) === String(user.id)); })());

  const myInviteRequest = user?.id
    ? pendingRequests.find((r) => {
      if (String(r.user_id) !== String(user.id)) return false;

      const note = String(r.note || "");
      if (!note.toLowerCase().startsWith("invite|")) return false;

      const by = note.match(/by:([0-9a-f-]+)/i)?.[1] || null;
      if (by && String(by) === String(user.id)) return false;

      return true;
    })
    : null;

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

  const toast = (msg, ms = 1400) => {
    setErr(msg);
    setTimeout(() => mountedRef.current && setErr(""), ms);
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
        const delay = Math.max(0, new Date(data.next_allowed_at).getTime() - Date.now());
        clearTimeout(globalCooldownTimerRef.current);
        setGlobalMsgCooldown(delay > 0);
        globalCooldownTimerRef.current = setTimeout(() => setGlobalMsgCooldown(false), delay);
      }
      if (!data?.success) throw data || new Error('unconfirmed');
      globalRequestRef.current = null;
      try { storage?.removeItem('famo:community-message:' + user.id); } catch { /* no storage */ }
      setGlobalMsgText('');
      setIsGlobalMsgMode(false);
      setShowTemplates(false);
      toastSuccess(t('s2.liveRoom.globalMsgSent'), 1400);
    } catch (error) {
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
      
      // Get current mic stream
      if (!rawMicStreamRef.current) {
        const stream = await navigator.mediaDevices.getUserMedia({ 
          audio: true 
        });
        rawMicStreamRef.current = stream;
      }

      // Apply filter
      const processedStream = await applyVoiceFilter(
        filterId, 
        rawMicStreamRef.current
      );

      // Replace LiveKit track with filtered stream
      const audioTrack = processedStream.getAudioTracks()[0];
      if (audioTrack && lkRoom.localParticipant) {
        await lkRoom.localParticipant.publishTrack(audioTrack, {
          name: 'microphone',
          source: Track.Source.Microphone,
        });
      }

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
          artist_name: meta?.artist_name || 'Famo Studio',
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
          artist_name: meta.artist_name || 'Famo Studio',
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
        payload: { room_id: roomId, action: 'resume', started_by: user?.id, ts: Date.now() },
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

    showEmojiEffect(user.id, emoji.src, isOnSeat, emoji.flip, emoji.animation);

    if (channelRef.current) {
      await channelRef.current.send({
        type: "broadcast",
        event: "room_emoji",
        payload,
      });
    }

    setShowEmojiPanel(false);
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
    const el = micSeatRefs.current[String(userId)];
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  };

  const openGiftPanelForUser = (targetUser) => {
    if (!targetUser?.id) return;
    setGiftTarget(targetUser);
    setGiftPanelTarget(targetUser.id);
    setGiftSelectedRecipient({
      id: targetUser.id,
      name: targetUser.name || targetUser.username || targetUser.display_name || targetUser.full_name || t("s2.liveRoom.defaultUser"),
      isHost: String(targetUser.id) === String(room?.owner_user_id),
      avatar_url: targetUser.avatar_url || targetUser.photo_url || targetUser.profile_image || targetUser.image || targetUser.avatar || null
    });
    setGiftTargetMode("single");
    setGiftPanelOpen(true);
  };

  const openGiftPanelForAll = () => {
    const allLabel = t('s2.liveRoom.everyoneInRoom');
    setGiftTarget(null);
    setGiftPanelTarget(room?.owner_user_id || null);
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

  const handleIncomingRoomGiftEvent = async (eventId, attempt = 0, overrideQuantity = null, shouldAffectPkDb = true, skipChatMessage = false, skipEffects = false) => {
    if (!eventId) return;

    if (processedRoomGiftIdsRef.current.has(eventId)) {
      return;
    }

    if (processingRoomGiftIdsRef.current.has(eventId)) {
      console.log("[ROOM_GIFT_EVENT_SKIPPED_ALREADY_PROCESSING]", { eventId, attempt });
      return;
    }

    processingRoomGiftIdsRef.current.add(eventId);
    console.log("[ROOM_GIFT_EVENT_PROCESSING_START]", { eventId, attempt });

    try {
      const fullEvent = await fetchLiveRoomGiftEventFull(eventId);

      console.log("[ROOM_GIFT_EVENT_FETCH_RESULT]", { eventId, attempt, fullEvent });

      if (!fullEvent) {
        processingRoomGiftIdsRef.current.delete(eventId);
        if (attempt < 5) {
          setTimeout(() => {
            handleIncomingRoomGiftEvent(eventId, attempt + 1, overrideQuantity, shouldAffectPkDb, skipChatMessage);
          }, 350);
        }
        return;
      }

      const effect = buildLiveRoomGiftEffect(fullEvent, i18n.language?.startsWith("ar") ? "ar" : "en");
      const finalQty = overrideQuantity || fullEvent?.quantity || 1;

      console.log("[ROOM_GIFT_EVENT_FULL]", fullEvent);
      console.log("[ROOM_GIFT_EFFECT_BUILT]", effect);

      processedRoomGiftIdsRef.current.add(eventId);
      processingRoomGiftIdsRef.current.delete(eventId);
      console.log("[ROOM_GIFT_EVENT_MARKED_PROCESSED]", { eventId });

      const enrichedEvent = {
        ...fullEvent,
        quantity: finalQty,
      };

      const addedCoins = getEventTotalCoins(enrichedEvent, finalQty);
      const receiverId = fullEvent?.receiver_id;

      if (receiverId && addedCoins > 0) {
        setMicGiftTotalsReady(true);
        micGiftTotalsHydratedRef.current = true;
        setMicGiftTotals(prev => {
          const nextTotal = (prev[receiverId] || 0) + addedCoins;
          console.log('[MIC_GIFT_TOTALS_UPDATED]', {
            receiverId,
            addedCoins,
            nextTotal
          });
          return {
            ...prev,
            [receiverId]: nextTotal
          };
        });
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

      console.log("[PK_PARTICIPANT_RESOLUTION]", {
        receiverId: fullEvent?.receiver_id || null,
        fromParticipantsCount: (currentPkParticipantsRaw || []).length,
        fromDisplaySidesCount: ((currentPkDisplaySides.A || []).length + (currentPkDisplaySides.B || []).length),
        effectiveCount: (effectivePkParticipants || []).length,
        matchedSide: participant?.side || null
      });

      console.log("[PK_SCORE_PROCESS_MODE]", {
        eventId,
        shouldAffectPkDb,
        receiverId: fullEvent?.receiver_id || null,
        participantSide: participant?.side || null,
        pkSessionId: currentPkSession?.id || null,
      });

      if (shouldAffectPkDb && participant && currentPkSession?.status === "live") {
        const nowMs = Date.now();
        const endsMs = currentPkSession?.ends_at
          ? new Date(currentPkSession.ends_at).getTime()
          : 0;

        if (!endsMs || nowMs <= endsMs) {
          const pkAddedCoins = getPkEventCoins(enrichedEvent);

          if (pkAddedCoins > 0) {
            if (import.meta.env.VITE_STAFF_POLICY_V1 === 'true') {
              await loadCurrentPkSession();
            } else {
            const { data: pkScoreRes, error: pkScoreErr } = await supabase.rpc(
              "get_live_room_pk_score",
              {
                p_pk_session_id: currentPkSession.id,
              }
            );

            if (pkScoreErr) {
              console.error("[PK_SCORE_RPC_ERROR]", pkScoreErr);
            } else if (pkScoreRes?.success) {
              const nextScores = {
                A: Number(pkScoreRes?.score_a || 0),
                B: Number(pkScoreRes?.score_b || 0),
              };

              setPkScores(nextScores);

              console.log("[PK_SCORE_UPDATED_FROM_DB]", {
                receiverId: fullEvent?.receiver_id,
                side: participant.side,
                pkAddedCoins,
                nextScores,
              });

              if (channelRef.current) {
                await channelRef.current.send({
                  type: "broadcast",
                  event: "pk_score_updated",
                  payload: {
                   room_id: roomId,
                    pk_session_id: currentPkSession.id,
                    score_a: nextScores.A,
                    score_b: nextScores.B,
                    ts: Date.now(),
                  },
                });
              }
            }
            }
          }
        }
      }

      const seatTarget = getSeatScreenPosition(fullEvent?.receiver_id);
      console.log('[ROOM_GIFT_TARGET_POSITION]', {
        receiverId: fullEvent?.receiver_id,
        seatTarget
      });

      if (effect && !skipEffects && effect.show_in_room_overlay !== false && !admittedGiftVisualsRef.current.has(String(eventId))) {
        admittedGiftVisualsRef.current.add(String(eventId));
        while (admittedGiftVisualsRef.current.size > 500) admittedGiftVisualsRef.current.delete(admittedGiftVisualsRef.current.values().next().value);
        const effectToAdd = {
          ...effect,
          metadata: fullEvent.metadata,
          quantity: finalQty,
          targetPosition: seatTarget || null,
          startMotion: false,
        };

        console.log('[ADDING_TO_ROOM_GIFT_EFFECTS]', {
          id: effectToAdd.id,
          effect_level: effectToAdd.effect_level,
          animation_type: effectToAdd.animation_type,
        });
        setRoomGiftEffects((prev) => {
          console.log('[SET_ROOM_GIFT_EFFECTS_CALLED]', {
            newId: effectToAdd.id,
            display_size: effectToAdd.display_size,
            stack: new Error().stack?.split('\n').slice(1, 4).join(' | ')
          });
          // نشيل أي effect قديم بنفس الـ gift_id أو event_id
          const filtered = prev.filter((item) =>
            String(item.id) !== String(effectToAdd.id) &&
            String(item.event_id) !== String(effectToAdd.event_id)
          );
          return [...filtered, effectToAdd].slice(-20); // Bound presentation backlog only.
        });

        // Each queued presentation owns its load/playback clock and cleanup.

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
        gift_name:
          effect?.gift_name ||
          (i18n.language?.startsWith("ar")
            ? fullEvent.gift_name_ar || fullEvent.gift_name_en
            : fullEvent.gift_name_en || fullEvent.gift_name_ar) ||
          t("s2.liveRoom.defaultGift"),
        gift_icon:
          effect?.icon_url ||
          fullEvent.icon_url ||
          null,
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

      if (!skipChatMessage) {
        setRoomGiftMessages((prev) => {
          if (prev.some((m) => m.id === giftMsg.id)) return prev;
          const nextMessages = [...prev, giftMsg];
          console.log("[ROOM_GIFT_MESSAGES_UPDATED]", nextMessages);
          return nextMessages;
        });
      }
      scheduleLeaderboardRefresh(400);

      processingRoomGiftIdsRef.current.delete(eventId);
    } catch (err) {
      console.error("[ROOM_GIFT_EVENT_ERROR]", err);
      processingRoomGiftIdsRef.current.delete(eventId);

      if (attempt < 5) {
        setTimeout(() => {
          handleIncomingRoomGiftEvent(eventId, attempt + 1, overrideQuantity, shouldAffectPkDb, skipChatMessage);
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
      const token = data.token;

      const roomUrl = data?.url || import.meta.env.VITE_LIVEKIT_URL;
      if (!roomUrl) throw new Error("Missing VITE_LIVEKIT_URL");

      const lkRoom = await connectVoice(roomUrl, token, {
        client: supabase, context: data.context,
        onMicrophoneFailure: (error) => {
          if (attempt !== voiceAttemptRef.current) return;
          setIsMicMuted(true);
          setVoiceError(error);
          toast(getLocalizedVoiceFailure(error), 4000);
        },
        onRetire: (error) => {
          if (attempt !== voiceAttemptRef.current) return;
          livekitRoomRef.current = null;
          setIsMicMuted(true);
          setVoiceError(error || new Error('voice_context_retired'));
          setVoiceStatus('error');
        },
      });

      if (attempt !== voiceAttemptRef.current) { lkRoom.disconnect(); return; }
      livekitRoomRef.current = lkRoom;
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
    try {
      setVoiceError(null);

      const lkRoom = livekitRoomRef.current;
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
  window.open(`/user/${userId}`, "_blank", "noopener,noreferrer");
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

    const { data, error } = await supabase
      .from("v_user_profile_public")
      .select("id,name,avatar_url,gender,age,country,living_in,plan,verified,is_vip,vip_until,vip_number,occupation")
      .in("id", unique);

    if (error) throw error;

    const m = new Map();
    (data || []).forEach((p) => {
      const normalized = {
        ...p,
        name: p?.name || t("s2.liveRoom.defaultUser"),
        avatar_url: p?.avatar_url || null,
      };
      m.set(p.id, normalized);
      profilesCacheRef.current.set(p.id, normalized);
    });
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
    setKickBusy(true);

    try {
      const bannedUntilIso = new Date(Date.now() + kickMinutes * 60 * 1000).toISOString();

      const { error: banErr } = await supabase.from("live_room_bans").upsert(
        {
          room_id: roomId,
          user_id: kickTargetId,
          banned_by: user.id,
          banned_until: bannedUntilIso,
          is_active: true,
          revoked_at: null,
        },
        { onConflict: "room_id,user_id" }
      );
      if (banErr) throw banErr;

        // أخرجه من الروم
        const { error: partErr } = await supabase
          .from("live_room_participants")
          .update({ left_at: new Date().toISOString() })
          .eq("room_id", roomId)
          .eq("user_id", kickTargetId)
          .is("left_at", null);
        if (partErr) throw partErr;

      try {
        await supabase.rpc("remove_user_from_mic", { p_room_id: roomId, p_user_id: kickTargetId });
      } catch { }

      await broadcastKick({ targetUserId: kickTargetId, untilIso: bannedUntilIso, isBan: false });

      closeKickConfirm();
      toast(t("s2.liveRoom.kickedForMinutes", { minutes: kickMinutes }), 1400);
    } catch (e) {
      console.error(e);
      setErr(e?.message || t("s2.liveRoom.failedKickUser"));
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

    if (!isOwner && room?.owner_user_id && String(banTargetId) === String(room?.owner_user_id)) {
      toast(t("s2.liveRoom.notAllowed"), 1400);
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

      await supabase
        .from("live_room_participants")
        .update({ left_at: new Date().toISOString() })
        .eq("room_id", roomId)
        .eq("user_id", banTargetId)
        .is("left_at", null);

      try {
        await supabase.rpc("remove_user_from_mic", { p_room_id: roomId, p_user_id: banTargetId });
      } catch { }

      await broadcastKick({ targetUserId: banTargetId, untilIso: null, isBan: true });

      closeBanConfirm();
      toast(t("s2.liveRoom.userBanned"), 1400);

      if (showSettings && settingsTab === "bans") {
        const list = await fetchBans();
        if (mountedRef.current) setBannedList(list);
      }
    } catch (e) {
      console.error(e);
      setErr(e?.message || t("s2.liveRoom.failedBanUser"));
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

      if (mountedRef.current) {
        setRoom(data);
        setMicMode(data?.mic_mode || "request");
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
  .select("user_id")
  .eq("room_id", roomId)
  .eq("role", "mod")
  .eq("is_active", true)
  .is("revoked_at", null);

    if (error) throw error;

    const nextMap = buildModeratorsMap(data || []);

    if (mountedRef.current) {
      setModeratorsMap(nextMap);
    }

    console.log("MODERATORS RAW:", data);
console.log("MODERATORS MAP:", nextMap);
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
        result = [
          { seat_no: 1, user_id: null, locked: false },
          { seat_no: 2, user_id: null, locked: false },
          { seat_no: 3, user_id: null, locked: false },
          { seat_no: 4, user_id: null, locked: false },
          { seat_no: 5, user_id: null, locked: false },
          { seat_no: 6, user_id: null, locked: false }
        ];
      }

      if (mountedRef.current && request === micSeatLoadRef.current && requestedRoom === micSeatRoomRef.current && scope === roomReadScopeRef.current) {
        setMicSeats((prev) => {
          const prevMap = new Map(
            (prev || []).map(u => [u.user_id || u.id, u])
          );

          return (result || []).map(seat => {
            const id = seat.user_id || seat.id;
            const existing = prevMap.get(id);

            return {
              ...seat,
              is_self_muted: existing?.is_self_muted ?? false,
              is_forced_muted: existing?.is_forced_muted ?? false,
            };
          });
        });
        console.log('[MIC_SEATS_MERGED]', result);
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

      const ids = rows.map((r) => r.user_id);

      const { data: profilesData, error: profilesError } = await supabase
        .from('v_user_profile_public')
        .select('id,profile_id,name,gender,age,from,bio,interests,plan,verified,last_seen,avatar_url,occupation,lookingfor,living_in,country,marital_status,from_country_code,living_in_country_code,living_in_code,from_code,marital,is_active_at,vip_number,is_vip,vip_until,last_seen_at,level,xp,public_badge,room_badge')
        .in('id', ids);

      if (profilesError) throw profilesError;

      const profilesMap = new Map((profilesData || []).map(p => [p.id, p]));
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
        setActiveParticipants(combined);
        setParticipantsMap(newParticipantsMap);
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
        const state = await readCanonicalChat(supabase, roomId);
        if (active) await messageReaderRef.current?.refresh();
        return state;
      },
      apply: state => {
        setRoom(prev => prev ? { ...prev, chat_disabled: state.chat_disabled } : prev);
        const canonicalGifts = normalizeGiftHistoryForRoomMessages(state.gifts);
        setRoomGiftMessages(prev => [...prev.filter(row => row.type !== 'gift' && row.content_type !== 'gift'), ...canonicalGifts]);
      },
    });
    chatInvalidatorRef.current = invalidator;
    return () => {
      active = false;
      invalidator.stop();
      if (chatInvalidatorRef.current === invalidator) chatInvalidatorRef.current = null;
    };
  }, [roomId, user?.id, isJoinedToRoom, admittedContext]);

  const fetchMessages = async () => {
    await messageReaderRef.current?.refresh();
  };

  useEffect(() => {
    if (!roomId || !user?.id || !isJoinedToRoom || admittedContext !== `${roomId}:${user.id}`) {
      setMessages([]);
      return;
    }
    const reader = createRoomMessageReader({
      client: supabase, roomId, onMessages: setMessages,
    });
    messageReaderRef.current = reader;
    void reader.start();
    return () => {
      if (messageReaderRef.current === reader) messageReaderRef.current = null;
      reader.stop();
    };
  }, [roomId, user?.id, isJoinedToRoom, admittedContext]);

  const fetchGiftHistory = async () => {
    if (!roomId) return [];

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

        if (room?.gift_counters_reset_at) {
          query = query.gte("created_at", room.gift_counters_reset_at);
        }

        const { data, error } = await query.range(from, from + pageSize - 1);

        if (error) throw error;
        if (!data || data.length === 0) break;

        all = [...all, ...data];

        if (data.length < pageSize) break;
        from += pageSize;
      }

      return all;
    } catch (err) {
      console.error("[FETCH_GIFT_HISTORY_ERROR]", err);
      return [];
    }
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
        .select("user_id")
        .eq("room_id", roomId)
        .eq("role", "mod")
        .eq("is_active", true);
      if (error) throw error;
      const m = new Map();
      (data || []).forEach((row) => m.set(row.user_id, true));
      return m;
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
    console.log('[MIC_INVITE_ACCEPT_START]', { roomId, requestId: invite.id });
    try {
      const { data, error } = await supabase.rpc('frontend_accept_mic_invite', {
        p_room_id: roomId,
        p_request_id: invite.id
      });
      console.log('[MIC_INVITE_ACCEPT_RESULT]', { data, error });
      if (error) throw error;

      toastSuccess(t("s2.liveRoom.inviteAccepted"), 1200);
      await loadMyMicInvites();
      await loadMicSeats();
      await loadMicRequests();
      await loadActiveParticipants();
    } catch (err) {
      toast(err?.message || t("s2.liveRoom.failedAcceptInvite"), 1400);
    }
  };

  const handleRejectMyInvite = async (invite) => {
    if (!invite || !roomId) return;
    console.log('[MIC_INVITE_REJECT_START]', { roomId, requestId: invite.id });
    try {
      const { data, error } = await supabase.rpc('frontend_reject_mic_invite', {
        p_room_id: roomId,
        p_request_id: invite.id
      });
      console.log('[MIC_INVITE_REJECT_RESULT]', { data, error });
      if (error) throw error;

      toast(t("s2.liveRoom.inviteRejected"), 1200);
      await loadMyMicInvites();
      await loadMicSeats();
      await loadMicRequests();
      await loadActiveParticipants();
    } catch (err) {
      toast(err?.message || t("s2.liveRoom.failedRejectInvite"), 1400);
    }
  };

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

      console.log("[PK_SESSION_DB_SCORE]", {
        pkSessionId: data?.id || null,
        scoreA: Number(data?.score_a || 0),
        scoreB: Number(data?.score_b || 0),
      });

      if (data?.status === 'finished' && pkShownResultRef.current !== data.id &&
          (pkSessionRef.current?.id === data.id || Date.now() - new Date(data.ends_at).getTime() < 30000)) {
        const players = await loadPkParticipants(data.id, isCurrent);
        if (!isCurrent() || !mountedRef.current) return undefined;
        pkShownResultRef.current = data.id;
        if (mountedRef.current) {
          setPkResultData({ winnerSide: data.winner_side, scoreA: Number(data.score_a), scoreB: Number(data.score_b),
            session: data, sideAPlayers: players.filter(p => p.side === 'A'), sideBPlayers: players.filter(p => p.side === 'B') });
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

  const fetchAll = async () => {
    setErr("");
    setLoading(true);

    try {
      if (user?.id) {
        const { data: profileData } = await supabase
          .from('v_user_profile_with_wallet')
          .select('is_vip, vip_until, vip_number')
          .eq('id', user.id)
          .maybeSingle();
        setCurrentUserProfile(profileData || null);

        const { data: walletData } = await supabase
          .from('wallets')
          .select('coins')
          .eq('user_id', user.id)
          .maybeSingle();
        if (walletData) setUserWalletCoins(walletData.coins || 0);
      } else {
        setCurrentUserProfile(null);
      }

      const roomData = await loadRoomCore();
      if (!roomData) {
        return;
      }

      await fetchRoomFollowState();

      const joined = await ensureJoinedToRoom(null, roomData);

      await loadRoomRole(roomData.owner_user_id);

      if (joined) {
        await loadActiveParticipants();
        await loadMicSeats();
      }

      await loadPkState();

      // Load active spin session
      const { data: spinData } = await supabase
        .from('room_spin_sessions')
        .select('*')
        .eq('room_id', roomId)
        .eq('is_staff_practice', staffPracticeRef.current)
        .in('status', ['waiting', 'spinning'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      setActiveSpinSession(spinData || null);

      await fetchPlaylist();

      try {
        const [req, , mutes, role, mods, giftHistory] = await Promise.all([
          loadMicRequests(),
          fetchMessages(),
          fetchMutes(),
          fetchMyRole(),
          fetchModerators(),
          fetchGiftHistory(),
        ]);

        await loadMyMicInvites();

        if (!mountedRef.current) return;

        setMutesMap(mutes);
        setMyRoomRole(role);
        setModeratorsMap(mods);

        const rebuiltTotals = rebuildMicGiftTotalsFromEvents(giftHistory);
        console.log('[MIC_GIFT_TOTALS_REBUILT]', rebuiltTotals);

        const normalizedGiftHistory = normalizeGiftHistoryForRoomMessages(giftHistory);
        setRoomGiftMessages(normalizedGiftHistory);

        console.log("[PK_HISTORY_INIT]", {
          giftHistoryCount: (giftHistory || []).length,
          normalizedGiftHistoryCount: normalizedGiftHistory.length
        });

        setTimeout(() => {
          if (!mountedRef.current) return;

          const rebuilt = rebuildPkScoresNow({
            session: pkSessionRef.current,
            participants: pkParticipantsRef.current,
            roomGiftMessagesSource: normalizedGiftHistory,
          });

          // setPkScores(rebuilt); // REMOVED to use DB score

          console.log("[PK_SCORE_REBUILD_AFTER_FETCHALL]", {
            sessionId: pkSessionRef.current?.id || null,
            participantsCount: (pkParticipantsRef.current || []).length,
            displaySidesCount:
              (pkDisplaySidesRef.current?.A || []).length +
              (pkDisplaySidesRef.current?.B || []).length,
            normalizedGiftHistoryCount: normalizedGiftHistory.length,
            rebuiltA: rebuilt?.A || 0,
            rebuiltB: rebuilt?.B || 0,
          });
        }, 0);

        setMicGiftTotals((prev) => {
          const next = { ...(prev || {}) };
          Object.entries(rebuiltTotals || {}).forEach(([userId, total]) => {
            next[userId] = Math.max(Number(next[userId] || 0), Number(total || 0));
          });
          return next;
        });

        setMicGiftTotalsReady(true);
        micGiftTotalsHydratedRef.current = true;

        console.log('[MIC_GIFT_TOTALS_READY]', {
          roomId,
          ready: true,
          totalsCount: Object.keys(rebuiltTotals || {}).length
        });

        processedRoomGiftIdsRef.current.clear();

        await refreshMicRequestsState();

      } catch (innerErr) {
        console.error('[ROOM_NON_CORE_LOAD_ERROR]', innerErr);
      }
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

      console.log('[MIC_GIFT_TOTALS_BOOTSTRAPPED]', {
        roomId,
        totalsCount: Object.keys(rebuiltTotals || {}).length
      });
    } catch (err) {
      console.error('[MIC_GIFT_TOTALS_BOOTSTRAP_ERROR]', err);
      setMicGiftTotalsReady(true);
      micGiftTotalsHydratedRef.current = true;
    }
  };

  const ensureJoinedToRoom = async (candidatePin = null) => {
    if (!roomId || !user?.id) return false;
    const scope = `${roomId}:${user.id}`;
    const gate = admissionAttemptRef.current;
    if (gate.scope !== scope || gate.leaving) return false;
    const pin = candidatePin || null;
    if (gate.pending?.pin === pin) return gate.pending.promise;
    const epoch = ++gate.epoch;
    const isCurrent = () => mountedRef.current && admissionAttemptRef.current === gate && gate.epoch === epoch && !gate.leaving;
    const cleanupTicket = seatCleanupGateRef.current.begin(roomId, user.id);
    const operation = (async () => {
    try {
      const {data, error} = await admitVoiceRoom(supabase, roomId, pin);
      if (error) throw error;
      if (data?.success !== true) throw Object.assign(new Error(data?.error || 'Failed to join room'), { admissionDenied: true });
      if (!isCurrent()) return false;
      gate.accepted = scope;
      setIsJoinedToRoom(true);
      seatCleanupGateRef.current.accept(cleanupTicket);
      setShowJoinPinModal(false); setJoinPinInput(""); setJoinPinError("");
      await loadActiveParticipants();
      await loadMicSeats();
      if (!isCurrent()) return false;
      setAdmittedContext(scope);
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
        // A timeout checking an existing session does not revoke admission.
        // The independent server snapshots still enforce every room permission.
        seatCleanupGateRef.current.accept(cleanupTicket);
        console.warn('[ROOM_ADMISSION_REFRESH_FAILED]', error?.code || error?.name || 'network');
        return true;
      }
      gate.accepted = null;
      seatCleanupGateRef.current.reject(cleanupTicket);
      setIsJoinedToRoom(false);
      setAdmittedContext(null);
      const message = error?.message || 'Failed to join room';
      if (/PIN/i.test(message)) {
        setShowJoinPinModal(true);
        setJoinPinError(candidatePin ? message : "");
        setErr("");
      } else { setShowJoinPinModal(false); setErr(message); }
      return false;
    }
    })();
    gate.pending = { pin, promise: operation };
    try { return await operation; }
    finally { if (gate.epoch === epoch && gate.pending?.promise === operation) gate.pending = null; }
  };

  const touchPresence = async () => {
    if (!user?.id || !roomId) return;

    try {
      await supabase
        .from("live_room_presence")
        .update({ last_seen: new Date().toISOString() })
        .eq("user_id", user.id)
        .eq("room_id", roomId);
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
        .eq('is_staff_practice', staffPracticeRef.current)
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

      await loadActiveParticipants();
      await cleanupStaleMicSeats();
    } catch (e) {
      console.error('[ROOM_LEAVE_ERROR]', e);
    }
  };

  const sendText = async () => {
    if (!isJoinedToRoom) {
      setErr('not_in_room');
      return;
    }

    const v = text.trim();
    if (!v || !user?.id || !roomId) return;

    setSending(true);
    setErr('');

    try {
      const { data, error } = await supabase.rpc('send_live_room_message', {
        p_room_id: roomId,
        p_content_type: 'text',
        p_content: v,
        p_attachment_url: null
      });

      if (error) throw error;
      if (data?.success === false) {
        throw new Error(data?.error || t('s2.liveRoom.failedSendMessage'));
      }

      setText('');
    } catch (e) {
      setErr(e?.message || t('s2.liveRoom.failedSendMessage'));
    } finally {
      setSending(false);
    }
  };

  const takeSeat = async (seatNo = null) => {
    if (!user?.id) return;

    const myParticipant = participantsMap[user.id] || activeParticipants.find(p => String(p.user_id) === String(user.id));
    if (!myParticipant) {
      setErr(t("s2.liveRoom.notActiveInRoom"));
      return;
    }

    if (seatNo && !canModerate) {
      const seat = micSeats.find((s) => s.seat_no === seatNo);
      if (seat?.locked) {
        toast(t("s2.liveRoom.seatLocked"), 1200);
        return;
      }
    }

    try {
      const rpcName = canModerate ? "take_mic_seat_mod_or_owner" : "take_mic_seat";
      const rpcArgs = canModerate
        ? { p_room_id: roomId, p_seat_no: seatNo }
        : { p_room_id: roomId, p_user_id: user.id, p_seat_no: seatNo };

      const { data, error } = await supabase.rpc(rpcName, rpcArgs);

      if (error) throw error;

      const ok = data?.success ?? data?.success === true;
      if (data && ok === false) throw new Error(data?.error || t("s2.liveRoom.failedTakeSeat"));

      await loadMicSeats();
    } catch (e) {
      setErr(e?.message || t("s2.liveRoom.failedTakeSeat"));
    }
  };

  const takeMicSeat = async (seatNo) => {
    if (!user?.id || !roomId || !seatNo) return;

    const myParticipant = participantsMap[user.id] || activeParticipants.find(p => String(p.user_id) === String(user.id));
    if (!myParticipant) {
      throw new Error(t("s2.liveRoom.notActiveInRoom"));
    }

    if (!canModerate) {
      const seat = micSeats.find(s => s.seat_no === seatNo);
      if (seat?.locked) throw new Error(t("s2.liveRoom.seatLocked"));
    }

    try {
      const rpcName = canModerate ? "take_mic_seat_mod_or_owner" : "take_mic_seat";
      const rpcArgs = canModerate
        ? { p_room_id: roomId, p_seat_no: seatNo }
        : { p_room_id: roomId, p_user_id: user.id, p_seat_no: seatNo };

      const { data, error } = await supabase.rpc(rpcName, rpcArgs);

      if (error) throw error;
      const ok = data?.success ?? data?.success === true;
      if (data && ok === false) throw new Error(data?.error || t("s2.liveRoom.failedTakeSeat"));

      await loadMicSeats();
    } catch (err) {
      throw err;
    }
  };

  const setRoomMicMode = async (mode) => {
    if (!roomId) return;
    const { data, error } = await supabase.rpc("set_live_room_mic_mode", {
      p_room_id: roomId,
      p_mode: mode,
    });
    if (error) throw error;
    if (!data?.success) throw new Error(data?.error || t("s2.liveRoom.failedUpdateMicMode"));
    setMicMode(mode);
  };

  const setSeatLocked = async (seatNo, locked) => {
    if (!roomId || !seatNo) return;

    const { data, error } = await supabase.rpc("set_mic_seat_locked", {
      p_room_id: roomId,
      p_seat_no: seatNo,
      p_locked: !!locked,
    });

    if (error) throw error;
    if (!data?.success) throw new Error(data?.error || t("s2.liveRoom.failedUpdateSeatLock"));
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

    if (error) throw error;
    if (!data?.success) throw new Error(data?.error || t("s2.liveRoom.failedMoveSeat"));

    await loadMicSeats();
  };

  const requestMic = async () => {
    if (!user?.id) return;

    const myParticipant = participantsMap[user.id] || activeParticipants.find(p => String(p.user_id) === String(user.id));
    if (!myParticipant) {
      setErr(t("s2.liveRoom.notActiveInRoom"));
      return;
    }

    if (micMode === "open") {
      takeSeat();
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
        throw new Error(data?.error || t("s2.liveRoom.failedRequestMic"));
      }

      void refreshMicRequestsState();
      toastSuccess(t("s2.liveRoom.micRequestSent"), 1400);
    } catch (e) {
      if (!mountedRef.current || roomReadScopeRef.current !== roomReadScope) return;
      setErr(e?.message || t("s2.liveRoom.failedRequestMic"));
    }
  };

  const removeFromMic = async (targetUserId) => {
    if (!targetUserId) return;

    if (!isOwner && String(targetUserId) === String(room?.owner_user_id)) {
      toast(t("s2.liveRoom.notAllowed"), 1200);
      return;
    }

    try {
      const { data, error } = await supabase.rpc("remove_user_from_mic", {
        p_room_id: roomId,
        p_user_id: targetUserId,
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t("s2.liveRoom.failedGeneric"));

      await loadMicSeats();
    } catch (e) {
      setErr(e?.message || t("s2.liveRoom.failedRemoveFromMic"));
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
      if (data?.success !== true) throw new Error(data?.error || t("s2.liveRoom.failedLeaveSeat"));
      if (!mountedRef.current || micSeatRoomRef.current !== leavingRoom || admissionAttemptRef.current.scope !== `${leavingRoom}:${leavingUser}`) return;
      // The server has committed. Invalidate reads begun before that commit so
      // an older response cannot put the departed user back onto their seat.
      micSeatLoadRef.current += 1;
      setMicSeats(previous => previous.map(seat => String(seat.user_id) === String(leavingUser)
        ? { ...seat, user_id: null, is_self_muted: false, is_forced_muted: false } : seat));
      setIsMicMuted(true);
      void livekitRoomRef.current?.setVoiceMicrophoneEnabled(false).catch(() => {});
      // Cleanup voice filters
      cleanupFilters();
      setActiveFilter('none');
      if (rawMicStreamRef.current) {
        rawMicStreamRef.current.getTracks().forEach(t => t.stop());
        rawMicStreamRef.current = null;
      }

      void loadMicSeats();
    } catch (e) {
      if (!mountedRef.current || roomReadScopeRef.current !== operation.scope || leaveSeatPendingRef.current !== operation) return;
      setErr(e?.message || t("s2.liveRoom.failedLeaveSeat"));
    } finally {
      if (leaveSeatPendingRef.current === operation) {
        leaveSeatPendingRef.current = null;
        if (mountedRef.current && roomReadScopeRef.current === operation.scope) setLeaveSeatPending(false);
      }
    }
  };

  const muteUser = async (targetUserId) => {
    if (!targetUserId || !user?.id) return;

    try {
      const { error } = await supabase.from("live_room_mutes").upsert(
        {
          room_id: roomId,
          user_id: targetUserId,
          muted_by: user.id,
          muted_until: null,
          is_active: true,
          revoked_at: null,
        },
        { onConflict: "room_id,user_id" }
      );
      if (error) throw error;
    } catch (e) {
      setErr(e?.message || t("s2.liveRoom.failedMuteUser"));
    }
  };

  const unmuteUser = async (targetUserId) => {
    if (!targetUserId || !user?.id) return;

    try {
      const { error } = await supabase
        .from("live_room_mutes")
        .update({ is_active: false, revoked_at: new Date().toISOString(), muted_by: user.id })
        .eq("room_id", roomId)
        .eq("user_id", targetUserId);

      if (error) throw error;
    } catch (e) {
      setErr(e?.message || t("s2.liveRoom.failedUnmuteUser"));
    }
  };

  const assignModerator = async (targetUserId) => {
    if (!isOwner || !targetUserId) return;
    try {
      const { error } = await supabase.from("live_room_roles").upsert(
        {
          room_id: roomId,
          user_id: targetUserId,
          role: "mod",
          is_active: true,
          revoked_at: null,
          created_by: user.id
        },
        { onConflict: "room_id,user_id" }
      );
      if (error) throw error;

      await loadRoomRole();
      await loadActiveParticipants();

      const mods = await fetchModerators();
      if (mountedRef.current) setModeratorsMap(mods);
      toastSuccess(t("s2.liveRoom.moderatorAssigned"), 1200);
    } catch (e) {
      setErr(e?.message || t("s2.liveRoom.failedAssignModerator"));
    }
  };

  const removeModerator = async (targetUserId) => {
    if (!isOwner || !targetUserId) return;
    try {
      const { error } = await supabase
        .from("live_room_roles")
        .update({ is_active: false, revoked_at: new Date().toISOString() })
        .eq("room_id", roomId)
        .eq("user_id", targetUserId);
      if (error) throw error;
      const mods = await fetchModerators();
      if (mountedRef.current) setModeratorsMap(mods);
      toastSuccess(t("s2.liveRoom.moderatorRemoved"), 1200);
    } catch (e) {
      setErr(e?.message || t("s2.liveRoom.failedRemoveModerator"));
    }
  };

  const inviteUserToMic = async (selectedInviteUserId) => {
    if (!user?.id || !roomId) return;

    const initialTargetUserId = inviteTargetUserId || selectedInviteUserId;

    if (!initialTargetUserId) { toast(t("s2.liveRoom.selectUserFirst"), 1200); return; }
    if (!seatMenuSeatNo) { toast(t("s2.liveRoom.selectSeatFirst"), 1200); return; }

    const targetUser = participantsMap[initialTargetUserId] || activeParticipants.find(p => String(p.user_id) === String(initialTargetUserId));
    if (!targetUser) {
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
        const { data, error } = await supabase.rpc("take_mic_seat_mod_or_owner", {
          p_room_id: roomId,
          p_seat_no: selectedSeatNo,
          p_target_user_id: finalTargetUserId
        });
        if (error) throw error;

        await loadMicSeats();

        toast(t("s2.liveRoom.invitedUserToMic"), 1200);
        setInviteOpen(false);
        setInviteTargetUserId(null);
        closeSeatMenu();
        return;
      }
    }

    const existing = micRequests.find(r =>
      String(r.user_id) === String(finalTargetUserId) &&
      String(r.status).toLowerCase() === "pending" &&
      String(r.note || "").startsWith("invite|")
    );

    if (existing) { toast(t("s2.liveRoom.inviteAlreadySent"), 1200); return; }

    try {
      console.log('[MIC_INVITE_RPC_START]', {
        roomId,
        targetUserId: finalTargetUserId,
        selectedSeatNo
      });

      const { data, error } = await supabase.rpc('send_mic_invite', {
        p_room_id: roomId,
        p_target_user_id: finalTargetUserId,
        p_seat_no: selectedSeatNo
      });

      console.log('[MIC_INVITE_RPC_RESULT]', { data, error });

      if (error) {
        throw error;
      }

      if (!data?.success) {
        throw new Error(data?.error || 'mic_invite_failed');
      }

      const req = await loadMicRequests();

      toast(t("s2.liveRoom.micInviteSent"), 1200);
      setInviteOpen(false);
      setInviteTargetUserId(null);
      closeSeatMenu();
    } catch (err) {
      toast(err?.message || t("s2.liveRoom.failedSendInvite"), 1400);
    }
  };

  const acceptInvite = async (inviteReq) => {
    if (!inviteReq || !user?.id || !roomId) return;
    if (String(inviteReq.user_id) !== String(user.id)) return;
    try {
      const alreadyOnMic = (micSeats || []).some(
        (s) => s.user_id && String(s.user_id) === String(user.id)
      );
      if (alreadyOnMic) {
        toast(t("s2.liveRoom.alreadyOnMicError"), 1400);
        await supabase.rpc("frontend_reject_mic_invite", { p_room_id: roomId, p_request_id: inviteReq.id });
        return;
      }

      const { data, error } = await supabase.rpc("frontend_accept_mic_invite", {
        p_room_id: roomId,
        p_request_id: inviteReq.id,
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t("s2.liveRoom.failedAcceptInvite"));

      toastSuccess(t("s2.liveRoom.inviteAccepted"), 1200);
      await loadMyMicInvites();
      await loadMicSeats();
    } catch (e) {
      toast(e?.message || t("s2.liveRoom.failedGeneric"), 1400);
    }
  };

  const rejectInvite = async (inviteReq) => {
    if (!inviteReq || !user?.id || !roomId) return;
    if (String(inviteReq.user_id) !== String(user.id)) return;
    try {
      const { error } = await supabase.rpc("frontend_reject_mic_invite", { p_room_id: roomId, p_request_id: inviteReq.id });
      if (error) throw error;

      toast(t("s2.liveRoom.inviteRejected"), 1200);
      await loadMyMicInvites();
    } catch (e) {
      toast(e?.message || t("s2.liveRoom.failedGeneric"), 1400);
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
      if (!data?.success) throw new Error(data?.error || t("s2.liveRoom.failedApprove"));
      if (!mountedRef.current || roomReadScopeRef.current !== roomReadScope) return;
      completeMicRequest(requestId);
      void Promise.all([loadMicSeats(), loadActiveParticipants(), refreshMicRequestsState()]);
      toastSuccess(data.already_on_mic ? t("s2.liveRoom.alreadyOnMicCleared") : t("s2.liveRoom.micRequestApproved"), 1600);
    } catch (e) {
      if (!mountedRef.current || roomReadScopeRef.current !== roomReadScope) return;
      setErr(e?.message || t("s2.liveRoom.failedApproveMicRequest"));
    }
  };

  const rejectRequest = async (requestId) => {
    try {
      console.log('[MIC_REQUEST_REJECT_START]', {
        requestId: requestId
      });

      const { data, error } = await supabase.rpc('frontend_reject_live_room_mic_request', {
        p_request_id: requestId,
        p_reason: 'Rejected by host'
      });

      console.log('[MIC_REQUEST_REJECT_RESULT]', { data, error });

      if (error) {
        throw error;
      }

      if (!data?.success) {
        throw new Error(data?.error || 'mic_request_reject_failed');
      }

      if (!mountedRef.current || roomReadScopeRef.current !== roomReadScope) return;
      completeMicRequest(requestId);
      void Promise.all([loadMicSeats(), loadActiveParticipants(), refreshMicRequestsState()]);
      toast(t("s2.liveRoom.micRequestRejected"), 1400);
    } catch (e) {
      if (!mountedRef.current || roomReadScopeRef.current !== roomReadScope) return;
      setErr(e?.message || t("s2.liveRoom.failedRejectMicRequest"));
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

  const handleRoomAvatarUpload = async (e) => {
    if (!isOwner) {
      toast(t("s2.liveRoom.onlyOwnersAvatar"));
      return;
    }

    console.log('[ROOM_AVATAR_UPLOAD] User is owner, proceeding with upload', {
      userId: user?.id,
      roomOwnerId: room?.owner_user_id,
      roomId
    });

    const file = e.target.files?.[0];
    if (!file) return;

    console.log('[ROOM_AVATAR_UPLOAD] Starting upload:', {
      fileName: file.name,
      fileType: file.type,
      fileSize: file.size,
      roomId,
      userId: user?.id,
      isOwner
    });

    // Validate file size (e.g., max 5MB)
    const maxSize = 5 * 1024 * 1024; // 5MB
    if (file.size > maxSize) {
      toast(t("s2.liveRoom.fileTooLarge5MB"));
      return;
    }

    setRoomAvatarUploading(true);

    try {
      const ext = getExt(file);
      const path = `${roomId}/avatar.${ext}`;

      console.log('[ROOM_AVATAR_UPLOAD] Uploading to path:', path);

      // Check if bucket exists by trying to list its contents
      console.log('[ROOM_AVATAR_UPLOAD] Checking bucket by listing contents...');
      const { data: files, error: listContentsError } = await supabase.storage
        .from('room_avatars')
        .list('', { limit: 1 });

      if (listContentsError) {
        console.error('[ROOM_AVATAR_UPLOAD] List contents error:', listContentsError);
        // If we can't list contents, bucket might not exist or no permissions
        console.log('[ROOM_AVATAR_UPLOAD] Bucket may not exist or no list permissions, trying upload anyway...');
      } else {
        console.log('[ROOM_AVATAR_UPLOAD] Bucket exists (can list contents), files found:', files?.length || 0);
      }

      // Also try the old method
      const { data: allBuckets, error: listError } = await supabase.storage.listBuckets();
      if (listError) {
        console.error('[ROOM_AVATAR_UPLOAD] List buckets error:', listError);
      } else {
        const bucketExists = allBuckets?.some(b => b.name === 'room_avatars');
        console.log('[ROOM_AVATAR_UPLOAD] Bucket in list:', bucketExists, 'All buckets:', allBuckets?.map(b => b.name));
      }

      // Try to upload to storage
      console.log('[ROOM_AVATAR_UPLOAD] Attempting upload...');
      const { error: uploadError } = await supabase.storage
        .from('room_avatars')
        .upload(path, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type,
        });

      if (uploadError) {
        console.error('[ROOM_AVATAR_UPLOAD] Upload error:', uploadError);

        // If bucket doesn't exist, provide helpful error message
        if (uploadError.message?.includes('not found') || uploadError.message?.includes('does not exist')) {
          throw new Error('Storage bucket "room_avatars" does not exist. Please create it in your Supabase dashboard: Storage > Create bucket > Name: "room_avatars" > Make it public > Allow PNG/GIF files. See SUPABASE_BUCKETS.md for detailed instructions.');
        }

        throw new Error(`Upload failed: ${uploadError.message}`);
      }

      console.log('[ROOM_AVATAR_UPLOAD] Upload successful');

      // Get public URL
      const { data: publicUrlData } = supabase.storage
        .from('room_avatars')
        .getPublicUrl(path);

      const avatarUrl = publicUrlData.publicUrl;
      console.log('[ROOM_AVATAR_UPLOAD] Public URL:', avatarUrl);

      // Update room avatar_url
      console.log('[ROOM_AVATAR_UPLOAD] Attempting database update', {
        roomId,
        avatarUrl,
        userId: user?.id,
        roomOwnerId: room?.owner_user_id
      });

      // Get current auth user to ensure it's the same
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) {
        throw new Error('Authentication error: ' + authError?.message);
      }
      const authUserId = authData.user.id;
      console.log('[ROOM_AVATAR_UPLOAD] Auth user ID:', authUserId, 'matches user.id:', user?.id === authUserId);

      const { error: updateError } = await supabase
        .from('live_rooms')
        .update({ avatar_url: avatarUrl })
        .eq('id', roomId)
        .eq('owner_user_id', authUserId);

      if (updateError) {
        console.error('[ROOM_AVATAR_UPLOAD] Update error:', updateError);
        throw updateError;
      }

      console.log('[ROOM_AVATAR_UPLOAD] Database update successful');

      // Update local room state
      setRoom(prev => prev ? { ...prev, avatar_url: avatarUrl } : prev);

      toastSuccess(t("s2.liveRoom.roomAvatarUpdated"));
    } catch (error) {
      console.error('[ROOM_AVATAR_UPLOAD] Error:', error);
      toast(t("s2.liveRoom.failedUploadAvatar", { error: error.message }));
    } finally {
      setRoomAvatarUploading(false);
      // Reset input
      if (roomAvatarInputRef.current) {
        roomAvatarInputRef.current.value = '';
      }
    }
  };

  const handleRoomAvatarVipUpload = async (e) => {
    if (!isOwner) {
      toast(t("s2.liveRoom.onlyOwnersAvatar"));
      return;
    }

    if (!isVipActive(currentUserProfile)) {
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
          throw new Error('Storage bucket "room_avatars" does not exist. Please create it in your Supabase dashboard: Storage > Create bucket > Name: "room_avatars" > Make it public.');
        }
        throw new Error(`Upload failed: ${uploadError.message}`);
      }

      const { data: publicUrlData } = supabase.storage
        .from('room_avatars')
        .getPublicUrl(path);

      const avatarUrl = publicUrlData.publicUrl;

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) {
        throw new Error('Authentication error: ' + authError?.message);
      }
      const authUserId = authData.user.id;

      const { error: updateError } = await supabase
        .from('live_rooms')
        .update({ avatar_url: avatarUrl })
        .eq('id', roomId)
        .eq('owner_user_id', authUserId);

      if (updateError) throw updateError;

      setRoom((prev) => (prev ? { ...prev, avatar_url: avatarUrl } : prev));
      toastSuccess(t("s2.liveRoom.roomAvatarUpdated"));
    } catch (error) {
      toast(t("s2.liveRoom.failedUploadAvatar", { error: error.message }));
    } finally {
      setRoomAvatarVipUploading(false);
      if (roomAvatarVipInputRef.current) {
        roomAvatarVipInputRef.current.value = '';
      }
    }
  };

  const handleRoomBackgroundUpload = async (e) => {
    if (!isOwner) {
      toast(t("s2.liveRoom.onlyOwnersBackground"));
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
        throw new Error('Room not found');
      }
      if (!currentUserId) {
        throw new Error('User not found');
      }

      const ext = getExt(file);
      const filePath = `${targetRoomId}/${currentUserId}/background.${ext}`;

      console.log('[ROOM_BACKGROUND_UPLOAD] Starting upload', { roomId: targetRoomId, filePath, fileName: file.name });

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
          throw new Error('Storage bucket "room_backgrounds" does not exist. Please create it in your Supabase dashboard or via create-buckets.sh.');
        }
        throw new Error(`Upload failed: ${uploadError.message}`);
      }

      const { data: publicUrlData } = supabase.storage
        .from('room_backgrounds')
        .getPublicUrl(filePath);

      const newUrl = publicUrlData?.publicUrl;
      if (!newUrl) {
        throw new Error('Failed to obtain public background URL');
      }

      // Pure background update flow: update current room only, never create/insert.
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData?.user?.id) {
        throw new Error('Authentication error: ' + (authError?.message || 'Not authenticated'));
      }
      const authUserId = authData.user.id;

      const { error: updateError } = await supabase
        .from('live_rooms')
        .update({ background_url: newUrl })
        .eq('id', targetRoomId)
        .eq('owner_user_id', authUserId);

      if (updateError) {
        console.error('[ROOM_BACKGROUND_UPLOAD] Update error:', updateError);
        throw updateError;
      }

      setRoom(prev => prev ? { ...prev, background_url: newUrl } : prev);
      await handleBackgroundChanged(newUrl);
      toastSuccess(t("s2.liveRoom.roomBackgroundUpdated"));
    } catch (error) {
      console.error('[ROOM_BACKGROUND_UPLOAD] Error:', error);
      toast(t("s2.liveRoom.failedUploadBackground", { error: error.message }));
    } finally {
      setRoomBackgroundUploading(false);
      if (roomBackgroundInputRef.current) {
        roomBackgroundInputRef.current.value = '';
      }
    }
  };

  const handleBackgroundChanged = useCallback(async (newUrl) => {
    if (!channelRef.current) return;
    await channelRef.current.send({
      type: "broadcast",
      event: "background_changed",
      payload: {
        room_id: roomId,
        background_url: newUrl,
        ts: Date.now(),
      },
    });
  }, [roomId]);

  const handleRoomBackgroundVipUpload = async (e) => {
    if (!isOwner) {
      toast(t("s2.liveRoom.onlyOwnersBackground"));
      return;
    }

    if (!isVipActive(currentUserProfile)) {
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
        throw new Error('Room not found');
      }
      if (!currentUserId) {
        throw new Error('User not found');
      }

      const ext = getExt(file);
      const filePath = `${targetRoomId}/${currentUserId}/background.${ext}`;

      console.log('[ROOM_BACKGROUND_VIP_UPLOAD] Starting upload', { roomId: targetRoomId, filePath, fileName: file.name });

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
          throw new Error('Storage bucket "room_backgrounds" does not exist. Please create it in your Supabase dashboard or via create-buckets.sh.');
        }
        throw new Error(`Upload failed: ${uploadError.message}`);
      }

      const { data: publicUrlData } = supabase.storage
        .from('room_backgrounds')
        .getPublicUrl(filePath);

      const newUrl = publicUrlData?.publicUrl;
      if (!newUrl) {
        throw new Error('Failed to obtain public background URL');
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData?.user?.id) {
        throw new Error('Authentication error: ' + (authError?.message || 'Not authenticated'));
      }
      const authUserId = authData.user.id;

      const { error: updateError } = await supabase
        .from('live_rooms')
        .update({ background_url: newUrl })
        .eq('id', targetRoomId)
        .eq('owner_user_id', authUserId);

      if (updateError) {
        console.error('[ROOM_BACKGROUND_VIP_UPLOAD] Update error:', updateError);
        throw updateError;
      }

      setRoom(prev => prev ? { ...prev, background_url: newUrl } : prev);
      toastSuccess(t("s2.liveRoom.roomBackgroundUpdated"));
    } catch (error) {
      console.error('[ROOM_BACKGROUND_VIP_UPLOAD] Error:', error);
      toast(t("s2.liveRoom.failedUploadBackground", { error: error.message }));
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

  const handleExitRoom = async () => {
    setLeaveRoomOpen(false);
    await stopVoice();
    await leaveRoomPresence();
    navigate("/rooms", { replace: true });
  };

  const handleResetMicGiftCounters = async () => {
    if (!roomId || !canModerate) return;

    const confirmed = window.confirm(t("s2.liveRoom.confirmResetGiftCounters"));
if (!confirmed) return;

    console.log('[ROOM_GIFT_RESET_CONFIRMED]', { roomId });

    try {
      const { data, error } = await supabase.rpc("reset_live_room_gift_counters", {
        p_room_id: roomId
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t("s2.liveRoom.failedResetCounters"));

      const resetAt = data?.reset_at || new Date().toISOString();

      setMicGiftTotals({});
      setMicGiftTotalsReady(true);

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

      toast(t("s2.liveRoom.supportCountersReset"), 1400);

      console.log("[ROOM_GIFT_COUNTERS_RESET]", {
        roomId,
        resetAt
      });

      await fetchAll();
    } catch (err) {
      console.error("[RESET_GIFT_COUNTERS_ERROR]", err);
      toast(err?.message || t("s2.liveRoom.failedResetCounters"), 1400);
    }
  };

  const handleClearChat = async () => {
    try {
      const { error } = await supabase.rpc("clear_live_room_messages", {
        p_room_id: roomId,
      });

      if (error) throw error;

      setMessages([]);
      setRoomGiftMessages([]);

      if (channelRef.current) {
        await channelRef.current.send({
          type: "broadcast",
          event: "chat_cleared",
          payload: { room_id: roomId, ts: Date.now() },
        });
      }

      toastSuccess(t("s2.liveRoom.chatCleared"), 1400);
    } catch (err) {
      toast(err?.message || t("s2.liveRoom.failedClearChat"), 1400);
    }
  };

  const handleToggleChat = async () => {
    try {
      const newChatDisabled = !room?.chat_disabled;

      const { error } = await supabase
        .from("live_rooms")
        .update({ chat_disabled: newChatDisabled })
        .eq("id", room?.id);

      if (error) throw error;

      setRoom((prev) => ({ ...prev, chat_disabled: !prev?.chat_disabled }));

      if (channelRef.current) {
        await channelRef.current.send({
          type: "broadcast",
          event: "chat_toggled",
          payload: { room_id: roomId, chat_disabled: newChatDisabled },
        });
      }

      toast(newChatDisabled ? t("s2.liveRoom.chatDisabledToast") : t("s2.liveRoom.chatEnabledToast"), 1400);
    } catch (err) {
      toast(err?.message || t("s2.liveRoom.failedUpdateChatStatus"), 1400);
    }
  };

  const handleLockRoom = async (durationHours, _coinsCost, lockPin) => {
    try {
      if (!user?.id || !roomId) return;

      if (!/^\d{4}$/.test(String(lockPin || ""))) {
        toast(t("s2.liveRoom.enterValid4DigitPin"), 1400);
        return;
      }

      const duration = Number(durationHours || 0);
      const request = await roomLockRequest(user.id, roomId, true, duration, String(lockPin));
      const { data: result, error } = await supabase.rpc('set_room_lock_secure', {
        p_room_id: roomId, p_locked: true, p_duration_hours: duration,
        p_pin: String(lockPin), p_request_id: request.id,
      });
      if (error || !result?.success) throw error || new Error('lock_not_confirmed');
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
  })).catch(() => { /* The authoritative lock already succeeded; a broadcast is best effort. */ });
}

// broadcast global for lobby
const globalChannel = supabase.channel('rooms_lobby_lock_rt');
await Promise.resolve().then(() => globalChannel.send({
  type: "broadcast",
  event: "room_locked",
  payload: { room_id: roomId, is_locked: result.is_locked },
})).catch(() => { /* Do not present a completed charge as a failed operation. */ });
supabase.removeChannel(globalChannel).catch(() => { });

      if (cost > 0) {
        fetchUserWallet(user.id).catch(() => { });
      }
      toastSuccess(result.is_locked ? t("s2.liveRoom.roomLockedSuccess") : t("s2.liveRoom.roomLockConfirmed"), 1400);
    } catch (err) {
      toast(getLocalizedRoomLockError(err), 2500);
    }
  };

  const handleUnlockRoom = async () => {
    try {
      if (!roomId) return;

      const request = await roomLockRequest(user.id, roomId, false, 0, null);
      const { data: result, error } = await supabase.rpc('set_room_lock_secure', {
        p_room_id: roomId, p_locked: false, p_duration_hours: 0, p_pin: null, p_request_id: request.id,
      });
      if (error || !result?.success) throw error || new Error('unlock_not_confirmed');
      request.confirm();

      let preservedLockExpiresAt = room?.lock_expires_at ?? null;
      setRoom((prev) => {
        preservedLockExpiresAt = prev?.lock_expires_at ?? null;
        return { ...prev, is_locked: false };
      });

      if (channelRef.current) {
        await channelRef.current.send({
          type: "broadcast",
          event: "room_unlocked",
          payload: {
            room_id: roomId,
            is_locked: false,
            lock_expires_at: room?.lock_expires_at,
            ts: Date.now(),
          },
        });
      }

      // broadcast global for lobby
const globalChannel = supabase.channel('rooms_lobby_lock_rt');
await globalChannel.send({
  type: "broadcast",
  event: "room_unlocked",
  payload: { room_id: roomId, is_locked: false, lock_expires_at: room?.lock_expires_at },
});
supabase.removeChannel(globalChannel);

toastSuccess(t("s2.liveRoom.roomUnlocked"), 1400);
    } catch (err) {
      toast(err?.message || t("s2.liveRoom.failedUnlockRoom"), 1400);
    }
  };

  const handleStartPkSession = async () => {
    if (!pkSession?.id || !canModerate) return;

    const input = window.prompt(t("s2.liveRoom.promptPkDuration"), "5");
    const minutes = Number(input || 0);

    if (!minutes || minutes < 1) {
      toast(t("s2.liveRoom.invalidPkDuration"), 1400);
      return;
    }

    setPkBusy(true);
    try {
      const { data, error } = await supabase.rpc("start_live_room_pk_session", {
        p_pk_session_id: pkSession.id,
        p_duration_seconds: minutes * 60,
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t("s2.liveRoom.failedStartPk"));

      toast(t("s2.liveRoom.pkStarted"), 1400);
      await loadPkState();

      if (channelRef.current) {
        await channelRef.current.send({
          type: "broadcast",
          event: "pk_updated",
          payload: {
            room_id: roomId,
            pk_session_id: pkSession.id,
            ts: Date.now(),
          }
        });
      }
    } catch (err) {
      console.error("[PK_START_ERROR]", err);
      toast(err?.message || t("s2.liveRoom.failedStartPk"), 1400);
    } finally {
      setPkBusy(false);
    }
  };

  const handleCancelPkSession = async () => {
    if (!pkSession?.id || !canModerate) return;

    const confirmed = window.confirm(t("s2.liveRoom.confirmCancelPk"));
    if (!confirmed) return;

    setPkBusy(true);
    try {
      const { data, error } = await supabase.rpc("cancel_live_room_pk_session", {
        p_pk_session_id: pkSession.id,
        p_reason: "Cancelled from room UI"
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t("s2.liveRoom.failedCancelPk"));

      toast(t("s2.liveRoom.pkCancelled"), 1400);
      await loadPkState();

      if (channelRef.current) {
        await channelRef.current.send({
          type: "broadcast",
          event: "pk_updated",
          payload: {
            room_id: roomId,
            pk_session_id: pkSession.id,
            ts: Date.now(),
          }
        });
      }
    } catch (err) {
      console.error("[PK_CANCEL_ERROR]", err);
      toast(err?.message || t("s2.liveRoom.failedCancelPk"), 1400);
    } finally {
      setPkBusy(false);
    }
  };

  const handleCreatePk = async () => {
    if (pkBusy || !canModerate) return;
    const requiredCount = getRequiredPkTeamSize(pkMode);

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
      toast(t("s2.liveRoom.selectExactSeatsEachSide", { count: requiredCount }), 1400);
      return;
    }

    const overlap = selectedSeatsA.some((seat) => selectedSeatsB.includes(seat));
    if (overlap) {
      toast(t("s2.liveRoom.sameSeatBothSides"), 1400);
      return;
    }

    const selectedA = occupiedPkEligibleSeats.filter((s) =>
      selectedSeatsA.includes(String(s.seat_no))
    );
    const selectedB = occupiedPkEligibleSeats.filter((s) =>
      selectedSeatsB.includes(String(s.seat_no))
    );

    if (selectedA.length !== requiredCount || selectedB.length !== requiredCount) {
      toast(t("s2.liveRoom.selectedSeatsNeedUsers"), 1400);
      return;
    }

    setPkBusy(true);

    try {
      const { data, error } = await supabase.rpc('create_and_start_live_room_pk', {
        p_room_id: roomId,
        p_mode: pkMode,
        p_duration_seconds: Number(pkDuration) * 60,
        p_participants: [
          ...selectedA.map(s => ({ user_id: s.user_id, side: 'A', seat_no: Number(s.seat_no) })),
          ...selectedB.map(s => ({ user_id: s.user_id, side: 'B', seat_no: Number(s.seat_no) })),
        ],
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t("s2.liveRoom.failedStartPk"));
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
      toast(err?.message || t("s2.liveRoom.failedStartPk"), 1400);
    } finally {
      setPkBusy(false);
    }
  };

  const renderRoleBadge = (uid) => {
    if (!uid) return null;
    if (String(uid) === String(room?.owner_user_id)) {
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-white shadow-sm">{t("s2.liveRoom.roleHost")}</span>;
    }
    if (moderatorsMap.has(uid)) {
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
  if (!pkSession?.id) return;
  if (pkSession?.status !== 'live') return;
  if (!pkSession?.end_at) return;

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
  };
}, [pkSession?.id, pkSession?.status, pkSession?.end_at]);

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

  const combinedMessages = [...messages, ...roomGiftMessages]
    .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));

  const visibleMessages = combinedMessages.filter(m => 
  m.type === 'spin_result' || 
  m.type === 'join_notification' ||
  new Date(m.created_at).getTime() >= joinTime
);

  useEffect(() => {
    const scrollToBottom = () => {
      if (chatBottomRef.current) {
        chatBottomRef.current.scrollIntoView({
          behavior: "smooth",
          block: "end",
        });
      }

      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    };

    if (userScrolledUpRef.current) return;

    const timer = setTimeout(scrollToBottom, 50);
    return () => clearTimeout(timer);
  }, [visibleMessages]);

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
    pkSessionRef.current = pkSession;
  }, [pkSession]);

  useEffect(() => {
    pkParticipantsRef.current = pkParticipants;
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
    const resume = () => { if (!livekitRoomRef.current) recovery.schedule(); };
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
      if (miniRoomActiveRef.current) return;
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

  useEffect(() => {
    const lkRoom = livekitRoomRef.current;
    if (!lkRoom || voiceStatus !== "connected") return;

    let mounted = true;

    const tick = () => {
      if (!mounted) return;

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
        const ids = new Set([
          ...Object.keys(prev || {}),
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

        return next;
      });
    };

    tick();
    const interval = setInterval(tick, 120);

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

    console.log('[VOICE_SYNC_SHOULD_ENABLE]', {
      isOnSeat: !!mySeat,
      isMicMuted,
      shouldEnableMic
    });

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

      setMutedUsers(next);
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

    const interval = setInterval(syncMutedState, 1000);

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
    const onVis = () => {
      if (!user?.id) return;
      if (document.visibilityState === "visible") ensureJoinedToRoom();
      else touchPresence();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, user?.id]);

  useEffect(() => {
    if (!roomId || !user?.id || !isJoinedToRoom) return;

    const interval = setInterval(async () => {
      try {
        await supabase
          .from('live_room_participants')
          .update({ last_seen_at: new Date().toISOString() })
          .eq('room_id', roomId)
          .eq('user_id', user.id)
          .is('left_at', null);
      } catch (err) {
      }
    }, 20000);

    return () => clearInterval(interval);
  }, [roomId, user?.id, isJoinedToRoom]);

  useEffect(() => {
    if (!roomId || !user?.id) {
      return () => {
        mountedRef.current = false;
        if (repeatHideTimerRef.current) clearTimeout(repeatHideTimerRef.current);
        roomMusicPlayer.cleanup();
        clearInterval(musicProgressIntervalRef.current);
      };
    }

    mountedRef.current = true;

    const init = async () => {
      await fetchAll();
      await fetchActiveGlobalMessage();
    };

    init();

    const heartbeat = setInterval(async () => {
      await touchPresence();
    }, 20000);

    const onBeforeUnload = () => {
      if (miniRoomActiveRef.current) return;
      // keepalive: true guarantees the request completes even after the page unloads.
      // This handles the browser-close case where async calls are normally cancelled.
      if (activeLudoSessionIdRef.current && user?.id && accessTokenRef.current) {
        fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/rest/v1/rpc/resign_ludo_game`,
          {
            method: 'POST',
            keepalive: true,
            headers: {
              apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
              Authorization: `Bearer ${accessTokenRef.current}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              p_session_id: activeLudoSessionIdRef.current,
              p_user_id: user.id,
            }),
          }
        ).catch(() => {});
      }
      leaveRoomPresence();
    };
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      mountedRef.current = false;
      if (repeatHideTimerRef.current) clearTimeout(repeatHideTimerRef.current);
      roomMusicPlayer.cleanup();
      clearInterval(musicProgressIntervalRef.current);
      clearInterval(heartbeat);
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (miniRoomActiveRef.current) return;
      leaveRoomPresence();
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

  useEffect(() => {
    if (!roomId) return;
    // Reconcile authoritative cron/manual results even when the initiating client has left.
    let busy = false;
    const timer = setInterval(async () => {
      if (busy || document.hidden) return;
      busy = true;
      try { await loadPkState(); } finally { busy = false; }
    }, 5000);
    return () => clearInterval(timer);
  }, [roomId]);

  useEffect(() => {
    if (!roomId || !user?.id || admittedContext !== `${roomId}:${user.id}`) return;
    let active = true;
    const stop = startRoomMicReconciliation({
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
          const [, req, , mutes] = await Promise.all([
            loadMicSeats(),
            loadMicRequests(),
            fetchMessages(),
            fetchMutes(),
          ]);
          if (!mountedRef.current || !isCurrent()) return;

          setMutesMap(mutes);

          const currentIds = new Set((ppl || []).map((x) => String(x.user_id)));
          const prevIds = lastJoinIdsRef.current || new Set();

          (ppl || []).forEach((p) => {
            const id = String(p.user_id);
            if (!prevIds.has(id)) {
              if (user?.id && String(user.id) !== id) {
                try { pushJoinNotif(p); } catch { }
              }
            }
          });

          lastJoinIdsRef.current = currentIds;
        } catch {
        }
      }, 2500);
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
          console.log("[ROOM_GIFT_BROADCAST_RECEIVED]", payload);

          const eventId = payload?.event_id;
          const payloadRoomId = payload?.room_id;
          const qty = payload?.quantity || 1;
          const broadcastEffectLevel = payload?.effect_level || null;
          const broadcastAnimationType = payload?.animation_type || null;

          if (!eventId) return;
          if (payloadRoomId && String(payloadRoomId) !== String(roomId)) return;
          if (processedRoomGiftIdsRef.current.has(eventId)) return;

          // PK score always affects DB regardless of who sent the gift
          await handleIncomingRoomGiftEvent(eventId, 0, qty, true, true, false);
        } catch (err) {
          console.error("[ROOM_GIFT_BROADCAST_ERROR]", err);
        }
      });

      ch.on("broadcast", { event: "gift_counters_reset" }, async ({ payload }) => {
        try {
          if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;

          const resetAt = payload?.reset_at || new Date().toISOString();

          setMicGiftTotals({});
          setMicGiftTotalsReady(true);
          setRoom((prev) => ({
            ...(prev || {}),
            gift_counters_reset_at: resetAt
          }));

          try {
            sessionStorage.removeItem(getMicGiftTotalsStorageKey(roomId));
          } catch { }

          await fetchAll();
        } catch (err) {
          console.error("[ROOM_GIFT_COUNTERS_RESET_BROADCAST_ERROR]", err);
        }
      });

      ch.on("broadcast", { event: "gift_sent" }, ({ payload }) => {
        try {
          if (payload?.room_id && String(payload.room_id) !== String(roomId)) return;

          // Show gift overlay
          setGiftOverlay({
            senderName: payload.sender_name,
            senderAvatar: payload.sender_avatar,
            receiverName: payload.receiver_name || t('s2.liveRoom.everyone'),
            receiverAvatar: payload.receiver_avatar || null,
            isToAll: !!payload.is_to_all,
            giftName: payload.gift_name,
            giftIcon: payload.gift_icon,
            quantity: payload.quantity,
            coinsSpent: payload.coins_spent,
          });
          if (giftOverlayTimerRef.current) clearTimeout(giftOverlayTimerRef.current);
          giftOverlayTimerRef.current = setTimeout(() => setGiftOverlay(null), 4000);

          // Add gift notification to room chat
          const giftNotifMsg = {
            id: `gift_notif_${payload.ts || Date.now()}_${payload.sender_id}`,
            type: 'gift_notification',
            sender_id: payload.sender_id,
            sender_name: payload.sender_name,
            sender_avatar: payload.sender_avatar,
            receiver_id: payload.receiver_id,
            receiver_name: payload.receiver_name || t('s2.liveRoom.defaultUser'),
            is_to_all: payload.is_to_all || false,
            gift_name: payload.gift_name,
            gift_icon: payload.gift_icon,
            quantity: payload.quantity,
            created_at: new Date(payload.ts || Date.now()).toISOString(),
          };
          setRoomGiftMessages(prev => {
            if ((prev || []).some(m => m.id === giftNotifMsg.id)) return prev;
            return [...(prev || []), giftNotifMsg];
          });

          // Animation is admitted only through the confirmed `gift` event or
          // postgres listener below. gift_sent is a compatibility banner, not
          // a second price-selected renderer. Old clients already send both.
          const tier = getGiftTier(Number(payload?.coins_spent || 0));
          if (['large', 'global'].includes(tier)) {
            const globalPayload = {
              ...payload, event_id: payload.event_id ? 'room:' + roomId + ':' + payload.event_id : undefined,
              animation_url: payload.gift_animation_url || payload.gift_icon,
              is_global: tier === 'global',
            };
            // The Global transport does not echo to its sender by default.
            // Every origin viewer admits its banner locally; media still enters
            // only through the canonical confirmed event. Network echoes dedupe.
            receiveGlobalGiftRef.current?.({ payload: globalPayload });
            const publicationId = globalPayload.event_id || [roomId, payload.ts, payload.sender_id, payload.gift_id].join(':');
            if (String(payload.sender_id) === String(user?.id) && !publishedGlobalGiftIdsRef.current.has(publicationId)) {
              publishedGlobalGiftIdsRef.current.add(publicationId);
              while (publishedGlobalGiftIdsRef.current.size > 200) publishedGlobalGiftIdsRef.current.delete(publishedGlobalGiftIdsRef.current.values().next().value);
              void supabase.channel('global_large_gifts').send({
                type: 'broadcast', event: 'large_gift_banner', payload: globalPayload,
              });
            }
          }

          // Schedule leaderboard refresh
          scheduleLeaderboardRefresh(400);
        } catch (err) {
          console.error("[GIFT_SENT_BROADCAST_ERROR]", err);
        }
      });

      ch.on("broadcast", { event: "trivia_session_created" }, ({ payload }) => {
        if (String(payload.room_id) !== String(roomId)) return;
        // Auto-open trivia for all users in room
        setShowTriviaGame(true);
      });

      ch.on("broadcast", { event: "trivia_question" }, ({ payload }) => {
        if (String(payload.room_id) !== String(roomId)) return;
        setShowTriviaGame(true);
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
            console.log('[GIFT_EVENT_RT]', event);
            // The broadcast "gift" listener (shouldAffectPkDb=true) is authoritative for PK scoring.
            // This postgres_changes listener is unreliable (often doesn't fire), so display-only (shouldAffectPkDb=false).
            if (processedRoomGiftIdsRef.current.has(event.id)) return;
            await handleIncomingRoomGiftEvent(event.id, 0, null, false);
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
          if (session?.id && Boolean(session.is_staff_practice) !== staffPracticeRef.current) return;
          if (session?.status === 'waiting' ||
              session?.status === 'spinning') {
            setActiveSpinSession(session);
          } else {
            setActiveSpinSession(null);
          }
        }
      );

      ch.on("broadcast", { event: "pk_score_updated" }, async ({ payload }) => {
        try {
          if (payload?.room_id && String(payload.room_id) === String(roomId)) {
            if (import.meta.env.VITE_STAFF_POLICY_V1 === 'true') {
              await loadCurrentPkSession();
            } else {
            setPkScores({
              A: Number(payload?.score_a || 0),
              B: Number(payload?.score_b || 0),
            });
            }

            // Refresh leaderboard if open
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
            console.log("[PK_BROADCAST_DISPLAY_SYNC]", {
              hasDisplaySides: !!payload?.display_sides,
              displaySides: payload?.display_sides || null
            });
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
        if (String(payload?.room_id) === String(roomId)) await loadPkState();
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
                if (joined) pushJoinNotif(joined);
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
            if (mountedRef.current && isCurrent()) setMutesMap(m);
          } catch { }
        }
      );

      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "live_room_roles", filter: `room_id=eq.${roomId}` },
        async (payload) => {
          try {
            await loadRoomRole();
          } catch { }
        }
      );

      ch.on("broadcast", { event: "chat_cleared" }, ({ payload }) => {
  void chatInvalidatorRef.current?.hint(payload);
});

      ch.on("broadcast", { event: "chat_toggled" }, ({ payload }) => {
  void chatInvalidatorRef.current?.hint(payload);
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
          if (fromOtherUser) roomMusicPlayer.pause();
          setMusicPlaying(false);
          return;
        }

        if (payload?.action === 'resume') {
          if (fromOtherUser) void roomMusicPlayer.resume();
          setMusicPlaying(true);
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
                artist_name: payload.artist_name || 'Famo Studio',
                license_type: payload.license_type || 'royalty_free',
              };
            setActiveLicensedTrack(meta);
            if (fromOtherUser) {
              void roomMusicPlayer.playSong(payload.file_url);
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

    // حدّث كل التغييرات دفعة واحدة
    setRoom(prev => prev ? { ...prev, ...updated } : prev);

    // لو الغرفة اتحظرت - اطرد الكل
    if (updated.is_active === false) {
      setTimeout(() => navigate('/rooms', { replace: true }), 2000);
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
                pushJoinNotif({ user_id: userId, display_name: displayName, avatar_url: avatarUrl });
                
                const joinMsg = {
                  id: `join_${userId}_${Date.now()}`,
                  type: 'join_notification',
                  name: displayName,
                  avatar: avatarUrl,
                  created_at: new Date().toISOString(),
                };
                setMessages((prev) => [...prev, joinMsg]);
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
                pushJoinNotif({ user_id: userId, display_name: displayName, avatar_url: avatarUrl });
                setMessages((prev) => [...prev, {
                  id: `join_${userId}_${Date.now()}`,
                  type: 'join_notification',
                  name: displayName,
                  avatar: avatarUrl,
                  created_at: new Date().toISOString(),
                }]);
              }
            } else if (payload.new?.left_at && !payload.old?.left_at) {
              await loadActiveParticipants();
            }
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
      stopPolling();
      if (largeGiftBannerTimerRef.current) {
        clearTimeout(largeGiftBannerTimerRef.current);
      }
      if (miniRoomActiveRef.current) return;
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
    const handleBack = (e) => {
      e.preventDefault();

      if (leaveRoomOpen) {
        setLeaveRoomOpen(false);
        window.history.pushState(null, "", window.location.href);
        return;
      }

      setLeaveRoomOpen(true);
      window.history.pushState(null, "", window.location.href);
    };

    // أول ما الصفحة تفتح
    window.history.pushState(null, "", window.location.href);

    window.addEventListener("popstate", handleBack);

    return () => {
      window.removeEventListener("popstate", handleBack);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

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
  }, []);

  // ==========================================
  // 8. Early Returns
  // ==========================================
  if (loading) {
    return (
      <div className="fixed inset-0 w-screen h-[100dvh] max-h-[100dvh] overflow-hidden overscroll-none bg-gray-50 flex flex-col items-center justify-center p-6">
        <div className="bg-white border rounded-xl p-10 flex items-center justify-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-slate-600">{t("s2.liveRoom.loadingRoom")}</span>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="fixed inset-0 w-screen h-[100dvh] max-h-[100dvh] overflow-hidden overscroll-none bg-gray-50 flex flex-col p-6">
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4 shrink-0">{t("s2.liveRoom.roomNotFound")}</div>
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
  console.log("selectedUserIsMod:", selectedUserIsMod);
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

  if (miniRoomMode) {
    return (
      <div className="fixed inset-0 w-screen h-[100dvh] max-h-[100dvh] overflow-hidden overscroll-none bg-gray-50 flex flex-col p-4">
        <div className="bg-white border rounded-xl p-4 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
              <Mic className="w-5 h-5 animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-slate-900">{t("s2.liveRoom.leaveRoomQuestion")}</div>

                <button
                  onClick={() => setLeaveRoomOpen(false)}
                  className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="text-xs text-slate-500 truncate">{t("s2.liveRoom.liveRoomRunning")}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={() => setMiniRoomMode(false)}>
              {t("s2.liveRoom.returnToRoom")}
            </Button>
            <Button className="bg-rose-600 hover:bg-rose-700 text-white" size="sm" onClick={handleExitRoom}>
              {t("s2.liveRoom.exit")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // 10. Return JSX
  // ==========================================


  if (showJoinPinModal && room?.is_locked && !canModerate) {
    return (
      <div className="fixed inset-0 w-screen h-[100dvh] max-h-[100dvh] overflow-hidden overscroll-none bg-gray-50 flex items-center justify-center p-4">
        <div className="fixed inset-0 bg-black/65" />
        <div className="relative w-full max-w-sm bg-white rounded-2xl shadow-xl border p-5">
          <div className="text-4xl text-center">🔒</div>
          <div className="text-lg font-semibold text-slate-900 text-center mt-2">{t("s2.liveRoom.roomLockedTitle")}</div>

          <input
            type="text"
            inputMode="numeric"
            maxLength={4}
            value={joinPinInput}
            onChange={(e) => {
              setJoinPinInput(String(e.target.value || "").replace(/\D/g, "").slice(0, 4));
              setJoinPinError("");
            }}
            placeholder={t("s2.liveRoom.enter4DigitPin")}
            className="mt-4 w-full border rounded-xl px-3 py-2 text-sm"
          />

          {joinPinError ? (
            <div className="mt-2 text-sm text-red-600 text-center">{joinPinError}</div>
          ) : null}

          <Button
            className="mt-4 w-full"
            onClick={async () => {
              if (!/^\d{4}$/.test(joinPinInput)) {
                setJoinPinError(t("s2.liveRoom.incorrectPin"));
                return;
              }

              setJoinPinError("");
              await ensureJoinedToRoom(joinPinInput, room);
            }}
          >
            {t("s2.liveRoom.enter")}
          </Button>
        </div>
      </div>
    );
  }



  return (
    <GiftAudioProvider surface="room" contextId={roomId} isHost={isOwner} userId={user?.id}>
    <div className="fixed inset-0 w-screen h-[100dvh] max-h-[100dvh] overflow-hidden overscroll-none bg-gray-50 flex flex-col"
         style={{
           backgroundImage: room?.background_url && !isVideoBackground(room.background_url) && !roomBackgroundMediaFailed ? `url(${room.background_url})` : undefined,
           backgroundSize: 'cover',
           backgroundPosition: 'center',
           backgroundRepeat: 'no-repeat',
           transition: 'opacity 0.3s ease',
           opacity: bgVisible ? 1 : 0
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

            <div className="px-3 py-3 border-t bg-white flex items-center gap-2 shrink-0">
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
      {room?.background_url && isVideoBackground(room.background_url) && !roomBackgroundMediaFailed ? (
        <video
          src={room.background_url}
          className="fixed inset-0 w-full h-full object-cover pointer-events-none z-0 transition-opacity duration-300"
          style={{ opacity: bgVisible ? 1 : 0, transition: 'opacity 0.3s ease' }}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          onError={() => setRoomBackgroundMediaFailed(true)}
        />
      ) : null}
      {room?.background_url ? <div className="fixed inset-0 bg-black/40 pointer-events-none z-0" style={{ opacity: bgVisible ? 1 : 0, transition: 'opacity 0.3s ease' }} /> : null}
      {roomGiftEffects[0] && <GiftPresentation key={roomGiftEffects[0].id}
        gift={roomGiftEffects[0]} surface="room"
        onComplete={() => setRoomGiftEffects(prev => prev.slice(1))} />}
      {vehicleEntrances[0] && <VehicleEntranceOverlay key={vehicleEntrances[0].key}
        entrance={vehicleEntrances[0]}
        onComplete={() => setVehicleEntrances(prev => prev.slice(1))} />}

      <div className="relative z-10 flex flex-col h-full overflow-hidden">
      <div className="absolute top-2 sm:top-2.5 end-12 sm:end-14 z-30">
        <GiftAudioControlPill compact />
      </div>
      {joinNotifs.length > 0 ? (
        <div className="fixed top-3 left-0 right-0 z-[60] flex justify-center pointer-events-none">
          <div className="w-full max-w-md px-3 space-y-2">
            {joinNotifs.map((n) => (
              <div
                key={n.id}
                className="pointer-events-auto bg-white/95 backdrop-blur border shadow-sm rounded-2xl px-3 py-2 flex items-center gap-2"
              >
                <img
                  src={n.avatar_url || FALLBACK_AVATAR}
                  onError={(e) => (e.currentTarget.src = FALLBACK_AVATAR)}
                  alt={n.name}
                  className="w-9 h-9 rounded-full object-cover border bg-white cursor-pointer"
                  onClick={() => openUserCard(n.user_id)}
                />
                <div className="min-w-0 flex-1">
                  <div
                    className="text-sm font-semibold text-slate-900 truncate cursor-pointer"
                    onClick={() => openUserCard(n.user_id)}
                  >
                    {n.name}
                  </div>
                  <div className="text-xs text-slate-500">{t("s2.liveRoom.joinedTheRoom")}</div>
                </div>
                <button
                  onClick={() => setJoinNotifs((prev) => prev.filter((x) => x.id !== n.id))}
                  className="p-1 rounded-lg hover:bg-slate-100"
                  aria-label={t("s2.liveRoom.close")}
                >
                  <X className="w-4 h-4 text-slate-500" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <RoomHeader
  room={room}
  hostUser={hostUser}
        setLeaveRoomOpen={setLeaveRoomOpen}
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
          if (!banner?.roomId) return;
          if (banner.roomId === roomId) return;
          setShowRoomJoinConfirm(true);
          setActiveGlobalMsg({
            senderName: banner.senderName,
            senderAvatar: banner.senderAvatar,
            message: t("s2.liveRoom.sentGiftBanner", { giftName: banner.giftName }),
            room_id: banner.roomId,
          });
        }}
        activeGlobalMsg={activeGlobalMsg}
        onGlobalMsgClick={() => setShowRoomJoinConfirm(true)}
      />

      <VoiceConnectionStatus status={voiceStatus} error={voiceError} onRetry={startVoice} audioBlocked={voiceAudioBlocked} onEnableAudio={async () => {
        const currentRoom = livekitRoomRef.current;
        if (!currentRoom) return;
        try { await currentRoom.startAudio(); }
        catch { toast(t('s2.liveRoom.audioCouldNotStart'), 3000); }
        finally { if (livekitRoomRef.current === currentRoom) setVoiceAudioBlocked(!currentRoom.canPlaybackAudio); }
      }} />

      {showMusicPanel && (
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
      )}

      <div
  className="relative flex-1 min-h-0 flex flex-col bg-transparent sm:border sm:rounded-xl sm:mx-4 sm:mb-4 overflow-hidden"
>

        {err ? <div className="shrink-0 px-4 py-2 text-sm border-b bg-rose-50 text-rose-700">{err}</div> : null}
        {successMsg ? (
          <div className="shrink-0 px-4 py-2 text-sm border-b bg-emerald-50 text-emerald-700">
            {successMsg}
          </div>
        ) : null}

        {pkSession ? (
          <div className="fixed top-2 left-1/2 -translate-x-1/2 w-[96%] max-w-md z-50 rounded-[32px] p-1.5 sm:p-2.5 bg-white/40 backdrop-blur-2xl border border-white/60 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.15)] transition-all duration-300">
            <style>{`
              @keyframes scorePop {
                0% { transform: scale(1); }
                50% { transform: scale(1.15); }
                100% { transform: scale(1); }
              }
              .animate-score-pop {
                animation: scorePop 0.3s ease-out;
              }
              @keyframes giftGlow {
                0%, 100% { filter: drop-shadow(0 0 2px rgba(251, 191, 36, 0.3)); transform: scale(1); }
                50% { filter: drop-shadow(0 0 8px rgba(251, 191, 36, 0.8)); transform: scale(1.08); }
              }
              .animate-gift-glow {
                animation: giftGlow 2.5s ease-in-out infinite;
              }
              @keyframes ribbonShine {
                0% { transform: translateX(-150%) skewX(-20deg); }
                50%, 100% { transform: translateX(250%) skewX(-20deg); }
              }
              .animate-ribbon-shine {
                animation: ribbonShine 2.5s ease-in-out infinite;
              }
            `}</style>

            <div className="relative grid grid-cols-[1fr_auto_1fr] items-start gap-1.5 sm:gap-3 rounded-[24px] bg-white/20 shadow-inner px-2 py-4 sm:px-4 sm:py-6 overflow-hidden border border-white/80 backdrop-blur-sm">
              <div className="absolute top-0 left-0 w-[50%] h-full bg-gradient-to-r from-fuchsia-400/10 via-fuchsia-300/5 to-transparent pointer-events-none" />
              <div className="absolute top-0 right-0 w-[50%] h-full bg-gradient-to-l from-cyan-400/10 via-cyan-300/5 to-transparent pointer-events-none" />

              <div className="relative z-10 min-w-0 flex flex-col items-start text-left">
                <div className="inline-flex items-center rounded-full bg-fuchsia-100/80 border border-fuchsia-200/50 px-2.5 sm:px-3 py-0.5 sm:py-1 text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-fuchsia-600 shadow-sm">
                  {t("s2.liveRoom.sideA")}
                </div>

                <div
                  key={pkScores?.A}
                  className="mt-1.5 sm:mt-2 text-3xl sm:text-5xl font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-b from-fuchsia-500 to-pink-600 drop-shadow-[0_2px_8px_rgba(217,70,239,0.3)] animate-score-pop origin-left"
                >
                  {Number(pkScores?.A || 0).toLocaleString()}
                </div>

                {pkSideA.length === 0 ? (
                  <div className="mt-3 flex items-center justify-center h-9 sm:h-10 rounded-xl border border-dashed border-fuchsia-200 bg-fuchsia-50/50 px-3 w-full max-w-[120px]">
                    <span className="text-[10px] sm:text-[11px] font-semibold text-fuchsia-400">
                      {t("s2.liveRoom.noPlayer")}
                    </span>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-col gap-2 items-start min-w-0 w-full">
                    {pkSideA.map((p) => (
                      <div
                        key={p.id}
                        onClick={() => openUserCard(p.user_id)}
                        title={t("s2.liveRoom.openUserCard")}
                        className="group relative flex items-center gap-2 sm:gap-2.5 rounded-xl sm:rounded-2xl border border-fuchsia-100/80 bg-gradient-to-r from-fuchsia-50/60 to-white/90 p-1.5 sm:p-2 shadow-sm hover:shadow-md hover:-translate-y-[1px] transition cursor-pointer w-full text-left"
                      >
                        <img
                          src={p.avatar_url || FALLBACK_AVATAR}
                          alt={p.display_name || t("s2.liveRoom.defaultUser")}
                          className="w-8 h-8 sm:w-10 sm:h-10 rounded-full object-cover shrink-0 ring-2 ring-fuchsia-100 shadow-sm"
                        />

                        <div className="flex-1 min-w-0 flex flex-col justify-center">
                          <div className="truncate text-[11px] sm:text-[13px] font-extrabold text-slate-800">
                            {p.display_name || t("s2.liveRoom.defaultUser")}
                          </div>
                          <div className="text-[9px] sm:text-[10px] font-bold text-fuchsia-600/70">
                            #{p.seat_no}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openGiftPanelForUser({
                              id: p.user_id,
                              name: p.display_name || t("s2.liveRoom.defaultUser"),
                              username: p.display_name || t("s2.liveRoom.defaultUser"),
                              avatar_url: p.avatar_url || FALLBACK_AVATAR,
                            });
                          }}
                          title={t("s2.liveRoom.sendGift")}
                          className={`shrink-0 relative overflow-hidden inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-b from-pink-400 to-rose-600 text-white border border-pink-300/60 hover:scale-110 active:scale-95 transition-all duration-300 ${pkSession.status === "live"
                            ? "shadow-[0_4px_10px_rgba(225,29,72,0.4),inset_0_2px_4px_rgba(255,255,255,0.5),inset_0_-2px_4px_rgba(0,0,0,0.2)] hover:shadow-[0_6px_14px_rgba(225,29,72,0.5),inset_0_2px_4px_rgba(255,255,255,0.7),inset_0_-2px_4px_rgba(0,0,0,0.2)]"
                            : "shadow-sm opacity-80 hover:opacity-100 saturate-[0.85]"
                            }`}
                        >
                          <div className="absolute top-0 left-0 w-full h-1/2 bg-gradient-to-b from-white/60 to-transparent pointer-events-none" />

                          <div className={`relative z-10 w-4 h-4 sm:w-5 sm:h-5 transition-all duration-300 ${pkSession.status === "live"
                            ? "drop-shadow-md animate-gift-glow brightness-110"
                            : "drop-shadow-sm brightness-90 opacity-85"
                            }`}>
                            <div className="absolute bottom-0 left-[5%] w-[90%] h-[60%] bg-gradient-to-b from-purple-400 to-purple-600 rounded-[3px] shadow-[inset_0_1px_3px_rgba(255,255,255,0.6)] overflow-hidden">
                              <div className="absolute top-0 left-0 w-full h-1/2 bg-gradient-to-b from-white/40 to-transparent" />
                              <div className="absolute left-1/2 -translate-x-1/2 w-[24%] h-full bg-gradient-to-b from-yellow-300 via-amber-400 to-amber-600 shadow-[0_0_2px_rgba(0,0,0,0.4),inset_0_0_4px_rgba(255,255,255,0.6)] border-x border-amber-200/50 overflow-hidden">
                                <div className="absolute top-0 left-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/70 to-transparent animate-ribbon-shine" />
                              </div>
                            </div>

                            <div className="absolute top-[20%] left-0 w-full h-[24%] bg-gradient-to-b from-purple-300 to-purple-500 rounded-[3px] shadow-[0_2px_4px_rgba(0,0,0,0.2),inset_0_1px_3px_rgba(255,255,255,0.7)] overflow-hidden z-10">
                              <div className="absolute top-0 left-0 w-full h-1/2 bg-gradient-to-b from-white/50 to-transparent" />
                              <div className="absolute left-1/2 -translate-x-1/2 w-[24%] h-full bg-gradient-to-b from-yellow-200 via-yellow-400 to-amber-500 shadow-[inset_0_1px_2px_rgba(255,255,255,0.8)] border-x border-amber-200/60 overflow-hidden">
                                <div className="absolute top-0 left-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/80 to-transparent animate-ribbon-shine" />
                              </div>
                            </div>

                            <div className="absolute top-[2%] left-1/2 -translate-x-1/2 w-[75%] h-[28%] flex justify-center z-20">
                              <div className="relative overflow-hidden w-[45%] h-full border-[1px] border-amber-400/90 rounded-tl-full rounded-bl-full rounded-tr-[2px] rounded-br-[2px] bg-gradient-to-br from-yellow-200 via-amber-400 to-amber-600 shadow-[0_1px_2px_rgba(0,0,0,0.3),inset_0_1px_2px_rgba(255,255,255,0.8)] -rotate-12 translate-x-[15%] translate-y-[10%]">
                                <div className="absolute top-0 left-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/80 to-transparent animate-ribbon-shine" />
                              </div>
                              <div className="relative overflow-hidden w-[45%] h-full border-[1px] border-amber-400/90 rounded-tr-full rounded-br-full rounded-tl-[2px] rounded-bl-[2px] bg-gradient-to-bl from-yellow-200 via-amber-400 to-amber-600 shadow-[0_1px_2px_rgba(0,0,0,0.3),inset_0_1px_2px_rgba(255,255,255,0.8)] rotate-12 -translate-x-[15%] translate-y-[10%]">
                                <div className="absolute top-0 left-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/80 to-transparent animate-ribbon-shine" />
                              </div>
                              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[25%] h-[80%] bg-gradient-to-b from-yellow-200 via-amber-400 to-amber-600 rounded-[2px] shadow-[0_1px_3px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.9)] border border-amber-300/80 z-30 overflow-hidden">
                                <div className="absolute top-0 left-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/90 to-transparent animate-ribbon-shine" />
                              </div>
                            </div>
                          </div>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="relative z-10 flex flex-col items-center justify-start pt-1 sm:pt-2 px-1">
                <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5 sm:mb-2">
                  {t(`s2.liveRoom.pkStatus_${pkSession.status}`)}
                </div>

                <div className="relative flex items-center justify-center w-full">
                  <div className="absolute right-[50%] w-[100px] sm:w-[140px] h-[2px] bg-gradient-to-l from-fuchsia-500/50 to-transparent pointer-events-none" />
                  <div className="absolute left-[50%] w-[100px] sm:w-[140px] h-[2px] bg-gradient-to-r from-cyan-500/50 to-transparent pointer-events-none" />

                  <div className={`relative flex items-center justify-center w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-gradient-to-br from-slate-900 via-black to-slate-800 shadow-[0_0_25px_rgba(245,158,11,0.4),inset_0_2px_10px_rgba(255,255,255,0.1)] border-[2px] sm:border-[3px] border-amber-500/80 z-10 ${pkSession.status === "live" ? "animate-pulse" : ""}`}>
                    <span className="text-xl sm:text-2xl font-black italic text-transparent bg-clip-text bg-gradient-to-br from-yellow-200 via-amber-400 to-orange-600 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
                      {t("s2.liveRoom.vs")}
                    </span>
                  </div>
                </div>

                <div className="mt-2 sm:mt-3 px-3 sm:px-4 py-1 sm:py-1.5 rounded-full bg-white/90 shadow-sm border border-slate-200/60 backdrop-blur-md">
                  <span className="text-[11px] sm:text-sm font-black text-slate-700 tabular-nums tracking-tight">
                    {pkSession.status === "live" ? pkRemainingLabel : t("s2.liveRoom.pkLabel")}
                  </span>
                </div>

                {pkSession.title ? (
                  <div className="mt-1.5 truncate max-w-[70px] sm:max-w-[100px] text-[9px] sm:text-[11px] font-bold text-slate-500 text-center">
                    {pkSession.title}
                  </div>
                ) : null}
              </div>

              <div className="relative z-10 min-w-0 flex flex-col items-end text-right">
                <div className="inline-flex items-center rounded-full bg-cyan-100/80 border border-cyan-200/50 px-2.5 sm:px-3 py-0.5 sm:py-1 text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-cyan-600 shadow-sm">
                  {t("s2.liveRoom.sideB")}
                </div>

                <div
                  key={pkScores?.B}
                  className="mt-1.5 sm:mt-2 text-3xl sm:text-5xl font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-b from-cyan-400 to-blue-600 drop-shadow-[0_2px_8px_rgba(6,182,212,0.3)] animate-score-pop origin-right"
                >
                  {Number(pkScores?.B || 0).toLocaleString()}
                </div>

                {pkSideB.length === 0 ? (
                  <div className="mt-3 flex items-center justify-center h-9 sm:h-10 rounded-xl border border-dashed border-cyan-200 bg-cyan-50/50 px-3 w-full max-w-[120px]">
                    <span className="text-[10px] sm:text-[11px] font-semibold text-cyan-400">
                      {t("s2.liveRoom.noPlayer")}
                    </span>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-col gap-2 items-end min-w-0 w-full">
                    {pkSideB.map((p) => (
                      <div
                        key={p.id}
                        onClick={() => openUserCard(p.user_id)}
                        title={t("s2.liveRoom.openUserCard")}
                        className="group relative flex items-center gap-2 sm:gap-2.5 rounded-xl sm:rounded-2xl border border-cyan-100/80 bg-gradient-to-l from-cyan-50/60 to-white/90 p-1.5 sm:p-2 shadow-sm hover:shadow-md hover:-translate-y-[1px] transition cursor-pointer w-full flex-row-reverse text-right"
                      >
                        <img
                          src={p.avatar_url || FALLBACK_AVATAR}
                          alt={p.display_name || t("s2.liveRoom.defaultUser")}
                          className="w-8 h-8 sm:w-10 sm:h-10 rounded-full object-cover shrink-0 ring-2 ring-cyan-100 shadow-sm"
                        />

                        <div className="flex-1 min-w-0 flex flex-col justify-center">
                          <div className="truncate text-[11px] sm:text-[13px] font-extrabold text-slate-800">
                            {p.display_name || t("s2.liveRoom.defaultUser")}
                          </div>
                          <div className="text-[9px] sm:text-[10px] font-bold text-cyan-600/70">
                            #{p.seat_no}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openGiftPanelForUser({
                              id: p.user_id,
                              name: p.display_name || t("s2.liveRoom.defaultUser"),
                              username: p.display_name || t("s2.liveRoom.defaultUser"),
                              avatar_url: p.avatar_url || FALLBACK_AVATAR,
                            });
                          }}
                          title={t("s2.liveRoom.sendGift")}
                          className={`shrink-0 relative overflow-hidden inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-b from-pink-400 to-rose-600 text-white border border-pink-300/60 hover:scale-110 active:scale-95 transition-all duration-300 ${pkSession.status === "live"
                            ? "shadow-[0_4px_10px_rgba(225,29,72,0.4),inset_0_2px_4px_rgba(255,255,255,0.5),inset_0_-2px_4px_rgba(0,0,0,0.2)] hover:shadow-[0_6px_14px_rgba(225,29,72,0.5),inset_0_2px_4px_rgba(255,255,255,0.7),inset_0_-2px_4px_rgba(0,0,0,0.2)]"
                            : "shadow-sm opacity-80 hover:opacity-100 saturate-[0.85]"
                            }`}
                        >
                          <div className="absolute top-0 left-0 w-full h-1/2 bg-gradient-to-b from-white/60 to-transparent pointer-events-none" />

                          <div className={`relative z-10 w-4 h-4 sm:w-5 sm:h-5 transition-all duration-300 ${pkSession.status === "live"
                            ? "drop-shadow-md animate-gift-glow brightness-110"
                            : "drop-shadow-sm brightness-90 opacity-85"
                            }`}>
                            <div className="absolute bottom-0 left-[5%] w-[90%] h-[60%] bg-gradient-to-b from-purple-400 to-purple-600 rounded-[3px] shadow-[inset_0_1px_3px_rgba(255,255,255,0.6)] overflow-hidden">
                              <div className="absolute top-0 left-0 w-full h-1/2 bg-gradient-to-b from-white/40 to-transparent" />
                              <div className="absolute left-1/2 -translate-x-1/2 w-[24%] h-full bg-gradient-to-b from-yellow-300 via-amber-400 to-amber-600 shadow-[0_0_2px_rgba(0,0,0,0.4),inset_0_0_4px_rgba(255,255,255,0.6)] border-x border-amber-200/50 overflow-hidden">
                                <div className="absolute top-0 left-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/70 to-transparent animate-ribbon-shine" />
                              </div>
                            </div>

                            <div className="absolute top-[20%] left-0 w-full h-[24%] bg-gradient-to-b from-purple-300 to-purple-500 rounded-[3px] shadow-[0_2px_4px_rgba(0,0,0,0.2),inset_0_1px_3px_rgba(255,255,255,0.7)] overflow-hidden z-10">
                              <div className="absolute top-0 left-0 w-full h-1/2 bg-gradient-to-b from-white/50 to-transparent" />
                              <div className="absolute left-1/2 -translate-x-1/2 w-[24%] h-full bg-gradient-to-b from-yellow-200 via-yellow-400 to-amber-500 shadow-[inset_0_1px_2px_rgba(255,255,255,0.8)] border-x border-amber-200/60 overflow-hidden">
                                <div className="absolute top-0 left-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/80 to-transparent animate-ribbon-shine" />
                              </div>
                            </div>

                            <div className="absolute top-[2%] left-1/2 -translate-x-1/2 w-[75%] h-[28%] flex justify-center z-20">
                              <div className="relative overflow-hidden w-[45%] h-full border-[1px] border-amber-400/90 rounded-tl-full rounded-bl-full rounded-tr-[2px] rounded-br-[2px] bg-gradient-to-br from-yellow-200 via-amber-400 to-amber-600 shadow-[0_1px_2px_rgba(0,0,0,0.3),inset_0_1px_2px_rgba(255,255,255,0.8)] -rotate-12 translate-x-[15%] translate-y-[10%]">
                                <div className="absolute top-0 left-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/80 to-transparent animate-ribbon-shine" />
                              </div>
                              <div className="relative overflow-hidden w-[45%] h-full border-[1px] border-amber-400/90 rounded-tr-full rounded-br-full rounded-tl-[2px] rounded-bl-[2px] bg-gradient-to-bl from-yellow-200 via-amber-400 to-amber-600 shadow-[0_1px_2px_rgba(0,0,0,0.3),inset_0_1px_2px_rgba(255,255,255,0.8)] rotate-12 -translate-x-[15%] translate-y-[10%]">
                                <div className="absolute top-0 left-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/80 to-transparent animate-ribbon-shine" />
                              </div>
                              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[25%] h-[80%] bg-gradient-to-b from-yellow-200 via-amber-400 to-amber-600 rounded-[2px] shadow-[0_1px_3px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.9)] border border-amber-300/80 z-30 overflow-hidden">
                                <div className="absolute top-0 left-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/90 to-transparent animate-ribbon-shine" />
                              </div>
                            </div>
                          </div>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {canModerate ? (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2 sm:gap-3">
                {pkSession.status === "pending" ? (
                  <Button
                    size="sm"
                    onClick={handleStartPkSession}
                    disabled={pkBusy}
                    className="rounded-full px-5 sm:px-6 font-bold bg-gradient-to-r from-slate-800 to-slate-900 text-white shadow-md hover:shadow-lg transition-all"
                  >
                    {t("s2.liveRoom.startPk")}
                  </Button>
                ) : null}

                {pkSession.status === "pending" || pkSession.status === "live" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleCancelPkSession}
                    disabled={pkBusy}
                    className="rounded-full px-5 sm:px-6 font-bold border-slate-200 bg-white/80 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition-all shadow-sm"
                  >
                    {t("s2.liveRoom.cancelPk")}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex-1 min-h-0 flex flex-col lg:flex-row relative overflow-hidden">
          <RoomSeats
            loading={loading}
            effectiveSeats={effectiveSeats}
            user={user}
            mutedUsers={mutedUsers}
            activeSpeakers={activeSpeakers}
            pkUserSideMap={pkUserSideMap}
            canModerate={canModerate}
            isOwner={isOwner}
            room={room}
            micSeatRefs={micSeatRefs}
            removeFromMic={removeFromMic}
            leaveMySeat={leaveMySeat}
            leaveSeatPending={leaveSeatPending}
            openSeatMenu={openSeatMenu}
            openUserCard={openUserCard}
            toast={toast}
            micMode={micMode}
            takeSeat={takeSeat}
            renderRoleBadge={renderRoleBadge}
            micGiftTotals={micGiftTotals}
            micGiftTotalsReady={micGiftTotalsReady}
            seatEmojiEffects={seatEmojiEffects}
          />

          {/* Side action column */}
          <div className="absolute right-0 bottom-16 z-30 flex flex-col gap-2 pr-1.5">
            {/* Follow */}
            <button
              onClick={toggleFollowRoom}
              className="flex flex-col items-center gap-0.5 group"
              title={isFollowingRoom ? t('s2.liveRoom.unfollowRoom') : t('s2.liveRoom.followRoom')}
            >
              <div className={`w-10 h-10 rounded-full flex items-center justify-center text-xl transition active:scale-90 shadow-lg ${
                isFollowingRoom
                  ? 'bg-rose-500 text-white shadow-rose-500/40'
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
                  ? 'bg-emerald-500 text-white shadow-emerald-500/40 animate-pulse'
                  : 'bg-white/15 backdrop-blur-sm border border-white/20 text-white/80'
              }`}
              title={t('s2.liveRoom.licensedMusicSfx')}
            >
              🎵
            </button>

            {/* Games */}
            <button
              onClick={() => setShowGamesLobby(true)}
              className={`w-10 h-10 rounded-full flex items-center justify-center text-xl transition active:scale-90 shadow-lg ${
                activeSpinSession
                  ? 'bg-amber-500 text-white shadow-amber-500/40 animate-pulse'
                  : 'bg-white/15 backdrop-blur-sm border border-white/20 text-white/80'
              }`}
              title={t('s2.liveRoom.games')}
            >
              🎮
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
            text={text}
            setText={setText}
            sendText={sendText}
            openGiftPanelForAll={openGiftPanelForAll}
            sending={sending}
            canModerate={canModerate}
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
            onOpenSpinGame={() => setShowGamesLobby(true)}
            activeSpinSession={activeSpinSession}
          />
        </div>

      </div>
      
      <RoomModals
        onBackgroundChanged={handleBackgroundChanged}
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
        leaveRoomOpen={leaveRoomOpen}
        setLeaveRoomOpen={setLeaveRoomOpen}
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
        muteUser={muteUser}
        unmuteUser={unmuteUser}
        openKickConfirm={openKickConfirm}
        openBanConfirm={openBanConfirm}
        assignModerator={assignModerator}
        removeModerator={removeModerator}
        setSeatMenuOpen={setSeatMenuOpen}
      />

      {showFollowersModal && (
        <div className="fixed inset-0 z-[95]" onClick={() => setShowFollowersModal(false)}>
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
          <div className="absolute inset-0 flex items-end justify-center p-3">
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
                      className="w-full flex items-center gap-3 p-2.5 rounded-2xl border border-slate-100 hover:bg-slate-50 transition text-left"
                    >
                      <div className="relative shrink-0">
                        <img
                          src={follower.avatar_url || FALLBACK_AVATAR}
                          onError={(e) => (e.currentTarget.src = FALLBACK_AVATAR)}
                          alt={follower.name}
                          className="w-11 h-11 rounded-full object-cover border-2 border-white shadow-sm"
                        />
                        {follower.is_vip && (
                          <div className="absolute -top-1 -right-1 text-xs">👑</div>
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

                      <div className="text-slate-300 text-xs">›</div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      </div>

      {giftOverlay && (
        <div className="absolute top-1/3 left-0 right-0
          flex items-center justify-center z-[70]
          pointer-events-none px-4">
          <div className="flex flex-col items-center gap-3"
            style={{ animation: 'giftPop 4s ease-in-out forwards' }}>

            {/* Sender → Gift → Receiver */}
            <div className="flex items-center gap-3">

              {/* Sender */}
              <div className="flex flex-col items-center gap-1">
                <div className="relative">
                  <img
                    src={giftOverlay.senderAvatar || FALLBACK_AVATAR}
                    alt={giftOverlay.senderName}
                    className="w-12 h-12 rounded-full object-cover
                      border-2 border-amber-400 shadow-lg
                      shadow-amber-500/30"
                  />
                </div>
                <span className="text-white text-[11px] font-bold
                  drop-shadow-lg max-w-[60px] truncate text-center">
                  {giftOverlay.senderName}
                </span>
              </div>

              {/* Arrow + Gift */}
              <div className="flex flex-col items-center gap-1">
                {/* Gift image */}
                <div className="w-20 h-20 drop-shadow-2xl
                  filter drop-shadow-[0_0_12px_rgba(245,158,11,0.6)]">
                  <img
                    src={giftOverlay.giftIcon}
                    alt={giftOverlay.giftName}
                    className="w-full h-full object-contain"
                  />
                </div>
                {/* Gift name + quantity */}
                <div className="bg-black/70 backdrop-blur-sm
                  rounded-full px-3 py-1 flex items-center gap-1.5">
                  <span className="text-amber-300 text-xs font-black">
                    {giftOverlay.giftName}
                  </span>
                  {giftOverlay.quantity > 1 && (
                    <span className="text-yellow-400 text-xs font-black">
                      ×{giftOverlay.quantity}
                    </span>
                  )}
                </div>
                {/* Coins */}
                <span className="text-yellow-400 text-[10px] font-bold">
                  🪙 {giftOverlay.coinsSpent?.toLocaleString()}
                </span>
              </div>

              {/* Arrow */}
              <div className="text-amber-400 text-2xl font-black
                drop-shadow-lg">
                →
              </div>

              {/* Receiver */}
              <div className="flex flex-col items-center gap-1">
                <div className="relative">
                  <img
                    src={giftOverlay.isToAll
                      ? null
                      : (giftOverlay.receiverAvatar || FALLBACK_AVATAR)}
                    alt={giftOverlay.receiverName}
                    className="w-12 h-12 rounded-full object-cover
                      border-2 border-rose-400 shadow-lg
                      shadow-rose-500/30"
                    onError={e => e.currentTarget.src = FALLBACK_AVATAR}
                  />
                  {giftOverlay.isToAll && (
                    <div className="w-12 h-12 rounded-full
                      bg-gradient-to-br from-rose-500 to-pink-600
                      border-2 border-rose-400 shadow-lg
                      flex items-center justify-center text-xl
                      absolute inset-0">
                      🌍
                    </div>
                  )}
                </div>
                <span className="text-white text-[11px] font-bold
                  drop-shadow-lg max-w-[60px] truncate text-center">
                  {giftOverlay.isToAll ? t('s2.liveRoom.everyone') : giftOverlay.receiverName}
                </span>
              </div>

            </div>
          </div>
        </div>
      )}

      {floatingRepeat && !giftPanelOpen && (
        <div className="fixed bottom-20 right-4 z-[75] flex items-center gap-2 bg-black/80 backdrop-blur-md rounded-full px-3 py-2 shadow-2xl border border-amber-500/40 animate-in slide-in-from-right duration-300">
          <img
            src={floatingRepeat.gift.icon_url}
            alt={getGiftDisplayName(floatingRepeat.gift)}
            className="w-8 h-8 object-contain"
          />
          <div className="flex flex-col">
            <span className="text-white text-[10px] font-bold">
              {getGiftDisplayName(floatingRepeat.gift)}
            </span>
            <span className="text-amber-400 text-[9px]">
              ×{floatingRepeat.quantity}
            </span>
          </div>
          <button
            onClick={async () => {
              if (!floatingRepeat) return;
              
              const { gift, quantity, recipientMode, recipientId } = floatingRepeat;

              try {
                // Determine targets based on mode
                let targets = [];
                
                if (recipientMode === 'all') {
                  targets = Object.values(participantsMap || {})
                    .filter(p => p.user_id && 
                      String(p.user_id) !== String(user?.id))
                    .map(p => p.user_id);
                } else if (recipientMode === 'mic') {
                  targets = (seatedUsers || [])
                    .filter(su => su.user_id && 
                      String(su.user_id) !== String(user?.id))
                    .map(su => su.user_id);
                } else {
                  // specific
                  if (recipientId && 
                      String(recipientId) !== String(user?.id)) {
                    targets = [recipientId];
                  }
                }

                if (!targets.length) {
                  toast(t('s2.liveRoom.noRecipientsFound'), 1400);
                  return;
                }

                for (const targetId of targets) {
                  const { data, error } = await giftRequest(supabase, user.id, 
                    'frontend_send_live_room_gift',
                    {
                      p_room_id: room?.id,
                      p_receiver_id: targetId,
                      p_gift_id: gift.id,
                      p_message: null,
                      p_quantity: quantity,
                    }
                  );

                  if (error || !data?.success) continue;

                  // Refresh coins
                  const { data: walletData } = await supabase
                    .from('wallets').select('coins')
                    .eq('user_id', user.id).maybeSingle();
                  if (walletData) setUserWalletCoins(walletData.coins || 0);

                  // Broadcasts
                  if (channelRef.current) {
                    const myParticipant = participantsMap[user.id];
                    const receiverProfile = participantsMap[targetId];
                    
                    await channelRef.current.send({
                      type: 'broadcast',
                      event: 'gift_sent',
                      payload: {
                        event_id: data?.event_id,
                        room_id: roomId,
                        sender_id: user.id,
                        sender_name: myParticipant?.name || t('s2.liveRoom.userFallback'),
                        sender_avatar: myParticipant?.avatar_url || null,
                        receiver_id: targetId,
                        receiver_name: receiverProfile?.name || t('s2.liveRoom.userFallback'),
                        receiver_avatar: receiverProfile?.avatar_url || null,
                        is_to_all: recipientMode === 'all',
                        gift_id: gift.id,
                        gift_name: getGiftDisplayName(gift),
                        gift_icon: gift.icon_url,
                        gift_animation_url: gift.animation_asset_url,
                        animation_duration_ms: gift.animation_duration_ms,
                        quantity,
                        coins_spent: gift.cost * quantity,
                        ts: Date.now(),
                      },
                    });

                    await channelRef.current.send({
                      type: 'broadcast',
                      event: 'gift',
                      payload: {
                        event_id: data.event_id,
                        room_id: roomId,
                        sender_id: user.id,
                        quantity,
                        ts: Date.now(),
                      },
                    });
                  }
                }

                // Reset timer
                if (floatingRepeatTimerRef.current) {
                  clearTimeout(floatingRepeatTimerRef.current);
                }
                floatingRepeatTimerRef.current = setTimeout(() => {
                  setFloatingRepeat(null);
                }, 8000);

                toastSuccess(t('s2.liveRoom.giftSentToast', { name: getGiftDisplayName(gift) }), 1400);
              } catch (err) {
                console.error('[REPEAT_GIFT_ERROR]', err);
                toast(t('s2.liveRoom.failedToRepeatGift'), 1400);
              }
            }}
            className="ml-1 bg-amber-500 text-white text-xs font-black px-3 py-1.5 rounded-full hover:bg-amber-400 transition active:scale-95"
          >
            {t('s2.liveRoom.repeatGiftButton')}
          </button>
          <button
            onClick={() => setFloatingRepeat(null)}
            className="text-white/40 hover:text-white/70 text-sm ml-1"
          >
            ✕
          </button>
        </div>
      )}

      {giftPanelOpen && (
        <div
          className="fixed inset-0 z-[80]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGiftPanelOpen(false);
          }}
        >
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div className="absolute inset-x-0 bottom-0">
            <GiftPanel
              user={user}
              room={room}
              targetUserId={giftPanelTarget || room?.owner_user_id}
              onClose={() => setGiftPanelOpen(false)}
              onGiftSent={async ({ gift, quantity, recipientId, recipientMode, result }) => {
                // Panel closes immediately via GiftPanel after send

                // Refresh coins
                const { data: walletData } = await supabase
                  .from('wallets')
                  .select('coins')
                  .eq('user_id', user.id)
                  .maybeSingle();
                if (walletData) setUserWalletCoins(walletData.coins || 0);

                if (channelRef.current) {
                  const myParticipant = participantsMap[user.id] ||
                    activeParticipants.find(p => String(p.user_id) === String(user.id));
                  const isToAll = recipientMode === 'all';
                  const receiverProfile = participantsMap?.[recipientId];
                  const receiverName = isToAll
                    ? t('s2.liveRoom.everyone')
                    : receiverProfile?.name ||
                      receiverProfile?.display_name ||
                      t('s2.liveRoom.userFallback');

                  await channelRef.current.send({
                    type: 'broadcast',
                    event: 'gift_sent',
                    payload: {
                      event_id: result?.event_id,
                        room_id: roomId,
                      sender_id: user.id,
                      sender_name: myParticipant?.name || myParticipant?.display_name || t('s2.liveRoom.userFallback'),
                      sender_avatar: myParticipant?.avatar_url || null,
                      receiver_id: recipientId,
                      receiver_name: receiverName,
                      receiver_avatar: receiverProfile?.avatar_url || null,
                      is_to_all: isToAll,
                      gift_id: gift.id,
                      gift_name: getGiftDisplayName(gift),
                      gift_icon: gift.icon_url,
                        gift_animation_url: gift.animation_asset_url,
                        animation_duration_ms: gift.animation_duration_ms,
                      gift_animation_type: gift.animation_type || null,
                      quantity,
                      coins_spent: gift.cost * quantity,
                      ts: Date.now(),
                    },
                  });

                  if (result?.event_id) {
                    await channelRef.current.send({
                      type: 'broadcast',
                      event: 'gift',
                      payload: {
                        event_id: result.event_id,
                        room_id: roomId,
                        sender_id: user.id,
                        quantity,
                        ts: Date.now(),
                      },
                    });
                  }
                }

                toastSuccess(t('s2.liveRoom.giftSentToast', { name: getGiftDisplayName(gift) }), 1400);

                setFloatingRepeat({ gift, quantity, recipientMode, recipientId });
                if (floatingRepeatTimerRef.current) {
                  clearTimeout(floatingRepeatTimerRef.current);
                }
                floatingRepeatTimerRef.current = setTimeout(() => {
                  setFloatingRepeat(null);
                }, 8000);
              }}
              isVIP={staffBenefits.vip_gift_catalog === true || isVipActive(currentUserProfile)}
              userCoins={userWalletCoins}
              seatedUsers={seatedUsers}
              allParticipants={
                Object.values(participantsMap || {}).map(p => ({
                  user_id: p.id || p.user_id,
                  name: p.name || p.display_name || t('s2.liveRoom.userFallback'),
                  avatar_url: p.avatar_url || null,
                }))
              }
              roomOwnerId={room?.owner_user_id}
              initialRecipientId={giftPanelTarget}
              initialRecipientMode={giftPanelTarget ? 'specific' : 'all'}
            />
          </div>
        </div>
      )}

      {showRoomJoinConfirm && activeGlobalMsg && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setShowRoomJoinConfirm(false)} />
          <div className="relative bg-white rounded-2xl shadow-2xl
            p-6 mx-4 max-w-sm w-full">
            <div className="text-center">
              <img
                src={activeGlobalMsg.senderAvatar || FALLBACK_AVATAR}
                alt={activeGlobalMsg.senderName}
                className="w-16 h-16 rounded-full object-cover
                  mx-auto mb-3 border-2 border-amber-400"
              />
              <h3 className="text-lg font-bold text-gray-900 mb-1">
                {activeGlobalMsg.senderName}
              </h3>
              <p className="text-sm text-gray-600 mb-4 italic">
                "{activeGlobalMsg.message}"
              </p>
              <p className="text-sm text-gray-500 mb-6">
                {t('s2.liveRoom.visitTheirRoomPrompt')}
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowRoomJoinConfirm(false)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200
                    text-gray-700 font-semibold hover:bg-gray-50 transition"
                >
                  {t('s2.liveRoom.stayHere')}
                </button>
                <button
                  onClick={() => {
                    setShowRoomJoinConfirm(false);
                    navigate(`/rooms/${activeGlobalMsg.room_id}`);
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

      <GamesLobby
        staffPractice={staffPractice}
        open={showGamesLobby}
        onClose={() => setShowGamesLobby(false)}
        activeSpinSession={activeSpinSession}
        onSelectGame={(gameId) => {
          setShowGamesLobby(false);
          if (gameId === 'spin') setShowSpinGame(true);
          if (gameId === 'race') setShowRaceGame(true);
          if (gameId === 'ludo') setShowLudoGame(true);
          if (gameId === 'crack') setShowCrackGame(true);
          if (gameId === 'slot') setShowSlotGame(true);
          if (gameId === 'slots') setShowSlotGame(true);
          if (gameId === 'trivia') setShowTriviaGame(true);
          if (gameId === 'pk') setShowPkModal(true);
        }}
      />

      <SpinGame
          key={`${user?.id}:${staffPractice}`}
          staffPractice={staffPractice}
        open={showSpinGame}
        onClose={() => setShowSpinGame(false)}
        roomId={roomId}
        user={user}
        canModerate={canModerate}
        activeParticipants={activeParticipants}
        userCoins={userWalletCoins}
        onSpinResult={async ({ winnerName, winnerAvatar,
          winnerId, winnerCoins,
          totalPlayers, entryCost }) => {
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

            console.log('[SPIN_RESULT_MSG]', resultMsg);

            // Add locally
            setRoomGiftMessages(prev => {
              if (prev.some(m => m.id === resultMsg.id)) return prev;
              return [...prev, resultMsg];
            });
            
            // Broadcast via main room channel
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

          console.log('[SPIN_WIN_CHECK]', { winnerCoins, BIG_WIN_THRESHOLD: 5000 });
          const BIG_WIN_THRESHOLD = 5000;
          if (winnerCoins >= BIG_WIN_THRESHOLD) {
            if (largeGiftBannerTimerRef.current) {
              clearTimeout(largeGiftBannerTimerRef.current);
            }
            setLargeGiftBanner({
              senderName: winnerName,
              senderAvatar: winnerAvatar,
              receiverName: t('s2.liveRoom.coinsAmount', { amount: winnerCoins.toLocaleString() }),
              receiverAvatar: null,
              giftName: t('s2.liveRoom.spinWinnerBanner'),
              giftIcon: null,
              isToAll: false,
              roomId: roomId,
              isGlobal: winnerCoins >= 50000,
            });
            largeGiftBannerTimerRef.current = setTimeout(() => {
              setLargeGiftBanner(null);
            }, 10000);

            if (globalGiftChannelRef.current) {
              globalGiftChannelRef.current.send({
                type: 'broadcast',
                event: 'large_gift_banner',
                payload: {
                  room_id: roomId,
                  sender_name: winnerName,
                  sender_avatar: winnerAvatar,
                  receiver_name: `🪙 ${winnerCoins.toLocaleString()}`,
                  receiver_avatar: null,
                  gift_name: t('s2.liveRoom.spinWinnerBanner'),
                  gift_icon: null,
                  animation_url: null,
                  is_to_all: false,
                  is_global: winnerCoins >= 50000,
                  ts: Date.now(),
                },
              });
            }
          }
        }}
        onCoinsUpdated={() => {
          if (user?.id) {
            fetchUserWallet(user.id)
              .then(({ data }) => {
                if (data) setUserWalletCoins(data.coins || 0);
              })
              .catch(console.error);
          }
        }}
      />

      <RaceGame
          key={`${user?.id}:${staffPractice}`}
          staffPractice={staffPractice}
        open={showRaceGame}
        onClose={() => setShowRaceGame(false)}
        roomId={roomId}
        user={user}
        canModerate={canModerate}
        userCoins={userWalletCoins}
        onCoinsUpdated={() => {
          if (user?.id) {
            fetchUserWallet(user.id)
              .then(({ data }) => {
                if (data) setUserWalletCoins(data.coins || 0);
              })
              .catch(console.error);
          }
        }}
        onRaceResult={({ winnerName, winnerAvatar,
                          winnerId, winnerCoins,
                          totalPlayers }) => {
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

          setRoomGiftMessages(prev => {
            if (prev.some(m => m.id === resultMsg.id)) return prev;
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

          // Global banner for big wins
          if (winnerCoins >= 5000) {
            if (largeGiftBannerTimerRef.current) {
              clearTimeout(largeGiftBannerTimerRef.current);
            }

            const bannerData = {
              senderName: winnerName,
              senderAvatar: winnerAvatar,
              receiverName: `🪙 ${winnerCoins.toLocaleString()}`,
              receiverAvatar: null,
              giftName: t('s2.liveRoom.raceWinnerBanner'),
              giftIcon: null,
              isToAll: false,
              roomId: roomId,
              isGlobal: winnerCoins >= 50000,
            };

            setLargeGiftBanner(bannerData);
            largeGiftBannerTimerRef.current = setTimeout(() => {
              setLargeGiftBanner(null);
            }, 10000);

            if (globalGiftChannelRef.current) {
              globalGiftChannelRef.current.send({
                type: 'broadcast',
                event: 'large_gift_banner',
                payload: {
                  room_id: roomId,
                  sender_name: winnerName,
                  sender_avatar: winnerAvatar,
                  receiver_name: `🪙 ${winnerCoins.toLocaleString()}`,
                  receiver_avatar: null,
                  gift_name: t('s2.liveRoom.raceWinnerBanner'),
                  gift_icon: null,
                  animation_url: null,
                  is_to_all: false,
                  is_global: winnerCoins >= 50000,
                  ts: Date.now(),
                },
              });
            }
          }
        }}
      />

      <LudoGame
          key={`${user?.id}:${staffPractice}`}
          staffPractice={staffPractice}
        open={showLudoGame}
        onClose={() => setShowLudoGame(false)}
        roomId={roomId}
        user={user}
        canModerate={canModerate}
        userCoins={userWalletCoins}
        onCoinsUpdated={() => {
          if (user?.id) {
            fetchUserWallet(user.id)
              .then(({ data }) => {
                if (data) setUserWalletCoins(data.coins || 0);
              })
              .catch(console.error);
          }
        }}
        onLudoResult={({ winnerName, winnerAvatar,
                          winnerId, winnerCoins,
                          totalPlayers,
                          teamMode,
                          winnerTeam,
                          winningTeamPlayers,
                          perPlayerPrize,
                          totalTeamPrize }) => {
          const now = Date.now();
          const teamNames = (winningTeamPlayers || []).map(p => p.name).filter(Boolean);
          const teamAvatars = (winningTeamPlayers || []).map(p => p.avatar_url || null);
          const listFormatter = typeof Intl !== 'undefined' && Intl.ListFormat
            ? new Intl.ListFormat(i18n.language, { style: 'long', type: 'conjunction' })
            : null;
          const teamNamesText = teamNames.length > 1
            ? (listFormatter ? listFormatter.format(teamNames) : teamNames.join(', '))
            : (teamNames[0] || winnerName || t('s2.liveRoom.teamFallback'));
          const effectivePerPlayerPrize = Number(perPlayerPrize || winnerCoins || 0);
          const effectiveTotalTeamPrize = Number(
            totalTeamPrize || (effectivePerPlayerPrize * (winningTeamPlayers?.length || 0)) || 0
          );
          const teamAnnouncementText = teamMode && winnerTeam
            ? t('s2.liveRoom.ludoTeamAnnouncement', {
                team: winnerTeam,
                names: teamNamesText,
                amount: effectivePerPlayerPrize.toLocaleString(),
              })
            : null;

          const resultMsg = {
            id: teamMode && winnerTeam
              ? `result_ludo_team_${winnerTeam}_${roomId}_${now}`
              : `result_${winnerId}_${roomId}`,
            type: 'spin_result',
            winner_name: winnerName,
            winner_avatar: winnerAvatar,
            winner_id: winnerId,
            winner_coins: winnerCoins,
            total_players: totalPlayers,
            game_type: teamMode ? 'ludo_team' : 'ludo',
            team_mode: !!teamMode,
            winner_team: teamMode ? winnerTeam : null,
            winning_team_names: teamMode ? teamNames : null,
            winning_team_avatars: teamMode ? teamAvatars : null,
            per_player_prize: teamMode ? effectivePerPlayerPrize : null,
            total_team_prize: teamMode ? effectiveTotalTeamPrize : null,
            announcement_text: teamMode ? teamAnnouncementText : null,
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
              payload: {
                room_id: roomId,
                ...resultMsg,
                ts: now,
              },
            });
          }

          // Global banner for big wins
          const bigWinValue = teamMode ? effectivePerPlayerPrize : winnerCoins;
          if (bigWinValue >= 5000) {
            if (largeGiftBannerTimerRef.current) {
              clearTimeout(largeGiftBannerTimerRef.current);
            }

            const bannerSenderName = teamMode && winnerTeam
              ? t('s2.liveRoom.ludoTeamWonBanner', { team: winnerTeam })
              : winnerName;
            const bannerSenderAvatar = teamMode
              ? (winningTeamPlayers?.[0]?.avatar_url || winnerAvatar)
              : winnerAvatar;
            const bannerReceiverName = teamMode
              ? t('s2.liveRoom.ludoTeamEachWon', {
                  names: teamNamesText,
                  amount: effectivePerPlayerPrize.toLocaleString(),
                })
              : `🪙 ${winnerCoins.toLocaleString()}`;
            const isGlobalBanner = teamMode
              ? effectivePerPlayerPrize >= 50000
              : winnerCoins >= 50000;

            setLargeGiftBanner({
              senderName: bannerSenderName,
              senderAvatar: bannerSenderAvatar,
              receiverName: bannerReceiverName,
              receiverAvatar: null,
              giftName: t('s2.liveRoom.ludoWinnerBanner'),
              giftIcon: null,
              teamWinnerNames: teamMode ? teamNames : null,
              teamWinnerAvatars: teamMode ? teamAvatars : null,
              isToAll: false,
              roomId: roomId,
              isGlobal: isGlobalBanner,
            });
            largeGiftBannerTimerRef.current = setTimeout(() => {
              setLargeGiftBanner(null);
            }, 10000);

            if (globalGiftChannelRef.current) {
              globalGiftChannelRef.current.send({
                type: 'broadcast',
                event: 'large_gift_banner',
                payload: {
                  room_id: roomId,
                  sender_name: bannerSenderName,
                  sender_avatar: bannerSenderAvatar,
                  receiver_name: bannerReceiverName,
                  team_winner_names: teamMode ? teamNames : null,
                  team_winner_avatars: teamMode ? teamAvatars : null,
                  gift_name: t('s2.liveRoom.ludoWinnerBanner'),
                  gift_icon: null,
                  animation_url: null,
                  is_to_all: false,
                  is_global: isGlobalBanner,
                  ts: Date.now(),
                },
              });
            }
          }
        }}
      />

      <CrackGame
        open={showCrackGame}
        onClose={() => setShowCrackGame(false)}
        user={user}
        userCoins={userWalletCoins}
        onCoinsUpdated={() => {
          if (user?.id) {
            fetchUserWallet(user.id)
              .then(({ data }) => {
                if (data) setUserWalletCoins(data.coins || 0);
              })
              .catch(console.error);
          }
        }}
        onCrackResult={({ winAmount, eggGroup, eggOrder, isGlobal }) => {
          if (winAmount < 5000) return;

          const myProfile = participantsMap?.[user?.id];
          const myName = myProfile?.name || myProfile?.display_name || t('s2.liveRoom.playerFallback');
          const myAvatar = myProfile?.avatar_url || null;
          const bannerEmoji = eggGroup === 'gold' ? '🥇' : eggGroup === 'silver' ? '⚪' : '🟫';

          const bannerPayload = {
            room_id: roomId,
            sender_name: myName,
            sender_avatar: myAvatar,
            receiver_name: `🪙 ${winAmount.toLocaleString()}`,
            gift_name: t('s2.liveRoom.crackEggBanner', { emoji: bannerEmoji, order: eggOrder }),
            gift_icon: null,
            animation_url: null,
            is_to_all: false,
            is_global: isGlobal,
            ts: Date.now(),
          };

          // Send via the already-subscribed global channel
          if (globalGiftChannelRef.current) {
            globalGiftChannelRef.current.send({
              type: 'broadcast',
              event: 'large_gift_banner',
              payload: bannerPayload,
            });
          }

          // Show locally for sender immediately (listener filters out same room)
          if (largeGiftBannerTimerRef.current) clearTimeout(largeGiftBannerTimerRef.current);
          setLargeGiftBanner({
            senderName: myName,
            senderAvatar: myAvatar,
            receiverName: `🪙 ${winAmount.toLocaleString()}`,
            receiverAvatar: null,
            giftName: t('s2.liveRoom.crackEggBanner', { emoji: bannerEmoji, order: eggOrder }),
            giftIcon: null,
            isToAll: false,
            roomId: roomId,
            isGlobal,
          });
          largeGiftBannerTimerRef.current = setTimeout(() => setLargeGiftBanner(null), 10000);
        }}
      />

      <SlotGame
        open={showSlotGame}
        onClose={() => setShowSlotGame(false)}
        roomId={roomId}
        user={user}
        userCoins={userWalletCoins}
        onCoinsUpdated={() => {
          if (user?.id) {
            fetchUserWallet(user.id)
              .then(({ data }) => {
                if (data) setUserWalletCoins(data.coins || 0);
              })
              .catch(console.error);
          }
        }}
        onSlotResult={({ resultType, giftName, giftIcon, coinsWon }) => {
          if (resultType === 'jackpot' || resultType === 'gift_win' || resultType === 'big_win') {
            const isGlobal = resultType === 'jackpot';
            const receiverName = giftName
              ? `🎁 ${giftName}`
              : `🪙 ${(coinsWon || 0).toLocaleString()}`;

            // عرض للاعب نفسه
            if (largeGiftBannerTimerRef.current) clearTimeout(largeGiftBannerTimerRef.current);
            setLargeGiftBanner({
              senderName: currentUserProfile?.name || t('s2.liveRoom.playerFallback'),
              senderAvatar: currentUserProfile?.avatar_url || null,
              receiverName,
              receiverAvatar: null,
              giftName: t('s2.liveRoom.slotMachineBanner'),
              giftIcon: giftIcon || null,
              isToAll: false,
              roomId,
              isGlobal,
            });
            largeGiftBannerTimerRef.current = setTimeout(() => setLargeGiftBanner(null), 10000);

            // بعت لباقي اللاعبين
            if (globalGiftChannelRef.current) {
              globalGiftChannelRef.current.send({
                type: 'broadcast',
                event: 'large_gift_banner',
                payload: {
                  room_id: roomId,
                  sender_name: currentUserProfile?.name || t('s2.liveRoom.playerFallback'),
                  sender_avatar: currentUserProfile?.avatar_url || null,
                  receiver_name: receiverName,
                  receiver_avatar: null,
                  gift_name: t('s2.liveRoom.slotMachineBanner'),
                  gift_icon: giftIcon || null,
                  animation_url: null,
                  is_to_all: false,
                  is_global: isGlobal,
                  ts: Date.now(),
                },
              });
            }
          }
        }}
      />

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

      <TriviaGame
          key={`${user?.id}:${staffPractice}`}
          staffPractice={staffPractice}
        open={showTriviaGame}
        onClose={() => setShowTriviaGame(false)}
        roomId={roomId}
        user={user}
        canModerate={canModerate}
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

          if (winnerCoins >= 10000) {
            if (largeGiftBannerTimerRef.current) clearTimeout(largeGiftBannerTimerRef.current);
            setLargeGiftBanner({
              senderName: winnerName,
              senderAvatar: winnerAvatar,
              receiverName: `🪙 ${winnerCoins.toLocaleString()}`,
              receiverAvatar: null,
              giftName: t('s2.liveRoom.triviaWinnerBanner'),
              giftIcon: null,
              isToAll: false,
              roomId: roomId,
              isGlobal: winnerCoins >= 50000,
            });
            largeGiftBannerTimerRef.current = setTimeout(() => setLargeGiftBanner(null), 10000);
          }
        }}
      />


    </div>
    </GiftAudioProvider>
  );
}

