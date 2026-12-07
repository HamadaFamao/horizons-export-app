import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Gift, Heart, MessageCircle, MousePointerClick, RefreshCw } from 'lucide-react';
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

  return (
    <section className="live-engagement-sheet" data-testid="host-engagement-panel" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="live-engagement-summary-card">
        <div>
          <strong className="inline-flex items-center gap-1.5 text-sm text-white">
            <Heart className="w-4 h-4 text-rose-400 fill-rose-400" />
            <span>
              {totalPoints.toLocaleString()} {isAr ? 'نقطة تفاعل' : 'Engagement pts'}
            </span>
          </strong>
          <p className="text-[11px] text-slate-300 mt-1 m-0">
            {isAr
              ? 'نقطة لأول نقرة + نقطة لكل 100 نقرة إضافية • هذا السجل يظهر للمذيع فقط.'
              : '1 pt first tap + 1 pt per 100 extra taps • Visible to host only.'}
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
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
