import {mergeLeaderboardProgress} from './progressive-leaderboard';
import {competitionPollDelay} from './identity-refresh';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { unavailableCompetitionAdapter } from './adapter';
const Context = createContext({ adapter: unavailableCompetitionAdapter, arabic: false });
export function CompetitionProvider({ adapter = unavailableCompetitionAdapter, locale = 'en', children }) {
  return <Context.Provider value={{ adapter, arabic: locale.startsWith('ar') }}>{children}</Context.Provider>;
}
export const useCompetition = () => useContext(Context);
export function useCompetitionQuery(load, key, { poll = true, enabled = true, active = true } = {}) {
  const [state, setState] = useState({ key: null, owner: null, data: null, error: null, loading: true, refreshing: false, receivedAt: null });
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt(n => n + 1), []);
  useEffect(() => {
    if (!enabled || !active) return;
    let alive = true, busy = false, timer, controller;
    const request = async () => {
      let nextData=null;
      if (!alive || busy || document.visibilityState === 'hidden') return;
      busy = true; clearTimeout(timer); controller = new AbortController();
      setState(old => old.key === key && old.owner === load
        ? (old.data ? { ...old, refreshing: true } : { ...old, error: null, loading: true, refreshing: true })
        : { key, owner: load, data: null, error: null, loading: true, refreshing: true, receivedAt: null });
      try {
        const data = await load(controller.signal, partial => {
          if(alive&&!controller.signal.aborted)setState(old=>({key,owner:load,data:old.key===key&&old.owner===load&&!old.error?mergeLeaderboardProgress(old.data,partial):partial,error:null,loading:false,refreshing:true,receivedAt:performance.now()}));
        });nextData=data;
        if (alive) setState({ key, owner: load, data, error: null, loading: false, refreshing: false, receivedAt: performance.now() });
      } catch (error) {
        if (alive && error.name !== 'AbortError') setState(old => ({ key, owner: load, data: old.key === key && old.owner === load ? old.data : null, error, loading: false, refreshing: false, receivedAt: old.key === key && old.owner === load ? old.receivedAt : null }));
      } finally {
        busy = false;
        if (alive && poll) timer = setTimeout(request, competitionPollDelay(nextData));
      }
    };
    const resume = () => { if (document.visibilityState === 'visible') request(); else clearTimeout(timer); };
    request(); document.addEventListener('visibilitychange', resume);
    return () => { alive = false; clearTimeout(timer); controller?.abort(); document.removeEventListener('visibilitychange', resume); };
  }, [load, key, attempt, poll, enabled, active]);
  return { ...(enabled && state.key === key && state.owner === load ? state : { data: null, error: null, loading: enabled, refreshing: false, receivedAt: null }), refresh };
}
export function useServerNow(serverTime, receivedAt) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState !== 'hidden') setTick(n => n + 1); }, 1000);
    return () => clearInterval(timer);
  }, []);
  void tick;
  return serverTime && receivedAt != null ? Date.parse(serverTime) + Math.max(0, performance.now() - receivedAt) : NaN;
}
export function useDeadlineRefresh(cycle, now, refresh) {
  const refreshed = useRef('');
  useEffect(() => {
    if (!cycle || !Number.isFinite(now)) return;
    const boundary = now >= Date.parse(cycle.ends_at) ? 'end' : now >= Date.parse(cycle.starts_at) && cycle.state === 'scheduled' ? 'start' : '';
    const key = cycle.id + ':' + boundary;
    if (boundary && refreshed.current !== key) { refreshed.current = key; refresh(); }
  }, [cycle, now, refresh]);
}
