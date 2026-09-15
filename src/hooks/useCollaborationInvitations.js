import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {supabase} from '@/lib/supabaseClient';
import {collaboration} from '@/lib/collaboration';
import {invitationStatus} from '@/lib/collaborationInvitations';
const empty = {items: [], history: [], error: null, loading: false, refresh: () => {}};
const Context = createContext(empty);
function DeliveryProvider({userId, children}) {
  const [state, setState] = useState({...empty, loading: true});
  const [clock, setClock] = useState(Date.now());
  const refreshRef = useRef(() => {});
  useEffect(() => {
    let active = true, busy = false, dirty = false, timer;
    const refresh = async () => {
      if (!active || document.hidden) return;
      if (busy) { dirty = true; return; }
      busy = true;
      try {
        const data = await collaboration('invitations', {history: true});
        if (active) setState({history: data.invitations || [], error: null, loading: false});
      } catch (error) {
        if (active) setState(previous => ({...previous, error, loading: false}));
      } finally {
        busy = false;
        if (active && dirty) { dirty = false; timer = setTimeout(refresh, 150); }
      }
    };
    refreshRef.current = refresh;
    const invalidate = () => { void refresh(); window.dispatchEvent(new Event('famo:collaboration-state')); };
    const channel = supabase.channel(`creator-invitations:${userId}`)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'creator_invitation_signals', filter: `user_id=eq.${userId}`}, invalidate)
      .subscribe(status => { if (status === 'SUBSCRIBED') invalidate(); });
    void refresh();
    const fallback = setInterval(refresh, 30000);
    const tick = setInterval(() => setClock(Date.now()), 1000);
    document.addEventListener('visibilitychange', invalidate);
    window.addEventListener('famo:collaboration', invalidate);
    window.addEventListener('online', invalidate);
    return () => {
      active = false; clearTimeout(timer); clearInterval(fallback); clearInterval(tick);
      document.removeEventListener('visibilitychange', invalidate);
      window.removeEventListener('famo:collaboration', invalidate);
      window.removeEventListener('online', invalidate);
      supabase.removeChannel(channel);
    };
  }, [userId]);
  const history = state.history.map(item => ({...item, status: invitationStatus(item, clock)}));
  return React.createElement(Context.Provider, {value: {...state, history, items: history.filter(item => item.status === 'pending'), refresh: () => refreshRef.current()}}, children);
}
export function CollaborationInvitationProvider({children}) {
  const {user} = useAuth();
  return user?.id ? React.createElement(DeliveryProvider, {key: user.id, userId: user.id}, children) : children;
}
export default function useCollaborationInvitations() { return useContext(Context); }
