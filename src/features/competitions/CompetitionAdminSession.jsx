import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CompetitionProvider, useCompetition } from './CompetitionContext';
import { unavailableCompetitionAdapter } from './adapter';
import { createCompetitionAdminAPI } from './admin-api';
import { createDraftContinuity } from './draft-continuity';
const empty = Object.freeze({ status: 'unavailable', permissions: {}, refresh: () => {} });
const Access = createContext(empty);
export const useCompetitionAdminAccess = () => useContext(Access);
export const canShowCompetitionAdmin = access => access.status === 'ready' && access.permissions.can_view_competitions === true;
export function CompetitionAdminSessionProvider({ session, endpoint = null, locale = 'en', children, identitySourceFactory = null }) {
  const token = session?.access_token, userId = session?.user?.id;
  const [state, setState] = useState({ owner: null, status: 'unavailable', permissions: {} });
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt(n => n + 1), []);
  // A fresh owner synchronously hides old data before an effect/request can finish.
  const owner = useMemo(() => ({ token, userId, endpoint, identitySourceFactory }), [token, userId, endpoint, identitySourceFactory]);
  const continuity = useRef(null);
  if (!continuity.current) continuity.current = createDraftContinuity();
  continuity.current.transition(owner);
  const activeOwner = useRef(owner), denialEpoch = useRef(0); activeOwner.current = owner;
  const deny = useCallback(status => { if (activeOwner.current === owner) { denialEpoch.current++; continuity.current.deny(owner); setState({ owner, status: status === 401 ? 'signed_out' : 'denied', permissions: {} }); } }, [owner]);
  const api = useMemo(() => {
    if (!endpoint || !token || !userId) return null;
    const identitySource = identitySourceFactory?.({ accessToken: token, viewerId: userId }) || null;
    return createCompetitionAdminAPI({ endpoint, accessToken: token, userId, onDenied: deny, identitySource });
  }, [endpoint, token, userId, deny, identitySourceFactory]);
  useEffect(() => {
    if (!api) return;
    let alive = true, controller, timer, generation = 0, terminal = false;
    const load = async () => {
      if (!alive || terminal || document.visibilityState === 'hidden') return;
      const epoch = ++generation, acceptedDenialEpoch = denialEpoch.current;
      clearTimeout(timer);
      controller?.abort(); controller = new AbortController();
      try {
        const result = await api.getPermissions({ signal: controller.signal });
        if (alive && activeOwner.current === owner && epoch === generation && acceptedDenialEpoch === denialEpoch.current) {
          const drafts = continuity.current.accept(owner, result.session_id, result.permissions);
          setState({ owner, status: 'ready', permissions: result.permissions, drafts });
        }
      } catch (error) {
        if (alive && activeOwner.current === owner && epoch === generation && acceptedDenialEpoch === denialEpoch.current && error.name !== 'AbortError') {
          if ([401, 403].includes(error.status)) {
            terminal = true;
            continuity.current.deny(owner);
          } else {
            continuity.current.suspend(owner);
          }
          setState({ owner, status: error.status === 401 ? 'signed_out' : error.status === 403 ? 'denied' : 'unavailable', permissions: {} });
        }
      } finally {
        if (alive && epoch === generation && !terminal && document.visibilityState !== 'hidden') {
          timer = setTimeout(load, 30000);
        }
      }
    };
    const visible = () => {
      if (document.visibilityState === 'visible' && !terminal) { clearTimeout(timer); load(); }
      else if (document.visibilityState === 'hidden') { clearTimeout(timer); controller?.abort(); }
    };
    if (document.visibilityState !== 'hidden') load();
    document.addEventListener('visibilitychange', visible);
    return () => { alive = false; clearTimeout(timer); controller?.abort(); document.removeEventListener('visibilitychange', visible); };
  }, [api, owner, attempt]);
  const current = !api ? { status: token ? 'unavailable' : 'signed_out', permissions: {} } :
    state.owner === owner ? state : { status: 'loading', permissions: {} };
  const flags = JSON.stringify(current.permissions);
  // Keep the fail-closed remount on token/capability changes. Only a freshly verified
  // same-session draft handle can restore unsaved fields; old requests stay detached.
  const adapter = useMemo(() => current.status === 'ready' && JSON.parse(flags).can_view_competitions === true
    ? Object.freeze({ ...api, draftContinuity: current.drafts }) : unavailableCompetitionAdapter, [api, current.status, flags, current.drafts]);
  return <Access.Provider value={{ ...current, refresh }}><CompetitionProvider adapter={adapter} locale={locale}>
    {children}
  </CompetitionProvider></Access.Provider>;
}
export function CompetitionAdminAccessStatus() {
  const access = useCompetitionAdminAccess();
  const { arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const text = {
    loading: t('s3.competitions.admin.session.loading', langOpts),
    signed_out: t('s3.competitions.admin.session.signedOut', langOpts),
    denied: t('s3.competitions.admin.session.denied', langOpts),
    unavailable: t('s3.competitions.admin.session.unavailable', langOpts),
    ready: canShowCompetitionAdmin(access)
      ? (access.permissions.can_manage_competitions
          ? t('s3.competitions.admin.session.readWrite', langOpts)
          : t('s3.competitions.admin.session.readOnly', langOpts))
      : t('s3.competitions.admin.session.noPermission', langOpts),
  };
  return (
    <aside className="champ-preview champ-session-access" aria-label="Competition session access">
      <span role="status">{text[access.status]}</span>
      <button type="button" className="champ-button champ-button--quiet" onClick={access.refresh}>
        {t('s3.competitions.admin.session.refreshAccess', langOpts)}
      </button>
    </aside>
  );
}
