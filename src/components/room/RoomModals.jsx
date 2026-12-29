import ContentShareDialog from '@/components/ContentShareDialog';
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import PeopleInRoomModal from "@/components/room/PeopleInRoomModal";
import MicRequestsModal from "@/components/room/MicRequestsModal";
import PkModal, { PkResultCardModal } from "@/components/room/PkModal";
import UserCardModal from "@/components/room/UserCardModal";
import VoiceEffectsPanel from "@/components/room/VoiceEffectsPanel";
import { ROOM_VIDEO_BACKGROUND_URLS } from "@/lib/mediaStorageAssets";
import { VOICE_FILTERS } from "@/lib/voiceFilters";
import LeaderboardModal from "@/components/LeaderboardModal";
import { Button } from "@/components/ui/button";
import {
  Loader2,
  Mic,
  MicOff,
  CheckCircle2,
  RefreshCw,
  Settings,
  ImageIcon,
  X,
  Minimize2,
  Power,
  Share2,
  Megaphone,
  Link2,
  Copy,
  Check,
  ShieldCheck,
  ShieldOff,
  Lock,
  Unlock,
} from "lucide-react";
import BusinessIdentitySelector from "@/components/business/BusinessIdentitySelector";
import { supabase } from "@/lib/supabaseClient";
import {
  isRoomActivelyLocked,
  isValidFourDigitPin,
  roomLockError,
  sanitizeFourDigitPin,
} from "@/lib/roomLockRequest";
import {
  ALLOWED_MIC_COUNT_OPTIONS,
  ROOM_MIC_PLANS,
  getEffectiveRoomMicPlan,
  normalizeAllowedMicCount,
  roomMicPlanError,
  subscribeRoomMicPlan,
} from "@/lib/roomMicPlans";

const FALLBACK_AVATAR =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
    <rect width="128" height="128" rx="64" fill="#f1f5f9"/>
    <circle cx="64" cy="52" r="22" fill="#cbd5e1"/>
    <path d="M24 112c8-22 28-34 40-34s32 12 40 34" fill="#cbd5e1"/>
  </svg>`);

const ROOM_BACKGROUND_PRESETS = [
  { id: "stars", type: "image", url: "/room-backgrounds/stars.webp", vip: false },
  { id: "soft", type: "image", url: "/room-backgrounds/soft.webp", vip: false },
  { id: "nature", type: "image", url: "/room-backgrounds/nature.webp", vip: false },
  { id: "abstract", type: "image", url: "/room-backgrounds/abstract.webp", vip: false },
  { id: "softpink", type: "image", url: "/room-backgrounds/softpink.webp", vip: false },
  { id: "dark", type: "image", url: "/room-backgrounds/dark.webp", vip: false },
  { id: "romantic", type: "video", url: ROOM_VIDEO_BACKGROUND_URLS.romantic, vip: true },
  { id: "vip", type: "video", url: ROOM_VIDEO_BACKGROUND_URLS.vip, vip: true },
  { id: "neon", type: "video", url: ROOM_VIDEO_BACKGROUND_URLS.neon, vip: true },
  { id: "luxury", type: "video", url: ROOM_VIDEO_BACKGROUND_URLS.luxury, vip: true },
];

const ROOM_CATEGORIES = [
  "general",
  "music",
  "chat",
  "gaming",
  "qa",
  "events",
  "study",
  "vip",
];

function isVideoMediaUrl(url) {
  return /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(String(url || ""));
}

export default function RoomModals({
  // Background / Room sync callbacks
  onBackgroundChanged,
  onRoomUpdated,
  onUpdateRoomSettings,
  onSetMicMode,
  onSetRoomPin,
  onCreateDirectInvite,
  onRevokeDirectInvites,

  // PeopleInRoomModal
  showPeople,
  setShowPeople,
  currentPeopleRanked,
  openUserCard,
  appearanceMap = {},

  // seatMenu modal
  seatMenuOpen,
  closeSeatMenu,
  effectiveSeats,
  user,
  seatMenuSeatNo,
  setSeatMenuSeatNo,
  canModerate,
  canManageSettings,
  isRoomAdmin = false,
  isStaff = false,
  roomRole = null,
  micMode = "requests",
  toggleMicMute,
  isMicMuted = false,
  micChangePending = false,
  leaveMySeat,
  inviteOnlyMode,
  setInviteOnlyMode,
  setInviteTargetUserId,
  inviteOpen,
  setInviteOpen,
  takeMicSeat,
  moveMicSeat,
  setSeatLocked,
  seatMenuSeatLocked,
  activeParticipants,
  inviteUserToMic,
  toast,
  toastSuccess,
  handleClearChat,
  onLockRoom,
  onUnlockRoom,

  // showSettings modal
  showSettings,
  closeSettings,
  setRoom,
  onToggleChat,
  settingsTab,
  setSettingsTab,
  handleResetMicGiftCounters,
  openBansTab,
  room,
  isOwner,
  isVIP,
  hasAnimatedBackgroundAccess,
  roomAvatarInputRef,
  handleRoomAvatarUpload,
  roomAvatarUploading,
  roomAvatarVipInputRef,
  handleRoomAvatarVipUpload,
  roomAvatarVipUploading,
  roomBackgroundInputRef,
  handleRoomBackgroundUpload,
  roomBackgroundVipInputRef,
  handleRoomBackgroundVipUpload,
  roomBackgroundUploading,
  loadingBans,
  bannedList,
  setBannedList,
  settingsBusy,
  fetchBans,
  mountedRef,
  unbanUser,

  // MicRequestsModal
  requestsOpen,
  setRequestsOpen,
  pendingRequests,
  acceptRequest,
  rejectRequest,
  cancelMyMicRequest,

  // leaveRoom / minimize modal
  leaveRoomOpen,
  setLeaveRoomOpen,
  onMinimize,
  roomId,
  setRoomData,
  miniRoomActiveRef,
  setMiniRoomActive,
  navigate,
  handleExitRoom,

  // LeaderboardModal
  showLeaderboard,
  setShowLeaderboard,
  leaderboardTab,
  setLeaderboardTab,
  leaderboardData,

  // PkModal
  showPkModal,
  setShowPkModal,
  pkBusy,
  pkError,
  pkMode,
  setPkMode,
  pkSeatsA,
  setPkSeatsA,
  pkSeatsB,
  setPkSeatsB,
  pkSeatA,
  setPkSeatA,
  pkSeatB,
  setPkSeatB,
  pkDuration,
  setPkDuration,
  occupiedPkEligibleSeats,
  togglePkSeat,
  getRequiredPkTeamSize,
  handleCreatePk,

  // PK Result modal
  pkResultOpen,
  pkResultData,
  setPkResultOpen,
  setPkResultData,

  // UserCardModal
  hostUser,
  isUserCardOpen,
  closeUserCard,
  cardLoading,
  selectedUserProfile,
  selectedUserId,
  selectedUserIsMod,
  isSelfCard,
  canShowOwnerTools,
  targetMutedActive,
  moderatorsMap,
  mentionUser,
  openGiftPanelForUser,
  goToProfilePage,
  onMessageUser,
  removeFromMic,
  muteUser,
  unmuteUser,
  openKickConfirm,
  openBanConfirm,
  assignModerator,
  removeModerator,
  setSeatMenuOpen,
  activeFilter = "none",
  changeVoiceFilter = null,
  userCoins = 0,
  onCoinsUpdated = null,
}) {
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();
  const locale = i18n.resolvedLanguage || i18n.language || undefined;
  const showSuccessToast = toastSuccess || toast;

  const effectiveCanManageSettings =
    typeof canManageSettings === "boolean"
      ? canManageSettings
      : Boolean(
          isOwner ||
            isRoomAdmin ||
            isStaff ||
            String(roomRole || "").toLowerCase() === "admin"
        );
  const hasAnimatedBgRight = Boolean(isVIP || hasAnimatedBackgroundAccess);
  const isActivelyLocked = isRoomActivelyLocked(room);

  const [shareOpen, setShareOpen] = useState(false);
  const [lockPin, setLockPin] = useState("");
  const [lockActionBusy, setLockActionBusy] = useState(false);
  const [voiceFiltersModalOpen, setVoiceFiltersModalOpen] = useState(false);

  const isOnMySeat = Boolean(
    (effectiveSeats || []).some((s) => user?.id && String(s.user_id) === String(user.id))
  );
  useEffect(() => {
    if (!seatMenuOpen || !isOnMySeat) {
      setVoiceFiltersModalOpen(false);
    }
  }, [seatMenuOpen, isOnMySeat]);

  // Direct Invite Link state
  const [directInviteLink, setDirectInviteLink] = useState("");
  const [directInviteExpiresAt, setDirectInviteExpiresAt] = useState(null);
  const [directInviteBusy, setDirectInviteBusy] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);

  // Controlled Room Settings form state
  const [titleInput, setTitleInput] = useState("");
  const [topicInput, setTopicInput] = useState("");
  const [descriptionInput, setDescriptionInput] = useState("");
  const [categoryInput, setCategoryInput] = useState("general");
  const [visibilityInput, setVisibilityInput] = useState("public");
  const [maxMicsInput, setMaxMicsInput] = useState(6);
  const [micModeInput, setMicModeInput] = useState("requests");
  const [welcomeInput, setWelcomeInput] = useState("");
  const [savingGeneral, setSavingGeneral] = useState(false);
  const [micPlanBillingCycle, setMicPlanBillingCycle] = useState("monthly");
  const [micPlanBusy, setMicPlanBusy] = useState(false);
  const [micPlanErrorMsg, setMicPlanErrorMsg] = useState("");
  const [micPlanNeedsCoins, setMicPlanNeedsCoins] = useState(false);
  const effectiveMicPlan = getEffectiveRoomMicPlan(room);

  // Moderators & Media states
  const [moderatorsList, setModeratorsList] = useState([]);
  const [moderatorsLoading, setModeratorsLoading] = useState(false);
  const [roomAvatarFailed, setRoomAvatarFailed] = useState(false);
  const [roomBackgroundPreviewFailed, setRoomBackgroundPreviewFailed] = useState(false);
  const [failedPresetIds, setFailedPresetIds] = useState({});
  const [showBackgroundGallery, setShowBackgroundGallery] = useState(false);
  const [selectedBackgroundPreset, setSelectedBackgroundPreset] = useState(null);
  const [applyingBackgroundPreset, setApplyingBackgroundPreset] = useState(false);
  const [randomAutoPlay, setRandomAutoPlay] = useState(false);
  const randomIntervalRef = useRef(null);

  // Styled in-app confirm dialog state (replaces native confirm dialogs)
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const roomTitleValue = String(room?.title || room?.name || "");
  const roomTopicValue = String(room?.topic || "");
  const roomDescriptionValue = String(room?.description || "");
  const roomCategoryValue = String(room?.category || "general");
  const roomVisibilityValue = room?.visibility === "hidden" ? "hidden" : "public";
  const roomMaxMicsValue = normalizeAllowedMicCount(room?.max_mics, 6);
  const roomMicModeValue = room?.mic_mode === "open" ? "open" : "requests";
  const roomWelcomeValue = String(room?.welcome_message ?? "");

  // Synchronize controlled settings form whenever modal opens or room data updates
  useEffect(() => {
    if (!showSettings || !room?.id) return;
    setTitleInput(roomTitleValue);
    setTopicInput(roomTopicValue);
    setDescriptionInput(roomDescriptionValue);
    setCategoryInput(roomCategoryValue);
    setVisibilityInput(roomVisibilityValue);
    setMaxMicsInput(roomMaxMicsValue);
    setMicModeInput(roomMicModeValue);
    setWelcomeInput(roomWelcomeValue);
    setRoomAvatarFailed(false);
  }, [
    showSettings,
    room?.id,
    roomTitleValue,
    roomTopicValue,
    roomDescriptionValue,
    roomCategoryValue,
    roomVisibilityValue,
    roomMaxMicsValue,
    roomMicModeValue,
    roomWelcomeValue,
  ]);

  useEffect(() => {
    setRoomAvatarFailed(false);
  }, [room?.avatar_url]);

  const previewBackgroundUrl = selectedBackgroundPreset?.url || room?.background_url;
  useEffect(() => {
    setRoomBackgroundPreviewFailed(false);
  }, [previewBackgroundUrl]);

  useEffect(() => {
    if (!showBackgroundGallery && randomAutoPlay) {
      clearInterval(randomIntervalRef.current);
      setRandomAutoPlay(false);
    }
  }, [showBackgroundGallery, randomAutoPlay]);

  useEffect(() => {
    return () => {
      if (randomIntervalRef.current) clearInterval(randomIntervalRef.current);
    };
  }, []);

  const saveRoomSettingsPatch = async (patch, successMessage) => {
    if (!effectiveCanManageSettings || !room?.id) return false;
    try {
      let updatedRoom = null;
      if (typeof onUpdateRoomSettings === "function") {
        updatedRoom = await onUpdateRoomSettings(patch);
      } else {
        const { data, error } = await supabase.rpc("update_live_room_settings_secure", {
          p_room_id: room.id,
          p_patch: patch,
        });
        if (error) throw error;
        if (data?.success === false) {
          throw new Error(data?.error || t("s2.roomModals.actionFailed"));
        }
        updatedRoom = data?.room || patch;
        if (patch.mic_mode && typeof onSetMicMode === "function") {
          await onSetMicMode(patch.mic_mode).catch(() => {});
        }
        setRoom?.((prev) => (prev ? { ...prev, ...updatedRoom } : prev));
        onRoomUpdated?.(updatedRoom);
      }

      if (patch.background_url) {
        await onBackgroundChanged?.(patch.background_url);
      }
      if (successMessage) {
        showSuccessToast?.(successMessage, 1400);
      }
      return updatedRoom || true;
    } catch (err) {
      toast?.(err?.message || t("s2.roomModals.actionFailed"), 1600);
      return false;
    }
  };

  const handleSaveGeneralSettings = async () => {
    if (!effectiveCanManageSettings || !room?.id || savingGeneral) return;
    const cleanTitle = titleInput.trim();
    if (!cleanTitle) {
      toast?.(t("s2.roomModals.roomNameEmpty"), 1400);
      return;
    }
    if (cleanTitle.length > 50) {
      toast?.(t("s2.roomModals.roomNameTooLong"), 1400);
      return;
    }
    const clampedMics = normalizeAllowedMicCount(maxMicsInput, 6);
    if (!effectiveMicPlan.unlockedSeats(clampedMics)) {
      const msg = t("s2.roomModals.micPlans.errSubscriptionRequired");
      setMicPlanErrorMsg(msg);
      setMicPlanNeedsCoins(false);
      toast?.(msg, 1800);
      return;
    }
    const cleanTopic = topicInput.trim() || null;
    const cleanDescription = descriptionInput.trim() || null;
    const cleanWelcome = welcomeInput.trim() || null;

    setSavingGeneral(true);
    try {
      await saveRoomSettingsPatch(
        {
          title: cleanTitle,
          topic: cleanTopic,
          description: cleanDescription,
          category: categoryInput || "general",
          visibility: visibilityInput === "hidden" ? "hidden" : "public",
          max_mics: clampedMics,
          mic_mode: micModeInput === "open" ? "open" : "requests",
          welcome_message: cleanWelcome,
        },
        t("s2.roomModals.settingsSavedSuccess")
      );
    } finally {
      setSavingGeneral(false);
    }
  };

  const applyBackgroundPreset = async () => {
    if (!effectiveCanManageSettings || !room?.id || !selectedBackgroundPreset?.url) return;
    if (selectedBackgroundPreset.vip && !hasAnimatedBgRight) {
      toast?.(t("s2.roomModals.upgradeVipOrCoins"), 1400);
      return;
    }

    setApplyingBackgroundPreset(true);
    try {
      const ok = await saveRoomSettingsPatch(
        { background_url: selectedBackgroundPreset.url },
        t("s2.roomModals.bgUpdatedSuccess")
      );
      if (ok) {
        setSelectedBackgroundPreset(null);
        setShowBackgroundGallery(false);
      }
    } finally {
      setApplyingBackgroundPreset(false);
    }
  };

  const applyRandomBackground = async () => {
    if (!effectiveCanManageSettings || !room?.id) return;
    const accessiblePresets = hasAnimatedBgRight
      ? ROOM_BACKGROUND_PRESETS
      : ROOM_BACKGROUND_PRESETS.filter((p) => !p.vip);

    if (!accessiblePresets.length) return;
    const random = accessiblePresets[Math.floor(Math.random() * accessiblePresets.length)];
    const ok = await saveRoomSettingsPatch(
      { background_url: random.url },
      t("s2.roomModals.bgChangedRandom")
    );
    if (ok) {
      setSelectedBackgroundPreset(random);
    }
  };

  const toggleRandomMode = () => {
    if (!effectiveCanManageSettings) return;
    if (randomAutoPlay) {
      clearInterval(randomIntervalRef.current);
      setRandomAutoPlay(false);
      toast?.(t("s2.roomModals.randomStopped"), 1000);
    } else {
      setRandomAutoPlay(true);
      void applyRandomBackground();
      randomIntervalRef.current = setInterval(() => {
        void applyRandomBackground();
      }, 8000);
      toast?.(t("s2.roomModals.randomStarted"), 1000);
    }
  };

  const applyFreeBackgroundPreset = async (preset) => {
    if (!effectiveCanManageSettings || !room?.id || !preset?.url) return;
    setSelectedBackgroundPreset(preset);
    await saveRoomSettingsPatch(
      { background_url: preset.url },
      t("s2.roomModals.bgAppliedSuccess")
    );
  };

  const handleSetOrChangeFreePin = async () => {
    if (!effectiveCanManageSettings || !room?.id || lockActionBusy) return;
    if (!isValidFourDigitPin(lockPin)) {
      toast?.(t("s2.roomModals.enterValid4DigitPin"), 1400);
      return;
    }
    setLockActionBusy(true);
    try {
      if (typeof onSetRoomPin === "function") {
        await onSetRoomPin(lockPin, true);
      } else {
        const { data, error } = await supabase.rpc("set_room_pin_secure", {
          p_room_id: room.id,
          p_pin: lockPin,
          p_is_locked: true,
        });
        if (error) throw error;
        if (data?.success === false) throw new Error(data?.error || "invalid_lock_pin");
        setRoom?.((prev) =>
          prev
            ? {
                ...prev,
                is_locked: true,
                lock_expires_at: data?.lock_expires_at ?? prev.lock_expires_at ?? null,
              }
            : prev
        );
        onRoomUpdated?.({ is_locked: true });
        showSuccessToast?.(t("s2.liveRoom.roomLockedSuccess"), 1400);
      }
      setLockPin("");
    } catch (err) {
      toast?.(roomLockError(err, t), 2000);
    } finally {
      setLockActionBusy(false);
    }
  };

  const handleUnlockRoomAction = async () => {
    if (!effectiveCanManageSettings || !room?.id || lockActionBusy) return;
    setLockActionBusy(true);
    try {
      if (typeof onUnlockRoom === "function") {
        await onUnlockRoom();
      } else {
        const { data, error } = await supabase.rpc("unlock_live_room_secure", {
          p_room_id: room.id,
        });
        if (error) throw error;
        if (data?.success === false) throw new Error(data?.error || "unlock_failed");
        setRoom?.((prev) =>
          prev ? { ...prev, is_locked: false, lock_expires_at: null } : prev
        );
        onRoomUpdated?.({ is_locked: false, lock_expires_at: null });
        showSuccessToast?.(t("s2.liveRoom.roomUnlocked"), 1400);
      }
      setDirectInviteLink("");
      setDirectInviteExpiresAt(null);
    } catch (err) {
      toast?.(roomLockError(err, t), 2000);
    } finally {
      setLockActionBusy(false);
    }
  };

  const handleGenerateDirectInvite = async () => {
    if (!effectiveCanManageSettings || !room?.id || directInviteBusy) return;
    setDirectInviteBusy(true);
    try {
      let result;
      if (typeof onCreateDirectInvite === "function") {
        result = await onCreateDirectInvite(24);
      } else {
        const { data, error } = await supabase.rpc("create_room_direct_invite", {
          p_room_id: room.id,
          p_valid_hours: 24,
        });
        if (error) throw error;
        if (!data?.success || !data?.token) throw new Error(data?.error || "invite_failed");
        result = data;
      }
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      setDirectInviteLink(`${origin}/rooms/${room.id}?invite=${result.token}`);
      setDirectInviteExpiresAt(result.expires_at || null);
      showSuccessToast?.(t("s2.roomModals.directInviteGenerated"), 1400);
    } catch (err) {
      toast?.(err?.message || t("s2.roomModals.actionFailed"), 1600);
    } finally {
      setDirectInviteBusy(false);
    }
  };

  const handleRevokeAllDirectInvites = async () => {
    if (!effectiveCanManageSettings || !room?.id || directInviteBusy) return;
    setDirectInviteBusy(true);
    try {
      if (typeof onRevokeDirectInvites === "function") {
        await onRevokeDirectInvites();
      } else {
        const { data, error } = await supabase.rpc("revoke_room_direct_invites", {
          p_room_id: room.id,
        });
        if (error) throw error;
        if (data?.success === false) throw new Error(data?.error || "revoke_failed");
      }
      setDirectInviteLink("");
      setDirectInviteExpiresAt(null);
      showSuccessToast?.(t("s2.roomModals.directInvitesRevoked"), 1400);
    } catch (err) {
      toast?.(err?.message || t("s2.roomModals.actionFailed"), 1600);
    } finally {
      setDirectInviteBusy(false);
    }
  };

  const fetchModerators = async () => {
    if (!effectiveCanManageSettings || !room?.id) {
      setModeratorsList([]);
      return;
    }

    setModeratorsLoading(true);
    try {
      const { data: rolesData, error: rolesError } = await supabase
        .from("live_room_roles")
        .select("user_id")
        .eq("room_id", room.id)
        .eq("role", "mod")
        .eq("is_active", true)
        .is("revoked_at", null);

      if (rolesError) throw rolesError;

      const userIds = (rolesData || []).map((r) => r.user_id);
      if (userIds.length === 0) {
        setModeratorsList([]);
        return;
      }

      const { data: profilesData, error: profilesError } = await supabase
        .from("v_user_profile_public")
        .select("id, name, avatar_url")
        .in("id", userIds);

      if (profilesError) throw profilesError;

      setModeratorsList(
        userIds.map((userId) => {
          const profile = (profilesData || []).find((p) => String(p.id) === String(userId));
          return {
            user_id: userId,
            display_name: profile?.name || t("s2.roomModals.defaultUser"),
            avatar_url: profile?.avatar_url || null,
          };
        })
      );
    } catch (e) {
      toast?.(e?.message || t("s2.roomModals.loadModeratorsFailed"), 1400);
      setModeratorsList([]);
    } finally {
      setModeratorsLoading(false);
    }
  };

  useEffect(() => {
    if (!showSettings || settingsTab !== "general" || !room?.id || !effectiveCanManageSettings) return;
    void fetchModerators();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSettings, settingsTab, room?.id, effectiveCanManageSettings]);

  const openConfirm = ({ title, message, confirmLabel, tone = "danger", onConfirm }) => {
    setConfirmDialog({ title, message, confirmLabel, tone, onConfirm });
  };

  const handleConfirmProceed = async () => {
    if (!confirmDialog || confirmBusy) return;
    setConfirmBusy(true);
    try {
      await confirmDialog.onConfirm?.();
      setConfirmDialog(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const freeBackgroundPresets = ROOM_BACKGROUND_PRESETS.filter((preset) => !preset.vip);
  const vipBackgroundPresets = ROOM_BACKGROUND_PRESETS.filter((preset) => preset.vip);
  const seatedUserIds = new Set(
    (effectiveSeats || []).filter((s) => s.user_id).map((s) => String(s.user_id))
  );

  return (
    <>
      <ContentShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        content={{ kind: "room", id: roomId }}
      />

      <PeopleInRoomModal
        isOpen={showPeople}
        onClose={() => setShowPeople(false)}
        people={currentPeopleRanked}
        openUserCard={openUserCard}
        appearanceMap={appearanceMap}
      />

      {/* Styled In-App Confirmation Dialog */}
      {confirmDialog ? (
        <div
          dir={dir}
          className="fixed inset-0 z-[130] flex items-center justify-center p-4"
          onClick={() => !confirmBusy && setConfirmDialog(null)}
        >
          <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            className="relative w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-slate-200 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="font-bold text-base text-slate-900 text-start">
              {confirmDialog.title}
            </div>
            <p className="text-sm text-slate-600 text-start">{confirmDialog.message}</p>
            <div className="flex items-center gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                disabled={confirmBusy}
                onClick={() => setConfirmDialog(null)}
              >
                {t("s2.roomModals.cancel")}
              </Button>
              <Button
                type="button"
                disabled={confirmBusy}
                onClick={handleConfirmProceed}
                className={`flex-1 ${
                  confirmDialog.tone === "danger"
                    ? "bg-rose-600 hover:bg-rose-700 text-white"
                    : "bg-slate-900 hover:bg-slate-800 text-white"
                }`}
              >
                {confirmBusy ? <Loader2 className="w-4 h-4 animate-spin me-1" /> : null}
                {confirmDialog.confirmLabel || t("s2.roomCore.ok")}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Seat Menu Modal */}
      {seatMenuOpen ? (
        <div dir={dir} className="fixed inset-0 z-[90]">
          <div className="absolute inset-0 bg-black/50" onClick={closeSeatMenu} aria-hidden="true" />
          <div className="absolute inset-0 flex items-end sm:items-center justify-center p-3">
            <div
              className="w-full max-w-md bg-white rounded-2xl shadow-xl border overflow-hidden"
              style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b flex items-center justify-between">
                <div className="font-semibold flex items-center gap-2 text-slate-900">
                  {t("s2.roomModals.seatOptions")}
                  {(() => {
                    const mySeat = (effectiveSeats || []).find(
                      (s) => user?.id && String(s.user_id) === String(user.id)
                    );
                    const isMyCurrentSeat =
                      Boolean(mySeat) && Number(mySeat.seat_no) === Number(seatMenuSeatNo);
                    if (isMyCurrentSeat && typeof toggleMicMute === "function") {
                      return (
                        <button
                          type="button"
                          disabled={micChangePending}
                          onClick={async () => {
                            await toggleMicMute();
                            closeSeatMenu?.();
                          }}
                          className={`p-1.5 rounded-full transition ${
                            isMicMuted
                              ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                              : "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                          }`}
                          title={
                            isMicMuted ? t("s2.roomChat.unmute") : t("s2.roomModals.muteMicTitle")
                          }
                        >
                          {isMicMuted ? (
                            <MicOff className="w-4 h-4" />
                          ) : (
                            <Mic className="w-4 h-4" />
                          )}
                        </button>
                      );
                    }
                    return null;
                  })()}
                </div>
                <button
                  type="button"
                  className="text-sm text-slate-600 hover:text-slate-900"
                  onClick={closeSeatMenu}
                >
                  {t("s2.roomModals.close")}
                </button>
              </div>

              <div className="p-4 space-y-2">
                {(() => {
                  const mySeat = (effectiveSeats || []).find(
                    (s) => user?.id && String(s.user_id) === String(user.id)
                  );
                  const isOnMic = Boolean(mySeat);
                  const isMyCurrentSeat =
                    Boolean(mySeat) && Number(mySeat?.seat_no) === Number(seatMenuSeatNo);
                  const canMoveHere =
                    isOnMic && Number(mySeat?.seat_no) !== Number(seatMenuSeatNo);
                  const seatMenuSeat = (effectiveSeats || []).find(
                    (s) => s.seat_no === seatMenuSeatNo
                  );
                  const isOccupied = Boolean(seatMenuSeat?.user_id);
                  const normalizedActiveFilter = activeFilter || "none";
                  const activeFilterMeta =
                    VOICE_FILTERS.find((f) => f.id === normalizedActiveFilter) || VOICE_FILTERS[0];
                  const activeFilterLabel = t(
                    activeFilterMeta?.labelKey || `s2.roomCore.voiceFilter_${normalizedActiveFilter}`,
                    {
                      defaultValue:
                        normalizedActiveFilter === "none" ? "Normal" : normalizedActiveFilter,
                    }
                  );

                  return (
                    <>
                      {isMyCurrentSeat && typeof toggleMicMute === "function" ? (
                        <Button
                          className="w-full"
                          variant={isMicMuted ? "default" : "outline"}
                          disabled={micChangePending}
                          onClick={async () => {
                            await toggleMicMute();
                            closeSeatMenu?.();
                          }}
                        >
                          {isMicMuted ? (
                            <>
                              <Mic className="w-4 h-4 me-2" />
                              {t("s2.roomChat.unmute")}
                            </>
                          ) : (
                            <>
                              <MicOff className="w-4 h-4 me-2" />
                              {t("s2.roomChat.mute")}
                            </>
                          )}
                        </Button>
                      ) : null}

                      {isMyCurrentSeat && typeof changeVoiceFilter === "function" ? (
                        <Button
                          type="button"
                          variant="outline"
                          data-testid="seat-menu-voice-filters-btn"
                          className="w-full justify-between border-purple-200 bg-purple-50/70 text-purple-900 hover:bg-purple-100/80"
                          onClick={() => setVoiceFiltersModalOpen(true)}
                        >
                          <span className="inline-flex items-center gap-2 font-semibold">
                            <span aria-hidden="true">🎙️</span>
                            <span>
                              {t("s2.roomCore.voiceFiltersHeading", {
                                defaultValue: "Voice Filters",
                              })}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-purple-600/15 border border-purple-300/70 px-2.5 py-0.5 text-[11px] font-bold text-purple-800">
                            <span aria-hidden="true">{activeFilterMeta?.emoji || "🎤"}</span>
                            <span>{activeFilterLabel}</span>
                          </span>
                        </Button>
                      ) : null}

                      {isMyCurrentSeat && typeof leaveMySeat === "function" ? (
                        <Button
                          className="w-full text-rose-600 border-rose-200 hover:bg-rose-50"
                          variant="outline"
                          onClick={async () => {
                            setVoiceFiltersModalOpen(false);
                            await leaveMySeat(seatMenuSeatNo);
                            closeSeatMenu?.();
                          }}
                        >
                          {t("s2.roomCore.leaveSeat")}
                        </Button>
                      ) : null}

                      {seatMenuSeatLocked && !isOccupied ? (
                        <div
                          data-testid="seat-menu-locked-notice"
                          className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-800"
                        >
                          <Lock className="w-4 h-4 shrink-0 text-amber-600" aria-hidden="true" />
                          <span>
                            {t("s2.roomModals.seatLockedNotice", {
                              defaultValue:
                                "This seat is locked. Unlock it before taking or moving to this mic.",
                            })}
                          </span>
                        </div>
                      ) : null}

                      {canModerate && !isOccupied && (
                        <Button
                          className="w-full"
                          variant="outline"
                          onClick={() => {
                            setInviteOnlyMode?.(false);
                            setInviteTargetUserId?.(null);
                            setInviteOpen?.(true);
                          }}
                        >
                          {t("s2.roomModals.inviteToMic")}
                        </Button>
                      )}

                      {!inviteOnlyMode &&
                      !isOnMic &&
                      !isOccupied &&
                      !seatMenuSeatLocked &&
                      (micMode === "open" || canModerate) && (
                        <Button
                          className="w-full"
                          onClick={async () => {
                            try {
                              await takeMicSeat?.(seatMenuSeatNo);
                              showSuccessToast?.(t("s2.roomModals.micTaken"), 1200);
                              closeSeatMenu?.();
                            } catch (e) {
                              toast?.(e?.message || t("s2.roomModals.actionFailed"), 1400);
                            }
                          }}
                        >
                          {t("s2.roomModals.takeMic")}
                        </Button>
                      )}

                      {!inviteOnlyMode &&
                      canMoveHere &&
                      !isOccupied &&
                      !seatMenuSeatLocked && (
                        <Button
                          className="w-full"
                          onClick={async () => {
                            try {
                              await moveMicSeat?.(seatMenuSeatNo);
                              showSuccessToast?.(t("s2.roomModals.micMoved"), 1200);
                              closeSeatMenu?.();
                            } catch (e) {
                              toast?.(e?.message || t("s2.roomModals.actionFailed"), 1400);
                            }
                          }}
                        >
                          {t("s2.roomModals.moveHere")}
                        </Button>
                      )}

                      {!inviteOnlyMode && canModerate && (
                        <Button
                          className="w-full"
                          variant="outline"
                          onClick={async () => {
                            try {
                              await setSeatLocked?.(seatMenuSeatNo, !seatMenuSeatLocked);
                              toast?.(t("s2.roomModals.seatUpdated"), 1200);
                              closeSeatMenu?.();
                            } catch (e) {
                              toast?.(e?.message || t("s2.roomModals.actionFailed"), 1400);
                            }
                          }}
                        >
                          {seatMenuSeatLocked ? (
                            <>
                              <Unlock className="w-4 h-4 me-2 shrink-0" />
                              {t("s2.roomModals.unlockSeat")}
                            </>
                          ) : (
                            <>
                              <Lock className="w-4 h-4 me-2 shrink-0" />
                              {t("s2.roomModals.lockSeat")}
                            </>
                          )}
                        </Button>
                      )}
                    </>
                  );
                })()}

                {inviteOpen && canModerate ? (
                  <div className="mt-3 border-t pt-3">
                    <div className="text-sm font-semibold text-slate-900">
                      {t("s2.roomModals.selectUser")}
                    </div>
                    <div className="mt-2 max-h-[45vh] overflow-auto space-y-2">
                      {(activeParticipants || [])
                        .filter(
                          (p) =>
                            p &&
                            !p.is_demo_visitor &&
                            !p.raw_participant?.is_demo_visitor &&
                            String(p.user_id) !== String(user?.id) &&
                            !seatedUserIds.has(String(p.user_id))
                        )
                        .map((p) => (
                          <button
                            key={p.user_id}
                            type="button"
                            onClick={async () => {
                              try {
                                await inviteUserToMic?.(p.user_id);
                              } catch (e) {
                                toast?.(e?.message || t("s2.roomModals.inviteFailed"), 1400);
                              }
                            }}
                            className="w-full text-start border rounded-xl p-2 hover:bg-slate-50 transition flex items-center gap-3"
                          >
                            <img
                              src={p.avatar_url || FALLBACK_AVATAR}
                              onError={(e) => {
                                e.currentTarget.src = FALLBACK_AVATAR;
                              }}
                              className="w-10 h-10 rounded-full object-cover border bg-white"
                              alt={p.display_name || t("s2.roomModals.defaultUser")}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-slate-900 truncate">
                                {p.display_name || p.name || t("s2.roomModals.defaultUser")}
                              </div>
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

      {/* Dedicated Closed Voice Filters Modal */}
      {voiceFiltersModalOpen ? (
        <div
          dir={dir}
          data-testid="voice-filters-modal"
          className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center p-3"
          onClick={() => setVoiceFiltersModalOpen(false)}
        >
          <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" aria-hidden="true" />
          <div
            className="relative z-10 w-full max-w-md [&>div]:!relative [&>div]:!bottom-auto [&>div]:!start-auto [&>div]:!end-auto [&>div]:!z-auto [&>div]:!max-h-[min(78dvh,520px)] [&>div]:!overflow-y-auto"
            style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <VoiceEffectsPanel
              activeFilter={activeFilter}
              changeVoiceFilter={changeVoiceFilter}
              onClose={() => setVoiceFiltersModalOpen(false)}
            />
          </div>
        </div>
      ) : null}

      {/* Room Settings Modal */}
      {showSettings ? (
        <div dir={dir} className="fixed inset-0 z-[75]">
          <div className="absolute inset-0 bg-black/50" onClick={closeSettings} aria-hidden="true" />
          <div className="absolute inset-0 flex items-end justify-center" onClick={closeSettings}>
            <div
              className="mb-0 w-full max-w-md max-h-[85vh] bg-white border shadow-2xl rounded-t-3xl md:rounded-3xl overflow-hidden flex flex-col animate-in slide-in-from-bottom duration-300"
              style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="pt-2 pb-1 flex justify-center" aria-hidden="true">
                <div className="h-1.5 w-12 rounded-full bg-slate-300" />
              </div>

              <div className="px-3 py-2 border-b flex items-center justify-between">
                <div className="font-semibold text-sm flex items-center gap-2 text-slate-900">
                  <Settings className="w-4 h-4 text-slate-600" />
                  {t("s2.roomModals.roomSettings")}
                </div>
                <button
                  type="button"
                  className="text-xs text-slate-600 hover:text-slate-900 px-2 py-1"
                  onClick={closeSettings}
                >
                  {t("s2.roomModals.close")}
                </button>
              </div>

              <div className="px-3 pt-2">
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={`px-3 py-1.5 rounded-lg text-xs border ${
                      settingsTab === "general"
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                    onClick={() => setSettingsTab?.("general")}
                  >
                    {t("s2.roomModals.tabGeneral")}
                  </button>

                  <button
                    type="button"
                    className={`px-3 py-1.5 rounded-lg text-xs border ${
                      settingsTab === "bans"
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                    onClick={openBansTab}
                  >
                    {t("s2.roomModals.tabBans")}
                  </button>
                </div>
              </div>

              <div className="p-3 flex-1 overflow-y-auto space-y-5">
                {settingsTab === "general" ? (
                  <>
                    {/* Owner / Room Admin / Staff ONLY: Room Metadata & Controls */}
                    {effectiveCanManageSettings ? (
                      <>
                        {/* Room Details Form (Title, Topic, Description, Category, Visibility, Max Mics, Mic Mode, Welcome) */}
                        <div className="space-y-3">
                          <div>
                            <label className="block text-sm font-semibold text-slate-900">
                              {t("s2.roomModals.roomName")}
                            </label>
                            <input
                              type="text"
                              maxLength={50}
                              value={titleInput}
                              onChange={(e) => setTitleInput(e.target.value)}
                              placeholder={t("s2.roomModals.roomNamePlaceholder")}
                              className="mt-1.5 w-full border rounded-xl px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-300"
                            />
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {t("s2.roomModals.max50Chars")}
                            </div>
                          </div>

                          <div>
                            <label className="block text-sm font-semibold text-slate-900">
                              {t("s2.roomModals.roomTopic")}
                            </label>
                            <input
                              type="text"
                              maxLength={60}
                              value={topicInput}
                              onChange={(e) => setTopicInput(e.target.value)}
                              placeholder={t("s2.roomModals.roomTopicPlaceholder")}
                              className="mt-1.5 w-full border rounded-xl px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-300"
                            />
                          </div>

                          <div>
                            <label className="block text-sm font-semibold text-slate-900">
                              {t("s2.roomModals.roomDescription")}
                            </label>
                            <textarea
                              rows={2}
                              maxLength={500}
                              value={descriptionInput}
                              onChange={(e) => setDescriptionInput(e.target.value)}
                              placeholder={t("s2.roomModals.roomDescriptionPlaceholder")}
                              className="mt-1.5 w-full border rounded-xl p-2.5 text-sm text-slate-800 resize-none focus:outline-none focus:ring-2 focus:ring-slate-300"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">
                                {t("s2.roomModals.roomCategory")}
                              </label>
                              <select
                                value={categoryInput}
                                onChange={(e) => setCategoryInput(e.target.value)}
                                className="w-full border rounded-xl px-2.5 py-2 text-sm bg-white text-slate-800"
                              >
                                {ROOM_CATEGORIES.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {t(`s2.roomModals.category_${cat}`)}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">
                                {t("s2.roomModals.roomVisibility")}
                              </label>
                              <select
                                value={visibilityInput}
                                onChange={(e) => setVisibilityInput(e.target.value)}
                                className="w-full border rounded-xl px-2.5 py-2 text-sm bg-white text-slate-800"
                              >
                                <option value="public">{t("s2.roomModals.visibilityPublic")}</option>
                                <option value="hidden">{t("s2.roomModals.visibilityHidden")}</option>
                              </select>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">
                                {t("s2.roomModals.maxMicsLabel")}
                              </label>
                              <select
                                value={maxMicsInput}
                                onChange={(e) => {
                                  const nextVal = Number(e.target.value);
                                  setMaxMicsInput(nextVal);
                                  if (effectiveMicPlan.unlockedSeats(nextVal)) {
                                    setMicPlanErrorMsg("");
                                    setMicPlanNeedsCoins(false);
                                  }
                                }}
                                className="w-full border rounded-xl px-2.5 py-2 text-sm bg-white text-slate-800"
                              >
                                {ALLOWED_MIC_COUNT_OPTIONS.map((count) => {
                                  const locked = !effectiveMicPlan.unlockedSeats(count);
                                  return (
                                    <option key={count} value={count}>
                                      {locked ? `${count} 🔒` : count}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">
                                {t("s2.roomModals.micModeLabel")}
                              </label>
                              <select
                                value={micModeInput}
                                onChange={(e) => setMicModeInput(e.target.value)}
                                className="w-full border rounded-xl px-2.5 py-2 text-sm bg-white text-slate-800"
                              >
                                <option value="requests">{t("s2.roomModals.micModeRequests")}</option>
                                <option value="open">{t("s2.roomModals.micModeOpen")}</option>
                              </select>
                            </div>
                          </div>

                          <div>
                            <label className="block text-sm font-semibold text-slate-900">
                              {t("s2.roomModals.welcomeMessage")}
                            </label>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {t("s2.roomModals.welcomeMessageDesc")}
                            </div>
                            <textarea
                              rows={2}
                              maxLength={200}
                              value={welcomeInput}
                              onChange={(e) => setWelcomeInput(e.target.value)}
                              placeholder={t("s2.roomModals.welcomeMessagePlaceholder")}
                              className="mt-1.5 w-full border rounded-xl p-2.5 text-sm text-slate-800 resize-none focus:outline-none focus:ring-2 focus:ring-slate-300"
                            />
                          </div>

                          <button
                            type="button"
                            disabled={savingGeneral}
                            onClick={handleSaveGeneralSettings}
                            className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition flex items-center justify-center gap-2 disabled:opacity-60"
                          >
                            {savingGeneral ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                            {savingGeneral ? t("s2.roomModals.saving") : t("s2.roomModals.save")}
                          </button>

                          {/* Mic Seat Capacity Subscription Tiers (6 Free, 9 & 12 Paid Monthly/Yearly) */}
                          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="text-xs font-bold text-slate-900">
                                  {t("s2.roomModals.micPlans.heading")}
                                </div>
                                <div className="text-[11px] text-slate-600 mt-0.5">
                                  {effectiveMicPlan.isPaidActive
                                    ? t("s2.roomModals.micPlans.activeStatus", {
                                        seats: effectiveMicPlan.planSeats,
                                        date: new Date(effectiveMicPlan.expiresAt).toLocaleDateString(locale),
                                      })
                                    : t("s2.roomModals.micPlans.freeStatus")}
                                </div>
                              </div>

                              <div className="inline-flex items-center rounded-lg bg-white border border-slate-200 p-0.5">
                                <button
                                  type="button"
                                  onClick={() => setMicPlanBillingCycle("monthly")}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                                    micPlanBillingCycle === "monthly"
                                      ? "bg-slate-900 text-white"
                                      : "text-slate-600 hover:text-slate-900"
                                  }`}
                                >
                                  {t("s2.roomModals.micPlans.monthlyTab")}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMicPlanBillingCycle("yearly")}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition flex items-center gap-1 ${
                                    micPlanBillingCycle === "yearly"
                                      ? "bg-slate-900 text-white"
                                      : "text-slate-600 hover:text-slate-900"
                                  }`}
                                >
                                  <span>{t("s2.roomModals.micPlans.yearlyTab")}</span>
                                  <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                    -25%
                                  </span>
                                </button>
                              </div>
                            </div>

                            {micPlanErrorMsg ? (
                              <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-700 flex items-center justify-between gap-2">
                                <span>{micPlanErrorMsg}</span>
                                {micPlanNeedsCoins && typeof navigate === "function" ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      closeSettings?.();
                                      navigate("/plans?tab=coins");
                                    }}
                                    className="shrink-0 font-bold underline text-rose-800 hover:text-rose-950"
                                  >
                                    {t("s2.roomModals.micPlans.topUpCoins")}
                                  </button>
                                ) : null}
                              </div>
                            ) : null}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {[9, 12].map((tierSeats) => {
                                const plan = ROOM_MIC_PLANS[tierSeats];
                                const isYearly = micPlanBillingCycle === "yearly";
                                const priceCoins = isYearly ? plan.yearlyCoins : plan.monthlyCoins;
                                const unlocked = effectiveMicPlan.unlockedSeats(tierSeats);
                                const isCurrent = effectiveMicPlan.isPaidActive && effectiveMicPlan.planSeats === tierSeats;
                                return (
                                  <div
                                    key={tierSeats}
                                    className={`rounded-xl border p-2.5 bg-white flex flex-col justify-between gap-2 ${
                                      isCurrent ? "border-amber-400 ring-1 ring-amber-300" : "border-slate-200"
                                    }`}
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div>
                                        <div className="text-xs font-bold text-slate-900">
                                          {t("s2.roomModals.micPlans.tierTitle", { count: tierSeats })}
                                        </div>
                                        <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
                                          <span className="text-sm font-extrabold text-amber-700">
                                            🪙 {priceCoins.toLocaleString(locale)}
                                          </span>
                                          <span className="text-[11px] text-slate-500">
                                            {isYearly
                                              ? t("s2.roomModals.micPlans.perYear")
                                              : t("s2.roomModals.micPlans.perMonth")}
                                          </span>
                                          {isYearly ? (
                                            <span className="text-[10px] text-slate-400 line-through">
                                              {plan.yearlyFullCoins.toLocaleString(locale)}
                                            </span>
                                          ) : null}
                                        </div>
                                      </div>
                                      {unlocked ? (
                                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                          {t("s2.roomModals.micPlans.activeBadge")}
                                        </span>
                                      ) : null}
                                    </div>

                                    <button
                                      type="button"
                                      disabled={micPlanBusy}
                                      onClick={() => {
                                        setMicPlanErrorMsg("");
                                        setMicPlanNeedsCoins(false);
                                        if (Number(userCoins || 0) < priceCoins) {
                                          setMicPlanErrorMsg(t("s2.roomModals.micPlans.errInsufficientCoins"));
                                          setMicPlanNeedsCoins(true);
                                          return;
                                        }
                                        openConfirm({
                                          title: t("s2.roomModals.micPlans.confirmTitle", { count: tierSeats }),
                                          message: t("s2.roomModals.micPlans.confirmMessage", {
                                            count: tierSeats,
                                            coins: priceCoins.toLocaleString(locale),
                                            cycle: isYearly
                                              ? t("s2.roomModals.micPlans.yearlyTab")
                                              : t("s2.roomModals.micPlans.monthlyTab"),
                                          }),
                                          confirmLabel: t("s2.roomModals.micPlans.confirmCta"),
                                          tone: "primary",
                                          onConfirm: async () => {
                                            if (micPlanBusy) return;
                                            setMicPlanBusy(true);
                                            try {
                                              const res = await subscribeRoomMicPlan(supabase, {
                                                roomId: room.id,
                                                seats: tierSeats,
                                                billingCycle: micPlanBillingCycle,
                                                actorId: user?.id,
                                              });
                                              const updatedRoom = res?.room || {
                                                max_mics: res?.max_mics ?? tierSeats,
                                                mic_plan_seats: res?.mic_plan_seats ?? tierSeats,
                                                mic_plan_expires_at: res?.mic_plan_expires_at ?? null,
                                              };
                                              setMaxMicsInput(Number(updatedRoom.max_mics || tierSeats));
                                              setRoom?.((prev) => (prev ? { ...prev, ...updatedRoom } : prev));
                                              onRoomUpdated?.(updatedRoom);
                                              await onCoinsUpdated?.();
                                              showSuccessToast?.(
                                                t("s2.roomModals.micPlans.activatedSuccess", { count: tierSeats }),
                                                1800
                                              );
                                            } catch (err) {
                                              const raw = String(err?.message || "").toLowerCase();
                                              setMicPlanErrorMsg(roomMicPlanError(err, t));
                                              setMicPlanNeedsCoins(raw.includes("insufficient_coins"));
                                            } finally {
                                              setMicPlanBusy(false);
                                            }
                                          },
                                        });
                                      }}
                                      className="w-full py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition disabled:opacity-60"
                                    >
                                      {isCurrent
                                        ? t("s2.roomModals.micPlans.extendBtn")
                                        : unlocked
                                          ? t("s2.roomModals.micPlans.switchBtn", { count: tierSeats })
                                          : t("s2.roomModals.micPlans.subscribeBtn")}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {/* Room Avatar */}
                        <div className="border-t pt-4">
                          <div className="text-sm font-semibold text-slate-900">
                            {t("s2.roomModals.roomAvatar")}
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            {t("s2.roomModals.roomAvatarDesc")}
                          </div>

                          <div className="mt-3 flex items-center gap-3">
                            <div className="w-16 h-16 rounded-xl border-2 border-slate-200 overflow-hidden bg-slate-50 shrink-0">
                              {room?.avatar_url && !roomAvatarFailed ? (
                                isVideoMediaUrl(room.avatar_url) ? (
                                  <video
                                    src={room.avatar_url}
                                    className="w-full h-full object-cover"
                                    autoPlay
                                    loop
                                    muted
                                    playsInline
                                    preload="metadata"
                                    onError={() => setRoomAvatarFailed(true)}
                                  />
                                ) : (
                                  <img
                                    src={room.avatar_url}
                                    alt={t("s2.roomModals.roomAvatarAlt")}
                                    className="w-full h-full object-cover"
                                    onError={() => setRoomAvatarFailed(true)}
                                  />
                                )
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-slate-400">
                                  <ImageIcon className="w-6 h-6" />
                                </div>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm text-slate-700">
                                {t("s2.roomModals.currentRoomAvatar")}
                              </div>
                              <div className="text-xs text-slate-500 mt-1">
                                {room?.avatar_url
                                  ? t("s2.roomModals.clickUploadToChange")
                                  : t("s2.roomModals.noAvatarSet")}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2 mt-4">
                            <label className="flex items-center justify-center w-full p-3 border-2 border-dashed rounded-xl transition cursor-pointer group border-slate-300 hover:border-blue-500 hover:bg-blue-50">
                              <input
                                ref={roomAvatarInputRef}
                                type="file"
                                accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
                                onChange={handleRoomAvatarUpload}
                                disabled={roomAvatarUploading}
                                className="hidden"
                              />
                              {roomAvatarUploading ? (
                                <Loader2 className="w-5 h-5 text-blue-500 animate-spin me-2" />
                              ) : (
                                <ImageIcon className="w-5 h-5 me-2 text-slate-400 group-hover:text-blue-500" />
                              )}
                              <span className="text-sm font-medium text-slate-600 group-hover:text-blue-600">
                                {roomAvatarUploading
                                  ? t("s2.roomModals.uploading")
                                  : t("s2.roomModals.uploadImage")}
                              </span>
                            </label>

                            <label
                              className={`relative overflow-hidden flex items-center justify-center w-full p-3 rounded-xl transition cursor-pointer ${
                                !hasAnimatedBgRight
                                  ? "border border-slate-200 bg-slate-50 cursor-not-allowed opacity-60"
                                  : "bg-gradient-to-r from-amber-500 to-yellow-400 hover:brightness-110 shadow-[0_0_14px_rgba(251,191,36,0.4)] border border-amber-300"
                              }`}
                            >
                              <input
                                ref={roomAvatarVipInputRef}
                                type="file"
                                accept="image/*,video/mp4,video/webm"
                                onChange={handleRoomAvatarVipUpload}
                                disabled={roomAvatarVipUploading || !hasAnimatedBgRight}
                                className="hidden"
                              />
                              {roomAvatarVipUploading ? (
                                <Loader2 className="w-5 h-5 text-white animate-spin me-2" />
                              ) : (
                                <span className="text-sm font-bold text-white relative z-10">
                                  {!hasAnimatedBgRight
                                    ? t("s2.roomModals.vipUploadLocked")
                                    : t("s2.roomModals.vipUploadUnlocked")}
                                </span>
                              )}
                            </label>
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                              {t("s2.roomModals.freeAvatarFormats")}
                            </span>
                            <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                              {t("s2.roomModals.vipAvatarFormats")}
                              {!hasAnimatedBgRight ? <span className="ms-1">🔒</span> : null}
                            </span>
                          </div>
                        </div>

                        {/* Business Identity & Room Promotion */}
                        {room?.id ? (
                          <div className="border-t pt-4 space-y-3">
                            <div className="text-sm font-semibold text-slate-900">
                              {t("phase6.rooms.business_and_promote")}
                            </div>
                            <BusinessIdentitySelector
                              light
                              compact
                              showCommercialNotice={false}
                              value={room?.business_page_id || null}
                              onChange={async (bpId) => {
                                await saveRoomSettingsPatch(
                                  { business_page_id: bpId || null },
                                  t("phase6.rooms.business_updated")
                                );
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                closeSettings();
                                navigate?.(`/ads?format=promoted_room_live&room=${room.id}`);
                              }}
                              className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 transition"
                            >
                              <Megaphone className="w-4 h-4" />
                              <span>{t("phase6.rooms.promote_room_btn")}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                closeSettings();
                                navigate?.(`/ads?tab=delegations&room=${room.id}`);
                              }}
                              className="w-full py-2 px-3 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-emerald-100 transition"
                            >
                              <ShieldCheck className="w-4 h-4" />
                              <span>{t("s4.dualTrack.delegateToAgencyCta", { defaultValue: "Delegate to Ad Agency" })}</span>
                            </button>
                          </div>
                        ) : null}

                        {/* Room Background */}
                        <div className="border-t pt-4">
                          <div className="text-sm font-semibold text-slate-900">
                            {t("s2.roomModals.roomBackground")}
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            {t("s2.roomModals.roomBackgroundDesc")}
                          </div>

                          <div className="mt-3 flex items-center gap-3">
                            <div className="w-20 h-20 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                              {previewBackgroundUrl && !roomBackgroundPreviewFailed ? (
                                isVideoMediaUrl(previewBackgroundUrl) ? (
                                  <video
                                    src={previewBackgroundUrl}
                                    className="w-full h-full object-cover"
                                    autoPlay
                                    loop
                                    muted
                                    playsInline
                                    preload="metadata"
                                    onError={() => setRoomBackgroundPreviewFailed(true)}
                                  />
                                ) : (
                                  <>
                                    <div
                                      className="w-full h-full bg-cover bg-center"
                                      style={{ backgroundImage: `url(${previewBackgroundUrl})` }}
                                    />
                                    <img
                                      src={previewBackgroundUrl}
                                      alt=""
                                      className="hidden"
                                      onError={() => setRoomBackgroundPreviewFailed(true)}
                                    />
                                  </>
                                )
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-slate-400">
                                  <ImageIcon className="w-6 h-6" />
                                </div>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm text-slate-700">
                                {t("s2.roomModals.currentRoomBackground")}
                              </div>
                              <div className="text-xs text-slate-500 mt-1">
                                {previewBackgroundUrl && !roomBackgroundPreviewFailed
                                  ? t("s2.roomModals.clickUploadToReplace")
                                  : t("s2.roomModals.noBackgroundSet")}
                              </div>
                            </div>
                          </div>

                          <div className="mt-4">
                            <div className="grid grid-cols-2 gap-2">
                              <label className="flex items-center justify-center w-full p-3 border-2 border-dashed rounded-xl transition cursor-pointer group border-slate-300 hover:border-blue-500 hover:bg-blue-50">
                                <input
                                  ref={roomBackgroundInputRef}
                                  type="file"
                                  accept="image/png,image/jpeg,image/jpg,image/webp,image/avif,image/gif"
                                  onChange={handleRoomBackgroundUpload}
                                  disabled={roomBackgroundUploading}
                                  className="hidden"
                                />
                                {roomBackgroundUploading ? (
                                  <Loader2 className="w-5 h-5 text-blue-500 animate-spin me-2" />
                                ) : (
                                  <ImageIcon className="w-5 h-5 me-2 text-slate-400 group-hover:text-blue-500" />
                                )}
                                <span className="text-sm font-medium text-slate-600 group-hover:text-blue-600">
                                  {roomBackgroundUploading
                                    ? t("s2.roomModals.uploading")
                                    : t("s2.roomModals.uploadBackground")}
                                </span>
                              </label>

                              <button
                                type="button"
                                className={`w-full p-3 border rounded-xl text-sm font-medium transition ${
                                  hasAnimatedBgRight
                                    ? "border-amber-200 hover:shadow-[0_0_12px_rgba(251,191,36,0.4)] text-slate-700 hover:bg-slate-50"
                                    : "border-slate-300 opacity-60 text-slate-500"
                                }`}
                                onClick={() => {
                                  if (!hasAnimatedBgRight) {
                                    toast?.(t("s2.roomModals.upgradeVipOrCoins"), 1400);
                                    return;
                                  }
                                  setShowBackgroundGallery((v) => !v);
                                }}
                                disabled={roomBackgroundUploading || applyingBackgroundPreset}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  {t("s2.roomModals.chooseFromGallery")}
                                  <span className="inline-flex items-center rounded-full border border-amber-300 bg-gradient-to-r from-amber-400 to-yellow-300 px-2 py-0.5 text-[10px] font-black text-amber-900">
                                    {t("s2.roomModals.vipCrown")}
                                  </span>
                                  {!hasAnimatedBgRight ? <span className="text-xs">🔒</span> : null}
                                </span>
                              </button>
                            </div>

                            <div className="mt-2">
                              <label
                                className={`relative overflow-hidden flex items-center justify-center w-full p-3 border-2 rounded-xl transition cursor-pointer group ${
                                  !hasAnimatedBgRight
                                    ? "border-slate-300 bg-slate-200 text-slate-500 cursor-not-allowed opacity-60"
                                    : "border-amber-300 bg-gradient-to-r from-amber-500 to-yellow-400 text-white font-bold hover:brightness-110"
                                }`}
                                onClick={(e) => {
                                  if (!hasAnimatedBgRight) {
                                    e.preventDefault();
                                    toast?.(t("s2.roomModals.upgradeVipOrCoins"), 1400);
                                  }
                                }}
                              >
                                <input
                                  ref={roomBackgroundVipInputRef}
                                  type="file"
                                  accept="image/*,video/mp4,video/webm"
                                  onChange={handleRoomBackgroundVipUpload}
                                  disabled={roomBackgroundUploading || !hasAnimatedBgRight}
                                  className="hidden"
                                />
                                {roomBackgroundUploading ? (
                                  <Loader2
                                    className={`w-5 h-5 animate-spin me-2 ${
                                      !hasAnimatedBgRight ? "text-slate-500" : "text-white"
                                    }`}
                                  />
                                ) : (
                                  <ImageIcon
                                    className={`w-5 h-5 me-2 ${
                                      !hasAnimatedBgRight ? "text-slate-500" : "text-white"
                                    }`}
                                  />
                                )}
                                <span
                                  className={`text-sm ${
                                    !hasAnimatedBgRight
                                      ? "text-slate-600 font-medium"
                                      : "text-white font-bold"
                                  }`}
                                >
                                  {!hasAnimatedBgRight
                                    ? t("s2.roomModals.vipUploadLocked")
                                    : t("s2.roomModals.vipUploadUnlocked")}
                                </span>
                              </label>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                {t("s2.roomModals.freeBgFormats")}
                              </span>
                              <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                                {t("s2.roomModals.coinsFeature")}
                                {!hasAnimatedBgRight ? <span className="ms-1">🔒</span> : null}
                              </span>
                            </div>

                            <div className="mt-3 p-3 border rounded-xl bg-slate-50/70">
                              <div className="flex items-center justify-between mb-2">
                                <div className="text-xs font-bold text-slate-700">
                                  {t("s2.roomModals.freeBackgroundsHeading")}
                                </div>
                                <button
                                  type="button"
                                  onClick={toggleRandomMode}
                                  className={`px-3 py-1 rounded-full text-xs font-bold transition ${
                                    randomAutoPlay
                                      ? "bg-rose-500 text-white animate-pulse"
                                      : "border border-slate-300 text-slate-600 hover:bg-slate-50"
                                  }`}
                                >
                                  {randomAutoPlay
                                    ? t("s2.roomModals.stopRandomShort")
                                    : t("s2.roomModals.randomBtn")}
                                </button>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                {freeBackgroundPresets.map((preset) => {
                                  const selected = selectedBackgroundPreset?.id === preset.id;
                                  return (
                                    <button
                                      key={preset.id}
                                      type="button"
                                      onClick={() => applyFreeBackgroundPreset(preset)}
                                      className={`text-start border rounded-lg overflow-hidden bg-white transition relative ${
                                        selected
                                          ? "border-slate-900 shadow-sm"
                                          : "border-slate-200 hover:border-slate-300"
                                      }`}
                                    >
                                      <div className="h-16 bg-slate-100">
                                        <div
                                          className="w-full h-full bg-cover bg-center"
                                          style={{ backgroundImage: `url(${preset.url})` }}
                                        />
                                      </div>
                                      <div className="px-2 py-1.5 text-xs font-medium text-slate-700 truncate">
                                        {t(`s2.roomModals.bgPreset_${preset.id}`)}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {showBackgroundGallery ? (
                              <div className="mt-3 p-3 border rounded-xl bg-slate-50/70">
                                <div className="mb-2 flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <div className="text-xs font-semibold text-amber-800">
                                      {t("s2.roomModals.vipBackgroundsHeading")}
                                    </div>
                                    <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                                      {t("s2.roomModals.goldBadge")}
                                    </span>
                                  </div>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  {vipBackgroundPresets.map((preset) => {
                                    const selected = selectedBackgroundPreset?.id === preset.id;
                                    const locked = !hasAnimatedBgRight;
                                    const videoFailed = Boolean(failedPresetIds[preset.id]);
                                    return (
                                      <button
                                        key={preset.id}
                                        type="button"
                                        onClick={() => {
                                          if (locked) {
                                            toast?.(t("s2.roomModals.upgradeVipOrCoins"), 1400);
                                            return;
                                          }
                                          setSelectedBackgroundPreset(preset);
                                        }}
                                        className={`text-start border-2 rounded-lg overflow-hidden transition relative bg-amber-950/10 ${
                                          selected ? "border-amber-500" : "border-amber-300/70"
                                        }`}
                                      >
                                        <div className="h-16 bg-slate-100 relative">
                                          {!videoFailed ? (
                                            <video
                                              src={preset.url}
                                              className="w-full h-full object-cover"
                                              autoPlay
                                              loop
                                              muted
                                              playsInline
                                              preload="metadata"
                                              onError={() =>
                                                setFailedPresetIds((prev) => ({
                                                  ...prev,
                                                  [preset.id]: true,
                                                }))
                                              }
                                            />
                                          ) : (
                                            <div className="w-full h-full flex items-center justify-center text-slate-400">
                                              <ImageIcon className="w-5 h-5" />
                                            </div>
                                          )}
                                          {locked ? (
                                            <div className="absolute inset-0 backdrop-blur-sm bg-black/40 flex items-center justify-center text-white text-xl">
                                              🔒
                                            </div>
                                          ) : null}
                                        </div>
                                        <div className="px-2 py-1.5 text-xs font-medium text-amber-700 bg-amber-50 truncate">
                                          👑 {t(`s2.roomModals.bgPreset_${preset.id}`)}
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>

                                <button
                                  type="button"
                                  onClick={applyBackgroundPreset}
                                  disabled={
                                    !selectedBackgroundPreset ||
                                    applyingBackgroundPreset ||
                                    (selectedBackgroundPreset?.vip && !hasAnimatedBgRight)
                                  }
                                  className="mt-3 w-full py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {applyingBackgroundPreset
                                    ? t("s2.roomModals.saving")
                                    : t("s2.roomModals.useThisBackground")}
                                </button>
                              </div>
                            ) : null}

                            <div className="text-xs text-slate-500 mt-2">
                              {t("s2.roomModals.supportedFormatsHint")}
                            </div>
                          </div>
                        </div>

                        {/* Lock Room / Unlock / Strict 4-digit PIN / Direct Invite Links */}
                        <div className="border-t pt-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                              {isActivelyLocked ? (
                                <Lock className="w-4 h-4 text-amber-600" />
                              ) : (
                                <Unlock className="w-4 h-4 text-emerald-600" />
                              )}
                              {t("s2.roomModals.lockRoom")}
                            </div>
                            <span
                              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                                isActivelyLocked
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              {isActivelyLocked
                                ? t("s2.roomModals.pinEnabled")
                                : t("s2.roomModals.pinDisabled")}
                            </span>
                          </div>

                          {isActivelyLocked ? (
                            <>
                              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900">
                                {room?.lock_expires_at
                                  ? t("s2.roomModals.planExpires", {
                                      date: new Date(room.lock_expires_at).toLocaleString(locale, {
                                        dateStyle: "medium",
                                        timeStyle: "short",
                                      }),
                                    })
                                  : t("s2.roomModals.creationLockPermanent")}
                              </div>

                              <button
                                type="button"
                                disabled={lockActionBusy}
                                onClick={handleUnlockRoomAction}
                                className="w-full py-2.5 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 text-sm font-semibold hover:bg-emerald-100 transition flex items-center justify-center gap-2 disabled:opacity-60"
                              >
                                <Unlock className="w-4 h-4" />
                                {t("s2.roomModals.unlockRoomBtn")}
                              </button>

                              <div>
                                <div className="text-xs text-slate-500 mb-1">
                                  {t("s2.roomModals.newPinLabel")}
                                </div>
                                <input
                                  type="password"
                                  inputMode="numeric"
                                  pattern="\d{4}"
                                  maxLength={4}
                                  value={lockPin}
                                  onChange={(e) => setLockPin(sanitizeFourDigitPin(e.target.value))}
                                  placeholder={t("s2.roomModals.enterNew4DigitPin")}
                                  autoComplete="new-password"
                                  className="w-full border rounded-xl px-3 py-2 text-sm tracking-widest"
                                />
                              </div>

                              <button
                                type="button"
                                disabled={lockActionBusy}
                                onClick={handleSetOrChangeFreePin}
                                className="w-full py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-sm font-semibold hover:bg-amber-100 transition"
                              >
                                {t("s2.roomModals.changePinFree")}
                              </button>

                              {/* Direct Invite Links (Owner / Admin / Staff ONLY when locked) */}
                              <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/60 space-y-2.5">
                                <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                                  <Link2 className="w-4 h-4 text-indigo-600" />
                                  {t("s2.roomModals.directInviteTitle")}
                                </div>
                                <p className="text-[11px] text-indigo-900/80 leading-relaxed">
                                  {t("s2.roomModals.directInviteNotice")}
                                </p>

                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={directInviteBusy}
                                    onClick={handleGenerateDirectInvite}
                                    className="flex-1 min-w-[140px] py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5 disabled:opacity-60"
                                  >
                                    {directInviteBusy ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Link2 className="w-3.5 h-3.5" />
                                    )}
                                    {t("s2.roomModals.generateDirectInvite")}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={directInviteBusy}
                                    onClick={() =>
                                      openConfirm({
                                        title: t("s2.roomModals.revokeDirectInvites"),
                                        message: t("s2.roomModals.confirmRevokeDirectInvites"),
                                        confirmLabel: t("s2.roomModals.revokeDirectInvites"),
                                        onConfirm: handleRevokeAllDirectInvites,
                                      })
                                    }
                                    className="py-2 px-3 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-xs font-semibold transition flex items-center justify-center gap-1.5 disabled:opacity-60"
                                  >
                                    <ShieldOff className="w-3.5 h-3.5" />
                                    {t("s2.roomModals.revokeDirectInvites")}
                                  </button>
                                </div>

                                {directInviteLink ? (
                                  <div className="rounded-xl border border-indigo-200 bg-white p-2 flex items-center gap-2">
                                    <div className="min-w-0 flex-1">
                                      <div className="text-[11px] font-mono text-slate-700 truncate">
                                        {directInviteLink}
                                      </div>
                                      {directInviteExpiresAt ? (
                                        <div className="text-[10px] text-slate-400">
                                          {t("s2.roomModals.planExpires", {
                                            date: new Date(directInviteExpiresAt).toLocaleString(
                                              locale,
                                              { dateStyle: "short", timeStyle: "short" }
                                            ),
                                          })}
                                        </div>
                                      ) : null}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard
                                          ?.writeText(directInviteLink)
                                          .catch(() => {});
                                        setInviteCopied(true);
                                        setTimeout(() => setInviteCopied(false), 1500);
                                      }}
                                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-bold hover:bg-indigo-100"
                                    >
                                      {inviteCopied ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                      {inviteCopied
                                        ? t("s2.roomCore.copied")
                                        : t("s2.roomModals.copyInviteLink")}
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                            </>
                          ) : (
                            <div className="space-y-2.5">
                              <div>
                                <div className="text-xs text-slate-500 mb-1">
                                  {t("s2.roomModals.set4DigitPin")}
                                </div>
                                <input
                                  type="password"
                                  inputMode="numeric"
                                  pattern="\d{4}"
                                  maxLength={4}
                                  value={lockPin}
                                  onChange={(e) => setLockPin(sanitizeFourDigitPin(e.target.value))}
                                  placeholder={t("s2.roomModals.enter4DigitPin")}
                                  autoComplete="new-password"
                                  className="w-full border rounded-xl px-3 py-2 text-sm tracking-widest"
                                />
                              </div>

                              <button
                                type="button"
                                disabled={lockActionBusy}
                                onClick={handleSetOrChangeFreePin}
                                className="w-full py-2.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-sm font-semibold hover:bg-amber-100 transition"
                              >
                                {t("s2.roomModals.lockRoomFree")}
                              </button>
                            </div>
                          )}

                          {/* Optional Paid Timed Lock Tiers */}
                          {typeof onLockRoom === "function" ? (
                            <div className="border-t pt-3 space-y-2">
                              <div className="text-xs text-slate-500">
                                {t("s2.roomModals.renewOrExtendPlan")}
                              </div>
                              {[
                                {
                                  hours: 24,
                                  cost: 500,
                                  labelKey: "s2.roomModals.lockOption24h",
                                  confirmKey: isActivelyLocked
                                    ? "s2.roomModals.confirmRenew24h"
                                    : "s2.roomModals.confirmLock24h",
                                },
                                {
                                  hours: 24 * 7,
                                  cost: 3000,
                                  labelKey: "s2.roomModals.lockOption7d",
                                  confirmKey: isActivelyLocked
                                    ? "s2.roomModals.confirmRenew7d"
                                    : "s2.roomModals.confirmLock7d",
                                },
                                {
                                  hours: 24 * 30,
                                  cost: 10000,
                                  labelKey: "s2.roomModals.lockOption30d",
                                  confirmKey: isActivelyLocked
                                    ? "s2.roomModals.confirmRenew30d"
                                    : "s2.roomModals.confirmLock30d",
                                },
                              ].map((tier) => (
                                <button
                                  key={tier.hours}
                                  type="button"
                                  onClick={() => {
                                    if (!isValidFourDigitPin(lockPin)) {
                                      toast?.(t("s2.roomModals.enterValid4DigitPin"), 1400);
                                      return;
                                    }
                                    openConfirm({
                                      title: t("s2.roomModals.lockRoom"),
                                      message: t(tier.confirmKey),
                                      confirmLabel: t(tier.labelKey),
                                      tone: "default",
                                      onConfirm: async () => {
                                        await onLockRoom(tier.hours, tier.cost, lockPin);
                                      },
                                    });
                                  }}
                                  className="w-full py-2 rounded-xl border border-slate-200 text-slate-600 text-sm hover:bg-slate-50 transition"
                                >
                                  {t(tier.labelKey)}
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>

                        {/* Moderators List */}
                        <div className="border-t pt-4">
                          <div className="flex items-center justify-between">
                            <div>
                              <div className="text-sm font-semibold text-slate-900">
                                {t("s2.roomModals.moderators")}
                              </div>
                              <div className="text-xs text-slate-500 mt-1">
                                {t("s2.roomModals.moderatorsDesc")}
                              </div>
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-2"
                              onClick={fetchModerators}
                              disabled={moderatorsLoading}
                            >
                              {moderatorsLoading ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <RefreshCw className="w-4 h-4" />
                              )}
                              {t("s2.roomModals.refresh")}
                            </Button>
                          </div>

                          {moderatorsLoading ? (
                            <div className="mt-3 flex items-center gap-2 text-slate-600">
                              <Loader2 className="w-4 h-4 animate-spin" />{" "}
                              {t("s2.roomModals.loading")}
                            </div>
                          ) : moderatorsList.length === 0 ? (
                            <div className="mt-3 text-sm text-slate-500">
                              {t("s2.roomModals.noModerators")}
                            </div>
                          ) : (
                            <div className="mt-3 space-y-2 max-h-[40vh] overflow-auto">
                              {moderatorsList.map((m) => (
                                <div
                                  key={m.user_id}
                                  className="border rounded-xl p-2 flex items-center gap-3"
                                >
                                  <img
                                    src={m.avatar_url || FALLBACK_AVATAR}
                                    onError={(e) => {
                                      e.currentTarget.src = FALLBACK_AVATAR;
                                    }}
                                    alt={m.display_name || t("s2.roomModals.defaultUser")}
                                    className="w-10 h-10 rounded-full object-cover border bg-white"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="font-semibold text-slate-900 truncate">
                                      {m.display_name || t("s2.roomModals.defaultUser")}
                                    </div>
                                  </div>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={async () => {
                                      await removeModerator?.(m.user_id);
                                      await fetchModerators();
                                    }}
                                    disabled={moderatorsLoading || settingsBusy}
                                  >
                                    {t("s2.roomModals.remove")}
                                  </Button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </>
                    ) : null}

                    {/* Moderation Actions (Available to Moderators + Owner/Admin/Staff) */}
                    {canModerate ? (
                      <>
                        {/* Chat Toggle */}
                        <div className="border-t pt-4">
                          <div className="text-sm font-semibold text-slate-900">
                            {t("s2.roomModals.chatStatus")}
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            {room?.chat_disabled
                              ? t("s2.roomModals.chatCurrentlyDisabled")
                              : t("s2.roomModals.chatCurrentlyEnabled")}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await onToggleChat?.();
                            }}
                            className="mt-3 w-full py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition flex items-center justify-center gap-2"
                          >
                            {room?.chat_disabled
                              ? t("s2.roomModals.enableChat")
                              : t("s2.roomModals.disableChat")}
                          </button>
                        </div>

                        {/* Reset Gift Counters */}
                        <div className="border-t pt-4">
                          <div className="text-sm font-semibold text-slate-900">
                            {t("s2.roomModals.giftCounters")}
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            {t("s2.roomModals.giftCountersDesc")}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              openConfirm({
                                title: t("s2.roomModals.giftCounters"),
                                message: t("s2.liveRoom.confirmResetGiftCounters"),
                                confirmLabel: t("s2.roomModals.resetCounters"),
                                onConfirm: async () => {
                                  closeSettings?.();
                                  await handleResetMicGiftCounters?.();
                                },
                              })
                            }
                            className="mt-3 w-full py-2 rounded-xl border border-rose-200 text-rose-600 text-sm font-semibold hover:bg-rose-50 transition flex items-center justify-center gap-2"
                          >
                            <RefreshCw className="w-4 h-4" />
                            {t("s2.roomModals.resetCounters")}
                          </button>
                        </div>

                        {/* Clear Chat */}
                        <div className="border-t pt-4">
                          <div className="text-sm font-semibold text-slate-900">
                            {t("s2.roomModals.clearChat")}
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            {t("s2.roomModals.clearChatDesc")}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              openConfirm({
                                title: t("s2.roomModals.clearChat"),
                                message: t("s2.roomModals.confirmClearChat"),
                                confirmLabel: t("s2.roomModals.clearChat"),
                                onConfirm: async () => {
                                  closeSettings?.();
                                  await handleClearChat?.();
                                },
                              })
                            }
                            className="mt-3 w-full py-2 rounded-xl border border-rose-200 text-rose-600 text-sm font-semibold hover:bg-rose-50 transition flex items-center justify-center gap-2"
                          >
                            <span aria-hidden="true">🗑️</span>
                            {t("s2.roomModals.clearChat")}
                          </button>
                        </div>
                      </>
                    ) : null}
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          {t("s2.roomModals.bannedUsers")}
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          {t("s2.roomModals.bannedUsersDesc")}
                        </div>
                      </div>

                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-2"
                        onClick={async () => {
                          const list = await fetchBans?.();
                          if (mountedRef?.current) setBannedList?.(list);
                        }}
                        disabled={settingsBusy || loadingBans}
                      >
                        {loadingBans ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <RefreshCw className="w-4 h-4" />
                        )}
                        {t("s2.roomModals.refresh")}
                      </Button>
                    </div>

                    {loadingBans ? (
                      <div className="mt-3 flex items-center gap-2 text-slate-600">
                        <Loader2 className="w-4 h-4 animate-spin" /> {t("s2.roomModals.loading")}
                      </div>
                    ) : (bannedList || []).length === 0 ? (
                      <div className="mt-3 text-sm text-slate-500">
                        {t("s2.roomModals.noBannedUsers")}
                      </div>
                    ) : (
                      <div className="mt-3 space-y-2 max-h-[50vh] overflow-auto">
                        {bannedList.map((b) => (
                          <div
                            key={b.user_id}
                            className="border rounded-xl p-2 flex items-center gap-3"
                          >
                            <img
                              src={b.avatar_url || FALLBACK_AVATAR}
                              onError={(e) => {
                                e.currentTarget.src = FALLBACK_AVATAR;
                              }}
                              alt={b.display_name || t("s2.roomModals.defaultUser")}
                              className="w-10 h-10 rounded-full object-cover border bg-white cursor-pointer"
                              onClick={() => openUserCard?.(b.user_id)}
                            />
                            <div className="min-w-0 flex-1">
                              <div
                                className="font-semibold text-slate-900 truncate cursor-pointer"
                                onClick={() => openUserCard?.(b.user_id)}
                              >
                                {b.display_name || t("s2.roomModals.defaultUser")}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {b.banned_until
                                  ? t("s2.roomModals.bannedUntil", {
                                      date: new Date(b.banned_until).toLocaleString(locale),
                                    })
                                  : t("s2.roomModals.permanentBan")}
                              </div>
                              {b.reason ? (
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {t("s2.roomModals.banReason", { reason: b.reason })}
                                </div>
                              ) : null}
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-2"
                              onClick={() => unbanUser?.(b.user_id)}
                              disabled={!canModerate || settingsBusy}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              {t("s2.roomModals.unban")}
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

      <MicRequestsModal
        open={requestsOpen}
        onClose={() => setRequestsOpen(false)}
        requests={pendingRequests}
        onApprove={acceptRequest}
        onReject={rejectRequest}
        onCancelMyRequest={cancelMyMicRequest}
        currentUserId={user?.id}
        canModerate={canModerate}
        openUserCard={openUserCard}
      />

      {/* Leave / Minimize Room Sheet */}
      {leaveRoomOpen ? (
        <div
          dir={dir}
          className="fixed inset-0 z-[95]"
          onClick={() => setLeaveRoomOpen(false)}
        >
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
          <div className="absolute inset-0 flex items-end justify-center p-3">
            <div
              className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl"
              style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom, 0px))" }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative mb-4 text-center">
                <button
                  type="button"
                  onClick={() => setLeaveRoomOpen(false)}
                  className="absolute end-0 top-0 inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                  title={t("s2.roomModals.close")}
                  aria-label={t("s2.roomModals.close")}
                >
                  <X className="h-4 w-4" />
                </button>

                <div className="text-lg font-bold text-slate-900">
                  {t("s2.roomModals.leaveRoomTitle")}
                </div>
                <div className="mt-1 text-sm text-slate-500">
                  {t("s2.roomModals.leaveRoomSubtitle")}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <button
                  type="button"
                  className="flex flex-1 flex-col items-center gap-1"
                  onClick={() => {
                    setLeaveRoomOpen(false);
                    setShareOpen(true);
                  }}
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 transition">
                    <Share2 className="h-6 w-6 text-slate-700" />
                  </div>
                  <span className="text-xs text-slate-600">{t("s2.roomModals.share")}</span>
                </button>

                <button
                  type="button"
                  className="flex flex-1 flex-col items-center gap-1"
                  onClick={() => {
                    setLeaveRoomOpen(false);
                    if (typeof onMinimize === "function") {
                      onMinimize();
                      return;
                    }
                    setRoomData?.({
                      roomId,
                      name: room?.title || room?.name || t("s2.roomModals.liveRoomFallback"),
                    });
                    if (miniRoomActiveRef) miniRoomActiveRef.current = true;
                    setMiniRoomActive?.(true);
                    navigate?.("/");
                  }}
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 transition">
                    <Minimize2 className="h-6 w-6 text-slate-700" />
                  </div>
                  <span className="text-xs text-slate-600">{t("s2.roomModals.keepRunning")}</span>
                </button>

                <button
                  type="button"
                  className="flex flex-1 flex-col items-center gap-1"
                  onClick={handleExitRoom}
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-100 hover:bg-red-200 transition">
                    <Power className="h-6 w-6 text-red-600" />
                  </div>
                  <span className="text-xs font-semibold text-red-600">
                    {t("s2.roomModals.exitRoom")}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <LeaderboardModal
        open={showLeaderboard}
        onClose={() => setShowLeaderboard(false)}
        roomId={roomId || room?.id}
        leaderboardTab={leaderboardTab}
        setLeaderboardTab={setLeaderboardTab}
        leaderboardData={leaderboardData}
        fallbackAvatar={FALLBACK_AVATAR}
        onOpenUserCard={(userId, targetUser) => {
          if (!userId) return;
          setShowLeaderboard(false);
          openUserCard?.(userId, targetUser);
        }}
      />

      <PkModal
        open={showPkModal}
        onClose={() => setShowPkModal(false)}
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
        fallbackAvatar={FALLBACK_AVATAR}
        onCreatePk={handleCreatePk}
      />

      <PkResultCardModal
        open={pkResultOpen}
        resultData={pkResultData}
        canModerate={canModerate}
        fallbackAvatar={FALLBACK_AVATAR}
        onClose={() => setPkResultOpen?.(false)}
        onOpenUserCard={(uid) => {
          setPkResultOpen?.(false);
          openUserCard?.(uid);
        }}
        onRematch={() => {
          setPkResultOpen?.(false);
          setPkResultData?.(null);
          setShowPkModal?.(true);
        }}
      />

      <UserCardModal
        open={isUserCardOpen}
        onClose={closeUserCard}
        cardLoading={cardLoading}
        selectedUserProfile={selectedUserProfile}
        selectedUserId={selectedUserId}
        selectedUserIsMod={selectedUserIsMod}
        isSelfCard={isSelfCard}
        canShowOwnerTools={canShowOwnerTools}
        isOwner={isOwner}
        hostUserId={hostUser?.id || room?.owner_user_id || null}
        roomId={roomId || room?.id}
        targetMutedActive={targetMutedActive}
        moderatorsMap={moderatorsMap}
        effectiveSeats={effectiveSeats}
        FALLBACK_AVATAR={FALLBACK_AVATAR}
        mentionUser={mentionUser}
        openGiftPanelForUser={openGiftPanelForUser}
        goToProfilePage={goToProfilePage}
        onMessageUser={onMessageUser}
        onRemoveFromMic={removeFromMic}
        toast={toast}
        setInviteTargetUserId={setInviteTargetUserId}
        setInviteOnlyMode={setInviteOnlyMode}
        setSeatMenuSeatNo={setSeatMenuSeatNo}
        setSeatMenuOpen={setSeatMenuOpen}
        setInviteOpen={setInviteOpen}
        muteUser={muteUser}
        unmuteUser={unmuteUser}
        openKickConfirm={openKickConfirm}
        openBanConfirm={openBanConfirm}
        assignModerator={assignModerator}
        removeModerator={removeModerator}
      />
    </>
  );
}
