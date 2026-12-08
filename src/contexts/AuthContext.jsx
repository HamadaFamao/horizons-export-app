import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { supabase } from '@/lib/supabaseClient';
import useCurrentFamily from '@/hooks/useCurrentFamily';
import ServiceRecovery from '@/components/ServiceRecovery';
import { backendDeadline, isTransientBackendError } from '@/lib/backendDeadline';
import { refreshedIdentity } from '@/lib/refreshedIdentity';
import { validateSessionUser } from '@/lib/validateSessionUser';

const AuthContext = createContext({});
export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isHydrating, setIsHydrating] = useState(true);
  const [bootstrapError, setBootstrapError] = useState(false);
  const [bootstrapStep, setBootstrapStep] = useState('session');
  const retryBootstrap = useRef(null);
  const authEpoch = useRef(0);

  const hydratedUserIdRef = useRef(null);
  const hasBootstrappedOnce = useRef(false);

  const [familyEligibleUserId, setFamilyEligibleUserId] = useState(null);
  const familyAccess = useCurrentFamily(familyEligibleUserId);

  useEffect(() => {
    setFamilyEligibleUserId(!loading && !isHydrating && user?.id ? user.id : null);
  }, [loading, isHydrating, user?.id]);

  const withTransientRetry = useCallback(async (operation, milliseconds = 15000) => {
    try {
      return await backendDeadline(operation, milliseconds);
    } catch (err) {
      const retryable = err?.message === 'backend_unavailable' || isTransientBackendError(err);
      if (!retryable) throw err;
      await new Promise((resolve) => setTimeout(resolve, 450));
      return await backendDeadline(operation, milliseconds);
    }
  }, []);

  const retryableQuery = useCallback(
    (queryFn, milliseconds = 15000) =>
      withTransientRetry(async (signal) => {
        const res = await queryFn(signal);
        if (res?.error && isTransientBackendError(res.error)) throw res.error;
        return res;
      }, milliseconds),
    [withTransientRetry]
  );

  const isInIframe = () => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  };

  const isAuthTokenError = (err) => {
    if (isTransientBackendError(err)) return false;
    const msg = (err?.message || '').toLowerCase();
    const code = err?.code || err?.error_code;
    const status = err?.status;

    return (
      status === 403 ||
      code === 'bad_jwt' ||
      msg.includes('bad_jwt') ||
      msg.includes('invalid claim') ||
      msg.includes('missing sub claim') ||
      msg.includes('invalid jwt') ||
      msg.includes('jwt')
    );
  };

  const clearSupabaseStorage = () => {
    try {
      Object.keys(localStorage).forEach((key) => {
        if (key.startsWith('sb-')) localStorage.removeItem(key);
      });
      Object.keys(sessionStorage).forEach((key) => {
        if (key.startsWith('sb-')) sessionStorage.removeItem(key);
      });
    } catch (e) {
      console.error('[AuthContext] Error clearing storage:', e);
    }
  };

  const hardLogout = useCallback(async (reason = '') => {
    authEpoch.current++;
    setBootstrapError(false);
    console.warn('[AuthContext] Logging out (forced).', reason);

    clearSupabaseStorage();
    try {
      await supabase.auth.signOut();
    } catch {
      // ignore
    }

    setSession(null);
    setUser(null);
    hydratedUserIdRef.current = null;
    hasBootstrappedOnce.current = true;
    setLoading(false);
    setIsHydrating(false);
  }, []);

  const refreshUserProfile = useCallback(async (userId) => {
    if (!userId) return true;
    const epoch = authEpoch.current;

    try {
      setBootstrapStep('profile');
      const [banRes, profileResInitial] = await Promise.all([
        retryableQuery((signal) =>
          supabase
            .from('user_bans')
            .select('banned_until, is_active')
            .eq('user_id', userId)
            .eq('is_active', true)
            .maybeSingle()
            .abortSignal(signal)
        ),
        retryableQuery((signal) =>
          supabase
            .from('v_user_profile_with_wallet')
            .select('*')
            .eq('id', userId)
            .maybeSingle()
            .abortSignal(signal)
        ),
      ]);
      if (epoch !== authEpoch.current) return false;
      if (banRes?.error) {
        if (isAuthTokenError(banRes.error)) {
          await hardLogout('[refreshUserProfile] ban query auth token error');
          return false;
        }
        throw banRes.error;
      }

      const banData = banRes?.data || null;
      if (banData) {
        const isPermanent = !banData.banned_until;
        const isStillBanned = isPermanent || new Date(banData.banned_until) > new Date();

        if (isStillBanned) {
          console.warn('[AuthContext] User is banned - forcing logout');

          // حفظ معلومات الحظر عشان نعرضها
          const banInfo = {
            banned_until: banData.banned_until,
            reason: banData.reason,
            isPermanent,
          };
          localStorage.setItem('ban_info', JSON.stringify(banInfo));

          await hardLogout('[refreshUserProfile] user is banned');
          return false;
        } else {
          await backendDeadline((signal) =>
            supabase.from('user_bans').update({ is_active: false }).eq('user_id', userId).abortSignal(signal)
          );
          if (epoch !== authEpoch.current) return false;
          localStorage.removeItem('ban_info');
        }
      } else {
        localStorage.removeItem('ban_info');
      }

      let profileRes = profileResInitial;
      if (profileRes?.error) {
        if (isAuthTokenError(profileRes.error)) {
          await hardLogout('[refreshUserProfile] auth token error');
          return false;
        }
        throw profileRes.error;
      }

      let profileData = profileRes?.data || null;
      // Brand-new signups may still be finishing on_auth_user_created profile/wallet insertion.
      if (!profileData) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        if (epoch !== authEpoch.current) return false;
        const retryProfileRes = await retryableQuery((signal) =>
          supabase
            .from('v_user_profile_with_wallet')
            .select('*')
            .eq('id', userId)
            .maybeSingle()
            .abortSignal(signal)
        );
        if (epoch !== authEpoch.current) return false;
        if (retryProfileRes?.error) {
          if (isAuthTokenError(retryProfileRes.error)) {
            await hardLogout('[refreshUserProfile] retry auth token error');
            return false;
          }
          throw retryProfileRes.error;
        }
        profileData = retryProfileRes?.data || null;
      }

      if (profileData) {
        const isAdmin = profileData.isadmin === true;
        const adminRole = profileData.admin_role;
        const staffRole = profileData.staff_role;
        const isManager = adminRole === 'manager' || staffRole === 'manager';
        const isSuperAdmin = adminRole === 'admin' || staffRole === 'super_admin';
        const isAdminOrManager = isAdmin || isSuperAdmin || isManager || !!staffRole;

        let roleLabel = null;
        if (isManager) roleLabel = 'Manager';
        else if (isSuperAdmin || isAdmin) roleLabel = 'Admin';
        else if (staffRole) roleLabel = staffRole.replace('_', ' ').toUpperCase();

        setUser((prev) => ({
          ...(prev || {}),
          ...profileData,
          isAdminOrManager,
          roleLabel,
          canSeeAdminPanel: isAdminOrManager,
        }));
      }
      return true;
    } catch (err) {
      console.error('[AuthContext] Error refreshing user profile:', err);
      if (epoch === authEpoch.current && !hasBootstrappedOnce.current) setBootstrapError(true);
      return false;
    }
  }, [hardLogout, retryableQuery]);

  const signOut = useCallback(async () => {
    await hardLogout('[signOut]');
    return { error: null };
  }, [hardLogout]);

  useEffect(() => {
    let mounted = true;
    let validationPending = false;
    let rerunRequested = false;
    const callbackTimers = new Set();

    const validateAndSetSession = async (candidateSession, sourceTag = '') => {
      if (!mounted) return;
      const epoch = authEpoch.current;

      // Horizons Preview (iframe) غالبًا بيكسر OAuth/storage
      // فهنا نخليها Logged out عمدًا علشان صفحة اللوجين تظهر بدل redirect وهمي.
      if (isInIframe()) {
        setBootstrapError(false);
        setSession(null);
        setUser(null);
        hydratedUserIdRef.current = null;
        hasBootstrappedOnce.current = true;
        setLoading(false);
        setTimeout(() => mounted && setIsHydrating(false), 50);
        return;
      }

      if (!candidateSession?.access_token || !candidateSession?.user?.id) {
        setBootstrapError(false);
        setSession(null);
        setUser(null);
        hydratedUserIdRef.current = null;
        hasBootstrappedOnce.current = true;
        setLoading(false);
        setTimeout(() => mounted && setIsHydrating(false), 50);
        return;
      }

      // ✅ Validate against server (in parallel with initial profile/ban hydration when unhydrated)
      setBootstrapStep('verify');
      const shouldHydrateProfile = hydratedUserIdRef.current !== candidateSession.user.id;
      const [sessionValidation, profileReady] = await Promise.all([
        withTransientRetry(async () => {
          const res = await validateSessionUser(supabase.auth, candidateSession).then(
            (validatedUser) => ({ data: { user: validatedUser }, error: null }),
            (err) => ({ data: null, error: err })
          );
          if (res.error && isTransientBackendError(res.error)) throw res.error;
          return res;
        }),
        shouldHydrateProfile ? refreshUserProfile(candidateSession.user.id) : Promise.resolve(true),
      ]);
      const { data: userRes, error: userError } = sessionValidation;
      if (!mounted || epoch !== authEpoch.current) return;
      if (userError) {
        if (isAuthTokenError(userError)) {
          await hardLogout(`[validateAndSetSession:${sourceTag}] bad token`);
          return;
        }
        // A network/server failure is not evidence that the session was revoked.
        throw userError;
      }

      const safeUser = userRes?.user ?? candidateSession.user;
      setSession(candidateSession);
      setUser(previous => refreshedIdentity(previous, safeUser));

      if (shouldHydrateProfile) {
        if (!profileReady) return;
        hydratedUserIdRef.current = safeUser.id;
      }

      hasBootstrappedOnce.current = true;
      setBootstrapError(false);
      setLoading(false);
      setTimeout(() => mounted && setIsHydrating(false), 50);
    };

    const initAuth = async () => {
      if (validationPending) {
        rerunRequested = true;
        return;
      }
      validationPending = true;
      const epoch = authEpoch.current;
      try {
        setBootstrapStep('session');
        setBootstrapError(false);
        if (!hasBootstrappedOnce.current) setIsHydrating(true);

        const { data: sessionRes, error: sessionError } = await withTransientRetry(() => supabase.auth.getSession());
        if (!mounted || epoch !== authEpoch.current) return;

        if (sessionError) {
          if (isAuthTokenError(sessionError)) {
            await hardLogout('[initAuth:getSession] bad token');
            return;
          }
          throw sessionError;
        }

        await validateAndSetSession(sessionRes?.session ?? null, 'init');
      } catch (err) {
        console.error('[AuthContext] initAuth error:', err);
        if (mounted && epoch === authEpoch.current && !hasBootstrappedOnce.current) setBootstrapError(true);
      } finally {
        validationPending = false;
        if (rerunRequested && mounted) {
          rerunRequested = false;
          void initAuth();
        }
      }
    };

    retryBootstrap.current = initAuth;
    initAuth();

    // Check ban every 60 seconds
    let banCheckPending = false;
    const banCheckInterval = setInterval(async () => {
      if (banCheckPending || validationPending) return;
      banCheckPending = true;
      const epoch = authEpoch.current;
      try {
      const currentSession = (await backendDeadline(() => supabase.auth.getSession()))?.data?.session;
      if (!currentSession?.user?.id) return;

      const { data: banData } = await backendDeadline(signal => supabase
        .from('user_bans')
        .select('banned_until, is_active')
        .eq('user_id', currentSession.user.id)
        .eq('is_active', true)
        .maybeSingle().abortSignal(signal));
      if (!mounted || epoch !== authEpoch.current) return;

      if (banData) {
        const isPermanent = !banData.banned_until;
        const isStillBanned = isPermanent || new Date(banData.banned_until) > new Date();
        if (isStillBanned) {
          console.warn('[AuthContext] Ban detected - forcing logout');
          await hardLogout('[banCheck] user is banned');
        }
      }
      } catch {
        // A failed background check cannot be interpreted as a ban or sign-out.
      } finally {
        banCheckPending = false;
      }
    }, 60000);

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (!mounted) return;

      if (event === 'SIGNED_OUT') {
        authEpoch.current++;
        setBootstrapError(false);
        setSession(null);
        setUser(null);
        hydratedUserIdRef.current = null;
        hasBootstrappedOnce.current = true;
        clearSupabaseStorage();
        setLoading(false);
        setTimeout(() => mounted && setIsHydrating(false), 50);
        return;
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        // Never await another Auth call inside the SDK's auth-state callback.
        const timer = setTimeout(() => {
          callbackTimers.delete(timer);
          if (mounted) void initAuth();
        }, 0);
        callbackTimers.add(timer);
      }
    });

    return () => {
      mounted = false;
      retryBootstrap.current = null;
      // This is a generation counter, not a DOM ref; invalidate pending requests.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      authEpoch.current++;
      callbackTimers.forEach(clearTimeout);
      clearInterval(banCheckInterval);
      if (subscription) subscription.unsubscribe();
    };
  }, [hardLogout, refreshUserProfile, withTransientRetry]);

  const value = {
    ...familyAccess,
    session,
    user,
    loading,
    isHydrating,
    refreshUserProfile,
    signOut,
  };

  return <AuthContext.Provider value={value}>{bootstrapError || loading || isHydrating ? <ServiceRecovery failed={bootstrapError} step={bootstrapStep} onRetry={() => retryBootstrap.current?.()} /> : children}</AuthContext.Provider>;
};
