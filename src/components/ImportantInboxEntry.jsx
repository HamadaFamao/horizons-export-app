import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BellRing, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { getMyImportantInboxSummary } from '@/lib/dualTrackAgency';
import { localizeNotificationRow } from '@/lib/localizeSystemNotification';

export const IMPORTANT_INBOX_UPDATED_EVENT = 'famo:important-inbox-updated';

export default function ImportantInboxEntry() {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');

  const [summary, setSummary] = useState({
    unread_count: 0,
    pending_action_count: 0,
    total_badge: 0,
    latest_item: null,
  });

  useEffect(() => {
    if (!user?.id) return undefined;
    let active = true;
    const refresh = async () => {
      try {
        const res = await getMyImportantInboxSummary();
        if (active && res) {
          setSummary({
            unread_count: Number(res.unread_count || 0),
            pending_action_count: Number(res.pending_action_count || 0),
            total_badge: Number(res.total_badge || 0),
            latest_item: res.latest_item || null,
          });
        }
      } catch {
        // Keep last state silently
      }
    };
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 30000);
    const channel = supabase
      .channel(`important-inbox:${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        () => void refresh()
      )
      .subscribe();
    window.addEventListener(IMPORTANT_INBOX_UPDATED_EVENT, refresh);
    return () => {
      active = false;
      clearInterval(timer);
      supabase.removeChannel(channel);
      window.removeEventListener(IMPORTANT_INBOX_UPDATED_EVENT, refresh);
    };
  }, [user?.id]);

  if (!user) return null;

  const badgeCount = summary.total_badge;
  const previewText = summary.latest_item
    ? localizeNotificationRow(summary.latest_item, t)
    : isAr
      ? 'دعوات الوكالات والمشاهير، التفويضات، والاعتمادات الهامة تصل هنا مباشرةً'
      : 'Agency & celebrity invites, delegations, and important approvals arrive here directly';

  return (
    <Link
      to="/messages/invitations"
      dir={i18n.dir()}
      data-testid="important-inbox-entry"
      className="flex items-center gap-4 p-4 border-b border-gray-100 dark:border-slate-800 bg-gradient-to-r from-amber-50/70 via-white to-white dark:from-amber-950/25 dark:via-slate-900 dark:to-slate-900 hover:bg-amber-50 dark:hover:bg-slate-800/70 transition-colors"
    >
      <div className="relative h-14 w-14 rounded-full bg-gradient-to-br from-amber-400 via-orange-500 to-indigo-600 flex items-center justify-center shadow-md shrink-0">
        {badgeCount > 0 ? (
          <BellRing className="h-7 w-7 text-white animate-pulse" />
        ) : (
          <ShieldCheck className="h-7 w-7 text-white" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex justify-between items-center gap-2">
          <h3 className="text-base font-extrabold text-gray-900 dark:text-slate-100 truncate">
            {isAr ? 'الدعوات والإشعارات الهامة' : 'Important Invitations & Notices'}
          </h3>
          <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-500/20 rounded-full px-2 py-0.5 shrink-0">
            {isAr ? 'قناة رسمية' : 'Priority'}
          </span>
        </div>
        <p className="text-xs truncate text-gray-600 dark:text-slate-300 mt-0.5">{previewText}</p>
      </div>
      {badgeCount > 0 && (
        <span
          aria-label={isAr ? 'دعوات وإشعارات غير مقروءة' : 'Unread important invitations'}
          className="bg-red-600 text-white text-xs font-black rounded-full min-w-[24px] h-6 px-2 flex items-center justify-center shadow"
        >
          {badgeCount > 99 ? '99+' : badgeCount}
        </span>
      )}
    </Link>
  );
}
