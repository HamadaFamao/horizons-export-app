import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Clock,
  Gamepad2,
  Gift,
  Heart,
  Megaphone,
  MessageCircle,
  Mic,
  MousePointerClick,
  RefreshCw,
  X,
} from 'lucide-react';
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
  const sources = summary?.sources || null;

  const sourceItems = sources
    ? [
        {
          key: 'taps',
          label: isAr ? 'النقرات' : 'Taps',
          value: Number(sources.tap_points || 0),
          Icon: MousePointerClick,
          tone: 'text-rose-300',
        },
        {
          key: 'chat',
          label: isAr ? 'الشات' : 'Chat',
          value: Number(sources.chat_points || 0),
          Icon: MessageCircle,
          tone: 'text-sky-300',
        },
        {
          key: 'mic',
          label: isAr ? 'المايك' : 'Mic',
          value: Number(sources.mic_points || 0),
          Icon: Mic,
          tone: 'text-emerald-300',
        },
        {
          key: 'gifts',
          label: isAr ? 'الهدايا' : 'Gifts',
          value: Number(sources.gift_points || 0),
          Icon: Gift,
          tone: 'text-amber-300',
        },
        {
          key: 'global',
          label: isAr ? 'رسائل جلوبال' : 'Global Msg',
          value: Number(sources.global_msg_points || 0),
          Icon: Megaphone,
          tone: 'text-fuchsia-300',
        },
        {
          key: 'games',
          label: isAr ? 'الألعاب' : 'Games',
          value: Number(sources.game_points || 0),
          Icon: Gamepad2,
          tone: 'text-indigo-300',
        },
      ]
    : [];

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
        className="relative w-full max-w-md max-h-[82vh] rounded-3xl border border-white/15 bg-slate-950/95 text-white shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-white/[0.03]">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-black text-white">
              <Heart className="w-4 h-4 text-rose-400 fill-rose-400 shrink-0" />
              <span>
                {totalPoints.toLocaleString()} {isAr ? 'نقطة تفاعل اليوم' : "Today's Engagement"}
              </span>
            </div>
            <p className="inline-flex items-center gap-1 text-[11px] text-slate-300 mt-0.5 leading-snug">
              <Clock className="w-3 h-3 shrink-0 text-slate-400" />
              <span>
                {isAr
                  ? 'يتصفّر تلقائيًا يوميًا عند منتصف الليل بتوقيت مسابقة الغرف • يظهر للمضيف والمشرفين.'
                  : 'Resets daily with Voice Rooms Championship • Host & moderators only.'}
              </span>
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

        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {sourceItems.length > 0 ? (
            <div data-testid="room-engagement-sources" className="grid grid-cols-3 gap-1.5">
              {sourceItems.map(({ key, label, value, Icon, tone }) => (
                <div
                  key={key}
                  className="rounded-2xl border border-white/10 bg-white/[0.04] px-2.5 py-2 text-center"
                >
                  <div className={`flex items-center justify-center gap-1 text-[10px] font-semibold ${tone}`}>
                    <Icon className="w-3 h-3 shrink-0" />
                    <span className="truncate">{label}</span>
                  </div>
                  <div className="text-xs font-black text-white mt-0.5 tabular-nums">
                    {value.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="text-xs text-rose-300 px-1 py-2">
              {error}
            </p>
          ) : null}

          {!loading && rows.length === 0 ? (
            <div className="py-8 px-4 text-center flex flex-col items-center gap-2 text-slate-300">
              <Heart className="w-7 h-7 text-rose-400/70" />
              <p className="text-xs">
                {isAr
                  ? 'لم يسجّل المتفاعلون نقرات أو رسائل أو هدايا أو نشاط مايك اليوم بعد.'
                  : 'No taps, chat, mic time, or gifts recorded yet today.'}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {rows.map((row) => (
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
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate">{row.name}</span>
                      <span className="text-[10px] font-black text-rose-300 tabular-nums shrink-0">
                        {Number(row.total_user_points || 0).toLocaleString()} {isAr ? 'نقطة' : 'pts'}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2.5 text-[11px] text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        <MousePointerClick className="w-3 h-3 text-rose-300 shrink-0" />
                        {Number(row.tap_count || 0).toLocaleString()} ({Number(row.tap_points || 0)})
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MessageCircle className="w-3 h-3 text-sky-300 shrink-0" />
                        {Number(row.chat_count || 0).toLocaleString()}
                      </span>
                      {Number(row.mic_minutes || 0) > 0 ? (
                        <span className="inline-flex items-center gap-1">
                          <Mic className="w-3 h-3 text-emerald-300 shrink-0" />
                          {Number(row.mic_minutes)}m
                        </span>
                      ) : null}
                      <span className="inline-flex items-center gap-1">
                        <Gift className="w-3 h-3 text-amber-300 shrink-0" />
                        {Number(row.gift_coins || 0).toLocaleString()}
                      </span>
                      {Number(row.global_msg_coins || 0) > 0 ? (
                        <span className="inline-flex items-center gap-1">
                          <Megaphone className="w-3 h-3 text-fuchsia-300 shrink-0" />
                          {Number(row.global_msg_coins).toLocaleString()}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
