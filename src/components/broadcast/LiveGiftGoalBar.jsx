import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Target, Trash2 } from 'lucide-react';

const PRESET_TARGETS = [500, 2000, 5000, 20000];

export function LiveGiftGoalBar({ goal, onClick }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');

  if (!goal || !goal.target_coins) return null;

  const target = Math.max(1, Number(goal.target_coins || 1));
  const current = Math.max(0, Number(goal.current_coins || 0));
  const pct = Math.min(100, Math.round((current / target) * 100));
  const completed = current >= target || Boolean(goal.completed_at);

  return (
    <button
      type="button"
      className="live-gift-goal-bar"
      data-completed={completed ? 'true' : 'false'}
      onClick={onClick}
      aria-label={isAr ? 'هدف الهدايا المباشر' : 'Live Gift Goal'}
    >
      <span className="live-gift-goal-icon">
        {goal.gift_icon ? (
          <img src={goal.gift_icon} alt="" />
        ) : completed ? (
          <CheckCircle2 size={14} />
        ) : (
          <Target size={14} />
        )}
      </span>
      <span className="live-gift-goal-meta">
        <span className="live-gift-goal-top">
          <span>{goal.title || (isAr ? 'هدف البث' : 'Live Goal')}</span>
          <strong>
            {current.toLocaleString()}/{target.toLocaleString()}
          </strong>
        </span>
        <span className="live-goal-track">
          <span className="live-goal-progress-fill" style={{ width: `${pct}%` }} />
        </span>
      </span>
    </button>
  );
}

export function LiveGiftGoalEditor({ currentGoal, busy, act, onClose }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');

  const [title, setTitle] = useState(
    currentGoal?.title || (isAr ? 'هدف دعم البث اليوم' : 'Live Support Goal')
  );
  const [targetCoins, setTargetCoins] = useState(
    String(currentGoal?.target_coins || 2000)
  );
  const [preserveProgress, setPreserveProgress] = useState(Boolean(currentGoal));

  const save = async (e) => {
    e.preventDefault();
    const numeric = Math.max(10, Math.min(10_000_000, Number(targetCoins) || 0));
    const res = await act('gift_goal_set', {
      title: title.trim() || (isAr ? 'هدف البث' : 'Live Goal'),
      targetCoins: numeric,
      preserveProgress,
    });
    if (res) onClose?.();
  };

  const clear = async () => {
    const res = await act('gift_goal_set', { clear: true });
    if (res) onClose?.();
  };

  return (
    <form className="live-sheet-card" onSubmit={save}>
      <div>
        <strong className="text-sm">
          {isAr ? '🎯 هدف الهدايا المباشر' : '🎯 Live Gift Goal'}
        </strong>
        <p className="text-xs text-slate-300 mt-1">
          {isAr
            ? 'يتحدّث شريط الهدف تلقائياً عند وصول أي هدية داخل البث.'
            : 'Progress updates automatically whenever gifts arrive in this Live.'}
        </p>
      </div>

      <label className="text-xs font-semibold text-slate-200">
        {isAr ? 'عنوان الهدف' : 'Goal title'}
        <input
          type="text"
          maxLength={80}
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="live-sheet-input mt-1"
          placeholder={isAr ? 'مثال: تحدي 2000 عملة' : 'e.g. Studio mic upgrade'}
        />
      </label>

      <label className="text-xs font-semibold text-slate-200">
        {isAr ? 'الهدف المطلوب (عملات)' : 'Target coins'}
        <input
          type="number"
          min={10}
          max={10000000}
          required
          value={targetCoins}
          onChange={(e) => setTargetCoins(e.target.value)}
          className="live-sheet-input mt-1"
        />
      </label>

      <div className="live-sheet-chip-row">
        {PRESET_TARGETS.map((val) => (
          <button
            key={val}
            type="button"
            className="live-sheet-chip"
            aria-pressed={Number(targetCoins) === val}
            onClick={() => setTargetCoins(String(val))}
          >
            {val.toLocaleString()}
          </button>
        ))}
      </div>

      {currentGoal && (
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={preserveProgress}
            onChange={(e) => setPreserveProgress(e.target.checked)}
          />
          <span>
            {isAr
              ? `الاحتفاظ بالتقدم الحالي (${Number(currentGoal.current_coins || 0).toLocaleString()})`
              : `Keep current progress (${Number(currentGoal.current_coins || 0).toLocaleString()})`}
          </span>
        </label>
      )}

      <div className="flex flex-wrap gap-2 mt-1">
        <button
          type="submit"
          disabled={busy || !title.trim()}
          className="flex-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-extrabold text-slate-950 disabled:opacity-50"
        >
          {isAr ? 'حفظ الهدف' : 'Save Goal'}
        </button>
        {currentGoal && (
          <button
            type="button"
            disabled={busy}
            onClick={clear}
            className="inline-flex items-center gap-1 rounded-xl bg-rose-600/80 px-3 py-2 text-xs font-bold text-white"
          >
            <Trash2 size={14} />
            <span>{isAr ? 'إزالة' : 'Clear'}</span>
          </button>
        )}
      </div>
    </form>
  );
}
