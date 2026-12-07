import React from 'react';
import { useTranslation } from 'react-i18next';
import ProfileIdentityBadges from '@/components/ProfileIdentityBadges';
import { CosmeticAvatar, CosmeticBadge } from '@/features/inventory/CosmeticAppearance';

const FALLBACK_AVATAR = '/default-avatar.svg';

function getRankBadge(index, t) {
  if (index === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-gradient-to-r from-yellow-100 to-yellow-50 text-yellow-800 font-bold shadow-sm border border-yellow-200 animate-float">
        <span className="text-sm drop-shadow-sm">🥇</span> {t('s2.roomCore.rankNumber', { rank: 1 })}
      </span>
    );
  }

  if (index === 1) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-gradient-to-r from-slate-200 to-slate-100 text-slate-700 font-bold shadow-sm border border-slate-300">
        <span className="text-sm drop-shadow-sm">🥈</span> {t('s2.roomCore.rankNumber', { rank: 2 })}
      </span>
    );
  }

  if (index === 2) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-200 to-amber-100 text-amber-800 font-bold shadow-sm border border-amber-300">
        <span className="text-sm drop-shadow-sm">🥉</span> {t('s2.roomCore.rankNumber', { rank: 3 })}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold border border-slate-200 transition-colors group-hover:bg-white group-hover:border-slate-300">
      {t('s2.roomCore.rankNumber', { rank: index + 1 })}
    </span>
  );
}

export default function ParticipantRosterRow({
  person: p,
  index,
  openUserCard,
  identityFor,
  appearance = null,
  hideZeroSupport = false,
}) {
  const { t, i18n } = useTranslation();
  const isTopThree = Number.isInteger(index) && index < 3;
  const displayName = p.name || t('s2.roomCore.defaultUser');
  const avatarSrc = p.avatar || p.avatar_url || FALLBACK_AVATAR;

  return (
    <button
      type="button"
      onClick={() => openUserCard?.(p.user_id, p)}
      className={`group w-full text-start border rounded-xl p-3 transition-all duration-300 ease-out flex items-center justify-between gap-3 hover:-translate-y-1 hover:shadow-lg ${
        isTopThree
          ? index === 0
            ? 'bg-gradient-to-r from-yellow-50 to-white border-yellow-200 hover:border-yellow-400 gold-shine'
            : index === 1
              ? 'bg-gradient-to-r from-slate-50 to-white border-slate-200 hover:border-slate-400'
              : 'bg-gradient-to-r from-amber-50 to-white border-amber-200 hover:border-amber-400'
          : 'bg-white border-slate-100 hover:border-slate-300 hover:bg-slate-50'
      }`}
      title={t('s2.roomCore.openUserCard')}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative shrink-0">
          <CosmeticAvatar compact appearance={appearance}>
            <img
              src={avatarSrc}
              alt={displayName}
              onError={(e) => {
                e.currentTarget.src = FALLBACK_AVATAR;
              }}
              className={`w-12 h-12 rounded-full object-cover border-2 bg-white transition-transform duration-500 group-hover:scale-110 group-hover:rotate-3 ${
                index === 0
                  ? 'border-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.5)]'
                  : index === 1
                    ? 'border-slate-300 shadow-[0_0_12px_rgba(148,163,184,0.4)]'
                    : index === 2
                      ? 'border-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.4)]'
                      : 'border-slate-200 group-hover:border-slate-300 group-hover:shadow-md'
              }`}
            />
          </CosmeticAvatar>
          {index === 0 && (
            <div className="absolute -top-2.5 -end-2.5 text-xl animate-bounce drop-shadow-md">
              👑
            </div>
          )}
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-slate-900 truncate group-hover:text-blue-600 transition-colors">
              {displayName}
            </span>
            <CosmeticBadge appearance={appearance} />

            {p.is_host ? (
              <span className="text-[10px] px-2 py-0.5 rounded-md bg-gradient-to-r from-amber-100 to-orange-100 text-amber-800 border border-amber-200 font-bold shadow-sm animate-pulse-soft tracking-wide">
                {t('s2.roomCore.hostBadge')}
              </span>
            ) : null}
          </div>

          {p.roleLabel && <small className="text-slate-600">{p.roleLabel}</small>}
          <div className="mt-1.5 flex items-center flex-wrap gap-2">
            <ProfileIdentityBadges profile={identityFor?.(p.identity)} />
            {Number.isInteger(index) && getRankBadge(index, t)}
          </div>
        </div>
      </div>

      {(!hideZeroSupport || Number(p.support_coins || 0) > 0) && (
        <div className="text-end shrink-0 max-w-[35%] break-words transition-transform duration-300 group-hover:scale-105">
          <div
            className={`font-black text-lg ${
              index === 0
                ? 'text-yellow-600'
                : index === 1
                  ? 'text-slate-600'
                  : index === 2
                    ? 'text-amber-600'
                    : 'text-slate-800'
            }`}
          >
            {(p.support_coins || 0).toLocaleString(i18n.resolvedLanguage || i18n.language || undefined)}
          </div>
          <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
            {t('s2.roomCore.coins')}
          </div>
        </div>
      )}
    </button>
  );
}
