import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { FAMO_SYSTEM_LOGO, FAMO_READ_EVENT, loadFamoMessages } from '@/lib/adminMessages';
import { localizeAdminSystemMessage } from '@/lib/localizeSystemNotification';

export default function FamoInboxEntry() {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const [summary, setSummary] = useState({ unread: 0, latestMsg: null, loadFailed: false });

  useEffect(() => {
    setSummary({ unread: 0, latestMsg: null, loadFailed: false });
    if (!user?.id) return;
    let active = true;
    const refresh = async () => {
      try {
        const [rows, count] = await Promise.all([
          loadFamoMessages(supabase, user.id, { limit: 1, signMedia: false }),
          supabase.rpc('get_my_admin_system_messages', { p_count_only: true }),
        ]);
        if (count.error) throw count.error;
        if (active) {
          setSummary({
            unread: count.data?.unread || 0,
            latestMsg: rows[0] || null,
            loadFailed: false,
          });
        }
      } catch {
        if (active) {
          setSummary((previous) => ({ ...previous, latestMsg: null, loadFailed: true }));
        }
      }
    };
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    refresh();
    const timer = setInterval(onVisible, 30000);
    const channel = supabase
      .channel(`famo-inbox:${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'message_recipients', filter: `user_id=eq.${user.id}` },
        refresh
      )
      .subscribe();
    window.addEventListener(FAMO_READ_EVENT, refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      clearInterval(timer);
      supabase.removeChannel(channel);
      window.removeEventListener(FAMO_READ_EVENT, refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user?.id]);

  if (!user) return null;

  const localizedPreview = summary.latestMsg
    ? localizeAdminSystemMessage(summary.latestMsg, t)
    : null;
  const previewText =
    localizedPreview?.content ||
    localizedPreview?.title ||
    (summary.loadFailed ? t('s2.inbox.famoOpenToLoad') : t('s2.inbox.famoOfficialMessages'));

  return (
    <Link
      to="/messages/system"
      dir={i18n.dir()}
      className="flex items-center gap-4 p-4 border-b border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-slate-800/70 transition-colors"
    >
      <img
        src={FAMO_SYSTEM_LOGO}
        alt={t('s2.inbox.famoBrandAlt')}
        className="w-14 h-14 rounded-full object-contain"
      />
      <div className="flex-1 min-w-0">
        <div className="flex justify-between items-center">
          <h3 className="text-lg font-bold text-gray-900 dark:text-slate-100">{t('s2.inbox.famoBrandTitle')}</h3>
          <span className="text-xs text-gray-400 dark:text-slate-400">{t('s2.inbox.pinned')}</span>
        </div>
        <p className="text-sm truncate text-gray-600 dark:text-slate-300">{previewText}</p>
      </div>
      {summary.unread > 0 && (
        <span
          aria-label={t('s2.inbox.unreadFamoMessages')}
          className="bg-rose-500 text-white text-xs rounded-full px-2 py-1"
        >
          {summary.unread > 99 ? '99+' : summary.unread}
        </span>
      )}
    </Link>
  );
}
