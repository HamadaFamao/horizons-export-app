import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Gift, Heart, Megaphone, MessageCircle, Mic, MousePointerClick, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';

export default function LiveEngagementPanel({ broadcastId, onSelect }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState(null);

  const load = useCallback(async () => {
    if (!broadcastId) return;
    setLoading(true);
    setError('');
    try {
      const { data, error: rpcErr } = await supabase.rpc('get_broadcast_engagement_summary', {
        p_broadcast_id: broadcastId,
      });
      if (rpcErr) throw rpcErr;
      if (!data?.success) throw new Error(data?.error || 'failed');
      setSummary(data);
    } catch (err) {
      setError(err?.message || (isAr ? 'تعذر تحميل سجل التفاعل' : 'Failed to load engagement summary'));
    } finally {
      setLoading(false);
    }
  }, [broadcastId, isAr]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = Array.isArray(summary?.host_breakdown) ? summary.host_breakdown : [];
  const totalPoints = Number(summary?.total_points || 0);
  const dailyHostPoints = Number(summary?.daily_host_points || 0);
  const sources = summary?.sources || null;

  const sourceItems = sources
    ? [
        { key: 'taps', label: isAr ? 'النقرات' : 'Taps', value: Number(sources.tap_points || 0), Icon: MousePointerClick },
        { key: 'chat', label: isAr ? 'الشات' : 'Chat', value: Number(sources.chat_points || 0), Icon: MessageCircle },
        { key: 'mic', label: isAr ? 'الضيوف' : 'Guests', value: Number(sources.mic_points || 0), Icon: Mic },
        { key: 'gifts', label: isAr ? 'الهدايا' : 'Gifts', value: Number(sources.gift_points || 0), Icon: Gift },
        { key: 'global', label: isAr ? 'جلوبال' : 'Global', value: Number(sources.global_msg_points || 0), Icon: Megaphone },
      ]
    : [];

  return (
    <section className="live-engagement-sheet" data-testid="host-engagement-panel" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="live-engagement-summary-card">
        <div>
          <strong className="inline-flex items-center gap-1.5 text-sm text-white">
            <Heart className="w-4 h-4 text-rose-400 fill-rose-400" />
            <span>
              {totalPoints.toLocaleString()} {isAr ? 'نقطة في هذه الجلسة' : 'Session engagement pts'}
            </span>
          </strong>
          {dailyHostPoints > 0 ? (
            <p className="text-[11px] text-amber-300 font-bold mt-0.5 m-0">
              {isAr
                ? `إجمالي تفاعل اليوم بالترتيب: ${dailyHostPoints.toLocaleString()} نقطة`
                : `Today's cumulative trending score: ${dailyHostPoints.toLocaleString()} pts`}
            </p>
          ) : null}
          <p className="text-[11px] text-slate-300 mt-1 m-0">
            {isAr
              ? 'الهدايا ورسائل الجلوبال 1:1، النقرة الأولى + كل 100 نقرة، الشات والضيوف • يظهر للمذيع والمشرفين فقط.'
              : 'Gifts & global msgs 1:1, taps, chat & guest voice • Visible to host & moderators only.'}
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="live-engagement-refresh-btn"
          aria-label={isAr ? 'تحديث التفاعل' : 'Refresh engagement'}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {sourceItems.length > 0 ? (
        <div data-testid="live-engagement-sources" className="grid grid-cols-5 gap-1.5 my-2">
          {sourceItems.map(({ key, label, value, Icon }) => (
            <div
              key={key}
              className="rounded-xl border border-white/10 bg-white/[0.05] px-1.5 py-1.5 text-center"
            >
              <div className="flex items-center justify-center gap-1 text-[10px] text-slate-300">
                <Icon size={11} />
                <span className="truncate">{label}</span>
              </div>
              <div className="text-xs font-extrabold text-white mt-0.5 tabular-nums">
                {value.toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {error && (
        <p role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      )}

      {!loading && rows.length === 0 ? (
        <div className="live-engagement-empty">
          <Heart className="w-6 h-6 text-rose-400/70" />
          <p className="text-xs text-slate-300 m-0">
            {isAr
              ? 'لم يسجّل المتفاعلون نقرات أو رسائل أو هدايا في هذا البث بعد.'
              : 'No taps, messages, or gifts recorded yet in this broadcast.'}
          </p>
        </div>
      ) : (
        <div className="live-engagement-list">
          {rows.map((row) => (
            <button
              key={row.user_id}
              type="button"
              className="live-engagement-row"
              onClick={() =>
                onSelect?.({
                  user_id: row.user_id,
                  name: row.name,
                  avatar_url: row.avatar_url,
                })
              }
            >
              <img
                src={row.avatar_url || '/default-avatar.svg'}
                alt=""
                className="live-engagement-avatar"
              />
              <div className="live-engagement-info">
                <strong>{row.name}</strong>
                <div className="live-engagement-stats">
                  <span title={isAr ? 'النقرات والنقاط' : 'Taps & points'}>
                    <MousePointerClick size={11} />
                    {Number(row.tap_count || 0).toLocaleString()} {isAr ? 'نقرة' : 'taps'} ({Number(row.tap_points || 0)})
                  </span>
                  <span title={isAr ? 'رسائل الشات' : 'Chat messages'}>
                    <MessageCircle size={11} />
                    {Number(row.chat_count || 0).toLocaleString()} {isAr ? 'رسالة' : 'msg'}
                  </span>
                  <span title={isAr ? 'قيمة الهدايا' : 'Gift support'}>
                    <Gift size={11} />
                    {Number(row.gift_coins || 0).toLocaleString()}
                  </span>
                  {Number(row.global_msg_coins || 0) > 0 ? (
                    <span title={isAr ? 'رسائل جلوبال' : 'Global messages'}>
                      <Megaphone size={11} />
                      {Number(row.global_msg_coins).toLocaleString()}
                    </span>
                  ) : null}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
