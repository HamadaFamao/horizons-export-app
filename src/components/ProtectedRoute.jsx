import React, { useEffect, useState, useRef } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { logRedirect } from '@/lib/debugLogger';

/**
 * ProtectedRoute (FIXED):
 * - Authentication is determined by `session?.user` (source of truth)
 * - `user` from context is treated as "profile/enriched user" and may lag behind
 */
const ProtectedRoute = ({ children, adminOnly = false }) => {
  const { user, session, loading: authLoading, isHydrating } = useAuth();
  const location = useLocation();

  // Source of truth for auth:
  const authUser = session?.user || null;
  const authUserId = authUser?.id || null;

  // Admin check state (keyed by authUserId so account switches re-verify cleanly)
  const [adminCheckState, setAdminCheckState] = useState({ userId: null, isAdmin: null });
  const [profileCheckLoading, setProfileCheckLoading] = useState(false);

  const isAdmin = adminCheckState.userId === authUserId ? adminCheckState.isAdmin : null;

  const abortControllerRef = useRef(null);
  const isMountedRef = useRef(true);

  const needsAdminCheck = adminOnly && !!authUserId;
  const isGlobalLoading =
    authLoading ||
    isHydrating ||
    (needsAdminCheck && (profileCheckLoading || isAdmin === null));

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    // Reset on logout / missing auth
    if (!authUserId) {
      setAdminCheckState({ userId: null, isAdmin: null });
      setProfileCheckLoading(false);
      return;
    }

    // No admin route => no extra work
    if (!adminOnly) {
      setProfileCheckLoading(false);
      return;
    }

    // Already determined for current user
    if (isAdmin !== null) return;

    const checkAdminStatus = async () => {
      if (abortControllerRef.current) abortControllerRef.current.abort();
      abortControllerRef.current = new AbortController();

      if (!isMountedRef.current) return;

      console.log(`[PROTECTED ROUTE] Starting admin check for user: ${authUserId}`);
      setProfileCheckLoading(true);

      try {
        // Check if user is banned
        const { data: banData } = await supabase
          .from('user_bans')
          .select('banned_until, is_active')
          .eq('user_id', authUserId)
          .eq('is_active', true)
          .maybeSingle();

        if (banData) {
          const isPermanent = !banData.banned_until;
          const isStillBanned = isPermanent || new Date(banData.banned_until) > new Date();

          if (isStillBanned) {
            console.warn(`[PROTECTED ROUTE] User ${authUserId} is banned`);
            await supabase.auth.signOut();
            if (isMountedRef.current) setAdminCheckState({ userId: authUserId, isAdmin: false });
            return;
          } else {
            // Ban expired - auto-lift
            await supabase.from('user_bans').update({ is_active: false }).eq('user_id', authUserId);
          }
        }

        const { data, error } = await supabase
          .from('v_user_profile_with_wallet')
          .select('isadmin, staff_role')
          .eq('id', authUserId)
          .single()
          .abortSignal(abortControllerRef.current.signal);

        if (!isMountedRef.current) return;

        if (error) {
          console.error('[PROTECTED ROUTE] Error fetching profile:', error);
          setAdminCheckState({ userId: authUserId, isAdmin: false });
        } else {
          const isUserAdmin = data?.isadmin === true || !!data?.staff_role;
          console.log(`[PROTECTED ROUTE] Admin access verified: ${isUserAdmin}`, {
            isadmin: data?.isadmin,
            staff_role: data?.staff_role,
          });
          setAdminCheckState({ userId: authUserId, isAdmin: isUserAdmin });
        }
      } catch (err) {
        if (err?.name === 'AbortError') {
          console.log('[PROTECTED ROUTE] Admin check aborted');
        } else {
          console.error('[PROTECTED ROUTE] Unexpected error:', err);
          if (isMountedRef.current) setAdminCheckState({ userId: authUserId, isAdmin: false });
        }
      } finally {
        if (isMountedRef.current) setProfileCheckLoading(false);
      }
    };

    if (!authLoading && !isHydrating) {
      checkAdminStatus();
    }

    return () => {
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, [authUserId, adminOnly, authLoading, isHydrating, isAdmin]);

  // 1) LOADING
  if (isGlobalLoading) {
    let loadingMessage = 'Loading...';
    if (authLoading || isHydrating) loadingMessage = 'Checking session...';
    else if (profileCheckLoading) loadingMessage = 'Verifying access...';

    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-slate-50 dark:bg-slate-950 overflow-visible">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-sky-600 dark:text-cyan-400" />
          <p className="text-sm text-slate-700 dark:text-slate-200 font-medium animate-pulse">{loadingMessage}</p>
        </div>
      </div>
    );
  }

  // 2) NOT AUTHENTICATED (use session as truth)
  if (!authUserId) {
    console.log(`[PROTECTED ROUTE] Access denied: No session user. Redirecting to Auth.`);
    logRedirect(`ProtectedRoute: No Session User`, `/auth?from=${location.pathname}`);
    return <Navigate to="/auth" state={{ from: location }} replace />;
  }

  // 3) ADMIN ONLY
  if (adminOnly) {
    if (isAdmin === true) return children;

    console.warn(`[PROTECTED ROUTE] Admin denied for user ${authUserId}. Redirecting to Home.`);
    logRedirect(`ProtectedRoute: Admin Access Denied (${authUserId})`, '/');
    return <Navigate to="/" replace />;
  }

  // 4) AUTHENTICATED
  // (Optional debug) show what context thinks:
  console.log('[PROTECTED ROUTE] Auth OK', {
    authUserId,
    contextUserId: user?.id || null,
  });

  return children;
};

export default ProtectedRoute;