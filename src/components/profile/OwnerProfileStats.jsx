import React from 'react';
import { Coins, Gem, Sparkles, TrendingUp } from 'lucide-react';
import { formatXp } from '@/utils/levels';

export default function OwnerProfileStats({ profile, levelStats, onCoins, onConvert }) {
  const tile = 'owner-profile__stat min-w-0 rounded-2xl border border-white/80 p-4 sm:p-5';
  return (
    <section aria-label="Wallet and level statistics" className="owner-profile__stats grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <button onClick={onCoins} className={`${tile} text-left bg-amber-50 hover:bg-amber-100 transition-colors focus-visible:ring-2 focus-visible:ring-amber-400`}>
        <Coins className="h-5 w-5 text-amber-600 mb-3" />
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">Coins</p>
        <p className="text-xl sm:text-2xl font-extrabold text-gray-900 break-words mt-1">{formatXp(profile.coins || 0)}</p>
        <p className="text-xs text-amber-700 mt-2">Recharge →</p>
      </button>
      <div className={`${tile} bg-indigo-50`}>
        <Gem className="h-5 w-5 text-indigo-600 mb-3" />
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">Gems</p>
        <p className="text-xl sm:text-2xl font-extrabold text-gray-900 break-words mt-1">{formatXp(profile.gems || 0)}</p>
        <button onClick={onConvert} disabled={(profile.gems || 0) < 1000} className="text-xs font-semibold text-indigo-700 mt-2 rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:underline focus-visible:ring-2 focus-visible:ring-indigo-400">Convert to Coins</button>
      </div>
      <div className={`${tile} bg-rose-50`}>
        <Sparkles className="h-5 w-5 text-rose-500 mb-3" />
        <p className="text-xs font-semibold uppercase tracking-wider text-rose-700">Total XP</p>
        <p className="text-xl sm:text-2xl font-extrabold text-gray-900 break-words mt-1">{formatXp(profile.xp || 0)}</p>
        <p className="text-xs text-rose-600 mt-2">Experience earned</p>
      </div>
      <div className={`${tile} owner-profile__growth bg-emerald-50`}>
        <TrendingUp className="h-5 w-5 text-emerald-600 mb-3" />
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">Level progress</p>
        {levelStats && <>
          <div className="owner-profile__level-ring" style={{ '--level-progress': `${levelStats.progress * 100}%` }} aria-hidden="true"><span>{levelStats.level}<small>LEVEL</small></span></div>
          <p className="font-extrabold text-gray-900 mt-1">Level {levelStats.level} <span className="text-sm font-medium text-emerald-700">→ {levelStats.level + 1}</span></p>
          <div role="progressbar" aria-label="Level progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(levelStats.progress * 100)} className="h-2 bg-emerald-100 rounded-full overflow-hidden my-3">
            <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500" style={{ width: `${levelStats.progress * 100}%` }} />
          </div>
          <p className="text-xs text-emerald-800 break-words">{formatXp(levelStats.xpInLevel)} / {formatXp(levelStats.xpToNext)} XP</p>
        </>}
      </div>
    </section>
  );
}
