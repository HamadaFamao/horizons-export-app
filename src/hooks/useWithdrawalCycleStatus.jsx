import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, Lock } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';

const DEFAULT_STATUS = {
  is_open: false,
  global_is_open: false,
  has_user_override: false,
  cycle_month: null,
  window_start_day: 1,
  window_end_day: 7,
  max_requests_per_cycle: 1,
  user_requests_this_cycle: 0,
  can_submit_now: false,
  note: null,
  opened_at: null,
  closed_at: null,
  fixed_tiers: [],
};

export function useWithdrawalCycleStatus() {
  const [cycleStatus, setCycleStatus] = useState(DEFAULT_STATUS);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_withdrawal_cycle_status');
      if (error) throw error;
      if (data && typeof data === 'object') {
        setCycleStatus({
          ...DEFAULT_STATUS,
          ...data,
          fixed_tiers: Array.isArray(data.fixed_tiers) ? data.fixed_tiers : [],
        });
      }
    } catch (err) {
      console.warn('[useWithdrawalCycleStatus] failed:', err?.message || err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { cycleStatus, loading, refresh };
}

export function WithdrawalWindowNotice({ cycleStatus, isAr = false, className = '' }) {
  const isOpen = Boolean(cycleStatus?.is_open);
  const alreadySubmitted = Number(cycleStatus?.user_requests_this_cycle || 0) >= 1;
  const startDay = cycleStatus?.window_start_day ?? 1;
  const endDay = cycleStatus?.window_end_day ?? 7;

  return (
    <div
      className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
        alreadySubmitted
          ? 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-200'
          : isOpen
            ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/40 dark:text-emerald-200'
            : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
      } ${className}`}
    >
      {alreadySubmitted ? (
        <CalendarClock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
      ) : isOpen ? (
        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <Lock className="w-4 h-4 shrink-0 mt-0.5 text-slate-500 dark:text-slate-400" />
      )}
      <div className="space-y-0.5 leading-relaxed">
        <p className="font-bold">
          {isAr
            ? `تُتاح طلبات سحب الأرباح من يوم ${startDay} إلى يوم ${endDay} من كل شهر (طلب سحب واحد لكل مستخدم في كل دورة).`
            : `Withdrawal requests are open from day ${startDay} to day ${endDay} of each month (1 request per user per cycle).`}
        </p>
        <p className="opacity-90">
          {alreadySubmitted
            ? isAr
              ? 'تم إرسال طلب سحب واحد بالفعل لهذه الدورة.'
              : 'You have already submitted 1 withdrawal request for this cycle.'
            : isOpen
              ? isAr
                ? 'دورة السحب مفتوحة الآن من الإدارة — يمكنك اختيار فئة الجواهر الثابتة المطلوب سحبها والاحتفاظ بباقي الجواهر في محفظتك.'
                : 'The withdrawal cycle is currently OPEN — pick the fixed gem tier you want and keep remaining gems in your wallet.'
              : isAr
                ? 'دورة السحب مغلقة حالياً وسيتم تفعيل الزر تلقائياً عند فتح الدورة من لوحة الإدارة.'
                : 'The withdrawal cycle is currently CLOSED and this button unlocks automatically when opened by Administration.'}
        </p>
      </div>
    </div>
  );
}
