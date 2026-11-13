import React from 'react';
import { useTranslation } from 'react-i18next';
import VipBadge from '@/components/VipBadge';
import LevelBadge from '@/components/LevelBadge';
import { getLevelFromXp } from '@/lib/xpLevelUtils';
import { getStaffPresentation } from '@/lib/staffPresentation';

// Shared directly with the established Voice Room participant card.
export default function ParticipantIdentity({
  profile: presentationProfile,
  selectedUserId,
  hostUserId,
  selectedUserIsMod,
  FALLBACK_AVATAR = '/default-avatar.svg',
}) {
  const { t } = useTranslation();
  const cardName = presentationProfile?.name || t('s2.roomCore.defaultUser');
  const staffPresentation = getStaffPresentation(presentationProfile);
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

  // Preserve this card's established display mapping without exposing raw authority.
  const cardStaffRole = staffPresentation?.role || (presentationProfile && Object.prototype.hasOwnProperty.call(presentationProfile, 'room_badge')
    ? presentationProfile.room_badge
    : presentationProfile?.staff_role || presentationProfile?.staffRole || null);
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
      label: t('s2.roomCore.vipTier', { tier: 1 }),
      className: "bg-sky-50 text-sky-700 border border-sky-200",
    },
    2: {
      label: t('s2.roomCore.vipTier', { tier: 2 }),
      className: "bg-violet-50 text-violet-700 border border-violet-200",
    },
    3: {
      label: t('s2.roomCore.vipTier', { tier: 3 }),
      className: "bg-amber-50 text-amber-700 border border-amber-200",
    },
    4: {
      label: t('s2.roomCore.vipTier', { tier: 4 }),
      className: "bg-rose-50 text-rose-700 border border-rose-200",
    },
  };

  const vipBadge =
    !staffPresentation && vipNumber > 0 ? vipBadgeMap[Math.min(vipNumber, 4)] : null;

  const planKey = String(presentationProfile?.plan || "").toLowerCase();

  const planBadgeMap = {
    free: null,
    silver: {
      label: t('s2.roomCore.planSilver'),
      className: "bg-slate-50 text-slate-700 border border-slate-200",
    },
    gold: {
      label: t('s2.roomCore.planGold'),
      className: "bg-yellow-50 text-yellow-700 border border-yellow-200",
    },
    platinum: {
      label: t('s2.roomCore.planPlatinum'),
      className: "bg-cyan-50 text-cyan-700 border border-cyan-200",
    },
    diamond: {
      label: t('s2.roomCore.planDiamond'),
      className: "bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200",
    },
  };

  const planBadge = (!staffPresentation && planBadgeMap[planKey]) || null;

  const cardIsMod = !!selectedUserIsMod;

  const cardIsHost =
    String(selectedUserId || "") === String(hostUserId || "");

  return (
    <div className="flex items-center gap-3">
      <img
        src={cardAvatar}
        onError={(e) => {
          e.currentTarget.src = FALLBACK_AVATAR;
        }}
        alt={cardName}
        data-vip-tier={vipBadge ? vipNumber : undefined}
        className="famo-identity-avatar shrink-0 w-16 h-16 rounded-full object-cover border bg-white"
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="min-w-0 max-w-full font-semibold text-slate-900 [overflow-wrap:anywhere]">
            {cardName}
          </div>

          {cardIsHost ? (
            <span className="relative overflow-hidden inline-flex items-center gap-1.5 text-xs px-3 py-0.5 rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-600 text-amber-950 font-black tracking-widest shadow-[0_0_15px_rgba(251,191,36,0.8)] border border-yellow-200 hover:scale-105 transition-all duration-300 after:absolute after:top-0 after:left-0 after:w-full after:h-1/2 after:bg-gradient-to-b after:from-white/60 after:to-transparent after:animate-pulse">
              {t('s2.roomCore.hostBadge')}
            </span>
          ) : null}

          {cardIsMod ? (
            <span className="relative overflow-hidden inline-flex items-center gap-1.5 text-xs px-3 py-0.5 rounded-full bg-gradient-to-r from-indigo-500 via-blue-400 to-indigo-600 text-white font-black tracking-widest shadow-[0_0_15px_rgba(99,102,241,0.8)] border border-indigo-300 hover:scale-105 transition-all duration-300 after:absolute after:top-0 after:left-0 after:w-full after:h-1/2 after:bg-gradient-to-b after:from-white/50 after:to-transparent after:animate-pulse">
              {t('s2.roomCore.modBadge')}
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

          {!staffPresentation && computedLevel && computedLevel > 0 ? (
            <LevelBadge level={computedLevel} size="sm" showName={false} />
          ) : null}

          {cardStaffRole && (
            <span
              className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-bold border ${
                cardStaffRole === 'manager'
                  ? 'bg-purple-100 text-purple-800 border-purple-200'
                  : cardStaffRole === 'admin'
                    ? 'bg-red-100 text-red-800 border-red-200'
                    : 'bg-blue-100 text-blue-800 border-blue-200'
              }`}
            >
              🛡️{' '}
              {cardStaffRole === 'manager'
                ? t('s2.roomCore.staffManager')
                : cardStaffRole === 'admin'
                  ? t('s2.roomCore.staffAdmin')
                  : t('s2.roomCore.staffMod')}
            </span>
          )}
        </div>

        <div className="mt-2 flex flex-wrap gap-2 text-[12px] text-slate-600 [&>span]:max-w-full [&>span]:break-words">
          {cardId ? (
            <span className="px-2 py-0.5 rounded-full bg-slate-100 border">
              {t('s2.roomCore.idPrefix')} <b className="text-slate-800">{cardId}</b>
            </span>
          ) : null}

          {cardFamily ? (
            <span className="px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-pink-700">
              {t('s2.roomCore.familyPrefix')} <b>{cardFamily}</b>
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
  );
}
