import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, CheckCircle2, Gift, Loader2, Minus, Plus, Search, Target, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';

const PRESET_TARGETS = [500, 2000, 5000, 20000];

export function LiveGiftGoalBar({ goal, onClick }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');

  if (!goal || !goal.target_coins) return null;

  const target = Math.max(1, Number(goal.target_coins || 1));
  const current = Math.max(0, Number(goal.current_coins || 0));
  const targetGifts = Array.isArray(goal.target_gifts) ? goal.target_gifts.slice(0, 3) : [];
  const hasMultiGifts = targetGifts.length > 0;
  const giftsPct = hasMultiGifts
    ? Math.round(
        (targetGifts.reduce(
          (acc, g) => acc + Math.min(1, Number(g.current_count || 0) / Math.max(1, Number(g.target_count || 1))),
          0
        ) /
          targetGifts.length) *
          100
      )
    : 0;
  const pct = hasMultiGifts
    ? Math.min(100, Math.max(giftsPct, Math.round((current / target) * 100)))
    : Math.min(100, Math.round((current / target) * 100));
  const completed =
    Boolean(goal.completed_at) ||
    current >= target ||
    (hasMultiGifts &&
      targetGifts.every((g) => Number(g.current_count || 0) >= Math.max(1, Number(g.target_count || 1))));

  return (
    <button
      type="button"
      className="live-gift-goal-bar"
      data-completed={completed ? 'true' : 'false'}
      data-multi-gifts={hasMultiGifts ? 'true' : undefined}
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
        {hasMultiGifts && (
          <span className="live-goal-gift-chips">
            {targetGifts.map((g) => (
              <span key={g.gift_id} className="live-goal-gift-mini">
                {g.icon_url && <img src={g.icon_url} alt={isAr ? g.name_ar || g.name_en : g.name_en || ''} />}
                <b>
                  {Number(g.current_count || 0)}/{Number(g.target_count || 1)}
                </b>
              </span>
            ))}
          </span>
        )}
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
  const [selectedGifts, setSelectedGifts] = useState(() =>
    Array.isArray(currentGoal?.target_gifts)
      ? currentGoal.target_gifts.slice(0, 3).map((g) => ({
          gift_id: Number(g.gift_id),
          name_en: g.name_en || '',
          name_ar: g.name_ar || '',
          icon_url: g.icon_url || '',
          cost: Number(g.cost || 0),
          target_count: Math.max(1, Number(g.target_count || 1)),
        }))
      : []
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [catalog, setCatalog] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [search, setSearch] = useState('');
  const catalogFetchedRef = useRef(false);

  useEffect(() => {
    if (!pickerOpen || catalogFetchedRef.current) return;
    let cancelled = false;
    setCatalogLoading(true);
    supabase
      .from('gift_catalog')
      .select('id,name_en,name_ar,cost,icon_url,category')
      .eq('is_room_gift_enabled', true)
      .or('is_active.eq.true,is_exclusive.eq.true')
      .gt('cost', 0)
      .order('cost', { ascending: true })
      .limit(200)
      .then(
        ({ data, error }) => {
          if (cancelled) return;
          if (!error) {
            catalogFetchedRef.current = true;
            const items = (data || []).filter((g) => !['slot', 'crack'].includes(String(g.category || '').toLowerCase()));
            setCatalog(items);
          }
          setCatalogLoading(false);
        },
        () => {
          if (!cancelled) setCatalogLoading(false);
        }
      );
    return () => {
      cancelled = true;
    };
  }, [pickerOpen]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (g) =>
        String(g.name_ar || '').toLowerCase().includes(q) ||
        String(g.name_en || '').toLowerCase().includes(q)
    );
  }, [catalog, search]);

  const toggleGift = (gift) => {
    const gid = Number(gift.id);
    setSelectedGifts((prev) => {
      const exists = prev.some((x) => x.gift_id === gid);
      if (exists) return prev.filter((x) => x.gift_id !== gid);
      if (prev.length >= 3) return prev;
      const defaultCount = gift.cost >= 1000 ? 1 : gift.cost >= 100 ? 3 : 10;
      const next = [
        ...prev,
        {
          gift_id: gid,
          name_en: gift.name_en || '',
          name_ar: gift.name_ar || '',
          icon_url: gift.icon_url || '',
          cost: Number(gift.cost || 0),
          target_count: defaultCount,
        },
      ];
      return next;
    });
  };

  const adjustGiftCount = (gid, delta) => {
    setSelectedGifts((prev) =>
      prev.map((x) =>
        x.gift_id === gid
          ? { ...x, target_count: Math.max(1, Math.min(9999, x.target_count + delta)) }
          : x
      )
    );
  };

  const selectedGiftsCoinsTotal = selectedGifts.reduce(
    (sum, g) => sum + Number(g.cost || 0) * Math.max(1, Number(g.target_count || 1)),
    0
  );

  const save = async (e) => {
    e.preventDefault();
    const numeric = Math.max(
      selectedGifts.length > 0 ? 1 : 10,
      Math.min(10_000_000, Number(targetCoins) || selectedGiftsCoinsTotal || 0)
    );
    const res = await act('gift_goal_set', {
      title: title.trim() || (isAr ? 'هدف البث' : 'Live Goal'),
      targetCoins: numeric,
      targetGifts: selectedGifts.map((g) => ({
        giftId: g.gift_id,
        targetCount: g.target_count,
      })),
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
            ? 'حدّد هدفاً بالعملات أو اختر من 1 إلى 3 هدايا محددة عبر صندوق الهدايا.'
            : 'Set a coin target or pick 1–3 specific catalog gifts via the Gift Box.'}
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

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-200">
            {isAr ? 'هدايا الهدف (اختياري · حتى 3 هدايا)' : 'Specific Goal Gifts (optional · up to 3)'}
          </span>
          <button
            type="button"
            className="live-goal-giftbox-trigger"
            data-testid="live-goal-giftbox-btn"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((v) => !v)}
          >
            <Gift size={15} />
            <span>
              {isAr
                ? `صندوق الهدايا (${selectedGifts.length}/3)`
                : `Gift Box (${selectedGifts.length}/3)`}
            </span>
          </button>
        </div>

        {selectedGifts.length > 0 && (
          <div className="live-goal-selected-strip">
            {selectedGifts.map((g) => (
              <div key={g.gift_id} className="live-goal-selected-item">
                {g.icon_url && <img src={g.icon_url} alt="" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-bold text-white">
                    {isAr ? g.name_ar || g.name_en : g.name_en || g.name_ar}
                  </div>
                  <small className="text-[10px] text-amber-300">
                    {Number(g.cost).toLocaleString()} {isAr ? 'عملة' : 'coins'}
                  </small>
                </div>
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={isAr ? 'إنقاص العدد' : 'Decrease count'}
                    onClick={() => adjustGiftCount(g.gift_id, -1)}
                  >
                    <Minus size={12} />
                  </button>
                  <span className="text-xs font-extrabold px-1 tabular-nums">{g.target_count}</span>
                  <button
                    type="button"
                    aria-label={isAr ? 'زيادة العدد' : 'Increase count'}
                    onClick={() => adjustGiftCount(g.gift_id, 1)}
                  >
                    <Plus size={12} />
                  </button>
                </div>
                <button
                  type="button"
                  aria-label={isAr ? 'إزالة الهدية' : 'Remove gift'}
                  className="text-rose-300"
                  onClick={() => toggleGift({ id: g.gift_id })}
                >
                  ×
                </button>
              </div>
            ))}
            {selectedGiftsCoinsTotal >= 10 && Number(targetCoins) !== selectedGiftsCoinsTotal && (
              <button
                type="button"
                className="live-sheet-chip self-start text-[11px]"
                onClick={() => setTargetCoins(String(selectedGiftsCoinsTotal))}
              >
                {isAr
                  ? `ضبط قيمة العملات (${selectedGiftsCoinsTotal.toLocaleString()})`
                  : `Sync coin target (${selectedGiftsCoinsTotal.toLocaleString()})`}
              </button>
            )}
          </div>
        )}

        {pickerOpen && (
          <div className="live-goal-picker-box">
            <div className="relative mb-2">
              <Search size={13} className="absolute top-1/2 -translate-y-1/2 start-2.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isAr ? 'ابحث باسم الهدية...' : 'Search gifts...'}
                className="live-sheet-input ps-7 text-xs py-1.5"
              />
            </div>
            {catalogLoading ? (
              <div className="flex items-center justify-center py-4 text-xs text-slate-300 gap-2">
                <Loader2 size={14} className="live-spin" />
                <span>{isAr ? 'جارٍ تحميل الهدايا...' : 'Loading gifts...'}</span>
              </div>
            ) : (
              <div className="live-goal-picker-grid">
                {filteredCatalog.map((gift) => {
                  const picked = selectedGifts.some((x) => x.gift_id === Number(gift.id));
                  const disabledPick = !picked && selectedGifts.length >= 3;
                  return (
                    <button
                      key={gift.id}
                      type="button"
                      disabled={disabledPick}
                      aria-pressed={picked}
                      className="live-goal-picker-item"
                      onClick={() => toggleGift(gift)}
                    >
                      {picked && (
                        <span className="live-goal-picked-badge">
                          <Check size={10} />
                        </span>
                      )}
                      <img src={gift.icon_url} alt="" loading="lazy" />
                      <span className="truncate w-full text-[10px] font-bold">
                        {isAr ? gift.name_ar || gift.name_en : gift.name_en || gift.name_ar}
                      </span>
                      <small className="text-[10px] text-amber-300 tabular-nums">
                        {Number(gift.cost).toLocaleString()}
                      </small>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <label className="text-xs font-semibold text-slate-200">
        {isAr ? 'الهدف المطلوب (عملات)' : 'Target coins'}
        <input
          type="number"
          min={selectedGifts.length > 0 ? 1 : 10}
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
