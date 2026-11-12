import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';

export default function useFamilyChatContext(familyId) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++request.current;
    if (!familyId) { setState({ data: null, error: '', loading: false }); return null; }
    const { data, error } = await supabase.rpc('get_family_chat_context', { p_family_id: familyId });
    if (version !== request.current) return null;
    setState({ data: error ? null : data, error: error ? 'Could not refresh Family roles. Please retry.' : '', loading: false });
    return error ? null : data;
  }, [familyId]);
  useEffect(() => {
    setState({ data: null, error: '', loading: true });
    refresh();
    if (!familyId) return;
    const channel = supabase.channel(`family-context-${familyId}-${Math.random()}`);
    for (const table of ['agency_chat_admins', 'agency_chats', 'agency_memberships']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `agency_id=eq.${familyId}` }, refresh);
    }
    channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'agencies', filter: `id=eq.${familyId}` }, refresh).subscribe();
    const onVisible = () => { if (!document.hidden) refresh(); };
    const timer = setInterval(onVisible, 15000);
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => { request.current++; clearInterval(timer); window.removeEventListener('focus', onVisible); document.removeEventListener('visibilitychange', onVisible); supabase.removeChannel(channel); };
  }, [familyId, refresh]);
  return { ...state, refresh };
}
