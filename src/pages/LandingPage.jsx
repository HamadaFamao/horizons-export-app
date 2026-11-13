import { createVoiceSeatCleanupGate } from '@/lib/voiceSeatCleanup';
import { admitVoiceRoom } from '@/lib/voiceRoomAdmission';
import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import i18n from "@/i18n";
import { useParams, Link, useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/contexts/AuthContext";
import { useMiniRoom } from "@/contexts/MiniRoomContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import GiftPanel from "@/components/GiftPanel";
import { fetchUserWallet } from "@/lib/walletUtils";
import { connectVoice } from "@/lib/livekit";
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
  Minimize2,
  MicOff,
  Lock,
  Unlock,
  Copy,
  Users,
  CheckCircle2,
  XCircle,
  BadgeCheck,
  Crown,
  AtSign,
  Heart,
  Gift,
  User as UserIcon,
  Settings,
  Image as ImageIcon,
  ShieldBan,
  RefreshCw,
  Shield,
  Bell,
  LogOut,
  Share2,
  Power
} from "lucide-react";

import LeaderboardModal from "@/components/LeaderboardModal";
import { mockLeaderboardData } from "@/components/MockLeaderboardData";

const FALLBACK_AVATAR =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
    <rect width="128" height="128" rx="64" fill="#f1f5f9"/>
    <circle cx="64" cy="52" r="22" fill="#cbd5e1"/>
    <path d="M24 112c8-22 28-34 40-34s32 12 40 34" fill="#cbd5e1"/>
  </svg>`);

function shortId(id) {
  const s = String(id || "");
  if (s.length <= 14) return s;
  return `${s.slice(0, 8)}…${s.slice(-4)}`;
}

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

const isSmallRoomGift = (effect) => {
  const price =
    Number(effect?.price || effect?.coins_spent || effect?.gift_cost || effect?.cost || 0);

  return price > 0 && price <= 500;
};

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
  { labelKey: "s2.landing.kick5m", minutes: 5 },
  { labelKey: "s2.landing.kick10m", minutes: 10 },
  { labelKey: "s2.landing.kick15m", minutes: 15 },
  { labelKey: "s2.landing.kick30m", minutes: 30 },
  { labelKey: "s2.landing.kick60m", minutes: 60 },
  { labelKey: "s2.landing.kick24h", minutes: 24 * 60 },
];

const SPARKLE_CSS = `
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
  animation: giftBounce 0.8s ease-in-out infinite;
}
`;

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
      i18n.t("s2.landing.user");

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

export default function LiveRoomPage() {
  // ==========================================
  // 1. Contexts & Router
  // ==========================================
  const { t } = useTranslation();
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { setMiniRoomActive, setRoomData, miniRoomActive } = useMiniRoom();

  // ==========================================
  // 2. Refs
  // ==========================================
  const miniRoomActiveRef = useRef(false);
  const livekitRoomRef = useRef(null);
  const mountedRef = useRef(true);
  const profilesCacheRef = useRef(new Map());
  const channelRef = useRef(null);
  const messagesChannelRef = useRef(null);
  const participantsChannelRef = useRef(null);
  const micSeatsChannelRef = useRef(null);
  const micRequestsChannelRef = useRef(null);
  const rtNameRef = useRef(null);
  const rtAuthUnsubRef = useRef(null);
  const rtDebugBoundRef = useRef(false);
  const rtStartedRef = useRef(false);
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
  const micGiftTotalsHydratedRef = useRef(false);
  const pkSessionRef = useRef(null);
  const pkParticipantsRef = useRef([]);
  const pkDisplaySidesRef = useRef({ A: [], B: [] });
  const roomGiftMessagesRef = useRef([]);
  const pkFinishTriggeredRef = useRef(false);

  // ==========================================
  // 3. States
  // ==========================================
  const [joinTime] = useState(Date.now());
  const [room, setRoom] = useState(null);
  const [micMode, setMicMode] = useState("request");
  const [activeSpeakers, setActiveSpeakers] = useState({});
  const [voiceStatus, setVoiceStatus] = useState("idle");
  const [voiceError, setVoiceError] = useState(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [mutedUsers, setMutedUsers] = useState({});
  const [micSeats, setMicSeats] = useState([]);
  const [micRequests, setMicRequests] = useState([]);
  const [myMicInvites, setMyMicInvites] = useState([]);
  const [activeParticipants, setActiveParticipants] = useState([]);
  const [participantsMap, setParticipantsMap] = useState({});
  const [showPeople, setShowPeople] = useState(false);
  const [messages, setMessages] = useState([]);
  const [roomGiftMessages, setRoomGiftMessages] = useState([]);
  const [roomGiftEffects, setRoomGiftEffects] = useState([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [joinNotifs, setJoinNotifs] = useState([]);

  const [isUserCardOpen, setIsUserCardOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [selectedUserProfile, setSelectedUserProfile] = useState(null);
  const [cardLoading, setCardLoading] = useState(false);

  const [mutesMap, setMutesMap] = useState(new Map());
  const [myRoomRole, setMyRoomRole] = useState(null);
  const [roomRole, setRoomRole] = useState('guest');
  const [moderatorsMap, setModeratorsMap] = useState(new Map());
  const [kickOpen, setKickOpen] = useState(false);
  const [kickTargetId, setKickTargetId] = useState(null);
  const [kickBusy, setKickBusy] = useState(false);
  const [kickMinutes, setKickMinutes] = useState(10);
  const [banOpen, setBanOpen] = useState(false);
  const [banTargetId, setBanTargetId] = useState(null);
  const [banBusy, setBanBusy] = useState(false);
  const [banReason, setBanReason] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState("general");
  const [settingsBusy, setSettingsBusy] = useState(false);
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
  const [leaderboardData, setLeaderboardData] = useState(mockLeaderboardData);
  const [miniRoomMode, setMiniRoomMode] = useState(false);
  const [giftPanelOpen, setGiftPanelOpen] = useState(false);
  const [giftTarget, setGiftTarget] = useState(null);
  const [giftTargetMode, setGiftTargetMode] = useState("all");
  const [giftQuantity, setGiftQuantity] = useState(1);
  const [giftSelectedRecipient, setGiftSelectedRecipient] = useState(null);
  const [isJoinedToRoom, setIsJoinedToRoom] = useState(false);
  const [admittedContext, setAdmittedContext] = useState(null);
  const seatCleanupGateRef = useRef(null);
  if (!seatCleanupGateRef.current) seatCleanupGateRef.current = createVoiceSeatCleanupGate();
  seatCleanupGateRef.current.setContext(roomId, user?.id);
  useEffect(() => () => seatCleanupGateRef.current.leave(roomId, user?.id), [roomId, user?.id]);
  const voiceAttemptRef = useRef(0);
  const [rtStatus, setRtStatus] = useState("INIT");

  const [lastSentGift, setLastSentGift] = useState(null);
  const [repeatSending, setRepeatSending] = useState(false);
  const [showRepeatButton, setShowRepeatButton] = useState(false);
  const [micGiftTotals, setMicGiftTotals] = useState({});
  const [micGiftTotalsReady, setMicGiftTotalsReady] = useState(false);

  // PK States
  const [pkSession, setPkSession] = useState(null);
  const [pkParticipants, setPkParticipants] = useState([]);
  const [pkDisplaySides, setPkDisplaySides] = useState({ A: [], B: [] });
  const [pkLoading, setPkLoading] = useState(false);
  const [pkBusy, setPkBusy] = useState(false);
  const [pkNow, setPkNow] = useState(Date.now());
  const [showPkModal, setShowPkModal] = useState(false);
  const [pkSeatA, setPkSeatA] = useState("");
  const [pkSeatB, setPkSeatB] = useState("");
  const [pkDuration, setPkDuration] = useState(5);
  const [pkScores, setPkScores] = useState({ A: 0, B: 0 });
  const [pkResultOpen, setPkResultOpen] = useState(false);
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
          toast(t("s2.landing.maxSeatsSideA", { count: requiredCount }), 1200);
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
        toast(t("s2.landing.maxSeatsSideB", { count: requiredCount }), 1200);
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
        name: p.name || p.username || p.display_name || p.full_name || t("s2.landing.host"),
        isHost: true,
        avatar_url: p.avatar_url || p.photo_url || p.profile_image || p.image || p.avatar || null
      };
    }
    return { id: room.owner_user_id, name: t("s2.landing.host"), isHost: true, avatar_url: null };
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
          null;
      }

      const renderedSeat = {
        ...seat,
        occupant,
        isOccupied: !!occupant,
        user_id: occupant ? seat.user_id : null
      };

      return renderedSeat;
    });
  }, [micSeats, activeParticipants]);

  const occupiedPkEligibleSeats = useMemo(() => {
    return (effectiveSeats || []).filter((s) => !!s.user_id && !!s.occupant);
  }, [effectiveSeats]);

  const micUsersForGift = useMemo(() => {
    const users = [];
    const seen = new Set();
    (effectiveSeats || []).forEach(seat => {
      if (seat.user_id && seat.user_id !== user?.id && !seen.has(seat.user_id)) {
        seen.add(seat.user_id);
        users.push(seat.occupant || { id: seat.user_id, user_id: seat.user_id, name: t("s2.landing.user") });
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
    const everyoneRoomLabel = t("s2.landing.everyoneInRoom");
    const everyoneMicLabel = t("s2.landing.everyoneOnMic");
    const allOption = {
      id: 'all_users_virtual',
      user_id: 'all_users_virtual',
      name: everyoneRoomLabel,
      display_name: everyoneRoomLabel,
      username: everyoneRoomLabel,
      full_name: everyoneRoomLabel,
      avatar_url: null,
    };
    const micOption = {
      id: 'mic_users_virtual',
      user_id: 'mic_users_virtual',
      name: everyoneMicLabel,
      display_name: everyoneMicLabel,
      username: everyoneMicLabel,
      full_name: everyoneMicLabel,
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
          (p?.display_name && p.display_name !== "User") ||
          (p?.avatar_url && p.avatar_url !== FALLBACK_AVATAR)
      );

    // مهم: لو participants أكثر عدداً من displaySides، استخدمهم
    if (fromParticipants.length > fromDisplaySides.length) {
      return fromParticipants;
    }

    return hasRealParticipantData ? fromParticipants : fromDisplaySides;
  }, [pkParticipants, pkDisplaySides]);

  const pkSideB = useMemo(() => {
    const fromParticipants = (pkParticipants || []).filter((p) => p.side === "B");
    const fromDisplaySides = pkDisplaySides.B || [];

    const hasRealParticipantData =
      fromParticipants.length > 0 &&
      fromParticipants.some(
        (p) =>
          (p?.display_name && p.display_name !== "User") ||
          (p?.avatar_url && p.avatar_url !== FALLBACK_AVATAR)
      );

    if (fromParticipants.length > fromDisplaySides.length) {
      return fromParticipants;
    }

    return hasRealParticipantData ? fromParticipants : fromDisplaySides;
  }, [pkParticipants, pkDisplaySides]);

  console.log("[PK_DISPLAY_SIDES]", {
    fromParticipantsA: (pkParticipants || []).filter(p => p.side === "A").length,
    fromParticipantsB: (pkParticipants || []).filter(p => p.side === "B").length,
    displaySides: pkDisplaySides
  });

  console.log("[PK_DEBUG]", {
    pkParticipants,
    pkSeatA,
    pkSeatB,
    effectiveSeats
  });

  console.log("[PK_SCORE_REBUILT]", {
    sessionId: pkSession?.id || null,
    scoreA: pkScores?.A || 0,
    scoreB: pkScores?.B || 0
  });

  const pkRemainingMs = useMemo(() => {
    if (!pkSession?.ends_at || pkSession?.status !== "live") return 0;
    return Math.max(0, new Date(pkSession.ends_at).getTime() - pkNow);
  }, [pkSession?.ends_at, pkSession?.status, pkNow]);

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

  const pushJoinNotif = useCallback(
    (p) => {
      if (!p?.user_id) return;
      if (user?.id && String(p.user_id) === String(user.id)) return;

      const id = `${p.user_id}_${Date.now()}`;
      const name = p?.display_name || i18n.t("s2.landing.user");
      const avatar = p?.avatar_url || FALLBACK_AVATAR;

      setJoinNotifs((prev) => {
        const next = [{ id, user_id: p.user_id, name, avatar_url: avatar, ts: Date.now() }, ...prev];
        return next.slice(0, 5);
      });

      setTimeout(() => {
        if (!mountedRef.current) return;
        setJoinNotifs((prev) => prev.filter((x) => x.id !== id));
      }, 3500);
    },
    [user?.id]
  );

  const toggleMicMute = useCallback(() => {
    const lkRoom = livekitRoomRef.current;
    if (!lkRoom) return;
    const nextMuted = !isMicMuted;
    setIsMicMuted(nextMuted);
    if (lkRoom.localParticipant) {
      lkRoom.localParticipant.setMicrophoneEnabled(!nextMuted).catch((e) => {
        console.error("[VOICE] toggle mic failed", e);
      });
    }
  }, [isMicMuted]);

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
    setGiftSelectedRecipient({
      id: targetUser.id,
      name: targetUser.name || targetUser.username || targetUser.display_name || targetUser.full_name || t("s2.landing.user"),
      isHost: String(targetUser.id) === String(room?.owner_user_id),
      avatar_url: targetUser.avatar_url || targetUser.photo_url || targetUser.profile_image || targetUser.image || targetUser.avatar || null
    });
    setGiftTargetMode("single");
    setGiftPanelOpen(true);
  };

  const openGiftPanelForAll = () => {
    setGiftTarget(null);
    setGiftSelectedRecipient({
      id: 'all_users_virtual',
      user_id: 'all_users_virtual',
      name: t("s2.landing.everyoneInRoom"),
      display_name: t("s2.landing.everyoneInRoom"),
      username: t("s2.landing.everyoneInRoom"),
      full_name: t("s2.landing.everyoneInRoom"),
      avatar_url: null,
    });
    setGiftTargetMode("all");
    setGiftPanelOpen(true);
  };

  const handleIncomingRoomGiftEvent = async (eventId, attempt = 0, overrideQuantity = null, shouldAffectPkDb = true) => {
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
            handleIncomingRoomGiftEvent(eventId, attempt + 1, overrideQuantity, shouldAffectPkDb);
          }, 350);
        }
        return;
      }

      const effect = buildLiveRoomGiftEffect(fullEvent, i18n.resolvedLanguage || i18n.language || "en");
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
            const { data: pkScoreRes, error: pkScoreErr } = await supabase.rpc(
              "increment_live_room_pk_score",
              {
                p_pk_session_id: currentPkSession.id,
                p_side: participant.side,
                p_amount: pkAddedCoins,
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

      const seatTarget = getSeatScreenPosition(fullEvent?.receiver_id);
      console.log('[ROOM_GIFT_TARGET_POSITION]', {
        receiverId: fullEvent?.receiver_id,
        seatTarget
      });

      if (effect) {
        effect.quantity = finalQty;
        effect.targetPosition = seatTarget || null;
        effect.startMotion = false;

        setRoomGiftEffects((prev) => {
          if (prev.some((item) => String(item.id) === String(effect.id))) return prev;
          return [...prev, effect];
        });

        if (seatTarget) {
          setTimeout(() => {
            if (!mountedRef.current) return;
            setRoomGiftEffects((prev) =>
              prev.map((item) =>
                String(item.id) === String(effect.id)
                  ? { ...item, startMotion: true }
                  : item
              )
            );
          }, 50);
        }

        setTimeout(() => {
          setRoomGiftEffects((prev) => prev.filter((item) => String(item.id) !== String(effect.id)));
        }, effect.animation_duration_ms || 4000);
      }

      const giftMsg = {
        id: `gift-${eventId}`,
        type: "gift",
        content_type: "gift",
        created_at: fullEvent.created_at || new Date().toISOString(),
        sender_id: fullEvent.sender_id,
        sender_name: fullEvent.sender_name || i18n.t("s2.landing.user"),
        sender_avatar: fullEvent.sender_avatar,
        receiver_id: fullEvent.receiver_id,
        receiver_name: fullEvent.receiver_name || i18n.t("s2.landing.user"),
        receiver_avatar: fullEvent.receiver_avatar,
        gift_id: fullEvent.gift_id,
        gift_name:
          effect?.gift_name ||
          fullEvent.gift_name_en ||
          fullEvent.gift_name_ar ||
          i18n.t("s2.landing.gift"),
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

      setRoomGiftMessages((prev) => {
        if (prev.some((m) => m.id === giftMsg.id)) return prev;
        const nextMessages = [...prev, giftMsg];
        console.log("[ROOM_GIFT_MESSAGES_UPDATED]", nextMessages);
        return nextMessages;
      });

      processingRoomGiftIdsRef.current.delete(eventId);
    } catch (err) {
      console.error("[ROOM_GIFT_EVENT_ERROR]", err);
      processingRoomGiftIdsRef.current.delete(eventId);

      if (attempt < 5) {
        setTimeout(() => {
          handleIncomingRoomGiftEvent(eventId, attempt + 1, overrideQuantity, shouldAffectPkDb);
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

    const selectedName = String(
      selectedUser?.name ||
      selectedUser?.display_name ||
      selectedUser?.username ||
      selectedUser?.full_name ||
      ''
    ).toLowerCase();

    if (explicitMode === 'all' || selectedId === 'all_users_virtual' || selectedName.includes('everyone in the room')) {
      return 'all';
    }

    if (explicitMode === 'mic' || selectedId === 'mic_users_virtual' || selectedName.includes('everyone on mic')) {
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
        toast(t("s2.landing.giftIdMissing"), 1400);
        return;
      }

      if (effectiveTargetMode === 'all') {
        const targets = (roomUsersForGift || []).filter(Boolean);

        if (!targets.length) {
          toast(t("s2.landing.noUsersInRoom"), 1400);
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
            await handleIncomingRoomGiftEvent(result.event_id, 0, displayQuantity, true);

            if (channelRef.current) {
              await channelRef.current.send({
                type: "broadcast",
                event: "gift",
                payload: {
                  event_id: result.event_id,
                  room_id: roomId,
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
          targetMode: 'all',
          receiverName: giftSelectedRecipient?.name || giftTarget?.name || t("s2.landing.everyoneInRoom"),
          giftName: payload?.gift?.name_en || payload?.gift?.name_ar || payload?.gift?.code || payload?.giftName || t("s2.landing.gift"),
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
          toast(t("s2.landing.noUsersOnMic"), 1400);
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
            await handleIncomingRoomGiftEvent(result.event_id, 0, displayQuantity, true);

            if (channelRef.current) {
              await channelRef.current.send({
                type: "broadcast",
                event: "gift",
                payload: {
                  event_id: result.event_id,
                  room_id: roomId,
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
          receiverName: giftSelectedRecipient?.name || giftTarget?.name || t("s2.landing.everyoneOnMic"),
          giftName: payload?.gift?.name_en || payload?.gift?.name_ar || payload?.gift?.code || payload?.giftName || t("s2.landing.gift"),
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
        toast(t("s2.landing.receiverIdMissing"), 1400);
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
        await handleIncomingRoomGiftEvent(result.event_id, 0, displayQuantity, true);

        if (channelRef.current) {
          await channelRef.current.send({
            type: "broadcast",
            event: "gift",
            payload: {
              event_id: result.event_id,
              room_id: roomId,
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
          giftName: payload?.gift?.name_en || payload?.gift?.name_ar || payload?.gift?.code || payload?.giftName || t("s2.landing.gift"),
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
      toast(err?.message || t("s2.landing.failedToSendGift"), 1400);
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
          throw new Error(t("s2.landing.noUsersInRoom"));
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
            await handleIncomingRoomGiftEvent(result.event_id, 0, displayQuantity, true);

            if (channelRef.current) {
              await channelRef.current.send({
                type: "broadcast",
                event: "gift",
                payload: {
                  event_id: result.event_id,
                  room_id: lastSentGift.roomId,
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
          throw new Error(t("s2.landing.noUsersOnMic"));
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
            await handleIncomingRoomGiftEvent(result.event_id, 0, displayQuantity, true);

            if (channelRef.current) {
              await channelRef.current.send({
                type: "broadcast",
                event: "gift",
                payload: {
                  event_id: result.event_id,
                  room_id: lastSentGift.roomId,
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
        throw new Error(t("s2.landing.receiverIdMissing"));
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
        await handleIncomingRoomGiftEvent(result.event_id, 0, displayQuantity, true);

        if (channelRef.current) {
          await channelRef.current.send({
            type: "broadcast",
            event: "gift",
            payload: {
              event_id: result.event_id,
              room_id: lastSentGift.roomId,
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
      toast(err?.message || t("s2.landing.failedToRepeatGift"), 1400);
    } finally {
      setRepeatSending(false);
    }
  };

  const startVoice = async () => {
    if (!roomId || !user?.id) return;
    if (livekitRoomRef.current) return;
    const attempt = ++voiceAttemptRef.current;

    try {
      setVoiceError(null);
      setVoiceStatus("connecting");

      const { data, error } = await supabase.functions.invoke("livekit-token", {
        body: { room: String(roomId), user: String(user.id) },
      });

      if (error) throw error;

      if (attempt !== voiceAttemptRef.current) return;
      const token = data?.token;
      if (!token) throw new Error("No token returned from livekit-token");

      const roomUrl = import.meta.env.VITE_LIVEKIT_URL;
      if (!roomUrl) throw new Error("Missing VITE_LIVEKIT_URL");

      const lkRoom = await connectVoice(roomUrl, token);

      if (attempt !== voiceAttemptRef.current) { lkRoom.disconnect(); return; }
      livekitRoomRef.current = lkRoom;
      setVoiceStatus("connected");

    } catch (e) {
      if (attempt !== voiceAttemptRef.current) return;
      console.error("[VOICE] startVoice failed", e);
      setVoiceStatus("error");
      setVoiceError(e?.message || "voice failed");
    }
  };

  const stopVoice = async () => {
    voiceAttemptRef.current += 1;
    try {
      setVoiceError(null);

      const lkRoom = livekitRoomRef.current;
      if (lkRoom) {
        lkRoom.disconnect();
      }

      livekitRoomRef.current = null;
      setVoiceStatus("idle");
    } catch (e) {
      console.error("Voice stop error:", e);
      setVoiceStatus("error");
      setVoiceError(e?.message || "stop voice failed");
    }
  };

  const openProfile = (userId) => {
    if (!userId) return;
    navigate(`/user/${userId}`);
  };

  const copyRoomId = async () => {
    try {
      await navigator.clipboard.writeText(String(roomId));
      toast(t("s2.landing.roomIdCopied"), 1200);
    } catch {
      toast(t("s2.landing.failedToCopy"), 1200);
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
        name: p?.name || "User",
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
        name: data?.name || "User",
        avatar_url: data?.avatar_url || null,
      }
      : null;

    if (normalized?.id) profilesCacheRef.current.set(normalized.id, normalized);
    return normalized;
  };

  const openUserCard = async (userId) => {
    if (!userId) return;
    console.log('[USER_CARD_OPEN_START]', userId);
    setIsUserCardOpen(true);
    setSelectedUserId(userId);
    setSelectedUserProfile(null);
    setCardLoading(true);

    try {
      const { data, error } = await supabase
        .from("v_user_profile_public")
        .select("id,profile_id,name,gender,age,from,bio,interests,plan,verified,last_seen,avatar_url,occupation,lookingfor,living_in,country,marital_status,from_country_code,living_in_country_code,living_in_code,from_code,marital,is_active_at,vip_number,is_vip,vip_until,last_seen_at,level,xp,public_badge,room_badge")
        .eq("id", userId)
        .maybeSingle();

      console.log('[USER_CARD_PROFILE_RESULT]', data, error);

      if (!mountedRef.current) return;

      if (data) {
        setSelectedUserProfile(data);
      } else {
        const p = activeParticipantsRef.current?.find((x) => String(x.user_id) === String(userId));
        setSelectedUserProfile({
          id: userId,
          name: p?.display_name || "User",
          avatar_url: p?.avatar_url || null,
        });
      }
    } catch (err) {
      console.error(err);
      if (!mountedRef.current) return;
      const p = activeParticipantsRef.current?.find((x) => String(x.user_id) === String(userId));
      setSelectedUserProfile({
        id: userId,
        name: p?.display_name || "User",
        avatar_url: p?.avatar_url || null,
      });
    } finally {
      if (mountedRef.current) setCardLoading(false);
    }
  };

  const closeUserCard = () => {
    setIsUserCardOpen(false);
    setSelectedUserId(null);
    setSelectedUserProfile(null);
  };

  const mentionUser = (profile) => {
    const name = profile?.name || profile?.display_name || profile?.full_name || t("s2.landing.user");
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

      const { error: presErr } = await supabase
        .from("live_room_presence")
        .delete()
        .eq("room_id", roomId)
        .eq("user_id", kickTargetId);
      if (presErr) throw presErr;

      try {
        await supabase.rpc("remove_user_from_mic", { p_room_id: roomId, p_user_id: kickTargetId });
      } catch { }

      await broadcastKick({ targetUserId: kickTargetId, untilIso: bannedUntilIso, isBan: false });

      closeKickConfirm();
      toast(t("s2.landing.kickedForMinutes", { minutes: kickMinutes }), 1400);
    } catch (e) {
      console.error(e);
      setErr(e?.message || t("s2.landing.failedToKickUser"));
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
      toast(t("s2.landing.notAllowed"), 1400);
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

      await supabase.from("live_room_presence").delete().eq("room_id", roomId).eq("user_id", banTargetId);

      try {
        await supabase.rpc("remove_user_from_mic", { p_room_id: roomId, p_user_id: banTargetId });
      } catch { }

      await broadcastKick({ targetUserId: banTargetId, untilIso: null, isBan: true });

      closeBanConfirm();
      toast(t("s2.landing.userBanned"), 1400);

      if (showSettings && settingsTab === "bans") {
        const list = await fetchBans();
        if (mountedRef.current) setBannedList(list);
      }
    } catch (e) {
      console.error(e);
      setErr(e?.message || t("s2.landing.failedToBanUser"));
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
      const map = await fetchProfilesMap(ids);

      return rows.map((r) => {
        const p = map.get(r.user_id);
        return {
          ...r,
          display_name: p?.name || i18n.t("s2.landing.user"),
          avatar_url: p?.avatar_url || null,
        };
      });
    } catch (e) {
      console.error(e);
      setErr(e?.message || t("s2.landing.failedToLoadBans"));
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

      toast(t("s2.landing.unbanned"), 1200);
    } catch (e) {
      console.error(e);
      setErr(e?.message || t("s2.landing.failedToUnbanUser"));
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
      if (!data) throw new Error(i18n.t("s2.landing.roomNotFound"));

      if (mountedRef.current) {
        setRoom(data);
        setMicMode(data?.mic_mode || "request");
      }
      return data;
    } catch (e) {
      if (mountedRef.current) {
        setErr(i18n.t("s2.landing.roomNotFound"));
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

  const cleanupStaleMicSeats = async () => {
    await seatCleanupGateRef.current.cleanup(supabase, roomId, user?.id);
  };

  const loadMicSeats = async () => {
    try {
      await cleanupStaleMicSeats();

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
        const { data: participantsData } = await supabase
          .from("live_room_participants")
          .select("user_id, left_at")
          .eq("room_id", roomId)
          .in("user_id", occupiedUserIds);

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

      if (mountedRef.current) {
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
      const fallback = [
        { seat_no: 1, user_id: null, locked: false },
        { seat_no: 2, user_id: null, locked: false },
        { seat_no: 3, user_id: null, locked: false },
        { seat_no: 4, user_id: null, locked: false },
        { seat_no: 5, user_id: null, locked: false },
        { seat_no: 6, user_id: null, locked: false }
      ];
      if (mountedRef.current) {
        setMicSeats((prev) => {
          const prevMap = new Map(
            (prev || []).map(u => [u.user_id || u.id, u])
          );

          return (fallback || []).map(seat => {
            const id = seat.user_id || seat.id;
            const existing = prevMap.get(id);

            return {
              ...seat,
              is_self_muted: existing?.is_self_muted ?? false,
              is_forced_muted: existing?.is_forced_muted ?? false,
            };
          });
        });
        console.log('[MIC_SEATS_MERGED]', fallback);
      }
      return fallback;
    }
  };

  const loadActiveParticipants = async () => {
    if (!roomId) return [];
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
        if (mountedRef.current) {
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
          name: p.name || p.username || p.display_name || p.full_name || 'User',
          full_name: p.full_name || p.display_name || p.username || p.name || 'User',
          username: p.username || null,
          display_name: p.display_name || p.full_name || p.username || p.name || 'User',
          avatar_url: p.avatar_url || p.photo_url || p.profile_image || p.image || p.avatar || null,
          joined_at: r.joined_at || null,
          raw_profile: p,
          raw_participant: r
        };
        newParticipantsMap[r.user_id] = participantObj;
        return participantObj;
      });

      if (mountedRef.current) {
        setActiveParticipants(combined);
        setParticipantsMap(newParticipantsMap);
      }
      return combined;
    } catch (err) {
      console.error('[ROOM_ACTIVE_PARTICIPANTS_ERROR]', err);
      return [];
    }
  };

  const fetchMessages = async () => {
    const { data, error } = await supabase
      .from("live_room_messages")
      .select("*")
      .eq("room_id", roomId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(200);

    if (error) throw error;

    const rows = data || [];
    const ids = rows.map((m) => m.sender_user_id);
    const map = await fetchProfilesMap(ids);

    return rows.map((m) => {
      const p = map.get(m.sender_user_id);
      return {
        ...m,
        sender_name: p?.name || "User",
        sender_avatar: p?.avatar_url || null,
      };
    });
  };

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

  const loadMicRequests = async () => {
    try {
      const { data, error } = await supabase
        .from("v_live_room_mic_requests")
        .select("*")
        .eq("room_id", roomId)
        .eq("status", "pending");
      if (error) throw error;
      console.log('[MIC_REQUESTS_FETCHED]', data);
      return data || [];
    } catch (err) {
      return [];
    }
  };

  const loadMyMicInvites = async () => {
    if (!roomId || !user?.id) return;
    console.log('[MY_MIC_INVITES_LOAD]', { roomId, userId: user.id });
    try {
      const { data, error } = await supabase
        .from("v_live_room_mic_requests")
        .select("*")
        .eq("room_id", roomId)
        .eq("user_id", user.id)
        .eq("status", "pending");

      if (error) throw error;

      const invites = (data || []).filter((r) => String(r.note || "").startsWith("invite|"));
      console.log('[MY_MIC_INVITES_RESULT]', invites);

      if (mountedRef.current) {
        setMyMicInvites(invites);
      }
    } catch (err) {
      console.error('[MY_MIC_INVITES_ERROR]', err);
    }
  };

  const refreshMicRequestsState = async () => {
    try {
      const req = await loadMicRequests();
      if (mountedRef.current) {
        setMicRequests(req || []);
      }
      await loadMyMicInvites();
      console.log("[MIC_REQUESTS_STATE]", {
        roomId,
        pendingCount: (req || []).length
      });
    } catch (err) {
      console.error("[MIC_REQUESTS_REFRESH_ERROR]", err);
    }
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

      toast(t("s2.landing.inviteAccepted"), 1200);
      await loadMyMicInvites();
      await loadMicSeats();
      await loadMicRequests();
      await loadActiveParticipants();
    } catch (err) {
      toast(err?.message || t("s2.landing.failedToAcceptInvite"), 1400);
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

      toast(t("s2.landing.inviteRejected"), 1200);
      await loadMyMicInvites();
      await loadMicSeats();
      await loadMicRequests();
      await loadActiveParticipants();
    } catch (err) {
      toast(err?.message || t("s2.landing.failedToRejectInvite"), 1400);
    }
  };

  const loadCurrentPkSession = async () => {
    if (!roomId) return null;

    try {
      const { data, error } = await supabase
        .from("live_room_pk_sessions")
        .select("*")
        .eq("room_id", roomId)
        .in("status", ["pending", "live"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;

      console.log("[PK_SESSION_DB_SCORE]", {
        pkSessionId: data?.id || null,
        scoreA: Number(data?.score_a || 0),
        scoreB: Number(data?.score_b || 0),
      });

      if (mountedRef.current) {
        setPkSession(data || null);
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

      return data || null;
    } catch (err) {
      console.error("[PK_LOAD_SESSION_ERROR]", err);
      if (mountedRef.current) {
        setPkSession(null);
        setPkDisplaySides({ A: [], B: [] });
      }
      return null;
    }
  };

  const loadPkParticipants = async (pkSessionId) => {
    if (!pkSessionId) {
      if (mountedRef.current) setPkParticipants([]);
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
        profilesMap = await fetchProfilesMap(ids);
      } catch (err) {
        console.warn("[PK_FETCH_PROFILES_MAP_FAILED]", err);
        profilesMap = new Map();
      }

      const merged = rows.map((r) => {
        const p = profilesMap.get(r.user_id);

        const matchingSeat = (effectiveSeats || []).find(
          (s) =>
            String(s.user_id) === String(r.user_id) ||
            String(s.occupant?.user_id) === String(r.user_id) ||
            String(s.seat_no) === String(r.seat_no)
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
            "User",
          avatar_url:
            p?.avatar_url ||
            seatOccupant?.avatar_url ||
            matchingSeat?.avatar_url ||
            FALLBACK_AVATAR,
        };
      });

      if (mountedRef.current) {
        setPkParticipants(merged);

        const hasRealMergedData = merged.some(
          (p) =>
            (p?.display_name && p.display_name !== "User") ||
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
      if (mountedRef.current) {
        setPkParticipants([]);
      }
      return [];
    }
  };

  const loadPkState = async () => {
    setPkLoading(true);
    try {
      const session = await loadCurrentPkSession();
      if (session?.id) {
        await loadPkParticipants(session.id);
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
      const roomData = await loadRoomCore();
      if (!roomData) {
        return;
      }

      const joined = await ensureJoinedToRoom();

      await loadRoomRole(roomData.owner_user_id);

      if (joined) {
        await loadActiveParticipants();
        await loadMicSeats();
      }

      await loadPkState();

      try {
        const [req, msgs, mutes, role, mods, giftHistory] = await Promise.all([
          loadMicRequests(),
          fetchMessages(),
          fetchMutes(),
          fetchMyRole(),
          fetchModerators(),
          fetchGiftHistory(),
        ]);

        await loadMyMicInvites();

        if (!mountedRef.current) return;
        setMicRequests(req);
        setMessages(msgs);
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
    const cleanupTicket = seatCleanupGateRef.current.begin(roomId, user.id);
    try {
      const {data, error} = await admitVoiceRoom(supabase, roomId, candidatePin);
      if (error || data?.success !== true) throw error || new Error(data?.error || i18n.t("s2.landing.failedToJoinRoom"));
      setIsJoinedToRoom(true);
      seatCleanupGateRef.current.accept(cleanupTicket);
      setAdmittedContext(`${roomId}:${user.id}`);

      await loadActiveParticipants();
      await cleanupStaleMicSeats();
      return true;
    } catch (error) {
      seatCleanupGateRef.current.reject(cleanupTicket);
      setIsJoinedToRoom(false);
      setAdmittedContext(null);
      const message = error?.message || i18n.t("s2.landing.failedToJoinRoom");
      setErr(message);
      return false;
    }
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
    seatCleanupGateRef.current.leave(roomId, user?.id);
    if (!user?.id || !roomId) return;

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
      setErr(t("s2.landing.notActiveInRoom"));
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
        throw new Error(data?.error || t("s2.landing.failedToSendMessage"));
      }

      setText('');
    } catch (e) {
      setErr(e?.message || t("s2.landing.failedToSendMessage"));
    } finally {
      setSending(false);
    }
  };

  const takeSeat = async (seatNo = null) => {
    if (!user?.id) return;

    const myParticipant = participantsMap[user.id] || activeParticipants.find(p => String(p.user_id) === String(user.id));
    if (!myParticipant) {
      setErr(t("s2.landing.notActiveInRoom"));
      return;
    }

    if (seatNo && !canModerate) {
      const seat = micSeats.find((s) => s.seat_no === seatNo);
      if (seat?.locked) {
        toast(t("s2.landing.seatIsLocked"), 1200);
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
      if (data && ok === false) throw new Error(data?.error || t("s2.landing.failedToTakeSeat"));

      await loadMicSeats();
    } catch (e) {
      setErr(e?.message || t("s2.landing.failedToTakeSeat"));
    }
  };

  const takeMicSeat = async (seatNo) => {
    if (!user?.id || !roomId || !seatNo) return;

    const myParticipant = participantsMap[user.id] || activeParticipants.find(p => String(p.user_id) === String(user.id));
    if (!myParticipant) {
      throw new Error(t("s2.landing.notActiveInRoom"));
    }

    if (!canModerate) {
      const seat = micSeats.find(s => s.seat_no === seatNo);
      if (seat?.locked) throw new Error(t("s2.landing.seatIsLocked"));
    }

    try {
      const rpcName = canModerate ? "take_mic_seat_mod_or_owner" : "take_mic_seat";
      const rpcArgs = canModerate
        ? { p_room_id: roomId, p_seat_no: seatNo }
        : { p_room_id: roomId, p_user_id: user.id, p_seat_no: seatNo };

      const { data, error } = await supabase.rpc(rpcName, rpcArgs);

      if (error) throw error;
      const ok = data?.success ?? data?.success === true;
      if (data && ok === false) throw new Error(data?.error || t("s2.landing.failedToTakeSeat"));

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
    if (!data?.success) throw new Error(data?.error || t("s2.landing.failedToUpdateMicMode"));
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
    if (!data?.success) throw new Error(data?.error || t("s2.landing.failedToUpdateSeatLock"));
  };

  const moveMicSeat = async (toSeatNo) => {
    if (!user?.id || !roomId || !toSeatNo) return;

    const myParticipant = participantsMap[user.id] || activeParticipants.find(p => String(p.user_id) === String(user.id));
    if (!myParticipant) {
      throw new Error(t("s2.landing.notActiveInRoom"));
    }

    const mySeat = (micSeats || []).find(s => String(s.user_id) === String(user.id));
    if (!mySeat) throw new Error(t("s2.landing.notOnMic"));

    const { data, error } = await supabase.rpc("move_mic_seat", {
      p_room_id: roomId,
      p_to_seat_no: Number(toSeatNo),
    });

    if (error) throw error;
    if (!data?.success) throw new Error(data?.error || t("s2.landing.failedToMoveSeat"));

    await loadMicSeats();
  };

  const requestMic = async () => {
    if (!user?.id) return;

    const myParticipant = participantsMap[user.id] || activeParticipants.find(p => String(p.user_id) === String(user.id));
    if (!myParticipant) {
      setErr(t("s2.landing.notActiveInRoom"));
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

      if (error) {
        if (error.message?.toLowerCase().includes('duplicate') || error.message?.toLowerCase().includes('already exists') || error.code === '23505') {
          throw new Error(t("s2.landing.pendingMicRequestExists"));
        }
        throw error;
      }

      const ok = data?.success ?? data?.success === true;
      if (data && ok === false) {
        if (data?.error?.toLowerCase().includes('duplicate') || data?.error?.toLowerCase().includes('already exists')) {
          throw new Error(t("s2.landing.pendingMicRequestExists"));
        }
        throw new Error(data?.error || t("s2.landing.failedToRequestMic"));
      }

      toast(t("s2.landing.micRequestSent"), 1400);
    } catch (e) {
      setErr(e?.message || t("s2.landing.failedToRequestMic"));
    }
  };

  const removeFromMic = async (targetUserId) => {
    if (!targetUserId) return;

    if (!isOwner && String(targetUserId) === String(room?.owner_user_id)) {
      toast(t("s2.landing.notAllowed"), 1200);
      return;
    }

    try {
      const { data, error } = await supabase.rpc("remove_user_from_mic", {
        p_room_id: roomId,
        p_user_id: targetUserId,
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t("s2.landing.failed"));

      await loadMicSeats();
    } catch (e) {
      setErr(e?.message || t("s2.landing.failedToRemoveFromMic"));
    }
  };

  const leaveMySeat = async (seatNo) => {
    if (!user?.id) return;

    try {
      const { data, error } = await supabase.rpc("leave_mic_seat", { p_room_id: roomId });
      if (error) throw error;
      const ok = data?.success ?? data?.success === true;
      if (data && ok === false) throw new Error(data?.error || t("s2.landing.failedToLeaveSeat"));

      await loadMicSeats();
    } catch (e) {
      setErr(e?.message || t("s2.landing.failedToLeaveSeat"));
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
      setErr(e?.message || t("s2.landing.failedToMuteUser"));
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
      setErr(e?.message || t("s2.landing.failedToUnmuteUser"));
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
      toast(t("s2.landing.moderatorAssigned"), 1200);
    } catch (e) {
      setErr(e?.message || t("s2.landing.failedToAssignModerator"));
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
      toast(t("s2.landing.moderatorRemoved"), 1200);
    } catch (e) {
      setErr(e?.message || t("s2.landing.failedToRemoveModerator"));
    }
  };

  const inviteUserToMic = async (selectedInviteUserId) => {
    if (!user?.id || !roomId) return;

    const initialTargetUserId = inviteTargetUserId || selectedInviteUserId;

    if (!initialTargetUserId) { toast(t("s2.landing.selectUserFirst"), 1200); return; }
    if (!seatMenuSeatNo) { toast(t("s2.landing.selectSeatFirst"), 1200); return; }

    const targetUser = participantsMap[initialTargetUserId] || activeParticipants.find(p => String(p.user_id) === String(initialTargetUserId));
    if (!targetUser) {
      toast(t("s2.landing.userNoLongerActive"), 1200);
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
      toast(t("s2.landing.userAlreadyOnMic"), 1200);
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

        toast(t("s2.landing.invitedUserToMic"), 1200);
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

    if (existing) { toast(t("s2.landing.inviteAlreadySent"), 1200); return; }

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
      if (mountedRef.current) setMicRequests(req);

      toast(t("s2.landing.micInviteSent"), 1200);
      setInviteOpen(false);
      setInviteTargetUserId(null);
      closeSeatMenu();
    } catch (err) {
      toast(err?.message || t("s2.landing.failedToSendInvite"), 1400);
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
        toast(t("s2.landing.alreadyOnMic"), 1400);
        await supabase.rpc("frontend_reject_mic_invite", { p_room_id: roomId, p_request_id: inviteReq.id });
        return;
      }

      const { data, error } = await supabase.rpc("frontend_accept_mic_invite", {
        p_room_id: roomId,
        p_request_id: inviteReq.id,
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t("s2.landing.failedToAcceptInvite"));

      toast(t("s2.landing.inviteAccepted"), 1200);
      await loadMyMicInvites();
      await loadMicSeats();
    } catch (e) {
      toast(e?.message || t("s2.landing.failed"), 1400);
    }
  };

  const rejectInvite = async (inviteReq) => {
    if (!inviteReq || !user?.id || !roomId) return;
    if (String(inviteReq.user_id) !== String(user.id)) return;
    try {
      const { error } = await supabase.rpc("frontend_reject_mic_invite", { p_room_id: roomId, p_request_id: inviteReq.id });
      if (error) throw error;

      toast(t("s2.landing.inviteRejected"), 1200);
      await loadMyMicInvites();
    } catch (e) {
      toast(e?.message || t("s2.landing.failed"), 1400);
    }
  };

  const acceptRequest = async (requestId) => {
    const req = micRequests.find(r => r.id === requestId);
    if (req) {
      const targetParticipant = participantsMap[req.user_id] || activeParticipants.find(p => String(p.user_id) === String(req.user_id));
      if (!targetParticipant) {
        setErr(t("s2.landing.userNoLongerActive"));
        return;
      }
    }

    try {
      const { data, error } = await supabase.rpc("approve_mic_request", {
        p_room_id: roomId,
        p_request_id: requestId,
        p_seat_no: null,
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t("s2.landing.failedToApprove"));
    } catch (e) {
      setErr(e?.message || t("s2.landing.failedToApproveMicRequest"));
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

      const req = await loadMicRequests();
      if (mountedRef.current) setMicRequests(req);
      await loadMyMicInvites();
      await loadMicSeats();

      toast(t("s2.landing.micRequestRejected"), 1400);
    } catch (e) {
      setErr(e?.message || t("s2.landing.failedToRejectMicRequest"));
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
    navigate("/rooms");
  };

  const handleResetMicGiftCounters = async () => {
    if (!roomId || !canModerate) return;

    const confirmed = window.confirm(t("s2.landing.confirmResetCounters"));
    if (!confirmed) return;

    console.log('[ROOM_GIFT_RESET_CONFIRMED]', { roomId });

    try {
      const { data, error } = await supabase.rpc("reset_live_room_gift_counters", {
        p_room_id: roomId
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t("s2.landing.failedToResetCounters"));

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

      toast(t("s2.landing.countersReset"), 1400);

      console.log("[ROOM_GIFT_COUNTERS_RESET]", {
        roomId,
        resetAt
      });

      await fetchAll();
    } catch (err) {
      console.error("[RESET_GIFT_COUNTERS_ERROR]", err);
      toast(err?.message || t("s2.landing.failedToResetCounters"), 1400);
    }
  };

  const handleStartPkSession = async () => {
    if (!pkSession?.id || !canModerate) return;

    const input = window.prompt(t("s2.landing.promptPkDuration"), "5");
    const minutes = Number(input || 0);

    if (!minutes || minutes < 1) {
      toast(t("s2.landing.invalidPkDuration"), 1400);
      return;
    }

    setPkBusy(true);
    try {
      const { data, error } = await supabase.rpc("start_live_room_pk_session", {
        p_pk_session_id: pkSession.id,
        p_duration_seconds: minutes * 60,
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t("s2.landing.failedToStartPk"));

      toast(t("s2.landing.pkStarted"), 1400);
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
      toast(err?.message || t("s2.landing.failedToStartPk"), 1400);
    } finally {
      setPkBusy(false);
    }
  };

  const handleCancelPkSession = async () => {
    if (!pkSession?.id || !canModerate) return;

    const confirmed = window.confirm(t("s2.landing.confirmCancelPk"));
    if (!confirmed) return;

    setPkBusy(true);
    try {
      const { data, error } = await supabase.rpc("cancel_live_room_pk_session", {
        p_pk_session_id: pkSession.id,
        p_reason: "Cancelled from room UI"
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || t("s2.landing.failedToCancelPk"));

      toast(t("s2.landing.pkCancelled"), 1400);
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
      toast(err?.message || t("s2.landing.failedToCancelPk"), 1400);
    } finally {
      setPkBusy(false);
    }
  };

  const handleCreatePk = async () => {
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
      toast(t("s2.landing.selectExactSeatsEachSide", { count: requiredCount }), 1400);
      return;
    }

    const overlap = selectedSeatsA.some((seat) => selectedSeatsB.includes(seat));
    if (overlap) {
      toast(t("s2.landing.sameSeatBothSides"), 1400);
      return;
    }

    const selectedA = occupiedPkEligibleSeats.filter((s) =>
      selectedSeatsA.includes(String(s.seat_no))
    );
    const selectedB = occupiedPkEligibleSeats.filter((s) =>
      selectedSeatsB.includes(String(s.seat_no))
    );

    if (selectedA.length !== requiredCount || selectedB.length !== requiredCount) {
      toast(t("s2.landing.selectedSeatsMustHaveUsers"), 1400);
      return;
    }

    setPkBusy(true);

    try {
      const endsAt = new Date(Date.now() + pkDuration * 60000).toISOString();
      const dbMode = pkMode === "1v1" ? "1v1" : "team";

      const { data: session, error: sessionError } = await supabase
        .from("live_room_pk_sessions")
        .insert({
          room_id: roomId,
          mode: dbMode,
          status: "live",
          created_by: user.id,
          title: t("s2.landing.pkBattleTitle", { mode: pkMode }),
          started_at: new Date().toISOString(),
          ends_at: endsAt,

          seat_a: Number(selectedSeatsA?.[0] || pkSeatA || null),
          seat_b: Number(selectedSeatsB?.[0] || pkSeatB || null),
        })
        .select()
        .single();

      if (sessionError) throw sessionError;
      if (!session) throw new Error(t("s2.landing.failedToCreateSession"));
      const participantsToInsert = [
        ...selectedA.map((s) => ({
          pk_session_id: session.id,
          user_id: s.user_id,
          side: "A",
          seat_no: Number(s.seat_no),
        })),
        ...selectedB.map((s) => ({
          pk_session_id: session.id,
          user_id: s.user_id,
          side: "B",
          seat_no: Number(s.seat_no),
        })),
      ];

      const { error: participantsError } = await supabase
        .from("live_room_pk_participants")
        .insert(participantsToInsert);

      if (participantsError) throw participantsError;

      const nextDisplaySides = {
        A: selectedA.map((s) => ({
          user_id: s.occupant?.user_id || s.user_id,
          display_name: s.occupant?.display_name || s.occupant?.name || "User",
          avatar_url: s.occupant?.avatar_url || FALLBACK_AVATAR,
          seat_no: s.seat_no,
          side: "A",
        })),
        B: selectedB.map((s) => ({
          user_id: s.occupant?.user_id || s.user_id,
          display_name: s.occupant?.display_name || s.occupant?.name || "User",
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

      toast(t("s2.landing.pkStartedBang"), 1400);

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
      toast(err?.message || t("s2.landing.failedToStartPk"), 1400);
    } finally {
      setPkBusy(false);
    }
  };

  const renderRoleBadge = (uid) => {
    if (!uid) return null;
    if (String(uid) === String(room?.owner_user_id)) {
      return <span className="ml-1 text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">{t("s2.landing.roleHost")}</span>;
    }
    if (moderatorsMap.has(uid)) {
      return <span className="ml-1 text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">{t("s2.landing.roleMod")}</span>;
    }
    return null;
  };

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
    miniRoomActiveRef.current = !!miniRoomActive;
  }, [miniRoomActive]);

  useEffect(() => {
    activeParticipantsRef.current = activeParticipants || [];
  }, [activeParticipants]);

  useEffect(() => {
    participantsMapRef.current = participantsMap || {};
  }, [participantsMap]);

  useEffect(() => {
    pkSessionRef.current = pkSession;
  }, [pkSession]);

  useEffect(() => {
    pkParticipantsRef.current = pkParticipants;
  }, [pkParticipants]);

  useEffect(() => {
    const bottom = chatBottomRef.current;
    if (!bottom) return;

    requestAnimationFrame(() => {
      bottom.scrollIntoView({
        behavior: "auto",
        block: "end",
      });
    });
  }, [messages, roomGiftMessages, lastSentGift, joinTime]);

  useEffect(() => {
    if (!pkSession?.id) return;
    if (!(pkParticipants || []).length) return;
    if (!(effectiveSeats || []).length) return;

    const rebuiltParticipants = (pkParticipants || []).map((p) => {
      const matchingSeat = (effectiveSeats || []).find(
        (s) =>
          String(s.user_id) === String(p.user_id) ||
          String(s.occupant?.user_id) === String(p.user_id) ||
          String(s.seat_no) === String(p.seat_no)
      );

      const occ = matchingSeat?.occupant || null;

      return {
        ...p,
        display_name:
          p?.display_name && p.display_name !== "User"
            ? p.display_name
            : occ?.display_name || occ?.name || matchingSeat?.display_name || matchingSeat?.name || "User",
        avatar_url:
          p?.avatar_url && p.avatar_url !== FALLBACK_AVATAR
            ? p.avatar_url
            : occ?.avatar_url || matchingSeat?.avatar_url || FALLBACK_AVATAR,
      };
    });

    const hasBetterData = rebuiltParticipants.some(
      (p) =>
        (p?.display_name && p.display_name !== "User") ||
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
    if (!pkSession?.seat_a && !pkSession?.seat_b) return;
    if (!effectiveSeats.length) return;

    const sides = buildPkDisplaySidesFromSeats(
      pkSession.seat_a,
      pkSession.seat_b,
      effectiveSeats
    );

    const hasAnySide =
      (sides?.A?.length || 0) > 0 ||
      (sides?.B?.length || 0) > 0;

    if (!hasAnySide) return;

    setPkDisplaySides(sides);
    pkDisplaySidesRef.current = sides;

    console.log("[PK_REBUILT_FROM_EFFECTIVE_SEATS]", sides);
  }, [effectiveSeats, pkSession?.id, pkSession?.seat_a, pkSession?.seat_b]);

  useEffect(() => {
    roomGiftMessagesRef.current = roomGiftMessages || [];
  }, [roomGiftMessages]);

  useEffect(() => {
    micGiftTotalsHydratedRef.current = false;
    setMicGiftTotalsReady(false);
  }, [roomId]);

  useEffect(() => {
    if (!roomId || !user?.id || admittedContext !== `${roomId}:${user.id}`) return;

    startVoice();

    return () => {
      if (miniRoomActiveRef.current) return;
      stopVoice();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, user?.id, admittedContext]);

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
          levels[String(lp.identity)] = speakingBoost;
        }

        lkRoom.remoteParticipants.forEach((p) => {
          const level = Number(p?.audioLevel || 0);
          const speakingBoost = p?.isSpeaking ? Math.max(level, 0.18) : level;
          levels[String(p.identity)] = speakingBoost;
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
      lkRoom.localParticipant.setMicrophoneEnabled(shouldEnableMic).catch((e) => {
        console.error("[VOICE] sync mic state failed", e);
      });
    }
  }, [user?.id, isMicMuted, (micSeats || []).map((s) => `${s.seat_no}:${s.user_id || ""}`).join("|")]);

  useEffect(() => {
    const lkRoom = livekitRoomRef.current;
    if (!lkRoom || voiceStatus !== "connected") return;

    const syncMutedState = () => {
      const next = {};

      try {
        const localMicPub = lkRoom.localParticipant?.getTrackPublication?.("microphone");
        if (lkRoom.localParticipant?.identity) {
          next[String(lkRoom.localParticipant.identity)] = !!localMicPub?.isMuted;
        }

        lkRoom.remoteParticipants.forEach((p) => {
          const micPub = p?.getTrackPublication?.("microphone");
          if (p?.identity) {
            next[String(p.identity)] = !!micPub?.isMuted;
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
      };
    }

    mountedRef.current = true;

    const init = async () => {
      fetchAll();
    };

    init();

    const heartbeat = setInterval(async () => {
      await touchPresence();
    }, 20000);

    const onBeforeUnload = () => {
      if (miniRoomActiveRef.current) return;
      leaveRoomPresence();
    };
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      mountedRef.current = false;
      if (repeatHideTimerRef.current) clearTimeout(repeatHideTimerRef.current);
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
    const t = setInterval(() => {
      if (mountedRef.current) setPkNow(Date.now());
    }, 1000);

    return () => clearInterval(t);
  }, []);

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
    pkFinishTriggeredRef.current = false;
  }, [pkSession?.id]);

  useEffect(() => {
    if (!pkSession?.id) return;
    if (pkSession?.status === "pending" || pkSession?.status === "live") {
      setPkResultOpen(false);
      setPkResultData(null);
    }
  }, [pkSession?.id, pkSession?.status]);

  useEffect(() => {
    if (!pkSession?.id) return;
    if (pkSession.status !== "live") return;
    if (pkRemainingMs > 0) return;
    if (pkFinishTriggeredRef.current) return;

    pkFinishTriggeredRef.current = true;

    const finishPk = async () => {
      let winnerSide = "draw";
      if (pkScores.A > pkScores.B) winnerSide = "A";
      else if (pkScores.B > pkScores.A) winnerSide = "B";

      let winnerUserId = null;
      if (winnerSide !== "draw") {
        const participants = (pkParticipants || []).length > 0 ? pkParticipants : (pkDisplaySides?.[winnerSide] || []);
        const winner = participants.find(p => p.side === winnerSide);
        if (winner) {
          winnerUserId = winner.user_id || winner.id;
        }
      }

      console.log("[PK_FINISH_RESULT]", {
        pkSessionId: pkSession.id,
        winnerSide,
        scoreA: Number(pkScores?.A || 0),
        scoreB: Number(pkScores?.B || 0),
        winnerUserId: winnerUserId || null,
      });

      try {
        const { data, error } = await supabase.rpc("finish_live_room_pk_session", {
          p_pk_session_id: pkSession.id,
          p_winner_side: winnerSide,
          p_winner_user_id: winnerUserId
        });

        if (error) throw error;

        setPkResultData({
          winnerSide,
          scoreA: Number(pkScores?.A || 0),
          scoreB: Number(pkScores?.B || 0),
          session: pkSession,
          sideAPlayers: (pkSideA || []).map((p) => ({
            user_id: p.user_id || p.id,
            display_name: p.display_name || p.name || "User",
            avatar_url: p.avatar_url || FALLBACK_AVATAR,
            seat_no: p.seat_no,
            side: "A",
          })),
          sideBPlayers: (pkSideB || []).map((p) => ({
            user_id: p.user_id || p.id,
            display_name: p.display_name || p.name || "User",
            avatar_url: p.avatar_url || FALLBACK_AVATAR,
            seat_no: p.seat_no,
            side: "B",
          })),
        });
        setPkResultOpen(true);
        await loadPkState();

        if (channelRef.current) {
          await channelRef.current.send({
            type: "broadcast",
            event: "pk_updated",
            payload: {
              room_id: roomId,
              pk_session_id: pkSession.id,
              ts: Date.now()
            }
          });

          await channelRef.current.send({
            type: "broadcast",
            event: "pk_result",
            payload: {
              room_id: roomId,
              pk_session_id: pkSession.id,
              result: {
                winnerSide,
                scoreA: Number(pkScores?.A || 0),
                scoreB: Number(pkScores?.B || 0),
                sideAPlayers: (pkSideA || []).map((p) => ({
                  user_id: p.user_id || p.id,
                  display_name: p.display_name || p.name || "User",
                  avatar_url: p.avatar_url || FALLBACK_AVATAR,
                  seat_no: p.seat_no,
                  side: "A",
                })),
                sideBPlayers: (pkSideB || []).map((p) => ({
                  user_id: p.user_id || p.id,
                  display_name: p.display_name || p.name || "User",
                  avatar_url: p.avatar_url || FALLBACK_AVATAR,
                  seat_no: p.seat_no,
                  side: "B",
                })),
              },
              ts: Date.now(),
            },
          });
        }
      } catch (err) {
        console.error("[PK_FINISH_ERROR]", err);
      }
    };

    finishPk();
  }, [pkSession?.id, pkSession?.status, pkRemainingMs, pkScores, pkParticipants, pkDisplaySides, roomId]);

  useEffect(() => {
    if (!roomId) return;

    mountedRef.current = true;

    const stopPolling = () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };

    const startPolling = () => {
      if (pollRef.current) return;
      pollRef.current = setInterval(async () => {
        try {
          const ppl = await loadActiveParticipants();
          const [, req, msgs, mutes] = await Promise.all([
            loadMicSeats(),
            loadMicRequests(),
            fetchMessages(),
            fetchMutes(),
          ]);
          if (!mountedRef.current) return;
          setMicRequests(req);
          setMessages(msgs);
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
    };

    const cleanupChannel = async () => {
      try {
        if (channelRef.current) {
          try { await channelRef.current.unsubscribe(); } catch { }
          try { await supabase.removeChannel(channelRef.current); } catch { }
          channelRef.current = null;
        }
        if (messagesChannelRef.current) {
          try { await messagesChannelRef.current.unsubscribe(); } catch { }
          try { await supabase.removeChannel(messagesChannelRef.current); } catch { }
          messagesChannelRef.current = null;
        }
        if (participantsChannelRef.current) {
          try { await participantsChannelRef.current.unsubscribe(); } catch { }
          try { await supabase.removeChannel(participantsChannelRef.current); } catch { }
          participantsChannelRef.current = null;
        }
        if (micSeatsChannelRef.current) {
          try { await micSeatsChannelRef.current.unsubscribe(); } catch { }
          try { await supabase.removeChannel(micSeatsChannelRef.current); } catch { }
          micSeatsChannelRef.current = null;
        }
        if (micRequestsChannelRef.current) {
          try { await micRequestsChannelRef.current.unsubscribe(); } catch { }
          try { await supabase.removeChannel(micRequestsChannelRef.current); } catch { }
          micRequestsChannelRef.current = null;
        }
      } catch { }
    };

    const run = async () => {
      if (rtRoomIdRef.current !== roomId) {
        rtRoomIdRef.current = roomId;
        rtStartedRef.current = false;
        lastJoinIdsRef.current = new Set();
      }

      startPolling();

      if (rtStartedRef.current) return;
      rtStartedRef.current = true;

      await cleanupChannel();

      const ch = supabase.channel(`lr_${roomId}`, {
        config: {
          broadcast: { self: true },
        },
      });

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

          if (payload?.isBan) setErr(i18n.t("s2.landing.bannedFromRoom"));
          else if (payload?.until) setErr(i18n.t("s2.landing.kickedUntil", { time: new Date(payload.until).toLocaleString(i18n.resolvedLanguage || i18n.language || "en") }));
          else setErr(i18n.t("s2.landing.youWereKicked"));

          setTimeout(() => navigate("/rooms"), 600);
        } catch { }
      });

      ch.on("broadcast", { event: "gift" }, async ({ payload }) => {
        try {
          console.log("[ROOM_GIFT_BROADCAST_RECEIVED]", payload);

          const eventId = payload?.event_id;
          const payloadRoomId = payload?.room_id;
          const qty = payload?.quantity || 1;

          if (!eventId) return;
          if (payloadRoomId && String(payloadRoomId) !== String(roomId)) return;

          await handleIncomingRoomGiftEvent(eventId, 0, qty, false);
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

      ch.on("broadcast", { event: "pk_score_updated" }, async ({ payload }) => {
        try {
          if (payload?.room_id && String(payload.room_id) === String(roomId)) {
            setPkScores({
              A: Number(payload?.score_a || 0),
              B: Number(payload?.score_b || 0),
            });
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
        try {
          console.log("[PK_RESULT_BROADCAST_RECEIVED]", {
            roomId,
            payloadRoomId: payload?.room_id || null,
            winnerSide: payload?.result?.winnerSide || null,
            scoreA: payload?.result?.scoreA || 0,
            scoreB: payload?.result?.scoreB || 0,
            sideACount: (payload?.result?.sideAPlayers || []).length,
            sideBCount: (payload?.result?.sideBPlayers || []).length,
          });

          if (payload?.room_id && String(payload.room_id) === String(roomId)) {
            if (payload?.result) {
              setPkResultData(payload.result);
              setPkResultOpen(true);
            }
          }
        } catch (err) {
          console.error("[PK_RESULT_BROADCAST_ERROR]", err);
        }
      });

      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "live_room_mic_seats", filter: `room_id=eq.${roomId}` },
        async () => {
          try {
            await loadMicSeats();
          } catch { }
        }
      );

      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "live_room_presence", filter: `room_id=eq.${roomId}` },
        async (payload) => {
          try {
            const ppl = await loadActiveParticipants();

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
          try {
            const m = await fetchMutes();
            if (mountedRef.current) setMutesMap(m);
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

      channelRef.current = ch;

      ch.subscribe((status) => {
        if (!mountedRef.current) return;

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

      const messagesChannel = supabase
        .channel(`live-room-messages-${roomId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'live_room_messages',
            filter: `room_id=eq.${roomId}`
          },
          async (payload) => {
            try {
              if (payload.new) {
                const senderUserId = payload.new.sender_user_id;
                let senderProfile = null;

                if (senderUserId) {
                  const { data: profileData, error: profileError } = await supabase
                    .from('v_user_profile_public')
                    .select('id, name, avatar_url')
                    .eq('id', senderUserId)
                    .maybeSingle();

                  if (!profileError) {
                    senderProfile = profileData;
                  }
                }

                const newMsg = {
                  id: payload.new.id,
                  room_id: payload.new.room_id,
                  sender_user_id: payload.new.sender_user_id,
                  content_type: payload.new.content_type,
                  content: payload.new.content,
                  attachment_url: payload.new.attachment_url || null,
                  created_at: payload.new.created_at,
                  sender_name:
                    senderProfile?.name ||
                    senderProfile?.full_name ||
                    senderProfile?.username ||
                    senderProfile?.display_name ||
                    'User',
                  sender_avatar:
                    senderProfile?.avatar_url ||
                    senderProfile?.photo_url ||
                    senderProfile?.profile_image ||
                    null
                };

                if (mountedRef.current) {
                  setMessages((prev) => {
                    const exists = prev.some((m) => String(m.id) === String(newMsg.id));
                    if (exists) return prev;
                    return [...prev, newMsg];
                  });
                }
              }

              const msgs = await fetchMessages();
              if (mountedRef.current) setMessages(msgs);

            } catch { }
          }
        )
        .subscribe();

      messagesChannelRef.current = messagesChannel;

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
            const userId = payload.new?.user_id;
            await loadActiveParticipants();

            let displayName = "User";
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
                'User';

              avatarUrl =
                joinedUser?.avatar_url ||
                joinedUser?.raw_profile?.avatar_url ||
                profileRow?.avatar_url ||
                null;
            }

            if (userId && (!user?.id || String(userId) !== String(user.id))) {
              toast(i18n.t("s2.landing.userJoinedRoom", { name: displayName }), 1400);
              pushJoinNotif({ user_id: userId, display_name: displayName, avatar_url: avatarUrl });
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
            if (payload.new?.left_at === null && payload.old?.left_at !== null) {
              const userId = payload.new?.user_id;
              await loadActiveParticipants();

              let displayName = "User";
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
                  'User';

                avatarUrl =
                  joinedUser?.avatar_url ||
                  joinedUser?.raw_profile?.avatar_url ||
                  profileRow?.avatar_url ||
                  null;
              }

              if (userId && (!user?.id || String(userId) !== String(user.id))) {
                toast(i18n.t("s2.landing.userJoinedRoom", { name: displayName }), 1400);
                pushJoinNotif({ user_id: userId, display_name: displayName, avatar_url: avatarUrl });
              }
            } else if (payload.new?.left_at && !payload.old?.left_at) {
              await loadActiveParticipants();
            }
          }
        )
        .subscribe();

      participantsChannelRef.current = participantsChannel;

      const micSeatsChannel = supabase
        .channel(`live-room-mic-seats-${roomId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'live_room_mic_seats',
            filter: `room_id=eq.${roomId}`
          },
          async () => {
            try {
              await loadMicSeats();
            } catch { }
          }
        )
        .subscribe();

      micSeatsChannelRef.current = micSeatsChannel;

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
            await refreshMicRequestsState();
          }
        )
        .subscribe();

      micRequestsChannelRef.current = micRequestsChannel;
    };

    run();

    return () => {
      mountedRef.current = false;
      stopPolling();
      if (miniRoomActiveRef.current) return;
      cleanupChannel();
    };
  }, [roomId, user?.id]);

  useEffect(() => {
    if (!roomId || !user?.id) return;
    if (!canModerate) return;

    let stopped = false;

    const tick = async () => {
      if (stopped) return;
      await refreshMicRequestsState();
    };

    tick();
    const id = setInterval(tick, 3000);

    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [roomId, user?.id, canModerate]);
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

  // ==========================================
  // 8. Early Returns
  // ==========================================
  if (loading) {
    return (
      <div className="h-[100svh] max-h-[100svh] overflow-hidden overscroll-none bg-gray-50 flex flex-col items-center justify-center p-6">
        <div className="bg-white border rounded-xl p-10 flex items-center justify-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-slate-600">{t("s2.landing.loadingRoom")}</span>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="h-[100svh] max-h-[100svh] overflow-hidden overscroll-none bg-gray-50 flex flex-col p-6 max-w-5xl mx-auto w-full">
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4 shrink-0">{t("s2.landing.roomNotFound")}</div>
      </div>
    );
  }

  // ==========================================
  // 9. Render Variables
  // ==========================================
  const isSelfCard = !!(user?.id && selectedUserId && String(user.id) === String(selectedUserId));
  const isTargetOwner = !!(selectedUserId && room?.owner_user_id && String(selectedUserId) === String(room.owner_user_id));
  const canShowOwnerTools = canModerate && !isSelfCard && (isOwner || !isTargetOwner);

  const cardName = selectedUserProfile?.name || selectedUserProfile?.display_name || selectedUserProfile?.full_name || t("s2.landing.user");
  const cardAvatar = selectedUserProfile?.avatar_url || FALLBACK_AVATAR;
  const cardVip = isVipActive(selectedUserProfile);
  const cardVerified = !!selectedUserProfile?.verified;
  const cardPlan = selectedUserProfile?.plan || t("s2.landing.freePlan");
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

  const combinedMessages = [...messages, ...roomGiftMessages]
    .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));

  const visibleMessages = combinedMessages.filter(m => new Date(m.created_at).getTime() >= joinTime);

  const myIncomingInvites = (myMicInvites || []).filter(invite =>
    String(invite.user_id) === String(user?.id) &&
    String(invite.status || '').toLowerCase() === 'pending' &&
    String(invite.note || '').startsWith('invite|')
  );

  console.log('[MY_MIC_INVITES_CURRENT_USER_ID]', user?.id);
  console.log('[MY_MIC_INVITES_FILTERED_FOR_CURRENT_USER]', myIncomingInvites);

  if (miniRoomMode) {
    return (
      <div className="h-[100svh] max-h-[100svh] overflow-hidden overscroll-none bg-gray-50 flex flex-col w-full max-w-6xl mx-auto p-4">
        <div className="bg-white border rounded-xl p-4 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
              <Mic className="w-5 h-5 animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-slate-900">{t("s2.landing.leaveRoomTitle")}</div>

                <button
                  onClick={() => setLeaveRoomOpen(false)}
                  className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="text-xs text-slate-500 truncate">{t("s2.landing.liveRoomRunning")}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={() => setMiniRoomMode(false)}>
              {t("s2.landing.returnToRoom")}
            </Button>
            <Button className="bg-rose-600 hover:bg-rose-700 text-white" size="sm" onClick={handleExitRoom}>
              {t("s2.landing.exit")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // 10. Return JSX
  // ==========================================
  if (pkSession) {
    console.log("[PK_PANEL_RENDER]", {
      sideA: pkSideA?.map(p => ({ name: p.display_name, seat: p.seat_no })),
      sideB: pkSideB?.map(p => ({ name: p.display_name, seat: p.seat_no }))
    });
  }

  console.log("[PK_RESULT_MODAL_STATE]", {
    pkSessionId: pkSession?.id || null,
    pkSessionStatus: pkSession?.status || null,
    pkResultOpen,
    hasResultData: !!pkResultData,
  });

  return (
    <div className="h-[100svh] max-h-[100svh] overflow-hidden overscroll-none bg-gray-50 flex flex-col w-full max-w-6xl mx-auto">
      <style>{SPARKLE_CSS}</style>
      {roomGiftEffects.length > 0 ? (
        <div className="fixed inset-0 z-[65] pointer-events-none flex flex-col items-center justify-start pt-24 gap-4">
          {roomGiftEffects.map((effect) => {
            const isSmall = isSmallRoomGift(effect);
            console.log('[ROOM_GIFT_EFFECT_RENDER_MODE]', {
              giftName: effect?.gift_name,
              price: effect?.price || effect?.coins_spent || effect?.gift_cost || effect?.cost || 0,
              small: isSmall,
            });

            const assetUrl = effect?.animation_asset_url?.toString().trim() || effect?.overlay_image_url?.toString().trim() || effect?.icon_url?.toString().trim() || '';
            const animationType = effect?.animation_type?.toString().trim().toLowerCase() || 'floating';
            const hasAsset = !!assetUrl;

            const levelClass = effect.effect_level === "global" ? "scale-125" : effect.effect_level === "medium" ? "scale-110" : "scale-90";

            if (isSmall) {
              if (effect.targetPosition) {
                const isMoving = effect.startMotion;
                return (
                  <div
                    key={effect.id}
                    style={{
                      position: 'fixed',
                      left: isMoving ? effect.targetPosition.x : '50%',
                      top: isMoving ? effect.targetPosition.y : 'calc(100vh - 140px)',
                      transform: isMoving ? 'translate(-50%, -50%) scale(1)' : 'translate(-50%, -50%) scale(0.5)',
                      opacity: isMoving ? 1 : 0,
                      transition: 'all 900ms cubic-bezier(0.22, 1, 0.36, 1)',
                      zIndex: 9999,
                      pointerEvents: 'none'
                    }}
                  >
                    <div className="animate-[bounce_1s_ease-in-out_infinite]">
                      {hasAsset ? (
                        <img
                          src={assetUrl}
                          alt={effect?.gift_name || t("s2.landing.giftAnimationAlt")}
                          className="w-16 h-16 object-contain cursor-pointer pointer-events-auto drop-shadow-lg"
                          onClick={() => openUserCard(effect.sender_id)}
                        />
                      ) : (
                        <span
                          className="text-4xl cursor-pointer pointer-events-auto drop-shadow-lg"
                          onClick={() => openUserCard(effect.sender_id)}
                        >🌹</span>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div key={effect.id} className={`animate-in slide-in-from-bottom-12 fade-in duration-1000 shrink-0 pointer-events-none ${levelClass}`}>
                  <div className="animate-[bounce_2s_ease-in-out_infinite]">
                    {hasAsset ? (
                      <img
                        src={assetUrl}
                        alt={effect?.gift_name || t("s2.landing.giftAnimationAlt")}
                        className="w-20 h-20 object-contain cursor-pointer pointer-events-auto drop-shadow-lg"
                        onClick={() => openUserCard(effect.sender_id)}
                      />
                    ) : (
                      <span
                        className="text-5xl cursor-pointer pointer-events-auto drop-shadow-lg"
                        onClick={() => openUserCard(effect.sender_id)}
                      >🌹</span>
                    )}
                  </div>
                </div>
              );
            }

            if (animationType === 'fullscreen' && hasAsset) {
              return (
                <div
                  key={effect.id}
                  className="fixed inset-0 z-[9999] pointer-events-none flex items-center justify-center"
                >
                  <div className="absolute inset-0 bg-black/20" />
                  <img
                    src={assetUrl}
                    alt={effect?.gift_name || t("s2.landing.giftAnimationAlt")}
                    className="relative max-w-[90vw] max-h-[90vh] object-contain"
                  />
                </div>
              );
            }

            if (animationType === "burst") {
              return (
                <div key={effect.id} className={`animate-in zoom-in-50 fade-in duration-500 shrink-0 pointer-events-none mt-8 ${levelClass}`}>
                  <div className="bg-gradient-to-r from-rose-500 via-pink-500 to-rose-500 p-[3px] rounded-full shadow-[0_0_40px_rgba(244,63,94,0.5)]">
                    <div className="bg-white/95 backdrop-blur-md rounded-full px-8 py-4 flex items-center gap-4">
                      <div className="animate-[ping_1.5s_ease-in-out_infinite]">
                        {hasAsset ? (
                          <img
                            src={assetUrl}
                            alt={effect?.gift_name || t("s2.landing.giftAnimationAlt")}
                            className="w-24 h-24 object-contain drop-shadow-md cursor-pointer pointer-events-auto"
                            onClick={() => openUserCard(effect.sender_id)}
                          />
                        ) : (
                          <span
                            className="text-5xl cursor-pointer pointer-events-auto"
                            onClick={() => openUserCard(effect.sender_id)}
                          >💖</span>
                        )}
                      </div>
                      <div className="flex flex-col justify-center">
                        <div
                          className="text-xl font-black text-transparent bg-clip-text bg-gradient-to-r from-rose-600 to-pink-600 cursor-pointer pointer-events-auto"
                          onClick={() => openUserCard(effect.sender_id)}
                        >
                          {effect.sender_name} sent {effect.gift_name} ×{effect.quantity || 1}
                        </div>
                        {effect.recipient_name && (
                          <div
                            className="text-sm font-bold text-slate-500 uppercase tracking-wider cursor-pointer pointer-events-auto"
                            onClick={() => openUserCard(effect.receiver_id)}
                          >
                            to {effect.recipient_name}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            if (animationType === "sparkle") {
              console.log('[MEDIUM_GIFT_SPARKLE_RENDER]', {
                sender: effect.sender_name,
                receiver: effect.recipient_name,
                gift: effect.gift_name,
                quantity: effect.quantity
              });

              return (
                <div key={effect.id} className={`animate-in slide-in-from-bottom-8 fade-in duration-700 shrink-0 pointer-events-none ${levelClass}`}>
                  <div className="relative bg-gradient-to-br from-amber-100 to-orange-50 shadow-[0_10px_30px_rgba(245,158,11,0.3)] border-2 border-amber-300 rounded-3xl px-5 py-4 flex items-center justify-between gap-4 min-w-[320px] max-w-[90vw]">
                    <div className="absolute -top-3 -left-3 text-amber-500 animate-[spin_3s_linear_infinite] text-2xl drop-shadow-md">✨</div>
                    <div className="absolute -bottom-3 -right-3 text-amber-500 animate-[spin_2s_linear_infinite_reverse] text-2xl drop-shadow-md">✨</div>
                    <div className="absolute top-1/2 -right-5 text-amber-400 animate-pulse text-xl delay-150">✨</div>
                    <div className="absolute -top-5 left-1/2 text-amber-400 animate-bounce text-3xl delay-300">✨</div>

                    <div className="relative z-10 flex items-center justify-between gap-4 w-full">
                      <button
                        onClick={() => openUserCard(effect.sender_id)}
                        className="pointer-events-auto flex flex-col items-center gap-1 min-w-[72px]"
                      >
                        <img
                          src={effect.sender_avatar_url || effect.sender_avatar || FALLBACK_AVATAR}
                          alt={effect.sender_name || t("s2.landing.sender")}
                          onError={(e) => (e.currentTarget.src = FALLBACK_AVATAR)}
                          className="w-14 h-14 rounded-full object-cover border-2 border-white shadow-md ring-2 ring-amber-300"
                        />
                        <span className="text-xs font-bold text-amber-800 text-center leading-tight max-w-[72px] truncate">
                          {effect.sender_name || t("s2.landing.sender")}
                        </span>
                      </button>

                      <div className="flex-1 flex items-center justify-center gap-3 min-w-0">
                        <div className="text-amber-500 text-xl font-bold arrow-anim">→</div>

                        <div className="relative flex flex-col items-center justify-center min-w-[90px]">
                          {hasAsset ? (
                            <img
                              src={assetUrl}
                              alt={effect?.gift_name || t("s2.landing.giftAnimationAlt")}
                              className="w-20 h-20 object-contain drop-shadow-lg pointer-events-auto gift-bounce"
                              onClick={() => openUserCard(effect.sender_id)}
                            />
                          ) : (
                            <span className="text-4xl gift-bounce">✨</span>
                          )}

                          <div className="text-sm font-extrabold text-amber-700 text-center leading-tight mt-1">
                            {effect.gift_name || t("s2.landing.gift")}
                          </div>

                          <div className="mt-1 px-2 py-0.5 rounded-full bg-amber-500 text-white text-xs font-black shadow">
                            ×{effect.quantity || 1}
                          </div>
                        </div>

                        <div className="text-amber-500 text-xl font-bold arrow-anim">→</div>
                      </div>

                      <button
                        onClick={() => openUserCard(effect.receiver_id)}
                        className="pointer-events-auto flex flex-col items-center gap-1 min-w-[72px]"
                      >
                        <img
                          src={effect.receiver_avatar_url || effect.receiver_avatar || FALLBACK_AVATAR}
                          alt={effect.recipient_name || t("s2.landing.receiver")}
                          onError={(e) => (e.currentTarget.src = FALLBACK_AVATAR)}
                          className="w-14 h-14 rounded-full object-cover border-2 border-white shadow-md ring-2 ring-pink-300"
                        />
                        <span className="text-xs font-bold text-amber-800 text-center leading-tight max-w-[72px] truncate">
                          {effect.receiver_name || effect.recipient_name || t("s2.landing.user")}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            if (effect.targetPosition) {
              const isMoving = effect.startMotion;
              return (
                <div
                  key={effect.id}
                  style={{
                    position: 'fixed',
                    left: isMoving ? effect.targetPosition.x : '50%',
                    top: isMoving ? effect.targetPosition.y : 'calc(100vh - 140px)',
                    transform: isMoving ? 'translate(-50%, -50%) scale(1)' : 'translate(-50%, -50%) scale(0.5)',
                    opacity: isMoving ? 1 : 0,
                    transition: 'all 900ms cubic-bezier(0.22, 1, 0.36, 1)',
                    zIndex: 9999,
                    pointerEvents: 'none'
                  }}
                >
                  <div className="bg-white/95 backdrop-blur-sm shadow-xl border border-rose-200 rounded-full px-4 py-2 flex items-center gap-3">
                    <div className="animate-[bounce_1s_ease-in-out_infinite]">
                      {hasAsset ? (
                        <img
                          src={assetUrl}
                          alt={effect?.gift_name || t("s2.landing.giftAnimationAlt")}
                          className="w-16 h-16 object-contain cursor-pointer pointer-events-auto"
                          onClick={() => openUserCard(effect.sender_id)}
                        />
                      ) : (
                        <span
                          className="text-2xl cursor-pointer pointer-events-auto"
                          onClick={() => openUserCard(effect.sender_id)}
                        >🌹</span>
                      )}
                    </div>
                    <div className="flex flex-col pr-2 whitespace-nowrap">
                      <div
                        className="text-sm font-bold text-slate-700 cursor-pointer pointer-events-auto"
                        onClick={() => openUserCard(effect.sender_id)}
                      >
                        <span className="text-rose-500">{effect.sender_name}</span> {t("s2.landing.sentVerb")} {effect.gift_name} <span className="text-rose-500 font-black">×{effect.quantity || 1}</span>
                      </div>
                      {effect.recipient_name && (
                        <div
                          className="text-[10px] text-slate-500 font-medium cursor-pointer pointer-events-auto"
                          onClick={() => openUserCard(effect.receiver_id)}
                        >
                          {t("s2.landing.toRecipient", { name: effect.recipient_name })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div key={effect.id} className={`animate-in slide-in-from-bottom-12 fade-in duration-1000 shrink-0 pointer-events-none ${levelClass}`}>
                <div className="bg-white/80 backdrop-blur-md shadow-lg border border-white/60 rounded-2xl px-4 py-2 flex items-center gap-3 opacity-95 hover:scale-[1.02] transition">
                  <div className="animate-[bounce_2s_ease-in-out_infinite]">
                    {hasAsset ? (
                      <img
                        src={assetUrl}
                        alt={effect?.gift_name || t("s2.landing.giftAnimationAlt")}
                        className="w-20 h-20 object-contain cursor-pointer pointer-events-auto"
                        onClick={() => openUserCard(effect.sender_id)}
                      />
                    ) : (
                      <span
                        className="text-2xl cursor-pointer pointer-events-auto"
                        onClick={() => openUserCard(effect.sender_id)}
                      >🌹</span>
                    )}
                  </div>
                  <div className="flex flex-col">
                    <div
                      className="text-sm font-bold text-slate-700 cursor-pointer pointer-events-auto"
                      onClick={() => openUserCard(effect.sender_id)}
                    >
                      <span className="text-rose-500">{effect.sender_name}</span> {t("s2.landing.sentVerb")} {effect.gift_name} <span className="text-rose-500 font-black">×{effect.quantity || 1}</span>
                    </div>
                    {effect.recipient_name && (
                      <div
                        className="text-[10px] text-slate-500 font-medium cursor-pointer pointer-events-auto"
                        onClick={() => openUserCard(effect.receiver_id)}
                      >
                        to {effect.recipient_name}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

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
                  <div className="text-xs text-slate-500">{t("s2.landing.joinedTheRoom")}</div>
                </div>
                <button
                  onClick={() => setJoinNotifs((prev) => prev.filter((x) => x.id !== n.id))}
                  className="p-1 rounded-lg hover:bg-slate-100"
                  aria-label={t("s2.landing.close")}
                >
                  <X className="w-4 h-4 text-slate-500" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="shrink-0 sticky top-0 z-20 bg-white/95 backdrop-blur border-b p-2 sm:p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {room?.is_locked ? (
            <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
              <Lock className="w-3 h-3" /> {t("s2.landing.locked")}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              <Unlock className="w-3 h-3" /> {t("s2.landing.open")}
            </span>
          )}

          <button
            onClick={() => setLeaveRoomOpen(true)}
            className="p-2 rounded-full border bg-white hover:bg-gray-50"
            title={t("s2.landing.leaveRoom")}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white sm:border sm:rounded-xl sm:mx-4 sm:mb-4">
        <div className="shrink-0 p-2 sm:p-2.5 border-b flex items-center gap-1 overflow-x-auto whitespace-nowrap hide-scrollbar">
          <button
            onClick={() => openUserCard(room.owner_user_id)}
            className="shrink-0 w-8 h-8 rounded-full overflow-hidden bg-slate-100 flex items-center justify-center cursor-pointer border"
            title={t("s2.landing.openOwnerCard")}
          >
            {room?.avatar_url ? (
              <img src={room.avatar_url} alt={room.title} className="w-full h-full object-cover" />
            ) : (
              <Mic className="w-4 h-4 text-slate-700" />
            )}
          </button>

          <div className="min-w-0 flex-1 max-w-[96px]">
            <div className="font-semibold text-slate-900 truncate text-[13px]">{room?.title}</div>

            <div className="text-[10px] text-slate-500 flex items-center gap-1">
              <span className="font-mono truncate">{shortId(roomId)}</span>
              <button
                onClick={copyRoomId}
                className="inline-flex items-center justify-center w-4 h-4 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-100 shrink-0"
                title={t("s2.landing.copyRoomId")}
              >
                <Copy className="w-3 h-3" />
              </button>
            </div>
          </div>

          <Button
            variant="outline"
            className="gap-1 shrink-0 h-8 px-2 rounded-lg text-xs"
            onClick={() => setShowPeople(true)}
          >
            <Users className="w-3.5 h-3.5" />
            {activeParticipants.length}
          </Button>

          {canModerate ? (
            <button
              onClick={() => setRequestsOpen(true)}
              className="relative shrink-0 w-8 h-8 rounded-lg border bg-white hover:bg-slate-50 flex items-center justify-center transition-colors"
              title={t("s2.landing.micRequests")}
            >
              <Bell className="w-4 h-4 text-slate-700" />
              {pendingRequests.length > 0 && (
                <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold rounded-full px-1 py-0.5 min-w-[18px] text-center">
                  {pendingRequests.length}
                </span>
              )}
            </button>
          ) : null}

          {canModerate && (!pkSession || pkSession.status !== 'live') ? (
            <Button
              className="shrink-0 h-8 px-2.5 rounded-lg bg-purple-500 hover:bg-purple-600 text-white text-xs font-bold"
              onClick={() => setShowPkModal(true)}
            >
              {t("s2.landing.pk")}
            </Button>
          ) : null}

          <Button
            variant="outline"
            className="shrink-0 h-8 w-8 rounded-lg bg-yellow-50 border-yellow-200 text-yellow-700 hover:bg-yellow-100 p-0"
            onClick={() => setShowLeaderboard(true)}
          >
            <span className="text-sm">🏆</span>
          </Button>

          {canModerate ? (
            <Button
              variant="outline"
              className="shrink-0 h-8 w-8 rounded-lg text-rose-600 hover:bg-rose-50 hover:text-rose-700 border-rose-200 p-0"
              onClick={handleResetMicGiftCounters}
            >
              <RefreshCw className="w-4 h-4" />
            </Button>
          ) : null}

          {canModerate ? (
            <Button
              variant="outline"
              className="shrink-0 h-8 w-8 rounded-lg p-0"
              onClick={openSettings}
            >
              <Settings className="w-4 h-4" />
            </Button>
          ) : null}

          {myIncomingInvites.length > 0 ? (
            <div className="flex items-center gap-2 shrink-0">
              {myIncomingInvites.map((inv) => (
                <div key={inv.id} className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-lg">
                  <span className="text-xs font-semibold text-indigo-800 flex items-center gap-1 hidden sm:flex">
                    <Mic className="w-3.5 h-3.5" />
                    {t("s2.landing.micInvite")}
                  </span>
                  <Button
                    size="sm"
                    onClick={() => handleAcceptMyInvite(inv)}
                    className="h-7 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white px-2"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t("s2.landing.accept")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleRejectMyInvite(inv)}
                    className="h-7 text-xs gap-1 text-rose-600 hover:bg-rose-50 px-2"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    {t("s2.landing.reject")}
                  </Button>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {err ? <div className="shrink-0 px-4 py-2 text-sm border-b bg-rose-50 text-rose-700">{err}</div> : null}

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

            <div className="relative grid grid-cols-[1fr_auto_1fr] items-start gap-1.5 sm:gap-3 rounded-[24px] bg-white/85 shadow-inner px-2 py-4 sm:px-4 sm:py-6 overflow-hidden border border-white/80">
              <div className="absolute top-0 left-0 w-[50%] h-full bg-gradient-to-r from-fuchsia-400/10 via-fuchsia-300/5 to-transparent pointer-events-none" />
              <div className="absolute top-0 right-0 w-[50%] h-full bg-gradient-to-l from-cyan-400/10 via-cyan-300/5 to-transparent pointer-events-none" />

              <div className="relative z-10 min-w-0 flex flex-col items-start text-left">
                <div className="inline-flex items-center rounded-full bg-fuchsia-100/80 border border-fuchsia-200/50 px-2.5 sm:px-3 py-0.5 sm:py-1 text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-fuchsia-600 shadow-sm">
                  {t("s2.landing.sideA")}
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
                      {t("s2.landing.noPlayer")}
                    </span>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-col gap-2 items-start min-w-0 w-full">
                    {pkSideA.map((p) => (
                      <div
                        key={p.id}
                        onClick={() => openUserCard(p.user_id)}
                        title={t("s2.landing.openUserCard")}
                        className="group relative flex items-center gap-2 sm:gap-2.5 rounded-xl sm:rounded-2xl border border-fuchsia-100/80 bg-gradient-to-r from-fuchsia-50/60 to-white/90 p-1.5 sm:p-2 shadow-sm hover:shadow-md hover:-translate-y-[1px] transition cursor-pointer w-full text-left"
                      >
                        <img
                          src={p.avatar_url || FALLBACK_AVATAR}
                          alt={p.display_name || t("s2.landing.user")}
                          className="w-8 h-8 sm:w-10 sm:h-10 rounded-full object-cover shrink-0 ring-2 ring-fuchsia-100 shadow-sm"
                        />

                        <div className="flex-1 min-w-0 flex flex-col justify-center">
                          <div className="truncate text-[11px] sm:text-[13px] font-extrabold text-slate-800">
                            {p.display_name || t("s2.landing.user")}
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
                              name: p.display_name || t("s2.landing.user"),
                              username: p.display_name || t("s2.landing.user"),
                              avatar_url: p.avatar_url || FALLBACK_AVATAR,
                            });
                          }}
                          title={t("s2.landing.sendGift")}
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
                  {pkSession.status}
                </div>

                <div className="relative flex items-center justify-center w-full">
                  <div className="absolute right-[50%] w-[100px] sm:w-[140px] h-[2px] bg-gradient-to-l from-fuchsia-500/50 to-transparent pointer-events-none" />
                  <div className="absolute left-[50%] w-[100px] sm:w-[140px] h-[2px] bg-gradient-to-r from-cyan-500/50 to-transparent pointer-events-none" />

                  <div className={`relative flex items-center justify-center w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-gradient-to-br from-slate-900 via-black to-slate-800 shadow-[0_0_25px_rgba(245,158,11,0.4),inset_0_2px_10px_rgba(255,255,255,0.1)] border-[2px] sm:border-[3px] border-amber-500/80 z-10 ${pkSession.status === "live" ? "animate-pulse" : ""}`}>
                    <span className="text-xl sm:text-2xl font-black italic text-transparent bg-clip-text bg-gradient-to-br from-yellow-200 via-amber-400 to-orange-600 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
                      {t("s2.landing.vs")}
                    </span>
                  </div>
                </div>

                <div className="mt-2 sm:mt-3 px-3 sm:px-4 py-1 sm:py-1.5 rounded-full bg-white/90 shadow-sm border border-slate-200/60 backdrop-blur-md">
                  <span className="text-[11px] sm:text-sm font-black text-slate-700 tabular-nums tracking-tight">
                    {pkSession.status === "live" ? pkRemainingLabel : t("s2.landing.pk")}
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
                  {t("s2.landing.sideB")}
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
                      {t("s2.landing.noPlayer")}
                    </span>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-col gap-2 items-end min-w-0 w-full">
                    {pkSideB.map((p) => (
                      <div
                        key={p.id}
                        onClick={() => openUserCard(p.user_id)}
                        title={t("s2.landing.openUserCard")}
                        className="group relative flex items-center gap-2 sm:gap-2.5 rounded-xl sm:rounded-2xl border border-cyan-100/80 bg-gradient-to-l from-cyan-50/60 to-white/90 p-1.5 sm:p-2 shadow-sm hover:shadow-md hover:-translate-y-[1px] transition cursor-pointer w-full flex-row-reverse text-right"
                      >
                        <img
                          src={p.avatar_url || FALLBACK_AVATAR}
                          alt={p.display_name || t("s2.landing.user")}
                          className="w-8 h-8 sm:w-10 sm:h-10 rounded-full object-cover shrink-0 ring-2 ring-cyan-100 shadow-sm"
                        />

                        <div className="flex-1 min-w-0 flex flex-col justify-center">
                          <div className="truncate text-[11px] sm:text-[13px] font-extrabold text-slate-800">
                            {p.display_name || t("s2.landing.user")}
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
                              name: p.display_name || t("s2.landing.user"),
                              username: p.display_name || t("s2.landing.user"),
                              avatar_url: p.avatar_url || FALLBACK_AVATAR,
                            });
                          }}
                          title={t("s2.landing.sendGift")}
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
                    {t("s2.landing.startPk")}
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
                    {t("s2.landing.cancelPk")}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex-1 min-h-0 overflow-hidden flex flex-col lg:flex-row">
          <div className="shrink-0 bg-white border-b lg:border-b-0 lg:border-r flex flex-col lg:w-[312px] xl:w-[336px]">

            <div className="min-h-0 overflow-y-auto overscroll-contain p-2.5 sm:p-3">
              <div className="grid grid-cols-3 gap-2">
                {loading
                  ? null
                  : (effectiveSeats || []).map((s) => {
                    const person = s.occupant || null;
                    let name = t("s2.landing.empty");
                    let avatar = FALLBACK_AVATAR;

                    if (person) {
                      name =
                        person.display_name ||
                        person.full_name ||
                        person.raw_profile?.name ||
                        t("s2.landing.user");
                      avatar = person.avatar_url || FALLBACK_AVATAR;
                    } else {
                      name = t("s2.landing.empty");
                      avatar = FALLBACK_AVATAR;
                    }

                    const isMySeat = !!(
                      user?.id &&
                      s.user_id &&
                      String(s.user_id) === String(user.id)
                    );
                    const isSeatMuted = !!mutedUsers?.[String(s.user_id)];
                    const isLocked = !!s.locked;
                    const speakerLevel = Number(activeSpeakers?.[s.user_id] || 0);
                    const isSpeakingNow = speakerLevel > 0.04;
                    const waveScale = 1 + Math.min(speakerLevel, 0.5) * 0.35;
                    const pkSide = s.user_id ? pkUserSideMap.get(String(s.user_id)) : null;

                    return (
                      <div
                        key={`${s.room_id}_${s.seat_no}`}
                        className={`relative rounded-xl border p-2 transition-all duration-300 ${pkSide === "A"
                          ? "bg-fuchsia-50 border-fuchsia-300 shadow-[0_0_12px_rgba(232,121,249,0.25)]"
                          : pkSide === "B"
                            ? "bg-cyan-50 border-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.25)]"
                            : "bg-slate-50"
                          }`}
                        ref={(el) => {
                          if (s?.user_id) {
                            if (el) {
                              micSeatRefs.current[String(s.user_id)] = el;
                            } else {
                              delete micSeatRefs.current[String(s.user_id)];
                            }
                          }
                        }}
                      >
                        <div className="mb-1 flex items-start justify-between gap-1">
                          <div className="text-[10px] text-slate-500">{t("s2.landing.seatNumber", { number: s.seat_no })}</div>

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

                            {canModerate &&
                              s.user_id &&
                              !isMySeat &&
                              (isOwner || String(s.user_id) !== String(room?.owner_user_id)) ? (
                              <button
                                type="button"
                                onClick={() => removeFromMic(s.user_id)}
                                className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition"
                                title={t("s2.landing.removeFromMic")}
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            ) : null}

                            {isMySeat ? (
                              <button
                                type="button"
                                onClick={() => leaveMySeat(s.seat_no)}
                                className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition"
                                title={t("s2.landing.leaveSeat")}
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </div>

                        <button
                          className="w-full text-left"
                          onClick={() => {
                            if (isMySeat) {
                              openSeatMenu(s.seat_no);
                              return;
                            }

                            if (s.user_id) {
                              openUserCard(s.user_id);
                              return;
                            }

                            if (!s.user_id && canModerate) {
                              openSeatMenu(s.seat_no);
                              return;
                            }

                            if (!s.user_id && !canModerate) {
                              if (isLocked) {
                                toast(t("s2.landing.seatIsLocked"), 1200);
                                return;
                              }

                              if (micMode === "open") {
                                takeSeat(s.seat_no);
                                return;
                              }

                              toast(t("s2.landing.requestMicFirst"), 1200);
                            }
                          }}
                          disabled={false}
                          title={isMySeat ? t("s2.landing.openSeatMenu") : s.user_id ? t("s2.landing.openUserCard") : ""}
                        >
                          <div className="flex flex-col items-center text-center">
                            <div className="relative flex items-center justify-center shrink-0">
                              {isSpeakingNow ? (
                                <>
                                  <span
                                    className="absolute inset-0 rounded-full border-2 border-emerald-400/70 animate-ping"
                                    style={{
                                      transform: `scale(${waveScale})`,
                                      animationDuration: "900ms",
                                    }}
                                  />
                                  <span
                                    className="absolute inset-0 rounded-full border border-emerald-300/60"
                                    style={{
                                      transform: `scale(${1.08 + Math.min(speakerLevel, 0.4) * 0.22})`,
                                      boxShadow: `0 0 ${16 + speakerLevel * 26}px rgba(52,211,153,${0.25 + speakerLevel * 0.35
                                        })`,
                                    }}
                                  />
                                </>
                              ) : null}

                              <img
                                src={avatar}
                                alt={name}
                                onError={(e) => (e.currentTarget.src = FALLBACK_AVATAR)}
                                className={`w-9 h-9 sm:w-10 sm:h-10 object-cover bg-white relative z-10 rounded-full border transition-all duration-150 ${s.user_id ? "cursor-pointer" : ""
                                  } ${isSpeakingNow
                                    ? "ring-4 ring-emerald-400 scale-[1.06] shadow-[0_0_24px_rgba(52,211,153,0.65)]"
                                    : ""
                                  }`}
                                style={
                                  isSpeakingNow
                                    ? {
                                      boxShadow: `0 0 ${18 + speakerLevel * 28}px rgba(52,211,153,${0.35 + speakerLevel * 0.45
                                        })`,
                                      transform: `scale(${1 + Math.min(speakerLevel, 0.35) * 0.18})`,
                                    }
                                    : undefined
                                }
                                onClick={(e) => {
                                  if (!isMySeat && s.user_id) {
                                    e.stopPropagation();
                                    openUserCard(s.user_id);
                                  }
                                }}
                              />

                              {isSpeakingNow ? (
                                <div className="absolute -top-2 left-1/2 -translate-x-1/2 flex items-end gap-[2px] px-1.5 py-1 rounded-full bg-black/45 backdrop-blur-sm z-20">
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

                              {isSeatMuted ? (
                                <div className="absolute -bottom-1 -right-1 z-20 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center border-2 border-white shadow-md">
                                  <MicOff className="w-3 h-3" />
                                </div>
                              ) : null}
                            </div>

                            <div
                              className={`mt-1 w-full text-xs sm:text-[13px] font-semibold text-slate-900 truncate flex items-center justify-center ${s.user_id ? "cursor-pointer" : ""
                                }`}
                              onClick={(e) => {
                                if (!isMySeat && s.user_id) {
                                  e.stopPropagation();
                                  openUserCard(s.user_id);
                                }
                              }}
                            >
                              <span className="truncate max-w-full">{s.user_id ? name : t("s2.landing.empty")}</span>
                              {s.user_id ? renderRoleBadge(s.user_id) : null}
                            </div>

                            {s.user_id && micGiftTotalsReady ? (
                              <div className="mt-1 text-[11px] font-bold text-yellow-500 drop-shadow flex items-center justify-center gap-1">
                                <span>💰</span>
                                <span>{(micGiftTotals[s.user_id] || 0).toLocaleString()}</span>
                              </div>
                            ) : (
                              <div className="mt-1 h-[16px]" />
                            )}
                          </div>
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden lg:w-2/3 bg-white">
            <div className="shrink-0 px-3 sm:px-4 pt-3 sm:pt-4 pb-2">

            </div>

            <div className="flex-1 min-h-0 flex flex-col overflow-hidden px-3 sm:px-4 pb-3 sm:pb-4">
              <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
                <div
                  ref={chatScrollRef}
                  className="flex-1 min-h-0 overflow-y-auto overscroll-contain border rounded-xl p-3 bg-slate-50"
                >
                  <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 mb-3 text-center">
                    <div className="text-sm font-semibold text-blue-900">{t("s2.landing.welcomeToRoom")}</div>
                    <div className="text-xs text-blue-800 mt-1">
                      {t("s2.landing.respectEveryone")}
                    </div>
                  </div>

                  {visibleMessages.length === 0 ? (
                    <div className="text-sm text-slate-500 text-center mt-4">{t("s2.landing.noMessagesYet")}</div>
                  ) : (
                    <div className="space-y-2">
                      {visibleMessages.map((m) => {
                        if (m.type === "gift" || m.content_type === "gift") {
                          return (
                            <div key={m.id} className="bg-rose-50 border border-rose-100 rounded-xl p-2 mb-2">
                              <div className="flex items-start gap-2">
                                <button
                                  onClick={() => openUserCard(m.sender_id)}
                                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border bg-white flex items-center justify-center cursor-pointer shrink-0"
                                >
                                  <img
                                    src={m.sender_avatar || FALLBACK_AVATAR}
                                    alt={m.sender_name}
                                    onError={(e) => (e.currentTarget.src = FALLBACK_AVATAR)}
                                    className="w-full h-full object-cover"
                                  />
                                </button>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center min-w-0">
                                      <button
                                        onClick={() => openUserCard(m.sender_id)}
                                        className="text-xs sm:text-sm font-bold text-rose-700 truncate hover:underline cursor-pointer text-left"
                                      >
                                        {m.sender_name}
                                      </button>
                                    </div>

                                    <div className="text-[10px] sm:text-[11px] text-rose-400 font-mono whitespace-nowrap">
                                      {new Date(m.created_at).toLocaleString()}
                                    </div>
                                  </div>

                                  <div className="text-xs sm:text-sm text-rose-900 mt-0.5 flex items-center flex-wrap gap-1">
                                    <span>{t("s2.landing.sentVerb")}</span>
                                    <span className="font-bold">
                                      {m.gift_name} ×{m.quantity || 1}
                                    </span>
                                    <span>{t("s2.landing.toPrep")}</span>
                                    <button
                                      onClick={() => openUserCard(m.receiver_id)}
                                      className="font-bold hover:underline cursor-pointer"
                                    >
                                      {m.receiver_name}
                                    </button>
                                    {m.gift_icon && (
                                      <img
                                        src={m.gift_icon}
                                        alt={t("s2.landing.gift")}
                                        className="w-5 h-5 inline-block ml-1 object-contain"
                                      />
                                    )}
                                  </div>

                                  {ENABLE_GIFT_MESSAGE_TEXT && m.message?.trim() ? (
                                    <div className="mt-1 text-xs text-rose-700/80 italic break-words">
                                      "{m.message.trim()}"
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          );
                        }

                        const senderProfile =
                          participantsMap?.[m.sender_user_id] ||
                          participantsMap?.[m.user_id] ||
                          null;

                        const name =
                          senderProfile?.display_name ||
                          senderProfile?.full_name ||
                          m.sender_name ||
                          "User";

                        const avatar =
                          senderProfile?.avatar_url ||
                          m.sender_avatar ||
                          m.sender_avatar_url ||
                          FALLBACK_AVATAR;

                        return (
                          <div key={m.id} className="bg-white border rounded-xl p-2">
                            <div className="flex items-start gap-2">
                              <button
                                onClick={() => openUserCard(m.sender_user_id)}
                                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border bg-slate-50 flex items-center justify-center cursor-pointer"
                                title={t("s2.landing.openUserCard")}
                              >
                                <img
                                  src={avatar}
                                  alt={name}
                                  onError={(e) => (e.currentTarget.src = FALLBACK_AVATAR)}
                                  className="w-full h-full object-cover"
                                />
                              </button>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center min-w-0">
                                    <button
                                      onClick={() => openUserCard(m.sender_user_id)}
                                      className="text-xs sm:text-sm font-semibold text-slate-900 truncate hover:underline cursor-pointer text-left"
                                      title={t("s2.landing.openUserCard")}
                                    >
                                      {name}
                                    </button>
                                    {renderRoleBadge(m.sender_user_id)}
                                  </div>

                                  <div className="text-[10px] sm:text-[11px] text-slate-500 font-mono whitespace-nowrap">
                                    {new Date(m.created_at).toLocaleString()}
                                  </div>
                                </div>

                                <div className="text-xs sm:text-sm text-slate-900 mt-1 whitespace-pre-wrap">
                                  {m.content}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      <div ref={chatBottomRef} />
                    </div>
                  )}
                </div>

                {lastSentGift && showRepeatButton && (
                  <div className="absolute bottom-4 right-4 z-40 animate-in fade-in slide-in-from-bottom-2 duration-300">
                    <button
                      onClick={handleRepeatLastGift}
                      disabled={!isJoinedToRoom || repeatSending}
                      className="relative rounded-full h-12 sm:h-14 px-2 sm:px-3 pr-3 sm:pr-4 flex items-center gap-2 border border-pink-200/80 bg-white/90 backdrop-blur-md shadow-lg text-pink-600 transition-all duration-200 hover:scale-[1.03] active:scale-95 disabled:opacity-70 disabled:cursor-not-allowed animate-[pulse_1.6s_ease-in-out_2]"
                      title={t("s2.landing.repeatLastGift")}
                    >
                      {Number(lastSentGift.quantity || 1) > 1 && (
                        <span className="absolute -top-1 -right-1 min-w-[24px] h-6 px-2 rounded-full bg-pink-500 text-white text-xs font-bold flex items-center justify-center shadow-md">
                          ×{lastSentGift.quantity}
                        </span>
                      )}

                      {lastSentGift.giftIconUrl ? (
                        <img
                          src={lastSentGift.giftIconUrl}
                          alt={t("s2.landing.gift")}
                          className="w-8 h-8 sm:w-10 sm:h-10 rounded-full object-cover bg-white shadow-sm shrink-0 border border-pink-100"
                        />
                      ) : (
                        <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-pink-50 flex items-center justify-center text-lg shadow-sm shrink-0 border border-pink-100">
                          <span>{lastSentGift.giftEmoji || "🔁"}</span>
                        </div>
                      )}

                      <span className="text-xs sm:text-sm font-bold whitespace-nowrap">
                        {repeatSending ? t("s2.landing.sending") : t("s2.landing.repeat")}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {myMutedActive ? (
                <div className="mt-2 text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-2 shrink-0">
                  {t("s2.landing.mutedByModeration")}
                </div>
              ) : null}

              <div className="mt-2 sm:mt-3 shrink-0 border-t bg-white/95 backdrop-blur-sm px-3 sm:px-4 py-2.5">
                <div className="flex items-center gap-2">
                  {((effectiveSeats || []).some((s) => s.user_id && String(s.user_id) === String(user?.id))) ? (
                    <button
                      type="button"
                      onClick={toggleMicMute}
                      className={`shrink-0 h-10 w-10 rounded-xl border flex items-center justify-center transition-colors ${isMicMuted
                        ? "bg-amber-50 border-amber-200 text-amber-600 hover:bg-amber-100"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      title={isMicMuted ? t("s2.landing.unmute") : t("s2.landing.mute")}
                    >
                      {isMicMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                    </button>
                  ) : !canModerate ? (
                    <button
                      type="button"
                      onClick={requestMic}
                      disabled={!user?.id || !!myPendingRequest}
                      className={`shrink-0 h-10 w-10 rounded-xl border flex items-center justify-center transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${myPendingRequest
                        ? "bg-yellow-100 border-yellow-200 text-yellow-600"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      title={myPendingRequest ? t("s2.landing.requestSent") : t("s2.landing.requestMic")}
                    >
                      <Mic className="w-5 h-5" />
                    </button>
                  ) : null}

                  <Input
                    className="flex-1"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={
                      !isJoinedToRoom
                        ? t("s2.landing.joiningRoom")
                        : myMutedActive
                          ? t("s2.landing.mutedInRoomPlaceholder")
                          : t("s2.landing.writeMessagePlaceholder")
                    }
                    disabled={!isJoinedToRoom || myMutedActive}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") sendText();
                    }}
                  />

                  <button
                    onClick={openGiftPanelForAll}
                    disabled={!isJoinedToRoom}
                    className="shrink-0 h-10 w-10 rounded-xl border bg-white hover:bg-rose-50 flex items-center justify-center text-rose-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    title={t("s2.landing.sendGift")}
                  >
                    <Gift className="w-5 h-5" />
                  </button>

                  <Button
                    onClick={sendText}
                    disabled={!isJoinedToRoom || sending || !text.trim() || myMutedActive}
                    className="gap-2 shrink-0 px-3"
                  >
                    {sending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">{t("s2.landing.send")}</span>
                  </Button>
                </div>
              </div>

            </div>
          </div>
        </div>


      </div>

      {showPeople ? (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowPeople(false)} aria-hidden="true" />
          <div
            className="absolute inset-0 flex items-end sm:items-center justify-center p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border overflow-hidden">
              <div className="px-4 py-3 border-b flex items-center justify-between">
                <div className="font-semibold">{t("s2.landing.peopleInRoomCount", { count: activeParticipants.length })}</div>
                <button className="text-sm text-slate-600 hover:text-slate-900" onClick={() => setShowPeople(false)}>
                  {t("s2.landing.close")}
                </button>
              </div>

              <div className="max-h-[60vh] overflow-auto p-3 space-y-2">
                {activeParticipants.length === 0 ? (
                  <div className="text-sm text-slate-500 p-3">{t("s2.landing.noOneInRoom")}</div>
                ) : (
                  activeParticipants.map((p) => (
                    <button
                      key={p.user_id}
                      onClick={() => openUserCard(p.user_id)}
                      className="w-full text-left border rounded-xl p-2 hover:bg-slate-50 transition flex items-center gap-3 cursor-pointer"
                      title={t("s2.landing.openUserCard")}
                    >
                      <img
                        src={p.avatar_url || FALLBACK_AVATAR}
                        alt={p.display_name || t("s2.landing.user")}
                        onError={(e) => (e.currentTarget.src = FALLBACK_AVATAR)}
                        className="w-11 h-11 rounded-full object-cover border bg-white cursor-pointer"
                        onClick={(e) => { e.stopPropagation(); openUserCard(p.user_id); }}
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className="font-semibold text-slate-900 truncate flex items-center cursor-pointer"
                          onClick={(e) => { e.stopPropagation(); openUserCard(p.user_id); }}
                        >
                          <span className="truncate">{p.display_name || t("s2.landing.user")}</span>
                          {renderRoleBadge(p.user_id)}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono truncate">{shortId(p.user_id)}</div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {isUserCardOpen ? (
        <div className="fixed inset-0 z-[70]">
          <div className="absolute inset-0 bg-black/40" onClick={closeUserCard} aria-hidden="true" />
          <div className="absolute inset-0 flex items-end sm:items-center justify-center p-3">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border overflow-hidden">
              <div className="px-4 py-3 border-b flex items-center justify-between">
                <div className="font-semibold flex items-center gap-2">
                  <UserIcon className="w-4 h-4 text-slate-600" />
                  {t("s2.landing.user")}
                </div>
                <button className="text-sm text-slate-600 hover:text-slate-900" onClick={closeUserCard}>
                  {t("s2.landing.close")}
                </button>
              </div>

              <div className="p-4">
                {cardLoading ? (
                  <div className="flex items-center gap-2 text-slate-600">
                    <Loader2 className="w-4 h-4 animate-spin" /> {t("s2.landing.loading")}
                  </div>
                ) : selectedUserProfile ? (
                  <>
                    <div className="flex items-center gap-3">
                      <img
                        src={cardAvatar}
                        onError={(e) => (e.currentTarget.src = FALLBACK_AVATAR)}
                        alt={cardName}
                        className="w-16 h-16 rounded-full object-cover border bg-white"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <div className="font-semibold text-slate-900 truncate">{cardName}</div>
                          {cardVerified ? (
                            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <BadgeCheck className="w-3.5 h-3.5" /> {t("s2.landing.verified")}
                            </span>
                          ) : null}
                          {cardVip ? (
                            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                              <Crown className="w-3.5 h-3.5" /> {t("s2.landing.vip")}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-slate-500 font-mono truncate">{shortId(selectedUserId)}</div>

                        <div className="mt-2 flex flex-wrap gap-2 text-[12px] text-slate-600">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 border">
                            {t("s2.landing.planLabel")}: <b className="text-slate-800">{cardPlan}</b>
                          </span>
                          {cardAge != null ? (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 border">
                              {t("s2.landing.ageLabel")}: <b className="text-slate-800">{cardAge}</b>
                            </span>
                          ) : null}
                          {cardGender ? (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 border">
                              {t("s2.landing.genderLabel")}: <b className="text-slate-800">{cardGender}</b>
                            </span>
                          ) : null}
                          {cardCountry ? (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 border">
                              {t("s2.landing.countryLabel")}: <b className="text-slate-800">{cardCountry}</b>
                            </span>
                          ) : null}
                          {cardLiving ? (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 border">
                              {t("s2.landing.livingLabel")}: <b className="text-slate-800">{cardLiving}</b>
                            </span>
                          ) : null}
                          {cardOcc ? (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 border">
                              {t("s2.landing.jobLabel")}: <b className="text-slate-800">{cardOcc}</b>
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <Button variant="outline" className="gap-2" disabled={isSelfCard} onClick={() => mentionUser(selectedUserProfile)}>
                        <AtSign className="w-4 h-4" />
                        {t("s2.landing.mention")}
                      </Button>

                      <Button
                        variant="outline"
                        className="gap-2"
                        disabled={isSelfCard}
                        onClick={() => {
                          toast(t("s2.landing.likeSoon"), 1200);
                          closeUserCard();
                        }}
                      >
                        <Heart className="w-4 h-4" />
                        {t("s2.landing.like")}
                      </Button>

                      <Button
                        variant="outline"
                        className="gap-2"
                        disabled={isSelfCard}
                        onClick={() => {
                          openGiftPanelForUser(selectedUserProfile);
                          closeUserCard();
                        }}
                      >
                        <Gift className="w-4 h-4" />
                        {t("s2.landing.sendGift")}
                      </Button>

                      <Button
                        className="gap-2"
                        onClick={() => {
                          closeUserCard();
                          openProfile(selectedUserId);
                        }}
                      >
                        {t("s2.landing.viewProfile")}
                      </Button>
                    </div>

                    {canShowOwnerTools ? (
                      <div className="mt-4 border-t pt-3">
                        <div className="text-xs text-slate-500 mb-2">{t("s2.landing.ownerModeratorTools")}</div>

                        <div className="grid grid-cols-2 gap-2">
                          <Button variant="outline" className="gap-2" onClick={() => {
                            if (!selectedUserId) return;
                            const firstEmptySeatNo =
                              (effectiveSeats || [])
                                .filter((s) => !s.user_id && !s.locked)
                                .sort((a, b) => (a.seat_no || 0) - (b.seat_no || 0))[0]?.seat_no ?? null;

                            if (!firstEmptySeatNo) {
                              toast(t("s2.landing.noEmptySeat"), 1200);
                              return;
                            }

                            setInviteTargetUserId(selectedUserId);
                            setInviteOnlyMode(true);
                            setSeatMenuSeatNo(firstEmptySeatNo);
                            closeUserCard();
                            setSeatMenuOpen(true);
                            setInviteOpen(true);
                          }}>
                            <Mic className="w-4 h-4" />
                            {t("s2.landing.inviteMic")}
                          </Button>

                          <Button
                            variant="outline"
                            className="gap-2"
                            onClick={async () => {
                              if (!selectedUserId) return;
                              if (targetMutedActive) await unmuteUser(selectedUserId);
                              else await muteUser(selectedUserId);
                              closeUserCard();
                            }}
                          >
                            <XCircle className="w-4 h-4" />
                            {targetMutedActive ? t("s2.landing.unmuteChat") : t("s2.landing.muteChat")}
                          </Button>

                          <Button
                            variant="outline"
                            className="gap-2"
                            onClick={() => {
                              if (!selectedUserId) return;
                              openKickConfirm(selectedUserId);
                              closeUserCard();
                            }}
                          >
                            <X className="w-4 h-4" />
                            {t("s2.landing.kick")}
                          </Button>

                          <Button
                            className="gap-2 bg-rose-600 hover:bg-rose-700"
                            onClick={() => {
                              if (!selectedUserId) return;
                              openBanConfirm(selectedUserId);
                              closeUserCard();
                            }}
                          >
                            <ShieldBan className="w-4 h-4" />
                            {t("s2.landing.ban")}
                          </Button>

                          {isOwner ? (
                            <Button
                              variant="outline"
                              className="gap-2"
                              onClick={() => {
                                if (!selectedUserId) return;
                                if (moderatorsMap.has(selectedUserId)) removeModerator(selectedUserId);
                                else assignModerator(selectedUserId);
                                closeUserCard();
                              }}
                            >
                              <Shield className="w-4 h-4" />
                              {moderatorsMap.has(selectedUserId) ? t("s2.landing.removeMod") : t("s2.landing.makeMod")}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {kickOpen ? (
        <div className="fixed inset-0 z-[80]">
          <div className="absolute inset-0 bg-black/50" aria-hidden="true" />
          <div className="absolute inset-0 flex items-end sm:items-center justify-center p-3">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border overflow-hidden">
              <div className="px-4 py-3 border-b flex items-center justify-between">
                <div className="font-semibold">{t("s2.landing.confirmKick")}</div>
                <button className="text-sm text-slate-600 hover:text-slate-900" onClick={closeKickConfirm}>
                  {t("s2.landing.close")}
                </button>
              </div>

              <div className="p-4">
                <div className="text-slate-900 font-semibold">{t("s2.landing.areYouSure")}</div>
                <div className="text-sm text-slate-600 mt-1">
                  {t("s2.landing.kickDescription")}
                </div>

                <div className="mt-4">
                  <div className="text-xs text-slate-500 mb-2">{t("s2.landing.kickDuration")}</div>
                  <select
                    className="w-full border rounded-lg px-3 py-2 text-sm"
                    value={kickMinutes}
                    onChange={(e) => setKickMinutes(Number(e.target.value))}
                    disabled={kickBusy}
                  >
                    {KICK_OPTIONS.map((o) => (
                      <option key={o.minutes} value={o.minutes}>
                        {t(o.labelKey)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mt-4 flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={closeKickConfirm} disabled={kickBusy}>
                    {t("s2.landing.cancel")}
                  </Button>

                  <Button className="flex-1 bg-rose-600 hover:bg-rose-700 gap-2" onClick={kickUserNow} disabled={kickBusy}>
                    {kickBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />}
                    {t("s2.landing.kick")}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {banOpen ? (
        <div className="fixed inset-0 z-[85]">
          <div className="absolute inset-0 bg-black/50" onClick={closeBanConfirm} aria-hidden="true" />
          <div className="absolute inset-0 flex items-end sm:items-center justify-center p-3">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border overflow-hidden">
              <div className="px-4 py-3 border-b flex items-center justify-between">
                <div className="font-semibold">{t("s2.landing.confirmBan")}</div>
                <button className="text-sm text-slate-600 hover:text-slate-900" onClick={closeBanConfirm}>
                  {t("s2.landing.close")}
                </button>
              </div>

              <div className="p-4">
                <div className="text-slate-900 font-semibold">{t("s2.landing.areYouSure")}</div>
                <div className="text-sm text-slate-600 mt-1">{t("s2.landing.banDescription")}</div>

                <div className="mt-4">
                  <div className="text-xs text-slate-500 mb-2">{t("s2.landing.banReasonOptional")}</div>
                  <textarea
                    className="w-full border rounded-lg px-3 py-2 text-sm min-h-[90px]"
                    value={banReason}
                    onChange={(e) => setBanReason(e.target.value)}
                    placeholder={t("s2.landing.banReasonPlaceholder")}
                    disabled={banBusy}
                  />
                </div>

                <div className="mt-4 flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={closeBanConfirm} disabled={banBusy}>
                    {t("s2.landing.cancel")}
                  </Button>

                  <Button className="flex-1 bg-rose-600 hover:bg-rose-700 gap-2" onClick={banUserNow} disabled={banBusy}>
                    {banBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldBan className="w-4 h-4" />}
                    {t("s2.landing.ban")}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {seatMenuOpen ? (
        <div className="fixed inset-0 z-[85]">
          <div className="absolute inset-0 bg-black/50" onClick={closeSeatMenu} aria-hidden="true" />
          <div className="absolute inset-0 flex items-end sm:items-center justify-center p-3">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border overflow-hidden">
              <div className="px-4 py-3 border-b flex items-center justify-between">
                <div className="font-semibold flex items-center gap-2">
                  {t("s2.landing.options")}
                  {(() => {
                    const mySeat = (effectiveSeats || []).find(s => user?.id && String(s.user_id) === String(user.id));
                    const isMyCurrentSeat = !!mySeat && Number(mySeat.seat_no) === Number(seatMenuSeatNo);
                    if (isMyCurrentSeat) {
                      return (
                        <button
                          onClick={() => { toast(t("s2.landing.muteMicSoon"), 1200); closeSeatMenu(); }}
                          className="p-1.5 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-700 transition"
                          title={t("s2.landing.muteMic")}
                        >
                          <MicOff className="w-4 h-4" />
                        </button>
                      );
                    }
                    return null;
                  })()}
                </div>
                <button className="text-sm text-slate-600 hover:text-slate-900" onClick={closeSeatMenu}>{t("s2.landing.close")}</button>
              </div>

              <div className="p-4 space-y-2">
                {(() => {
                  const mySeat = (effectiveSeats || []).find(s => user?.id && String(s.user_id) === String(user.id));
                  const isOnMic = !!mySeat;
                  const canMoveHere = isOnMic && Number(mySeat?.seat_no) !== Number(seatMenuSeatNo);
                  const seatMenuSeat = (effectiveSeats || []).find(s => s.seat_no === seatMenuSeatNo);
                  const isOccupied = !!seatMenuSeat?.user_id;

                  return (
                    <>
                      {!isOccupied && (
                        <Button
                          className="w-full"
                          variant="outline"
                          onClick={() => {
                            setInviteOnlyMode(false);
                            setInviteTargetUserId(null);
                            setInviteOpen(true);
                          }}
                        >
                          {t("s2.landing.inviteToMic")}
                        </Button>
                      )}

                      {!inviteOnlyMode && !isOnMic && !isOccupied && (
                        <Button className="w-full" onClick={async () => {
                          try {
                            await takeMicSeat(seatMenuSeatNo);
                            toast(t("s2.landing.micTaken"), 1200);
                            closeSeatMenu();
                          } catch (e) { toast(e?.message || t("s2.landing.failed"), 1400); }
                        }}>
                          {t("s2.landing.takeMic")}
                        </Button>
                      )}

                      {!inviteOnlyMode && canMoveHere && !isOccupied && (
                        <Button className="w-full" onClick={async () => {
                          try {
                            await moveMicSeat(seatMenuSeatNo);
                            toast(t("s2.landing.micMoved"), 1200);
                            closeSeatMenu();
                          } catch (e) { toast(e?.message || t("s2.landing.failed"), 1400); }
                        }}>
                          {t("s2.landing.moveHere")}
                        </Button>
                      )}

                      {!inviteOnlyMode && canModerate && (
                        <Button className="w-full" variant="outline" onClick={async () => {
                          try {
                            await setSeatLocked(seatMenuSeatNo, !seatMenuSeatLocked);
                            toast(t("s2.landing.seatUpdated"), 1200);
                            closeSeatMenu();
                          } catch (e) { toast(e?.message || t("s2.landing.failed"), 1400); }
                        }}>
                          {seatMenuSeatLocked ? t("s2.landing.unlockSeat") : t("s2.landing.lockSeat")}
                        </Button>
                      )}
                    </>
                  );
                })()}

                {inviteOpen ? (
                  <div className="mt-3 border-t pt-3">
                    <div className="text-sm font-semibold text-slate-900">{t("s2.landing.selectUser")}</div>
                    <div className="mt-2 max-h-[45vh] overflow-auto space-y-2">
                      {activeParticipants.filter(p => p.user_id !== user?.id).map((p) => (
                        <button
                          key={p.user_id}
                          onClick={async () => {
                            try { await inviteUserToMic(p.user_id); }
                            catch (e) { toast(e?.message || t("s2.landing.failedToInvite"), 1400); }
                          }}
                          className="w-full text-left border rounded-xl p-2 hover:bg-slate-50 transition flex items-center gap-3"
                        >
                          <img src={p.avatar_url || FALLBACK_AVATAR} onError={(e) => e.currentTarget.src = FALLBACK_AVATAR}
                            className="w-10 h-10 rounded-full object-cover border bg-white" alt={p.display_name || t("s2.landing.user")} />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-slate-900 truncate">{p.display_name || t("s2.landing.user")}</div>
                            <div className="text-[11px] text-slate-500 font-mono truncate">{shortId(p.user_id)}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

            </div>
          </div>
        </div>
      ) : null}

      {showSettings ? (
        <div className="fixed inset-0 z-[75]">
          <div className="absolute inset-0 bg-black/50" onClick={closeSettings} aria-hidden="true" />
          <div className="absolute inset-0 flex items-end sm:items-center justify-center p-3">
            <div className="w-full max-lg bg-white rounded-2xl shadow-xl border overflow-hidden">
              <div className="px-4 py-3 border-b flex items-center justify-between">
                <div className="font-semibold flex items-center gap-2">
                  <Settings className="w-4 h-4 text-slate-600" />
                  {t("s2.landing.roomSettings")}
                </div>
                <button className="text-sm text-slate-600 hover:text-slate-900" onClick={closeSettings}>
                  {t("s2.landing.close")}
                </button>
              </div>

              <div className="px-3 pt-3">
                <div className="flex gap-2">
                  <button
                    className={`px-3 py-2 rounded-xl text-sm border ${settingsTab === "general" ? "bg-slate-900 text-white border-slate-900" : "bg-white hover:bg-slate-50"
                      }`}
                    onClick={() => setSettingsTab("general")}
                  >
                    {t("s2.landing.generalTab")}
                  </button>

                  <button
                    className={`px-3 py-2 rounded-xl text-sm border ${settingsTab === "bans" ? "bg-slate-900 text-white border-slate-900" : "bg-white hover:bg-slate-50"
                      }`}
                    onClick={openBansTab}
                  >
                    {t("s2.landing.bansTab")}
                  </button>
                </div>
              </div>

              <div className="p-4">
                {settingsTab === "general" ? (
                  <>
                    <div className="text-sm font-semibold text-slate-900">{t("s2.landing.imagesUpload")}</div>
                    <div className="text-xs text-slate-500 mt-1">{t("s2.landing.imagesUploadHint")}</div>

                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <Button variant="outline" className="gap-2" disabled>
                        <ImageIcon className="w-4 h-4" />
                        {t("s2.landing.uploadAvatarSoon")}
                      </Button>
                      <Button variant="outline" className="gap-2" disabled>
                        <ImageIcon className="w-4 h-4" />
                        {t("s2.landing.uploadBackgroundSoon")}
                      </Button>
                    </div>

                    <div className="mt-4 border-t pt-3">
                      <div className="text-sm font-semibold text-slate-900">{t("s2.landing.comingNext")}</div>
                      <ul className="mt-2 text-sm text-slate-600 list-disc pl-5 space-y-1">
                        <li>{t("s2.landing.comingNextUploads")}</li>
                        <li>{t("s2.landing.comingNextRoomSettings")}</li>
                        <li>{t("s2.landing.comingNextModerators")}</li>
                      </ul>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{t("s2.landing.bannedUsers")}</div>
                        <div className="text-xs text-slate-500 mt-1">{t("s2.landing.bannedUsersHint")}</div>
                      </div>

                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-2"
                        onClick={async () => {
                          const list = await fetchBans();
                          if (mountedRef.current) setBannedList(list);
                        }}
                        disabled={settingsBusy || loadingBans}
                      >
                        {loadingBans ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                        {t("s2.landing.refresh")}
                      </Button>
                    </div>

                    {loadingBans ? (
                      <div className="mt-3 flex items-center gap-2 text-slate-600">
                        <Loader2 className="w-4 h-4 animate-spin" /> {t("s2.landing.loading")}
                      </div>
                    ) : bannedList.length === 0 ? (
                      <div className="mt-3 text-sm text-slate-500">{t("s2.landing.noBannedUsers")}</div>
                    ) : (
                      <div className="mt-3 space-y-2 max-h-[50vh] overflow-auto">
                        {bannedList.map((b) => (
                          <div key={b.user_id} className="border rounded-xl p-2 flex items-center gap-3">
                            <img
                              src={b.avatar_url || FALLBACK_AVATAR}
                              onError={(e) => (e.currentTarget.src = FALLBACK_AVATAR)}
                              alt={b.display_name || t("s2.landing.user")}
                              className="w-10 h-10 rounded-full object-cover border bg-white cursor-pointer"
                              onClick={() => openUserCard(b.user_id)}
                            />
                            <div className="min-w-0 flex-1">
                              <div
                                className="font-semibold text-slate-900 truncate cursor-pointer"
                                onClick={() => openUserCard(b.user_id)}
                              >
                                {b.display_name || t("s2.landing.user")}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono truncate">{shortId(b.user_id)}</div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {b.banned_until ? t("s2.landing.bannedUntil", { time: new Date(b.banned_until).toLocaleString(i18n.resolvedLanguage || i18n.language || "en") }) : t("s2.landing.permanent")}
                              </div>
                              {b.reason ? <div className="text-[11px] text-slate-500 mt-0.5">{t("s2.landing.banReasonDisplay", { reason: b.reason })}</div> : null}
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-2"
                              onClick={() => unbanUser(b.user_id)}
                              disabled={!canModerate || settingsBusy}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              {t("s2.landing.unban")}
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {requestsOpen ? (
        <div className="fixed inset-0 z-[65]">
          <div className="absolute inset-0 bg-black/40" onClick={() => setRequestsOpen(false)} aria-hidden="true" />
          <div className="absolute inset-0 flex items-end sm:items-center justify-center p-3">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border overflow-hidden flex flex-col max-h-[80vh]">
              <div className="px-4 py-3 border-b flex items-center justify-between shrink-0">
                <div className="font-semibold flex items-center gap-2">
                  <Bell className="w-4 h-4 text-slate-600" />
                  {t("s2.landing.micRequestsCount", { count: pendingRequests.length })}
                </div>
                <button className="text-sm text-slate-600 hover:text-slate-900" onClick={() => setRequestsOpen(false)}>
                  {t("s2.landing.close")}
                </button>
              </div>
              <div className="p-4 overflow-y-auto overscroll-contain">
                {pendingRequests.length === 0 ? (
                  <div className="text-sm text-slate-500 text-center py-4">{t("s2.landing.noPendingRequests")}</div>
                ) : (
                  <div className="space-y-2">
                    {pendingRequests.map((r) => {
                      const isMyReq = !!(user?.id && String(r.user_id) === String(user.id));
                      const canSee = canModerate || isMyReq;
                      if (!canSee) return null;

                      // Prevent duplicate UI for the target user in the requests modal
                      const isInvite = String(r.note || "").startsWith("invite|");
                      if (isInvite && isMyReq && !canModerate) return null;

                      return (
                        <div key={r.id} className="border rounded-lg p-2 bg-white">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                setRequestsOpen(false);
                                openUserCard(r.user_id);
                              }}
                              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border bg-slate-50 flex items-center justify-center cursor-pointer"
                              title={t("s2.landing.openUserCard")}
                            >
                              <img
                                src={r.requester_avatar || FALLBACK_AVATAR}
                                alt={r.requester_name || t("s2.landing.user")}
                                onError={(e) => (e.currentTarget.src = FALLBACK_AVATAR)}
                                className="w-full h-full object-cover"
                              />
                            </button>

                            <div className="min-w-0 flex-1">
                              <div
                                className="text-xs sm:text-sm font-semibold text-slate-900 truncate cursor-pointer hover:underline"
                                onClick={() => {
                                  setRequestsOpen(false);
                                  openUserCard(r.user_id);
                                }}
                              >
                                {r.requester_name || t("s2.landing.user")}
                              </div>
                              <div className="text-[10px] sm:text-[11px] text-slate-500 font-mono truncate">{shortId(r.user_id)}</div>
                            </div>

                            <span className="text-[10px] sm:text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{r.status}</span>
                          </div>

                          {(() => {
                            if (canModerate) {
                              if (isInvite) {
                                return (
                                  <div className="mt-2 text-[10px] sm:text-[11px] text-slate-500">
                                    {t("s2.landing.invitePendingReceiver")}
                                  </div>
                                );
                              }

                              return (
                                <div className="mt-2 flex gap-2">
                                  <Button size="sm" className="flex-1 gap-2 h-7 sm:h-9 text-xs sm:text-sm" onClick={() => acceptRequest(r.id)}>
                                    <CheckCircle2 className="w-3 h-3 sm:w-4 sm:h-4" />
                                    {t("s2.landing.acceptAutoSeat")}
                                  </Button>
                                  <Button size="sm" variant="outline" className="flex-1 gap-2 h-7 sm:h-9 text-xs sm:text-sm text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={() => rejectRequest(r.id)}>
                                    <XCircle className="w-3 h-3 sm:w-4 sm:h-4" />
                                    {t("s2.landing.reject")}
                                  </Button>
                                </div>
                              );
                            }

                            return <div className="mt-2 text-[10px] sm:text-[11px] text-slate-500"><span className="text-[11px] text-slate-500 font-medium tracking-wide">{t("s2.landing.waitingForApproval")}</span>…</div>;
                          })()}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {leaveRoomOpen ? (
        <div
          className="fixed inset-0 z-[90]"
          onClick={() => setLeaveRoomOpen(false)}
        >
          {/* Background */}
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />

          {/* Bottom Sheet */}
          <div className="absolute inset-0 flex items-end justify-center p-3">
            <div
              className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Title */}
              <div className="relative mb-4 text-center">
                <button
                  type="button"
                  onClick={() => setLeaveRoomOpen(false)}
                  className="absolute right-0 top-0 inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                  title={t("s2.landing.close")}
                >
                  <X className="h-4 w-4" />
                </button>

                <div className="text-lg font-bold text-slate-900">
                  {t("s2.landing.leaveRoomTitle")}
                </div>
                <div className="mt-1 text-sm text-slate-500">
                  {t("s2.landing.leaveRoomSubtitle")}
                </div>
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-between gap-4">
                {/* Share */}
                <button
                  type="button"
                  className="flex flex-1 flex-col items-center gap-1"
                  onClick={async () => {
                    try {
                      if (navigator.share) {
                        await navigator.share({
                          title: room?.title || room?.name || t("s2.landing.liveRoomDefaultTitle"),
                          text: t("s2.landing.joinMyLiveRoom"),
                          url: window.location.href,
                        });
                      } else {
                        await navigator.clipboard.writeText(window.location.href);
                      }
                    } catch (_) { }
                  }}
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-100">
                    <Share2 className="h-6 w-6 text-slate-700" />
                  </div>
                  <span className="text-xs text-slate-600">{t("s2.landing.share")}</span>
                </button>

                {/* Keep */}
                <button
                  type="button"
                  className="flex flex-1 flex-col items-center gap-1"
                  onClick={() => {
                    setLeaveRoomOpen(false);

                    setRoomData({
                      roomId: roomId,
                      name: room?.title || room?.name || t("s2.landing.liveRoomDefaultTitle"),
                    });

                    miniRoomActiveRef.current = true;
                    setMiniRoomActive(true);
                    navigate("/");
                  }}
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-100">
                    <Minimize2 className="h-6 w-6 text-slate-700" />
                  </div>
                  <span className="text-xs text-slate-600">{t("s2.landing.keep")}</span>
                </button>

                {/* Exit */}
                <button
                  type="button"
                  className="flex flex-1 flex-col items-center gap-1"
                  onClick={handleExitRoom}
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-100">
                    <Power className="h-6 w-6 text-red-600" />
                  </div>
                  <span className="text-xs font-semibold text-red-600">{t("s2.landing.exit")}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <LeaderboardModal
        open={showLeaderboard}
        onClose={() => setShowLeaderboard(false)}
        leaderboardTab={leaderboardTab}
        setLeaderboardTab={setLeaderboardTab}
        leaderboardData={leaderboardData}
        fallbackAvatar={FALLBACK_AVATAR}
      />

      {showPkModal ? (
        <div className="fixed inset-0 z-[85]">
          <div className="absolute inset-0 bg-black/50" onClick={() => setShowPkModal(false)} aria-hidden="true" />
          <div className="absolute inset-0 flex items-end sm:items-center justify-center p-3">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border overflow-hidden">
              <div className="px-4 py-3 border-b flex items-center justify-between">
                <div className="font-semibold text-lg">{t("s2.landing.startPk")}</div>
                <button className="text-sm text-slate-600 hover:text-slate-900" onClick={() => setShowPkModal(false)}>
                  {t("s2.landing.close")}
                </button>
              </div>

              <div className="p-4 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    {t("s2.landing.pkModeLabel")}
                  </label>
                  <select
                    className="w-full border rounded-lg px-3 py-2 text-sm"
                    value={pkMode}
                    onChange={(e) => {
                      setPkMode(e.target.value);
                      setPkSeatsA([]);
                      setPkSeatsB([]);
                      setPkSeatA("");
                      setPkSeatB("");
                    }}
                  >
                    <option value="1v1">{t("s2.landing.pkMode1v1")}</option>
                    <option value="2v2">{t("s2.landing.pkMode2v2")}</option>
                    <option value="3v3">{t("s2.landing.pkMode3v3")}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">{t("s2.landing.sideASeatsLabel")}</label>

                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {occupiedPkEligibleSeats.map((s) => {
                      const seatId = String(s.seat_no);
                      const selected = pkSeatsA.includes(seatId);
                      const blocked = pkSeatsB.includes(seatId);

                      return (
                        <button
                          key={s.seat_no}
                          type="button"
                          disabled={blocked}
                          onClick={() => togglePkSeat("A", seatId)}
                          className={`w-full flex items-center gap-3 rounded-xl border px-3 py-2 text-left ${selected
                            ? "border-fuchsia-400 bg-fuchsia-50"
                            : blocked
                              ? "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                            }`}
                        >
                          <img
                            src={s.occupant?.avatar_url || FALLBACK_AVATAR}
                            alt={s.occupant?.display_name || s.occupant?.name || t("s2.landing.user")}
                            className="w-10 h-10 rounded-full object-cover"
                          />

                          <div className="min-w-0">
                            <div className="font-medium truncate">
                              {s.occupant?.display_name || s.occupant?.name || t("s2.landing.user")}
                            </div>
                            <div className="text-xs text-slate-500">
                              {t("s2.landing.seatPlain", { number: s.seat_no })}
                            </div>
                          </div>

                          {selected ? (
                            <div className="ml-auto text-[11px] font-bold text-fuchsia-600">
                              {t("s2.landing.selected")}
                            </div>
                          ) : null}
                        </button>
                      );
                    })}

                    {occupiedPkEligibleSeats.length === 0 && (
                      <div className="text-sm text-slate-500 italic">{t("s2.landing.noAvailableSeats")}</div>
                    )}
                  </div>

                  <div className="mt-2 text-xs text-fuchsia-600">
                    {t("s2.landing.selectedCount", { current: pkSeatsA.length, total: getRequiredPkTeamSize(pkMode) })}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">{t("s2.landing.sideBSeatsLabel")}</label>

                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {occupiedPkEligibleSeats.map((s) => {
                      const seatId = String(s.seat_no);
                      const selected = pkSeatsB.includes(seatId);
                      const blocked = pkSeatsA.includes(seatId);

                      return (
                        <button
                          key={s.seat_no}
                          type="button"
                          disabled={blocked}
                          onClick={() => togglePkSeat("B", seatId)}
                          className={`w-full flex items-center gap-3 rounded-xl border px-3 py-2 text-left ${selected
                            ? "border-sky-400 bg-sky-50"
                            : blocked
                              ? "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                            }`}
                        >
                          <img
                            src={s.occupant?.avatar_url || FALLBACK_AVATAR}
                            alt={s.occupant?.display_name || s.occupant?.name || t("s2.landing.user")}
                            className="w-10 h-10 rounded-full object-cover"
                          />

                          <div className="min-w-0">
                            <div className="font-medium truncate">
                              {s.occupant?.display_name || s.occupant?.name || t("s2.landing.user")}
                            </div>
                            <div className="text-xs text-slate-500">
                              {t("s2.landing.seatPlain", { number: s.seat_no })}
                            </div>
                          </div>

                          {selected && (
                            <div className="ml-auto text-[11px] font-bold text-sky-600">
                              {t("s2.landing.selected")}
                            </div>
                          )}
                        </button>
                      );
                    })}

                    {occupiedPkEligibleSeats.length === 0 && (
                      <div className="text-sm text-slate-500 italic">{t("s2.landing.noAvailableSeats")}</div>
                    )}
                  </div>

                  <div className="mt-2 text-xs text-sky-600">
                    {t("s2.landing.selectedCount", { current: pkSeatsB.length, total: getRequiredPkTeamSize(pkMode) })}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">{t("s2.landing.durationMinutesLabel")}</label>
                  <Input
                    type="number"
                    value={pkDuration}
                    onChange={(e) => setPkDuration(Number(e.target.value))}
                    min={1}
                    max={60}
                  />
                </div>

                <div className="flex gap-2 mt-6">
                  <Button variant="outline" className="flex-1" onClick={() => setShowPkModal(false)}>
                    {t("s2.landing.cancel")}
                  </Button>
                  <Button className="flex-1 bg-purple-500 hover:bg-purple-600 text-white" onClick={handleCreatePk} disabled={pkBusy}>
                    {pkBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    {t("s2.landing.start")}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {pkResultOpen && pkResultData ? (
        <div className="fixed inset-0 z-[90]">
          <div
            className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => setPkResultOpen(false)}
            aria-hidden="true"
          />

          <div className="absolute inset-0 flex items-center justify-center p-3 sm:p-4">
            <div className="w-full max-w-xl overflow-hidden rounded-[30px] border border-white/70 bg-gradient-to-br from-white via-slate-50 to-slate-100 shadow-[0_25px_80px_rgba(15,23,42,0.28)]">
              <div className="border-b border-slate-200/80 bg-white/70 px-4 py-4 sm:px-6 sm:py-5">
                <div className="text-center text-xl sm:text-2xl font-black tracking-tight text-slate-900">
                  {t("s2.landing.pkResult")}
                </div>
              </div>

              <div className="p-4 sm:p-6 space-y-5">
                <div className="text-center">
                  {pkResultData.winnerSide === "draw" ? (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-gradient-to-b from-white to-slate-100 px-4 py-2 text-sm sm:text-base font-black tracking-wide text-slate-600 shadow-[0_6px_18px_rgba(148,163,184,0.15)]">
                      <span className="relative inline-flex h-4 w-4 items-center justify-center">
                        <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,1),rgba(226,232,240,0.9)_60%,rgba(148,163,184,0.6)_100%)]" />
                        <span className="relative h-[2px] w-2 rounded-full bg-slate-500" />
                      </span>
                      <span>{t("s2.landing.drawUpper")}</span>
                    </div>
                  ) : (
                    <div
                      className={`inline-flex items-center rounded-full px-4 py-2 text-base sm:text-lg font-black shadow-sm border ${pkResultData.winnerSide === "A"
                        ? "border-fuchsia-200 bg-fuchsia-50 text-fuchsia-700"
                        : "border-cyan-200 bg-cyan-50 text-cyan-700"
                        }`}
                    >
                      {t("s2.landing.winnerSide", { side: pkResultData.winnerSide })}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  <div
                    className={`rounded-3xl px-4 py-4 text-center border ${pkResultData.winnerSide === "A"
                      ? "border-fuchsia-300 bg-gradient-to-br from-fuchsia-50 via-white to-fuchsia-100/80 shadow-[0_12px_35px_rgba(245,158,11,0.18)]"
                      : pkResultData.winnerSide === "draw"
                        ? "border-fuchsia-200/70 bg-gradient-to-br from-fuchsia-50 via-white to-fuchsia-100/60 shadow-sm"
                        : "border-slate-200 bg-gradient-to-br from-slate-50 via-white to-slate-100 shadow-[0_6px_18px_rgba(148,163,184,0.12)]"
                      }`}
                  >
                    <div className="mb-2 flex items-center justify-center">
                      {pkResultData.winnerSide === "A" ? (
                        <span className="inline-flex items-center gap-2 rounded-full border border-fuchsia-200/80 bg-white/90 px-3 py-1.5 shadow-sm">
                          <span className="relative inline-flex h-6 w-6 items-center justify-center">
                            <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,248,220,0.98),rgba(253,224,71,0.9)_35%,rgba(245,158,11,0.85)_72%,rgba(180,83,9,0.7)_100%)] shadow-[0_3px_10px_rgba(245,158,11,0.28)]" />
                            <span className="absolute inset-[2px] rounded-full bg-[linear-gradient(180deg,rgba(255,255,255,0.75),rgba(255,255,255,0.08))]" />
                            <span className="relative flex translate-y-[1px] items-end justify-center gap-[2px]">
                              <span className="h-[8px] w-[4px] rounded-b-[1px] rounded-t-[3px] bg-[linear-gradient(180deg,#fff7cc,#facc15_58%,#d97706)] shadow-[0_1px_2px_rgba(0,0,0,0.18)]" />
                              <span className="h-[11px] w-[5px] rounded-b-[1px] rounded-t-[4px] bg-[linear-gradient(180deg,#fff7cc,#fbbf24_58%,#d97706)] shadow-[0_1px_2px_rgba(0,0,0,0.18)]" />
                              <span className="h-[8px] w-[4px] rounded-b-[1px] rounded-t-[3px] bg-[linear-gradient(180deg,#fff7cc,#facc15_58%,#d97706)] shadow-[0_1px_2px_rgba(0,0,0,0.18)]" />
                            </span>
                            <span className="absolute left-[5px] top-[5px] h-[2px] w-[2px] rounded-full bg-white/90 blur-[0.5px]" />
                          </span>

                          <span className="text-[10px] sm:text-xs font-black uppercase tracking-[0.18em] text-fuchsia-700">
                            {t("s2.landing.winner")}
                          </span>
                        </span>
                      ) : pkResultData.winnerSide === "draw" ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-200 bg-white px-3 py-1 text-[10px] sm:text-xs font-black uppercase tracking-[0.18em] text-fuchsia-700">
                          <span>🤝</span>
                          <span>{t("s2.landing.draw")}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[10px] sm:text-xs font-black uppercase tracking-[0.18em] text-slate-400 shadow-none">
                          <span className="relative inline-flex h-6 w-6 items-center justify-center">
                            <span className="absolute top-[1px] left-1/2 h-[6px] w-[8px] -translate-x-1/2 rounded-b-[4px] bg-[linear-gradient(180deg,#a855f7,#7c3aed)]" />
                            <span className="absolute top-[4px] left-1/2 h-[3px] w-[3px] -translate-x-1/2 rounded-full bg-white/80" />
                            <span className="absolute bottom-[1px] left-1/2 h-[14px] w-[14px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.98),rgba(250,250,250,0.95)_12%,rgba(253,224,71,0.96)_34%,rgba(250,204,21,0.88)_62%,rgba(202,138,4,0.82)_100%)] shadow-[0_3px_8px_rgba(234,179,8,0.16)]" />
                            <span className="absolute bottom-[5px] left-1/2 h-[6px] w-[6px] -translate-x-1/2 rounded-full border border-white/50 bg-white/18" />
                            <span className="absolute bottom-[6px] left-1/2 h-[1.5px] w-[1.5px] -translate-x-1/2 rounded-full bg-white/90 blur-[0.4px]" />
                          </span>

                          <span>{t("s2.landing.runnerUp")}</span>
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.22em] text-fuchsia-700">
                      {t("s2.landing.sideA")}
                    </div>

                    <div className="mt-2 text-3xl sm:text-4xl font-black tracking-tight text-fuchsia-600">
                      {pkResultData.scoreA}
                    </div>
                  </div>

                  <div
                    className={`rounded-3xl px-4 py-4 text-center border ${pkResultData.winnerSide === "B"
                      ? "border-cyan-300 bg-gradient-to-br from-cyan-50 via-white to-cyan-100/80 shadow-[0_12px_35px_rgba(245,158,11,0.18)]"
                      : pkResultData.winnerSide === "draw"
                        ? "border-cyan-200/70 bg-gradient-to-br from-cyan-50 via-white to-cyan-100/60 shadow-sm"
                        : "border-slate-200 bg-gradient-to-br from-slate-50 via-white to-slate-100 shadow-[0_6px_18px_rgba(148,163,184,0.12)]"
                      }`}
                  >
                    <div className="mb-2 flex items-center justify-center">
                      {pkResultData.winnerSide === "B" ? (
                        <span className="inline-flex items-center gap-2 rounded-full border border-cyan-200/80 bg-white/90 px-3 py-1.5 shadow-sm">
                          <span className="relative inline-flex h-6 w-6 items-center justify-center">
                            <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,248,220,0.98),rgba(253,224,71,0.9)_35%,rgba(245,158,11,0.85)_72%,rgba(180,83,9,0.7)_100%)] shadow-[0_3px_10px_rgba(245,158,11,0.28)]" />
                            <span className="absolute inset-[2px] rounded-full bg-[linear-gradient(180deg,rgba(255,255,255,0.75),rgba(255,255,255,0.08))]" />
                            <span className="relative flex translate-y-[1px] items-end justify-center gap-[2px]">
                              <span className="h-[8px] w-[4px] rounded-b-[1px] rounded-t-[3px] bg-[linear-gradient(180deg,#fff7cc,#facc15_58%,#d97706)] shadow-[0_1px_2px_rgba(0,0,0,0.18)]" />
                              <span className="h-[11px] w-[5px] rounded-b-[1px] rounded-t-[4px] bg-[linear-gradient(180deg,#fff7cc,#fbbf24_58%,#d97706)] shadow-[0_1px_2px_rgba(0,0,0,0.18)]" />
                              <span className="h-[8px] w-[4px] rounded-b-[1px] rounded-t-[3px] bg-[linear-gradient(180deg,#fff7cc,#facc15_58%,#d97706)] shadow-[0_1px_2px_rgba(0,0,0,0.18)]" />
                            </span>
                            <span className="absolute left-[5px] top-[5px] h-[2px] w-[2px] rounded-full bg-white/90 blur-[0.5px]" />
                          </span>

                          <span className="text-[10px] sm:text-xs font-black uppercase tracking-[0.18em] text-cyan-700">
                            {t("s2.landing.winner")}
                          </span>
                        </span>
                      ) : pkResultData.winnerSide === "draw" ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-200 bg-white px-3 py-1 text-[10px] sm:text-xs font-black uppercase tracking-[0.18em] text-cyan-700">
                          <span>🤝</span>
                          <span>{t("s2.landing.draw")}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[10px] sm:text-xs font-black uppercase tracking-[0.18em] text-slate-400 shadow-none">
                          <span className="relative inline-flex h-6 w-6 items-center justify-center">
                            <span className="absolute top-[1px] left-1/2 h-[6px] w-[8px] -translate-x-1/2 rounded-b-[4px] bg-[linear-gradient(180deg,#a855f7,#7c3aed)]" />
                            <span className="absolute top-[4px] left-1/2 h-[3px] w-[3px] -translate-x-1/2 rounded-full bg-white/80" />
                            <span className="absolute bottom-[1px] left-1/2 h-[14px] w-[14px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.98),rgba(250,250,250,0.95)_12%,rgba(253,224,71,0.96)_34%,rgba(250,204,21,0.88)_62%,rgba(202,138,4,0.82)_100%)] shadow-[0_3px_8px_rgba(234,179,8,0.16)]" />
                            <span className="absolute bottom-[5px] left-1/2 h-[6px] w-[6px] -translate-x-1/2 rounded-full border border-white/50 bg-white/18" />
                            <span className="absolute bottom-[6px] left-1/2 h-[1.5px] w-[1.5px] -translate-x-1/2 rounded-full bg-white/90 blur-[0.4px]" />
                          </span>

                          <span>{t("s2.landing.runnerUp")}</span>
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.22em] text-cyan-700">
                      {t("s2.landing.sideB")}
                    </div>

                    <div className="mt-2 text-3xl sm:text-4xl font-black tracking-tight text-cyan-600">
                      {pkResultData.scoreB}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:gap-4 text-left">
                  <div className="rounded-3xl border border-fuchsia-100 bg-white/80 p-3 sm:p-4 shadow-sm">
                    <div className="mb-3 border-b border-fuchsia-100 pb-2 text-sm sm:text-base font-black text-fuchsia-700">
                      {t("s2.landing.sideAPlayers")}
                    </div>

                    <div className="space-y-2.5">
                      {(pkResultData.sideAPlayers || []).length > 0 ? (
                        (pkResultData.sideAPlayers || []).map((p, idx) => (
                          <div
                            key={`result-a-${p.user_id || idx}`}
                            className="flex items-center gap-2.5 rounded-2xl border border-slate-100 bg-white px-2.5 py-2 shadow-sm"
                          >
                            <div className="relative shrink-0">
                              <img
                                src={p.avatar_url || FALLBACK_AVATAR}
                                alt={p.display_name || t("s2.landing.user")}
                                className="w-10 h-10 rounded-full object-cover ring-2 ring-white shadow-sm"
                              />

                              {pkResultData.winnerSide === "A" ? (
                                <span className="absolute -top-1 -right-1 inline-flex h-4 w-4 items-center justify-center rounded-full border border-amber-200/80 bg-[radial-gradient(circle_at_30%_30%,rgba(255,248,220,1),rgba(253,224,71,0.95)_40%,rgba(245,158,11,0.85)_80%)] shadow-[0_3px_6px_rgba(245,158,11,0.25)]">
                                  <span className="relative flex items-end justify-center gap-[1px] translate-y-[0.5px]">
                                    <span className="h-[4px] w-[2px] rounded-t-[2px] bg-[linear-gradient(180deg,#fff7cc,#facc15_60%,#d97706)]" />
                                    <span className="h-[6px] w-[2.5px] rounded-t-[3px] bg-[linear-gradient(180deg,#fff7cc,#fbbf24_60%,#d97706)]" />
                                    <span className="h-[4px] w-[2px] rounded-t-[2px] bg-[linear-gradient(180deg,#fff7cc,#facc15_60%,#d97706)]" />
                                  </span>
                                </span>
                              ) : pkResultData.winnerSide === "draw" ? null : (
                                <span className="absolute -top-1 -right-1 inline-flex h-4 w-4 items-center justify-center rounded-full border border-slate-200 bg-white shadow-[0_3px_6px_rgba(148,163,184,0.14)]">
                                  <span className="absolute top-[1px] left-1/2 h-[3px] w-[5px] -translate-x-1/2 rounded-b-[2px] bg-[linear-gradient(180deg,#a855f7,#7c3aed)]" />
                                  <span className="absolute bottom-[1px] left-1/2 h-[8px] w-[8px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,1),rgba(254,240,138,0.95)_32%,rgba(250,204,21,0.88)_64%,rgba(202,138,4,0.78)_100%)]" />
                                  <span className="absolute bottom-[4px] left-1/2 h-[2px] w-[2px] -translate-x-1/2 rounded-full border border-white/60 bg-white/15" />
                                </span>
                              )}
                            </div>

                            <div className="min-w-0">
                              <div className="truncate text-sm sm:text-[15px] font-bold text-slate-800">
                                {p.display_name || t("s2.landing.user")}
                              </div>
                              <div className="text-xs sm:text-sm text-slate-500 font-medium">
                                {t("s2.landing.seatNumber", { number: p.seat_no })}
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-400 italic">
                          {t("s2.landing.noPlayer")}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="rounded-3xl border border-cyan-100 bg-white/80 p-3 sm:p-4 shadow-sm">
                    <div className="mb-3 border-b border-cyan-100 pb-2 text-sm sm:text-base font-black text-cyan-700">
                      {t("s2.landing.sideBPlayers")}
                    </div>

                    <div className="space-y-2.5">
                      {(pkResultData.sideBPlayers || []).length > 0 ? (
                        (pkResultData.sideBPlayers || []).map((p, idx) => (
                          <div
                            key={`result-b-${p.user_id || idx}`}
                            className="flex items-center gap-2.5 rounded-2xl border border-slate-100 bg-white px-2.5 py-2 shadow-sm"
                          >
                            <div className="relative shrink-0">
                              <img
                                src={p.avatar_url || FALLBACK_AVATAR}
                                alt={p.display_name || t("s2.landing.user")}
                                className="w-10 h-10 rounded-full object-cover ring-2 ring-white shadow-sm"
                              />

                              {pkResultData.winnerSide === "B" ? (
                                <span className="absolute -top-1 -right-1 inline-flex h-4 w-4 items-center justify-center rounded-full border border-amber-200/80 bg-[radial-gradient(circle_at_30%_30%,rgba(255,248,220,1),rgba(253,224,71,0.95)_40%,rgba(245,158,11,0.85)_80%)] shadow-[0_3px_6px_rgba(245,158,11,0.25)]">
                                  <span className="relative flex items-end justify-center gap-[1px] translate-y-[0.5px]">
                                    <span className="h-[4px] w-[2px] rounded-t-[2px] bg-[linear-gradient(180deg,#fff7cc,#facc15_60%,#d97706)]" />
                                    <span className="h-[6px] w-[2.5px] rounded-t-[3px] bg-[linear-gradient(180deg,#fff7cc,#fbbf24_60%,#d97706)]" />
                                    <span className="h-[4px] w-[2px] rounded-t-[2px] bg-[linear-gradient(180deg,#fff7cc,#facc15_60%,#d97706)]" />
                                  </span>
                                </span>
                              ) : pkResultData.winnerSide === "draw" ? null : (
                                <span className="absolute -top-1 -right-1 inline-flex h-4 w-4 items-center justify-center rounded-full border border-slate-200 bg-white shadow-[0_3px_6px_rgba(148,163,184,0.14)]">
                                  <span className="absolute top-[1px] left-1/2 h-[3px] w-[5px] -translate-x-1/2 rounded-b-[2px] bg-[linear-gradient(180deg,#a855f7,#7c3aed)]" />
                                  <span className="absolute bottom-[1px] left-1/2 h-[8px] w-[8px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,1),rgba(254,240,138,0.95)_32%,rgba(250,204,21,0.88)_64%,rgba(202,138,4,0.78)_100%)]" />
                                  <span className="absolute bottom-[4px] left-1/2 h-[2px] w-[2px] -translate-x-1/2 rounded-full border border-white/60 bg-white/15" />
                                </span>
                              )}
                            </div>

                            <div className="min-w-0">
                              <div className="truncate text-sm sm:text-[15px] font-bold text-slate-800">
                                {p.display_name || t("s2.landing.user")}
                              </div>
                              <div className="text-xs sm:text-sm text-slate-500 font-medium">
                                {t("s2.landing.seatNumber", { number: p.seat_no })}
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-400 italic">
                          {t("s2.landing.noPlayer")}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex gap-3 pt-1">
                  <Button
                    variant="outline"
                    className="flex-1 rounded-2xl border-slate-300 bg-white py-2.5 text-slate-800 hover:bg-slate-50"
                    onClick={() => setPkResultOpen(false)}
                  >
                    {t("s2.landing.close")}
                  </Button>

                  {canModerate ? (
                    <Button
                      className="flex-1 rounded-2xl bg-gradient-to-r from-violet-500 to-fuchsia-500 py-2.5 text-white shadow-sm hover:from-violet-600 hover:to-fuchsia-600"
                      onClick={() => {
                        setPkResultOpen(false);
                        setShowPkModal(true);
                      }}
                    >
                      {t("s2.landing.startNewRound")}
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {giftPanelOpen && (
        <div className="fixed inset-0 z-[100]">
          <div
            className="absolute inset-0 bg-black/30"
            onClick={() => setGiftPanelOpen(false)}
            aria-hidden="true"
          />

          <div className="absolute left-0 right-0 bottom-0 z-[101] bg-white rounded-t-3xl shadow-2xl border-t max-h-[85vh] sm:max-h-[80vh] overflow-hidden max-w-2xl mx-auto flex flex-col">
            <div className="mx-auto mt-2 mb-2 h-1.5 w-12 rounded-full bg-gray-300 shrink-0" />

            <div className="h-full flex flex-col overflow-hidden">
              <GiftPanel
                recipientId={giftTargetMode === "single" ? (giftSelectedRecipient?.id || null) : null}
                recipientName={giftSelectedRecipient?.name || giftTarget?.name || giftTarget?.username || t("s2.landing.user")}
                onClose={() => setGiftPanelOpen(false)}
                onGiftSent={handleRoomGiftSend}
                targetMode={giftTargetMode}
                quantity={giftQuantity}
                setQuantity={setGiftQuantity}
                roomUsers={giftPanelUsers}
                hostUser={hostUser}
                selectedRecipient={giftSelectedRecipient}
                onRecipientChange={({ mode, user }) => {
                  const nextMode = resolveGiftTargetMode(mode, user);

                  setGiftTargetMode(nextMode);
                  setGiftSelectedRecipient(user || null);
                  setGiftTarget(nextMode === "single" ? user || null : null);
                }}
                onOpenUserCard={(userId) => {
                  if (userId === 'mic_users_virtual' || userId === 'all_users_virtual') return;
                  setGiftPanelOpen(false);
                  openUserCard(userId);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
