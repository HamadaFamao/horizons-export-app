import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Gift, Heart, MessageCircle, MousePointerClick, RefreshCw, X } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';

const FALLBACK_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="48" fill="#1e293b"/><circle cx="48" cy="38" r="16" fill="#64748b"/><path d="M20 84c6-16 20-24 28-24s22 8 28 24" fill="#64748b"/></svg>'
  );

export default function RoomEngagementModal({ roomId, onClose, onSelectUser }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState(null);

  const load = useCallback(async () => {
    if (!roomId) return;
    setLoading(true);
    setError('');
    try {
      const { data, error: rpcErr } = await supabase.rpc('get_live_room_engagement_summary', {
        p_room_id: roomId,
      });
      if (rpcErr) throw rpcErr;
      if (!data?.success) throw new Error(data?.error || 'failed');
      setSummary(data);
    } catch (err) {
      setError(
        err?.message || (isAr ? 'تعذر تحميل سجل التفاعل' : 'Failed to load engagement summary')
      );
    } finally {
      setLoading(false);
    }
  }, [roomId, isAr]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = Array.isArray(summary?.breakdown) ? summary.breakdown : [];
  const totalPoints = Number(summary?.total_points || 0);

  return (
    <div
      className="fixed inset-0 z-[96] flex items-end sm:items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" />
      <section
        dir={isAr ? 'rtl' : 'ltr'}
        data-testid="room-engagement-modal"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md max-h-[78vh] rounded-3xl border border-white/15 bg-slate-950/95 text-white shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-white/[0.03]">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-black text-white">
              <Heart className="w-4 h-4 text-rose-400 fill-rose-400 shrink-0" />
              <span>
                {totalPoints.toLocaleString()} {isAr ? 'نقطة تفاعل' : 'Engagement pts'}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
              {isAr
                ? 'نقطة لأول نقرة + نقطة لكل 100 نقرة إضافية • يظهر للمضيف والمشرفين.'
                : '1 pt first tap + 1 pt per 100 extra taps • Host & moderators only.'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              aria-label={isAr ? 'تحديث التفاعل' : 'Refresh engagement'}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white/85 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="p-2 rounded-xl bg-white/10 hover:bg-rose-500/30 text-white/85 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {error ? (
            <p role="alert" className="text-xs text-rose-300 px-1 py-2">
              {error}
            </p>
          ) : null}

          {!loading && rows.length === 0 ? (
            <div className="py-10 px-4 text-center flex flex-col items-center gap-2 text-slate-300">
              <Heart className="w-7 h-7 text-rose-400/70" />
              <p className="text-xs">
                {isAr
                  ? 'لم يسجّل المتفاعلون نقرات أو رسائل أو هدايا في هذه الغرفة بعد.'
                  : 'No taps, messages, or gifts recorded yet in this room.'}
              </p>
            </div>
          ) : (
            rows.map((row) => (
              <button
                key={row.user_id}
                type="button"
                onClick={() => onSelectUser?.(row.user_id)}
                className="w-full flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] px-3 py-2.5 text-start transition"
              >
                <img
                  src={row.avatar_url || FALLBACK_AVATAR}
                  alt=""
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_AVATAR;
                  }}
                  className="w-10 h-10 rounded-full object-cover border border-white/15 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">{row.name}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
                    <span className="inline-flex items-center gap-1" title={isAr ? 'النقرات والنقاط' : 'Taps & points'}>
                      <MousePointerClick className="w-3 h-3 text-rose-300 shrink-0" />
                      {Number(row.tap_count || 0).toLocaleString()} {isAr ? 'نقرة' : 'taps'} ({Number(row.tap_points || 0)})
                    </span>
                    <span className="inline-flex items-center gap-1" title={isAr ? 'رسائل الشات' : 'Chat messages'}>
                      <MessageCircle className="w-3 h-3 text-sky-300 shrink-0" />
                      {Number(row.chat_count || 0).toLocaleString()} {isAr ? 'رسالة' : 'msg'}
                    </span>
                    <span className="inline-flex items-center gap-1" title={isAr ? 'قيمة الهدايا' : 'Gift support'}>
                      <Gift className="w-3 h-3 text-amber-300 shrink-0" />
                      {Number(row.gift_coins || 0).toLocaleString()}
                    </span>
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
