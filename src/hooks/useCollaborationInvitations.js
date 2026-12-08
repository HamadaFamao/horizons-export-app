import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {supabase} from '@/lib/supabaseClient';
import {collaboration} from '@/lib/collaboration';
import {broadcast} from '@/lib/broadcast';
import {invitationStatus} from '@/lib/collaborationInvitations';
import {watchCollaborationSignals} from '@/lib/collaborationRealtime';
const empty = {items: [], history: [], error: null, loading: false, refresh: () => {}};
const Context = createContext(empty);
function DeliveryProvider({userId, children}) {
  const [state, setState] = useState({...empty, loading: true});
  const [clock, setClock] = useState(Date.now());
  const refreshRef = useRef(() => {});
  useEffect(() => {
    let active = true, busy = false, dirty = false, timer, connected = false, lastRefresh = 0;
    const refresh = async () => {
      if (!active || document.hidden) return;
      if (busy) { dirty = true; return; }
      busy = true;
      lastRefresh = Date.now();
      try {
        const [podcast,live] = await Promise.allSettled([collaboration('invitations', {history: true}),broadcast('invitations')]);
        if(active)setState(previous=>({history:[...(podcast.status==='fulfilled'?podcast.value.invitations||[]:previous.history.filter(x=>x.kind!=='live')),...(live.status==='fulfilled'?live.value.invitations||[]:previous.history.filter(x=>x.kind==='live'))].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)),error:podcast.status==='rejected'||live.status==='rejected'?Error('Some invitations could not refresh'):null,loading:false}));
      } catch (error) {
        if (active) setState(previous => ({...previous, error, loading: false}));
      } finally {
        busy = false;
        if (active && dirty) { dirty = false; timer = setTimeout(refresh, 150); }
      }
    };
    refreshRef.current = refresh;
    const invalidate = (force = false) => {
      if (!force && Date.now() - lastRefresh < 3000) return;
      void refresh();
      window.dispatchEvent(new Event('famo:collaboration-state'));
    };
    const passiveInvalidate = () => invalidate(false);
    const activeInvalidate = () => invalidate(true);
    const stopSignals = watchCollaborationSignals(supabase, userId, passiveInvalidate, value => { connected = value; });
    void refresh();
    const fallback = setInterval(() => {if (!document.hidden && Date.now() - lastRefresh >= (connected ? 60000 : 20000)) invalidate(true);}, 2000);
    document.addEventListener('visibilitychange', passiveInvalidate);
    window.addEventListener('famo:collaboration', activeInvalidate);
    window.addEventListener('online', passiveInvalidate);
    window.addEventListener('pageshow', passiveInvalidate);
    return () => {
      active = false; clearTimeout(timer); clearInterval(fallback);
      document.removeEventListener('visibilitychange', passiveInvalidate);
      window.removeEventListener('famo:collaboration', activeInvalidate);
      window.removeEventListener('online', passiveInvalidate);
      window.removeEventListener('pageshow', passiveInvalidate);
      stopSignals();
    };
  }, [userId]);
  const hasActiveCountdown = state.history.some(item => !item.responded_at && item.expires_at && Date.parse(item.expires_at) > clock);
  useEffect(() => {
    if (!hasActiveCountdown) return undefined;
    const tick = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [hasActiveCountdown]);
  const history = state.history.map(item => ({...item, status: invitationStatus(item, clock)}));
  return React.createElement(Context.Provider, {value: {...state, history, items: history.filter(item => item.status === 'pending'), refresh: () => refreshRef.current()}}, children);
}
export function CollaborationInvitationProvider({children}) {
  const {user} = useAuth();
  return user?.id ? React.createElement(DeliveryProvider, {key: user.id, userId: user.id}, children) : children;
}
export default function useCollaborationInvitations() { return useContext(Context); }
