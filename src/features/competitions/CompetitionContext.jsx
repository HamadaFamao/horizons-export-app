import {mergeLeaderboardProgress} from './progressive-leaderboard';
import {competitionPollDelay} from './identity-refresh';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { unavailableCompetitionAdapter } from './adapter';
const Context = createContext({ adapter: unavailableCompetitionAdapter, arabic: false });
const READ_CACHE_TTL_MS = 20_000;
const UUID_CYCLE_KEY_RE = /^cycle:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const adapterReadCaches = new WeakMap();

function getCacheBucket(adapter, key) {
  if (!adapter || adapter.signedOut || adapter.kind === 'unavailable') return null;
  let cacheKey = null;
  if (key === 'hub' || key.startsWith('carousel-') || (key.startsWith('cycle:') && !UUID_CYCLE_KEY_RE.test(key))) {
    cacheKey = 'list';
  } else if (key === 'hall-of-fame' || key.startsWith('cycle:')) {
    cacheKey = key;
  }
  if (!cacheKey) return null;
  let map = adapterReadCaches.get(adapter);
  if (!map) {
    map = new Map();
    adapterReadCaches.set(adapter, map);
  }
  return { map, cacheKey };
}

export function CompetitionProvider({ adapter = unavailableCompetitionAdapter, locale = 'en', children }) {
  return <Context.Provider value={{ adapter, arabic: locale.startsWith('ar') }}>{children}</Context.Provider>;
}
export const useCompetition = () => useContext(Context);
export function useCompetitionQuery(load, key, { poll = true, enabled = true, active = true } = {}) {
  const { adapter } = useCompetition();
  const [state, setState] = useState({ key: null, owner: null, data: null, error: null, loading: true, refreshing: false, receivedAt: null });
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt(n => n + 1), []);
  useEffect(() => {
    if (!enabled || !active) return;
    let alive = true, busy = false, timer, controller;
    const executeLoad = (signal, forceFresh) => {
      const bucket = getCacheBucket(adapter, key);
      if (!bucket) return load(signal);
      const entry = bucket.map.get(bucket.cacheKey);
      if (!forceFresh && entry?.data && Date.now() - entry.ts < READ_CACHE_TTL_MS) {
        return Promise.resolve(entry.data);
      }
      if (!forceFresh && entry?.inflight) {
        return entry.inflight;
      }
      const sharedController = new AbortController();
      const promise = load(sharedController.signal).then(
        data => {
          bucket.map.set(bucket.cacheKey, { data, ts: Date.now(), inflight: null });
          return data;
        },
        err => {
          const prev = bucket.map.get(bucket.cacheKey);
          if (prev?.inflight === promise) {
            bucket.map.set(bucket.cacheKey, { ...prev, inflight: null });
          }
          throw err;
        }
      );
      bucket.map.set(bucket.cacheKey, { data: entry?.data || null, ts: entry?.ts || 0, inflight: promise });
      return promise;
    };
    const request = async (isPoll = false) => {
      let nextData=null;
      if (!alive || busy || document.visibilityState === 'hidden') return;
      busy = true; clearTimeout(timer); controller = new AbortController();
      const forceFresh = isPoll || attempt > 0;
      setState(old => old.key === key && old.owner === load
        ? (old.data ? { ...old, refreshing: true } : { ...old, error: null, loading: true, refreshing: true })
        : { key, owner: load, data: null, error: null, loading: true, refreshing: true, receivedAt: null });
      try {
        const bucket = getCacheBucket(adapter, key);
        const data = bucket
          ? await executeLoad(controller.signal, forceFresh)
          : await load(controller.signal, partial => {
              if(alive&&!controller.signal.aborted)setState(old=>({key,owner:load,data:old.key===key&&old.owner===load&&!old.error?mergeLeaderboardProgress(old.data,partial):partial,error:null,loading:false,refreshing:true,receivedAt:performance.now()}));
            });
        nextData=data;
        if (alive) setState({ key, owner: load, data, error: null, loading: false, refreshing: false, receivedAt: performance.now() });
      } catch (error) {
        if (alive && error.name !== 'AbortError') setState(old => ({ key, owner: load, data: old.key === key && old.owner === load ? old.data : null, error, loading: false, refreshing: false, receivedAt: old.key === key && old.owner === load ? old.receivedAt : null }));
      } finally {
        busy = false;
        if (alive && poll) timer = setTimeout(() => request(true), competitionPollDelay(nextData));
      }
    };
    const resume = () => { if (document.visibilityState === 'visible') request(false); else clearTimeout(timer); };
    request(false); document.addEventListener('visibilitychange', resume);
    return () => { alive = false; clearTimeout(timer); controller?.abort(); document.removeEventListener('visibilitychange', resume); };
  }, [adapter, load, key, attempt, poll, enabled, active]);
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
