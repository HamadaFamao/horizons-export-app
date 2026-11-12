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
    const invalidate = () => { void refresh(); window.dispatchEvent(new Event('famo:collaboration-state')); };
    const stopSignals = watchCollaborationSignals(supabase, userId, invalidate, value => { connected = value; });
    void refresh();
    const fallback = setInterval(() => {if (!document.hidden && Date.now() - lastRefresh >= (connected ? 30000 : 5000)) invalidate();}, 1000);
    const tick = setInterval(() => setClock(Date.now()), 1000);
    document.addEventListener('visibilitychange', invalidate);
    window.addEventListener('famo:collaboration', invalidate);
    window.addEventListener('online', invalidate);
    window.addEventListener('pageshow', invalidate);
    return () => {
      active = false; clearTimeout(timer); clearInterval(fallback); clearInterval(tick);
      document.removeEventListener('visibilitychange', invalidate);
      window.removeEventListener('famo:collaboration', invalidate);
      window.removeEventListener('online', invalidate);
      window.removeEventListener('pageshow', invalidate);
      stopSignals();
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
