import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { FAMO_SYSTEM_LOGO, FAMO_READ_EVENT, loadFamoMessages } from '@/lib/adminMessages';

export default function FamoInboxEntry() {
  const { user } = useAuth();
  const [summary, setSummary] = useState({ unread: 0, content: 'رسائل Famo الرسمية' });
  useEffect(() => {
    setSummary({ unread: 0, content: 'رسائل Famo الرسمية' });
    if (!user?.id) return;
    let active = true;
    const refresh = async () => {
      try {
        const [rows, count] = await Promise.all([
          loadFamoMessages(supabase, user.id, { limit: 1, signMedia: false }),
          supabase.rpc('get_my_admin_system_messages', { p_count_only: true }),
        ]);
        if (count.error) throw count.error;
        if (active) setSummary({ unread: count.data?.unread || 0, content: rows[0]?.content || 'رسائل Famo الرسمية' });
      } catch {
        if (active) setSummary(previous => ({ ...previous, content: 'افتح محادثة Famo لتحميل الرسائل' }));
      }
    };
    const onVisible = () => { if (!document.hidden) refresh(); };
    refresh();
    const timer = setInterval(onVisible, 30000);
    const channel = supabase.channel(`famo-inbox:${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_recipients', filter: `user_id=eq.${user.id}` }, refresh)
      .subscribe();
    window.addEventListener(FAMO_READ_EVENT, refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false; clearInterval(timer); supabase.removeChannel(channel);
      window.removeEventListener(FAMO_READ_EVENT, refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user?.id]);
  if (!user) return null;
  return (
    <Link to="/messages/system" className="flex items-center gap-4 p-4 border-b bg-white hover:bg-rose-50">
      <img src={FAMO_SYSTEM_LOGO} alt="Famo" className="w-14 h-14 rounded-full object-contain" />
      <div className="flex-1 min-w-0">
        <div className="flex justify-between items-center">
          <h3 className="text-lg font-bold text-gray-900">Famo</h3>
          <span className="text-xs text-gray-400">Pinned</span>
        </div>
        <p className="text-sm truncate text-gray-600">{summary.content}</p>
      </div>
      {summary.unread > 0 && <span aria-label="Unread Famo messages" className="bg-rose-500 text-white text-xs rounded-full px-2 py-1">{summary.unread > 99 ? '99+' : summary.unread}</span>}
    </Link>
  );
}
