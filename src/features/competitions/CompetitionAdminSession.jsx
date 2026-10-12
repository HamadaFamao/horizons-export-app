import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CompetitionProvider, useCompetition } from './CompetitionContext';
import { unavailableCompetitionAdapter } from './adapter';
import { createCompetitionAdminAPI } from './admin-api';
const empty = Object.freeze({ status: 'unavailable', permissions: {}, refresh: () => {} });
const Access = createContext(empty);
export const useCompetitionAdminAccess = () => useContext(Access);
export const canShowCompetitionAdmin = access => access.status === 'ready' && access.permissions.can_view_competitions === true;
export function CompetitionAdminSessionProvider({ session, endpoint = null, locale = 'en', children }) {
  const token = session?.access_token, userId = session?.user?.id;
  const [state, setState] = useState({ owner: null, status: 'unavailable', permissions: {} });
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt(n => n + 1), []);
  // A fresh owner synchronously hides old data before an effect/request can finish.
  const owner = useMemo(() => ({ token, userId, endpoint }), [token, userId, endpoint]);
  const activeOwner = useRef(owner), denialEpoch = useRef(0); activeOwner.current = owner;
  const deny = useCallback(status => { if (activeOwner.current === owner) { denialEpoch.current++; setState({ owner, status: status === 401 ? 'signed_out' : 'denied', permissions: {} }); } }, [owner]);
  const api = useMemo(() => {
    if (!endpoint || !token || !userId) return null;
    return createCompetitionAdminAPI({ endpoint, accessToken: token, userId, onDenied: deny });
  }, [endpoint, token, userId, deny]);
  useEffect(() => {
    if (!api) return;
    let alive = true, controller, timer, generation = 0;
    const load = async () => {
      const epoch = ++generation, acceptedDenialEpoch = denialEpoch.current;
      controller?.abort(); controller = new AbortController();
      try {
        const result = await api.getPermissions({ signal: controller.signal });
        if (alive && epoch === generation && acceptedDenialEpoch === denialEpoch.current) setState({ owner, status: 'ready', permissions: result.permissions });
      } catch (error) {
        if (alive && epoch === generation && acceptedDenialEpoch === denialEpoch.current && error.name !== 'AbortError') setState({ owner, status: error.status === 401 ? 'signed_out' :
          error.status === 403 ? 'denied' : 'unavailable', permissions: {} });
      } finally { if (alive && epoch === generation) timer = setTimeout(load, 30000); }
    };
    const visible = () => { if (document.visibilityState === 'visible') { clearTimeout(timer); load(); } };
    load(); document.addEventListener('visibilitychange', visible);
    return () => { alive = false; clearTimeout(timer); controller?.abort(); document.removeEventListener('visibilitychange', visible); };
  }, [api, owner, attempt]);
  const current = !api ? { status: token ? 'unavailable' : 'signed_out', permissions: {} } :
    state.owner === owner ? state : { status: 'loading', permissions: {} };
  const flags = JSON.stringify(current.permissions);
  // Permission changes remount the workspace via an adapter identity change. Never inherit
  // an old editor, response or save callback across a principal/capability boundary.
  const adapter = useMemo(() => current.status === 'ready' && JSON.parse(flags).can_view_competitions === true
    ? Object.freeze({ ...api }) : unavailableCompetitionAdapter, [api, current.status, flags]);
  return <Access.Provider value={{ ...current, refresh }}><CompetitionProvider adapter={adapter} locale={locale}>
    {children}
  </CompetitionProvider></Access.Provider>;
}
export function CompetitionAdminAccessStatus() {
  const access = useCompetitionAdminAccess(), { arabic: ar } = useCompetition();
  const text = { loading: ar ? 'جاري التحقق من الصلاحيات…' : 'Checking Competition access…',
    signed_out: ar ? 'سجّل الدخول بجلسة صالحة.' : 'Sign in with a valid session.',
    denied: ar ? 'صلاحية المسابقة غير متاحة.' : 'Competition access denied.',
    unavailable: ar ? 'خدمة صلاحيات المسابقة غير متصلة.' : 'Competition access service unavailable.',
    ready: canShowCompetitionAdmin(access) ? (access.permissions.can_manage_competitions ? (ar ? 'عرض وتعديل المسودات' : 'View and edit drafts') :
      (ar ? 'عرض فقط' : 'Read-only access')) : (ar ? 'لا توجد صلاحية لعرض المسابقات.' : 'No permission to view competitions.') };
  return <aside className="champ-preview champ-session-access" aria-label="Competition session access"><span role="status">{text[access.status]}</span>
    <button type="button" className="champ-button champ-button--quiet" onClick={access.refresh}>{ar ? 'تحديث الصلاحيات' : 'Refresh access'}</button></aside>;
}
