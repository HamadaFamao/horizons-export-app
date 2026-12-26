import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Award,
  CheckCircle2,
  Crown,
  Gem,
  Loader2,
  Medal,
  Star,
  Trophy,
  Users,
  Video,
  Wallet,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const MILESTONE_META = {
  squad_5: { ar: 'عائلة نشطة (5 أعضاء)', en: 'Active Family (5 Members)', icon: Users },
  squad_20: { ar: 'عائلة كبرى (20 عضواً)', en: 'Power Family (20 Members)', icon: Crown },
  gems_50k: { ar: 'إنجاز 50,000 جوهرة', en: '50,000 Family Gems', icon: Gem },
  gems_250k: { ar: 'إنجاز 250,000 جوهرة', en: '250,000 Family Gems', icon: Star },
  studio_meetings_5: { ar: '5 اجتماعات في الاستوديو', en: '5 Studio Meetings', icon: Video },
  championship_honors_1: { ar: 'أول تتويج في بطولة', en: 'First Championship Honor', icon: Trophy },
};

function rankBadgeClass(rank) {
  if (rank === 1) return 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700';
  if (rank === 2) return 'bg-slate-200 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600';
  if (rank === 3) return 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-700';
  return 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700';
}

function rankMedal(rank) {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return `#${rank}`;
}

export default function FamilyAchievementsTab({
  insights,
  loading,
  cycleMonth,
  onCycleChange,
  isOwner,
  onOpenLedger,
}) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');

  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const fmtMonth = (ym) => {
    if (!ym) return isAr ? 'الدورة الحالية' : 'Current Cycle';
    try {
      return new Date(`${ym}T00:00:00Z`).toLocaleDateString(locale, {
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return ym;
    }
  };

  if (loading && !insights) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" />
        {isAr ? 'جاري تحميل إنجازات العائلة...' : 'Loading family achievements...'}
      </div>
    );
  }

  const availableCycles = Array.isArray(insights?.available_cycles) ? insights.available_cycles : [];
  const leaderboard = Array.isArray(insights?.cycle_leaderboard) ? insights.cycle_leaderboard : [];
  const achievements = insights?.achievements || {};
  const stats = achievements.stats || {};
  const honors = Array.isArray(achievements.honors) ? achievements.honors : [];
  const milestones = Array.isArray(achievements.milestones) ? achievements.milestones : [];
  const top3 = leaderboard.slice(0, 3);

  return (
    <div className="space-y-5" dir={i18n.dir()}>
      {/* Cycle Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-500" />
            {isAr ? 'إنجازات العائلة ومتصدرو الدورة' : 'Family Achievements & Cycle Top Earners'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAr
              ? 'ترتيب الأعضاء حسب الأكثر أرباحاً، أوسمة العائلة، وتتويجات البطولات.'
              : 'Top earners per cycle, unlocked family milestones, and championship honors.'}
          </p>
        </div>
        {availableCycles.length > 0 && (
          <select
            value={cycleMonth || insights?.cycle_month || ''}
            onChange={(e) => onCycleChange?.(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {availableCycles.map((ym) => (
              <option key={ym} value={ym}>
                {fmtMonth(ym)}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* 4 Compact Achievement KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] text-slate-500 flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-indigo-500" />
            {isAr ? 'أعضاء العائلة' : 'Family Members'}
          </div>
          <div className="text-xl font-extrabold text-slate-900 dark:text-slate-100 mt-1" dir="ltr">
            {fmt(stats.members_count)}
          </div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/25">
          <div className="text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1">
            <Gem className="w-3.5 h-3.5 text-cyan-500" />
            {isAr ? 'أرباح الدورة' : 'Cycle Gems'}
          </div>
          <div className="text-xl font-extrabold text-amber-700 dark:text-amber-300 mt-1" dir="ltr">
            {fmt(stats.cycle_total_gems)}
          </div>
        </div>
        <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-3.5 dark:border-purple-900/60 dark:bg-purple-950/25">
          <div className="text-[11px] text-purple-800 dark:text-purple-300 flex items-center gap-1">
            <Trophy className="w-3.5 h-3.5 text-purple-500" />
            {isAr ? 'التتويجات / النجوم' : 'Honors / Stars'}
          </div>
          <div className="text-xl font-extrabold text-purple-700 dark:text-purple-300 mt-1" dir="ltr">
            {fmt(stats.honors_count)} · ⭐ {fmt(stats.total_honor_stars)}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/25">
          <div className="text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
            <Video className="w-3.5 h-3.5 text-emerald-600" />
            {isAr ? 'اجتماعات الاستوديو' : 'Studio Meetings'}
          </div>
          <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-1" dir="ltr">
            {fmt(stats.meetings_held_count)}
          </div>
        </div>
      </div>

      {/* Top 3 Podium */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <Medal className="w-4 h-4 text-amber-500" />
            {isAr
              ? `الأكثر أرباحاً في ${fmtMonth(cycleMonth || insights?.cycle_month)}`
              : `Top Earners · ${fmtMonth(cycleMonth || insights?.cycle_month)}`}
          </h4>
        </div>

        {leaderboard.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            {isAr ? 'لا يوجد أعضاء لعرض الترتيب بعد.' : 'No members ranked yet.'}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {top3.map((m) => (
                <div
                  key={m.user_id}
                  className={`rounded-xl border p-3.5 flex items-center gap-3 ${rankBadgeClass(m.rank)}`}
                >
                  <div className="text-xl shrink-0">{rankMedal(m.rank)}</div>
                  <Avatar className="w-10 h-10 border border-white/80 shrink-0">
                    <AvatarImage src={m.avatar_url || ''} alt={m.name || ''} />
                    <AvatarFallback className="text-xs font-bold">
                      {(m.name || 'M').slice(0, 1).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold truncate">{m.name}</p>
                    <p className="text-[11px] font-semibold flex items-center gap-1" dir="ltr">
                      <Gem className="w-3 h-3 text-cyan-500 shrink-0" />
                      +{fmt(m.cycle_gems)}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {leaderboard.length > 3 && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {leaderboard.slice(3).map((m) => (
                  <div
                    key={m.user_id}
                    className="px-3 py-2.5 flex items-center justify-between gap-3 bg-white dark:bg-slate-900"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 text-center text-xs font-bold text-slate-500">
                        #{m.rank}
                      </span>
                      <Avatar className="w-7 h-7 shrink-0">
                        <AvatarImage src={m.avatar_url || ''} alt={m.name || ''} />
                        <AvatarFallback className="text-[10px]">
                          {(m.name || 'M').slice(0, 1).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{m.name}</p>
                        <p className="text-[10px] text-slate-400 font-mono" dir="ltr">
                          #{m.profile_id || '—'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300" dir="ltr">
                        +{fmt(m.cycle_gems)}
                      </span>
                      {isOwner && onOpenLedger && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => onOpenLedger(m)}
                          className="h-7 px-2 text-[11px] gap-1"
                        >
                          <Wallet className="w-3 h-3" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* Milestones Grid */}
      <section className="space-y-2.5">
        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
          <Award className="w-4 h-4 text-indigo-500" />
          {isAr ? 'أوسمة وإنجازات العائلة' : 'Family Milestones'}
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {milestones.map((ms) => {
            const meta = MILESTONE_META[ms.id] || { ar: ms.id, en: ms.id, icon: Award };
            const Icon = meta.icon;
            const pct = ms.target > 0 ? Math.min(100, Math.round((ms.progress / ms.target) * 100)) : 0;
            return (
              <div
                key={ms.id}
                className={`rounded-xl border p-3.5 space-y-2 ${
                  ms.unlocked
                    ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`p-1.5 rounded-lg shrink-0 ${
                        ms.unlocked
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {isAr ? meta.ar : meta.en}
                    </span>
                  </div>
                  {ms.unlocked && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                </div>
                <div className="h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      ms.unlocked ? 'bg-emerald-500' : 'bg-indigo-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500" dir="ltr">
                  <span>
                    {fmt(ms.progress)} / {fmt(ms.target)}
                  </span>
                  <span>{pct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Championship Honors Hall of Fame */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
          <Trophy className="w-4 h-4 text-amber-500" />
          {isAr ? 'سجل تتويجات البطولات' : 'Championship Honors Hall'}
        </h4>
        {honors.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-500">
            {isAr
              ? 'لم تُسجّل تتويجات بطولات لأعضاء العائلة بعد — شاركوا في المسابقات القادمة!'
              : 'No championship honors recorded yet — compete in upcoming events!'}
          </p>
        ) : (
          <div className="space-y-2">
            {honors.map((h) => (
              <div
                key={h.id}
                className="rounded-xl border border-amber-200/70 bg-amber-50/40 px-3 py-2.5 flex items-center justify-between gap-3 dark:border-amber-900/50 dark:bg-amber-950/20"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-base shrink-0">{rankMedal(Number(h.rank || 0))}</span>
                  <Avatar className="w-8 h-8 shrink-0">
                    <AvatarImage src={h.avatar_url || ''} alt={h.name || ''} />
                    <AvatarFallback className="text-[10px]">
                      {(h.name || 'M').slice(0, 1).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{h.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {String(h.horizon || '').toUpperCase()} · {String(h.track || '').replace(/_/g, ' ')}
                    </p>
                  </div>
                </div>
                <Badge variant="outline" className="text-[11px] border-amber-300 bg-white dark:bg-slate-900 shrink-0">
                  ⭐ {fmt(h.total_stars)}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
