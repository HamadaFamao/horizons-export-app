import React from 'react';
import { X, Trophy, ArrowUpRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import SpinWheelIcon from '@/components/games/SpinWheelIcon';
import RaceGameIcon from '@/components/games/RaceGameIcon';
import LudoGameIcon from '@/components/games/LudoGameIcon';
import TriviaGameIcon from '@/components/games/TriviaGameIcon';
import SlotGameIcon from '@/components/games/SlotGameIcon';
import CrackGameIcon from '@/components/games/CrackGameIcon';

const GAMES = [
  {
    id: 'pk',
    emoji: '⚔️',
    nameKey: 's2.gamesLobby.pkName',
    descriptionKey: 's2.gamesLobby.pkDesc',
    color: 'from-blue-600 to-purple-600',
    available: true,
    modOnly: true,
  },
  {
    id: 'spin',
    nameKey: 's2.gamesLobby.spinName',
    descriptionKey: 's2.gamesLobby.spinDesc',
    color: 'from-amber-500 to-yellow-400',
    available: true,
  },
  {
    id: 'race',
    nameKey: 's2.gamesLobby.raceName',
    descriptionKey: 's2.gamesLobby.raceDesc',
    color: 'from-emerald-500 to-cyan-500',
    available: true,
  },
  {
    id: 'ludo',
    emoji: '🎯',
    nameKey: 's2.gamesLobby.ludoName',
    descriptionKey: 's2.gamesLobby.ludoDesc',
    color: 'from-red-500 to-yellow-400',
    available: true,
  },
  {
    id: 'crack',
    nameKey: 's2.gamesLobby.crackName',
    descriptionKey: 's2.gamesLobby.crackDesc',
    color: 'from-amber-400 to-yellow-500',
    available: true,
  },
  {
    id: 'slots',
    nameKey: 's2.gamesLobby.slotsName',
    descriptionKey: 's2.gamesLobby.slotsDesc',
    color: 'from-rose-500 to-orange-400',
    available: true,
  },
  {
    id: 'trivia',
    nameKey: 's2.gamesLobby.triviaName',
    subtitleKey: 's2.gamesLobby.triviaSubtitle',
    descriptionKey: 's2.gamesLobby.triviaDesc',
    color: 'from-purple-500 to-blue-500',
    available: true,
  },
];

export default function GamesLobby({
  staffPractice = false,
  canModerate = false,
  open,
  onClose,
  onSelectGame,
  onOpenArcade,
  activeSpinSession,
  activeRaceSession,
  activeLudoSession,
  activeTriviaSession,
}) {
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();

  if (!open) return null;

  const visibleGames = GAMES.filter((g) => !g.modOnly || canModerate);

  return (
    <div className="fixed inset-0 z-[85]" dir={dir} onClick={onClose}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="absolute inset-x-0 bottom-0 bg-slate-900 rounded-t-3xl shadow-2xl flex flex-col overflow-hidden max-h-[75vh]"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Handle */}
        <div className="flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="px-4 py-3 flex items-center justify-between border-b border-white/10 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-2xl">🎮</span>
            <span className="font-bold text-white text-lg truncate">{t('s2.gamesLobby.title')}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {typeof onOpenArcade === 'function' ? (
              <button
                type="button"
                data-testid="games-lobby-arcade-btn"
                onClick={onOpenArcade}
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 px-3 py-1.5 text-xs font-extrabold text-amber-200 transition active:scale-95"
              >
                <Trophy className="w-3.5 h-3.5 text-amber-300" />
                <span>{t('phase10.arcade.openArcadeShort', { defaultValue: 'صالة الألعاب' })}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('s2.gamesLobby.close')}
              className="w-9 h-9 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {staffPractice && (
          <p className="px-4 pt-3 text-xs text-teal-200">
            {t('s2.gamesLobby.staffPracticeNotice')}
          </p>
        )}

        {/* Games Grid */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="grid grid-cols-3 gap-3">
            {visibleGames.map((game) => (
              <button
                key={game.id}
                type="button"
                title={t(game.descriptionKey)}
                onClick={() => {
                  if (!game.available) return;
                  onSelectGame?.(game.id);
                }}
                disabled={!game.available}
                className={`group flex flex-col items-center gap-2 p-3 rounded-2xl border transition-all duration-300 active:scale-95 relative ${
                  game.available
                    ? 'border-white/10 bg-white/5 hover:bg-white/10 hover:shadow-[0_0_15px_rgba(255,255,255,0.15)] hover:-translate-y-1'
                    : 'border-white/5 bg-white/3 opacity-50 cursor-not-allowed'
                }`}
              >
                {/* Icon */}
                <div
                  className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${game.color} flex items-center justify-center text-2xl shadow-lg transition-transform duration-300 ${
                    game.available ? 'group-hover:scale-110 group-hover:rotate-3' : ''
                  }`}
                >
                  {game.id === 'spin' ? (
                    <SpinWheelIcon className="w-11 h-11" live={Boolean(activeSpinSession)} />
                  ) : game.id === 'race' ? (
                    <RaceGameIcon className="w-11 h-11" live={Boolean(activeRaceSession)} />
                  ) : game.id === 'ludo' ? (
                    <LudoGameIcon className="w-11 h-11" live={Boolean(activeLudoSession)} />
                  ) : game.id === 'trivia' ? (
                    <TriviaGameIcon className="w-11 h-11" live={Boolean(activeTriviaSession)} />
                  ) : game.id === 'slots' ? (
                    <SlotGameIcon className="w-11 h-11" />
                  ) : game.id === 'crack' ? (
                    <CrackGameIcon className="w-11 h-11" />
                  ) : (
                    <span className="drop-shadow-md whitespace-nowrap">{game.emoji}</span>
                  )}
                </div>

                {/* Name */}
                <span className="text-white font-bold text-xs text-center leading-tight">
                  {t(game.nameKey)}
                </span>
                {game.subtitleKey && (
                  <span className="text-white/60 text-[10px] text-center leading-tight">
                    {t(game.subtitleKey)}
                  </span>
                )}

                {/* Badges */}
                {((game.id === 'spin' && activeSpinSession) ||
                  (game.id === 'race' && activeRaceSession) ||
                  (game.id === 'ludo' && activeLudoSession) ||
                  (game.id === 'trivia' && activeTriviaSession)) && (
                  <span className="absolute top-1.5 end-1.5 text-[8px] font-black px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 animate-pulse">
                    {t('s2.gamesLobby.live')}
                  </span>
                )}
                {!game.available && (
                  <span className="absolute top-1.5 end-1.5 text-[8px] font-bold px-1.5 py-0.5 rounded-full bg-white/10 text-white/40">
                    {t('s2.gamesLobby.soon')}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
