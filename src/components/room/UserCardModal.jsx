import ParticipantIdentity from './ParticipantIdentity';
import useSharedIdentities from '@/hooks/useParticipantIdentities';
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

  const cardIsMod=!!selectedUserIsMod;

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
              <ParticipantIdentity profile={presentationProfile} selectedUserId={selectedUserId} hostUserId={hostUserId} selectedUserIsMod={selectedUserIsMod} FALLBACK_AVATAR={FALLBACK_AVATAR}/>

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
