import ParticipantIdentity from './ParticipantIdentity';
import useSharedIdentities from '@/hooks/useParticipantIdentities';
import useCosmeticAppearance from '@/features/inventory/useCosmeticAppearance';
import { CosmeticAvatar, CosmeticBadge } from '@/features/inventory/CosmeticAppearance';
import ReportModal from '@/components/ReportModal';
import { setConnectionFollow, connectionError } from '@/lib/connections';
import { getOrCreateThread } from '@/lib/messagingUtils';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  Loader2,
  AtSign,
  UserPlus,
  UserCheck,
  Gift,
  ShieldBan,
  Shield,
  Mic,
  MicOff,
  MessageCircle,
  Flag,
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
  roomId = null,
  targetMutedActive,
  effectiveSeats = [],
  FALLBACK_AVATAR = "/default-avatar.svg",
  mentionUser,
  openGiftPanelForUser,
  goToProfilePage,
  onMessageUser,
  onRemoveFromMic,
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
  const { t, i18n } = useTranslation();
  const { user: currentUser } = useAuth();
  const navigate = useNavigate();

  const isDemoVisitor = Boolean(
    selectedUserProfile?.is_demo_visitor ||
      selectedUserProfile?.raw_participant?.is_demo_visitor
  );

  const identityFor = useSharedIdentities(
    open && selectedUserProfile ? [selectedUserProfile] : []
  );
  const presentationProfile = identityFor(selectedUserProfile);

  const appearanceMap = useCosmeticAppearance({
    surface: 'room',
    contextId: roomId || selectedUserId,
    targets: open && selectedUserId && !isDemoVisitor ? [String(selectedUserId)] : [],
    enabled: Boolean(open && selectedUserId && !isDemoVisitor),
  });
  const appearance = selectedUserId ? appearanceMap?.[String(selectedUserId)] : null;

  const [isFollowingTarget, setIsFollowingTarget] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [messageBusy, setMessageBusy] = useState(false);
  const [showReportUser, setShowReportUser] = useState(false);

  useEffect(() => {
    let active = true;
    setIsFollowingTarget(false);
    setShowReportUser(false);

    if (!open || !selectedUserId || isSelfCard || isDemoVisitor || !currentUser?.id) {
      return undefined;
    }

    supabase
      .rpc('get_profile_social_stats', { p_target_user_id: selectedUserId })
      .then(({ data }) => {
        if (!active || !data) return;
        setIsFollowingTarget(Boolean(data?.is_following || data?.following));
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [open, selectedUserId, isSelfCard, isDemoVisitor, currentUser?.id]);

  if (!open) return null;

  const cardIsMod = Boolean(selectedUserIsMod);
  const targetSeatedInfo = (effectiveSeats || []).find(
    (s) => s.user_id && selectedUserId && String(s.user_id) === String(selectedUserId)
  );
  const hasEmptySeat = (effectiveSeats || []).some((s) => !s.user_id && !s.locked);

  const handleInviteMic = () => {
    if (!selectedUserId || isDemoVisitor) return;

    const firstEmptySeatNo =
      (effectiveSeats || [])
        .filter((s) => !s.user_id && !s.locked)
        .sort((a, b) => (a.seat_no || 0) - (b.seat_no || 0))[0]?.seat_no ?? null;

    if (!firstEmptySeatNo) {
      toast?.(t("s2.roomModals.noEmptySeat"), 1200);
      return;
    }

    setInviteTargetUserId?.(selectedUserId);
    setInviteOnlyMode?.(true);
    setSeatMenuSeatNo?.(firstEmptySeatNo);
    onClose?.();
    setSeatMenuOpen?.(true);
    setInviteOpen?.(true);
  };

  const handleMuteToggle = async () => {
    if (!selectedUserId || isDemoVisitor) return;
    if (targetMutedActive) {
      await unmuteUser?.(selectedUserId);
    } else {
      await muteUser?.(selectedUserId);
    }
    onClose?.();
  };

  const handleKick = () => {
    if (!selectedUserId || isDemoVisitor) return;
    onClose?.();
    setTimeout(() => openKickConfirm?.(selectedUserId), 50);
  };

  const handleBan = () => {
    if (!selectedUserId || isDemoVisitor) return;
    onClose?.();
    setTimeout(() => openBanConfirm?.(selectedUserId), 50);
  };

  const handleModeratorToggle = () => {
    if (!selectedUserId || isDemoVisitor) return;
    if (cardIsMod) {
      removeModerator?.(selectedUserId);
    } else {
      assignModerator?.(selectedUserId);
    }
    onClose?.();
  };

  const handleFollowToggle = async () => {
    if (!selectedUserId || isSelfCard || isDemoVisitor || followBusy) return;
    setFollowBusy(true);
    try {
      const next = !isFollowingTarget;
      await setConnectionFollow(selectedUserId, next);
      setIsFollowingTarget(next);
    } catch (err) {
      toast?.(connectionError(err), 1600);
    } finally {
      setFollowBusy(false);
    }
  };

  const handlePrivateMessage = async () => {
    if (!selectedUserId || isSelfCard || isDemoVisitor || messageBusy) return;
    if (typeof onMessageUser === "function") {
      onMessageUser(selectedUserProfile);
      onClose?.();
      return;
    }
    if (!currentUser?.id) return;
    setMessageBusy(true);
    try {
      const threadId = await getOrCreateThread(currentUser.id, selectedUserId);
      if (threadId) {
        onClose?.();
        navigate(`/messages/${threadId}`);
      }
    } catch (err) {
      toast?.(err?.message || t("s2.roomModals.actionFailed"), 1400);
    } finally {
      setMessageBusy(false);
    }
  };

  return (
    <div
      dir={i18n.dir()}
      className="fixed inset-0 z-[70] bg-black/40 flex items-end sm:items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-violet-100 overflow-hidden max-h-[90dvh] overflow-y-auto"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-violet-100 bg-gradient-to-r from-violet-50 to-rose-50 flex items-center justify-between">
          <div className="font-semibold flex items-center gap-2 text-slate-900">
            <UserIcon className="w-4 h-4 text-slate-600" />
            <span>{t("s2.roomModals.userCardTitle")}</span>
            {!isDemoVisitor && appearance ? <CosmeticBadge appearance={appearance} /> : null}
          </div>

          <button
            className="min-h-[44px] min-w-[44px] px-2 rounded-xl text-sm text-slate-600 hover:bg-violet-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500"
            onClick={onClose}
            type="button"
          >
            {t("s2.roomModals.close")}
          </button>
        </div>

        <div className="p-4">
          {cardLoading ? (
            <div className="flex items-center gap-2 text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin" />
              {t("s2.roomModals.loading")}
            </div>
          ) : selectedUserProfile ? (
            <>
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  {appearance?.frame ? (
                    <div className="flex items-center gap-3">
                      <CosmeticAvatar appearance={appearance}>
                        <img
                          src={presentationProfile?.avatar_url || FALLBACK_AVATAR}
                          onError={(e) => {
                            e.currentTarget.src = FALLBACK_AVATAR;
                          }}
                          alt={presentationProfile?.name || t("s2.roomCore.defaultUser")}
                          className="w-14 h-14 rounded-full object-cover border bg-white"
                        />
                      </CosmeticAvatar>
                      <div className="min-w-0 flex-1">
                        <ParticipantIdentity
                          profile={presentationProfile}
                          selectedUserId={selectedUserId}
                          hostUserId={hostUserId}
                          selectedUserIsMod={selectedUserIsMod}
                          FALLBACK_AVATAR={FALLBACK_AVATAR}
                        />
                      </div>
                    </div>
                  ) : (
                    <ParticipantIdentity
                      profile={presentationProfile}
                      selectedUserId={selectedUserId}
                      hostUserId={hostUserId}
                      selectedUserIsMod={selectedUserIsMod}
                      FALLBACK_AVATAR={FALLBACK_AVATAR}
                    />
                  )}
                </div>
              </div>

              {isDemoVisitor ? (
                <div className="mt-4 space-y-3">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600 text-center">
                    {t("s2.roomModals.visitorActionsUnavailable")}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full min-h-[44px]"
                    onClick={onClose}
                  >
                    {t("s2.roomModals.close")}
                  </Button>
                </div>
              ) : (
                <>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      className="gap-2 min-h-[44px]"
                      disabled={isSelfCard}
                      onClick={() => mentionUser?.(selectedUserProfile)}
                    >
                      <AtSign className="w-4 h-4" />
                      {t("s2.roomModals.mention")}
                    </Button>

                    <Button
                      variant={isFollowingTarget ? "default" : "outline"}
                      className="gap-2 min-h-[44px]"
                      disabled={isSelfCard || followBusy}
                      onClick={handleFollowToggle}
                    >
                      {followBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isFollowingTarget ? (
                        <UserCheck className="w-4 h-4" />
                      ) : (
                        <UserPlus className="w-4 h-4" />
                      )}
                      {isFollowingTarget
                        ? t("s2.roomModals.followingUser")
                        : t("s2.roomModals.followUser")}
                    </Button>

                    <Button
                      variant="outline"
                      className="gap-2 min-h-[44px]"
                      disabled={isSelfCard}
                      onClick={() => {
                        openGiftPanelForUser?.(selectedUserProfile);
                        onClose?.();
                      }}
                    >
                      <Gift className="w-4 h-4" />
                      {t("s2.roomModals.sendGift")}
                    </Button>

                    <Button
                      variant="outline"
                      className="gap-2 min-h-[44px]"
                      disabled={isSelfCard || messageBusy}
                      onClick={handlePrivateMessage}
                    >
                      {messageBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <MessageCircle className="w-4 h-4" />
                      )}
                      {t("s2.roomModals.privateMessage")}
                    </Button>

                    <Button
                      type="button"
                      className="gap-2 min-h-[44px]"
                      onClick={() => {
                        onClose?.();
                        goToProfilePage?.(selectedUserId);
                      }}
                    >
                      {t("s2.roomModals.viewProfile")}
                    </Button>

                    {!isSelfCard ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="gap-2 min-h-[44px] text-rose-600 border-rose-200 hover:bg-rose-50"
                        onClick={() => setShowReportUser(true)}
                      >
                        <Flag className="w-4 h-4" />
                        {t("s2.roomModals.reportUser")}
                      </Button>
                    ) : null}
                  </div>

                  {canShowOwnerTools ? (
                    <div className="mt-4 border-t pt-3">
                      <div className="text-xs text-slate-500 mb-2">
                        {t("s2.roomModals.ownerModTools")}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {!targetSeatedInfo && hasEmptySeat ? (
                          <Button
                            variant="outline"
                            className="gap-2 min-h-[44px]"
                            onClick={handleInviteMic}
                          >
                            <Mic className="w-4 h-4" />
                            {t("s2.roomModals.inviteMic")}
                          </Button>
                        ) : null}

                        {targetSeatedInfo && typeof onRemoveFromMic === "function" ? (
                          <Button
                            variant="outline"
                            className="gap-2 min-h-[44px] text-amber-700 border-amber-200 hover:bg-amber-50"
                            onClick={() => {
                              onRemoveFromMic(selectedUserId);
                              onClose?.();
                            }}
                          >
                            <MicOff className="w-4 h-4" />
                            {t("s2.roomModals.removeFromMic")}
                          </Button>
                        ) : null}

                        <Button
                          variant="outline"
                          className="gap-2 min-h-[44px]"
                          onClick={handleMuteToggle}
                        >
                          <XCircle className="w-4 h-4" />
                          {targetMutedActive
                            ? t("s2.roomModals.unmuteChat")
                            : t("s2.roomModals.muteChat")}
                        </Button>

                        <Button
                          variant="outline"
                          className="gap-2 min-h-[44px]"
                          onClick={handleKick}
                        >
                          <X className="w-4 h-4" />
                          {t("s2.roomModals.kick")}
                        </Button>

                        <Button
                          className="gap-2 min-h-[44px] bg-rose-600 hover:bg-rose-700"
                          onClick={handleBan}
                        >
                          <ShieldBan className="w-4 h-4" />
                          {t("s2.roomModals.ban")}
                        </Button>

                        {isOwner ? (
                          <Button
                            variant="outline"
                            className="gap-2 min-h-[44px]"
                            onClick={handleModeratorToggle}
                          >
                            <Shield className="w-4 h-4" />
                            {cardIsMod
                              ? t("s2.roomModals.removeMod")
                              : t("s2.roomModals.makeMod")}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </>
              )}

              <ReportModal
                isOpen={showReportUser}
                onClose={() => setShowReportUser(false)}
                reportType="user"
                targetId={selectedUserId}
                targetName={
                  selectedUserProfile?.name ||
                  selectedUserProfile?.display_name ||
                  t("s2.roomModals.defaultUser")
                }
              />
            </>
          ) : (
            <div className="text-sm text-slate-500">{t("s2.roomModals.noUserData")}</div>
          )}
        </div>
      </div>
    </div>
  );
}
