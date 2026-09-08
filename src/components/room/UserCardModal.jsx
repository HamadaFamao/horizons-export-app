import VipBadge from '@/components/VipBadge';
import useSharedIdentities from '@/hooks/useSharedIdentities';
import React from "react";
import {
  Loader2,
  AtSign,
  Heart,
  Gift,
  Crown,
  ShieldBan,
  Shield,
  Mic,
  XCircle,
  X,
  User as UserIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import LevelBadge from "@/components/LevelBadge";
import { getLevelFromXp } from "@/lib/xpLevelUtils";

export default function UserCardModal({
  open,
  onClose,
  cardLoading,
  selectedUserProfile,
  selectedUserId,
  isSelfCard,
  canShowOwnerTools,
  isOwner,
  hostUserId,
  targetMutedActive,
  moderatorsMap,
  effectiveSeats = [],
  FALLBACK_AVATAR,
  mentionUser,
  openGiftPanelForUser,
  goToProfilePage,
  toast,
  setInviteTargetUserId,
  selectedUserIsMod,
  setInviteOnlyMode,
  setSeatMenuSeatNo,
  setSeatMenuOpen,
  setInviteOpen,
  muteUser,
  unmuteUser,
  openKickConfirm,
  openBanConfirm,
  assignModerator,
  removeModerator,
}) {
  const identityFor = useSharedIdentities(open && selectedUserProfile ? [selectedUserProfile] : []);
  const presentationProfile = identityFor(selectedUserProfile);
  if (!open) return null;

  const safeModeratorsMap =
    moderatorsMap instanceof Map ? moderatorsMap : new Map();

  const cardName = presentationProfile?.name || "User";
const cardAvatar = presentationProfile?.avatar_url || FALLBACK_AVATAR;

const cardId =
  presentationProfile?.display_id ??
  presentationProfile?.profile_id ??
  null;

const cardLevel =
  Number(
    presentationProfile?.currentLevel ??
    presentationProfile?.current_level ??
    presentationProfile?.level ??
    presentationProfile?.wallet_level ??
    presentationProfile?.walletLevel ??
    presentationProfile?.user_level ??
    0
  ) || null;

const cardXp = Number(presentationProfile?.xp || 0);
const computedLevel = cardXp > 0
  ? getLevelFromXp(cardXp)?.currentLevel
  : (cardLevel || null);

const cardStaffRole = presentationProfile?.staff_role || 
                      presentationProfile?.staffRole || null;
const cardOccupation = presentationProfile?.occupation || null;

const cardFamily =
  presentationProfile?.memberships?.family?.name ??
  presentationProfile?.family_name ??
  presentationProfile?.agency_name ??
  null;

const vipNumber =
  Number(
    presentationProfile?.vip_number ??
    presentationProfile?.vipLevel ??
    presentationProfile?.vip_level ??
    presentationProfile?.plan_level ??
    (presentationProfile?.is_vip ? 1 : 0)
  ) || 0;

const vipBadgeMap = {
  1: {
    label: "VIP 1",
    className: "bg-sky-50 text-sky-700 border border-sky-200",
  },
  2: {
    label: "VIP 2",
    className: "bg-violet-50 text-violet-700 border border-violet-200",
  },
  3: {
    label: "VIP 3",
    className: "bg-amber-50 text-amber-700 border border-amber-200",
  },
  4: {
    label: "VIP 4",
    className: "bg-rose-50 text-rose-700 border border-rose-200",
  },
};

const vipBadge =
  vipNumber > 0 ? vipBadgeMap[Math.min(vipNumber, 4)] : null;

const planKey = String(presentationProfile?.plan || "").toLowerCase();

const planBadgeMap = {
  free: null,
  silver: {
    label: "Silver",
    className: "bg-slate-50 text-slate-700 border border-slate-200",
  },
  gold: {
    label: "Gold",
    className: "bg-yellow-50 text-yellow-700 border border-yellow-200",
  },
  platinum: {
    label: "Platinum",
    className: "bg-cyan-50 text-cyan-700 border border-cyan-200",
  },
  diamond: {
    label: "Diamond",
    className: "bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200",
  },
};

const planBadge = planBadgeMap[planKey] || null;

const cardIsMod = !!selectedUserIsMod;

const cardIsHost =
  String(selectedUserId || "") === String(hostUserId || "");

const cardIsAdmin = cardIsMod; 

  const handleInviteMic = () => {
    if (!selectedUserId) return;

    const firstEmptySeatNo =
      (effectiveSeats || [])
        .filter((s) => !s.user_id && !s.locked)
        .sort((a, b) => (a.seat_no || 0) - (b.seat_no || 0))[0]?.seat_no ??
      null;

    if (!firstEmptySeatNo) {
      toast("No empty seat", 1200);
      return;
    }

    setInviteTargetUserId(selectedUserId);
    setInviteOnlyMode(true);
    setSeatMenuSeatNo(firstEmptySeatNo);
    onClose();
    setSeatMenuOpen(true);
    setInviteOpen(true);
  };

  const handleMuteToggle = async () => {
    if (!selectedUserId) return;

    if (targetMutedActive) {
      await unmuteUser(selectedUserId);
    } else {
      await muteUser(selectedUserId);
    }

    onClose();
  };

  const handleKick = () => {
    if (!selectedUserId) return;
    onClose();
    setTimeout(() => openKickConfirm(selectedUserId), 50);
  };

  const handleBan = () => {
    if (!selectedUserId) return;
    onClose();
    setTimeout(() => openBanConfirm(selectedUserId), 50);
  };

  const handleModeratorToggle = () => {
  if (!selectedUserId) return;

  if (cardIsMod) {
    removeModerator(selectedUserId);
  } else {
    assignModerator(selectedUserId);
  }

  onClose();
};

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/40 flex items-end sm:items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-violet-100 overflow-hidden max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-violet-100 bg-gradient-to-r from-violet-50 to-rose-50 flex items-center justify-between">
          <div className="font-semibold flex items-center gap-2">
            <UserIcon className="w-4 h-4 text-slate-600" />
            User
          </div>

          <button
            className="min-h-[44px] min-w-[44px] px-2 rounded-xl text-sm text-slate-600 hover:bg-violet-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500"
            onClick={onClose}
            type="button"
          >
            Close
          </button>
        </div>

        <div className="p-4">
          {cardLoading ? (
            <div className="flex items-center gap-2 text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading...
            </div>
          ) : selectedUserProfile ? (
            <>
              <div className="flex items-center gap-3">
                <img
                  src={cardAvatar}
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_AVATAR;
                  }}
                  alt={cardName}
                  data-vip-tier={vipBadge ? vipNumber : undefined} className="famo-identity-avatar shrink-0 w-16 h-16 rounded-full object-cover border bg-white"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="min-w-0 max-w-full font-semibold text-slate-900 [overflow-wrap:anywhere]">
                      {cardName}
                    </div>

                    {cardIsHost ? (
  <span className="relative overflow-hidden inline-flex items-center gap-1.5 text-xs px-3 py-0.5 rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-600 text-amber-950 font-black tracking-widest shadow-[0_0_15px_rgba(251,191,36,0.8)] border border-yellow-200 hover:scale-105 transition-all duration-300 after:absolute after:top-0 after:left-0 after:w-full after:h-1/2 after:bg-gradient-to-b after:from-white/60 after:to-transparent after:animate-pulse">
    HOST
  </span>
) : null}

{cardIsMod ? (
  <span className="relative overflow-hidden inline-flex items-center gap-1.5 text-xs px-3 py-0.5 rounded-full bg-gradient-to-r from-indigo-500 via-blue-400 to-indigo-600 text-white font-black tracking-widest shadow-[0_0_15px_rgba(99,102,241,0.8)] border border-indigo-300 hover:scale-105 transition-all duration-300 after:absolute after:top-0 after:left-0 after:w-full after:h-1/2 after:bg-gradient-to-b after:from-white/50 after:to-transparent after:animate-pulse">
    MOD
  </span>
) : null}

{vipBadge ? <VipBadge tier={vipNumber} /> : null}

{planBadge ? (
  <span
    className={`relative overflow-hidden inline-flex items-center gap-1.5 text-xs px-3 py-0.5 rounded-full font-extrabold tracking-widest shadow-[0_0_15px_rgba(255,255,255,0.4)] border border-white/50 saturate-150 brightness-110 hover:scale-105 transition-all duration-300 after:absolute after:top-0 after:left-0 after:w-full after:h-1/2 after:bg-gradient-to-b after:from-white/50 after:to-transparent after:animate-pulse ${planBadge.className}`}
  >
    {planBadge.label}
  </span>
) : null}

{computedLevel && computedLevel > 0 ? (
  <LevelBadge level={computedLevel} size="sm" showName={false} />
) : null}

{cardStaffRole && (
  <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-bold border ${
    cardStaffRole === 'manager' ? 'bg-purple-100 text-purple-800 border-purple-200' :
    cardStaffRole === 'admin' ? 'bg-red-100 text-red-800 border-red-200' :
    'bg-blue-100 text-blue-800 border-blue-200'
  }`}>
    🛡️ {cardStaffRole === 'manager' ? 'Manager' : 
         cardStaffRole === 'admin' ? 'Admin' : 'Mod'}
  </span>
)}
                  </div>

                  <div className="mt-2 flex flex-wrap gap-2 text-[12px] text-slate-600 [&>span]:max-w-full [&>span]:break-words">
                    {cardId ? (
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 border">
                        ID: <b className="text-slate-800">{cardId}</b>
                      </span>
                    ) : null}

                    {cardFamily ? (
                      <span className="px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-pink-700">
                        Family: <b>{cardFamily}</b>
                      </span>
                    ) : null}

                    {cardOccupation ? (
                      <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700">
                        💼 <b>{cardOccupation}</b>
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  className="gap-2 min-h-[44px]"
                  disabled={isSelfCard}
                  onClick={() => mentionUser(selectedUserProfile)}
                >
                  <AtSign className="w-4 h-4" />
                  Mention
                </Button>

                <Button
                  variant="outline"
                  className="gap-2 min-h-[44px]"
                  disabled={isSelfCard}
                  onClick={() => {
                    toast("❤️ Like (soon)", 1200);
                    onClose();
                  }}
                >
                  <Heart className="w-4 h-4" />
                  Like
                </Button>

                <Button
                  variant="outline"
                  className="gap-2 min-h-[44px]"
                  disabled={isSelfCard}
                  onClick={() => {
                    openGiftPanelForUser(selectedUserProfile);
                    onClose();
                  }}
                >
                  <Gift className="w-4 h-4" />
                  Send Gift
                </Button>

                <Button
                  type="button"
                  className="gap-2 min-h-[44px]"
                  onClick={() => {
                    onClose();
                    goToProfilePage(selectedUserId);
                  }}
                >
                  View Profile
                </Button>
              </div>

              {canShowOwnerTools ? (
                <div className="mt-4 border-t pt-3">
                  <div className="text-xs text-slate-500 mb-2">
                    Owner / Moderator tools
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      className="gap-2 min-h-[44px]"
                      onClick={handleInviteMic}
                    >
                      <Mic className="w-4 h-4" />
                      Invite Mic
                    </Button>

                    <Button
                      variant="outline"
                      className="gap-2 min-h-[44px]"
                      onClick={handleMuteToggle}
                    >
                      <XCircle className="w-4 h-4" />
                      {targetMutedActive ? "Unmute Chat" : "Mute Chat"}
                    </Button>

                    <Button
                      variant="outline"
                      className="gap-2 min-h-[44px]"
                      onClick={handleKick}
                    >
                      <X className="w-4 h-4" />
                      Kick
                    </Button>

                    <Button
                      className="gap-2 min-h-[44px] bg-rose-600 hover:bg-rose-700"
                      onClick={handleBan}
                    >
                      <ShieldBan className="w-4 h-4" />
                      Ban
                    </Button>

                    {isOwner ? (
  <Button
    variant="outline"
    className="gap-2 min-h-[44px]"
    onClick={handleModeratorToggle}
  >
    <Shield className="w-4 h-4" />
    {cardIsMod ? "Remove Mod" : "Make Mod"}
  </Button>
) : null}
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <div className="text-sm text-slate-500">No user data</div>
          )}
        </div>
      </div>
    </div>
  );
}
