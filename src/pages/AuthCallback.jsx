import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { isValidToken } from '@/lib/jwtUtils';
import { Loader2, CheckCircle2, XCircle } from 'lucide-react';

function resolvePostAuthDestination() {
  try {
    const saved = sessionStorage.getItem('lastRoute');
    if (
      typeof saved === 'string' &&
      saved.startsWith('/') &&
      !saved.startsWith('//') &&
      !saved.startsWith('/auth') &&
      !saved.startsWith('/login') &&
      !saved.startsWith('/signup') &&
      saved !== '/discover'
    ) {
      return saved;
    }
  } catch {
    // Ignore sessionStorage errors
  }
  return '/';
}

const AuthCallback = () => {
  const navigate = useNavigate();
  const [status, setStatus] = useState('loading');
  const [errorMessage, setErrorMessage] = useState('');
  const processedRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;

    if (processedRef.current) {
      return () => {
        isMountedRef.current = false;
      };
    }
    processedRef.current = true;

    // Wait briefly for GoTrue's built-in detectSessionInUrl to finish consuming PKCE code
    const waitForDetectedSession = (timeoutMs = 1200) =>
      new Promise((resolve) => {
        let settled = false;
        let authSub = null;

        const finish = (detectedSession) => {
          if (settled) return;
          settled = true;
          if (authSub) authSub.unsubscribe();
          resolve(detectedSession || null);
        };

        const timer = setTimeout(async () => {
          const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
          finish(data?.session || null);
        }, timeoutMs);

        const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
          if (
            nextSession?.access_token &&
            (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED')
          ) {
            clearTimeout(timer);
            finish(nextSession);
          }
        });
        authSub = data?.subscription || null;
      });

    const handleAuthCallback = async () => {
      console.log('🔄 [AuthCallback] Starting auth verification...');
      let sessionTokenExplicitlyInvalid = false;

      try {
        const params = new URLSearchParams(window.location.search);
        const hashString = window.location.hash.substring(1);
        const hashParams = new URLSearchParams(hashString);

        // 1. URL errors
        const error = params.get('error') || hashParams.get('error');
        const errorDesc = params.get('error_description') || hashParams.get('error_description');
        if (error) {
          throw new Error(errorDesc || error || 'Authentication failed');
        }

        // 2. Preserve openInBrowser flag redirect
        if (params.get('openInBrowser')) {
          navigate('/auth', { replace: true });
          return;
        }

        // 3. Retrieve session first (detectSessionInUrl may have already established it)
        let {
          data: { session: activeSession },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) {
          console.warn('[AuthCallback] Initial getSession warning:', sessionError);
        }

        const code = params.get('code');
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');

        if (!activeSession && (code || accessToken)) {
          activeSession = await waitForDetectedSession(1200);
        }

        if (!activeSession) {
          if (code) {
            console.log('🔄 [AuthCallback] Exchanging code for session...');
            const { data: exchangeData, error: exchangeError } =
              await supabase.auth.exchangeCodeForSession(code);

            if (exchangeError) {
              console.warn(
                '[AuthCallback] exchangeCodeForSession returned error, re-checking getSession():',
                exchangeError?.message || exchangeError
              );
              const { data: recheckData } = await supabase.auth.getSession();
              if (recheckData?.session?.access_token) {
                activeSession = recheckData.session;
              } else {
                const delayedSession = await waitForDetectedSession(600);
                if (delayedSession?.access_token) {
                  activeSession = delayedSession;
                } else {
                  throw exchangeError;
                }
              }
            } else {
              activeSession = exchangeData?.session || null;
            }

            if (!activeSession) {
              throw new Error('No session returned after code exchange');
            }

            if (!isValidToken(activeSession.access_token)) {
              sessionTokenExplicitlyInvalid = true;
              throw new Error('Received invalid session token from provider');
            }
          } else if (accessToken && refreshToken) {
            if (!isValidToken(accessToken)) {
              sessionTokenExplicitlyInvalid = true;
              throw new Error('Invalid access token in URL');
            }
            console.log('🔄 [AuthCallback] Setting session from hash tokens...');
            const { data: sessionData, error: setSessionError } =
              await supabase.auth.setSession({
                access_token: accessToken,
                refresh_token: refreshToken,
              });

            if (setSessionError) throw setSessionError;
            activeSession = sessionData?.session || null;
          } else if (accessToken) {
            if (!isValidToken(accessToken)) {
              sessionTokenExplicitlyInvalid = true;
              throw new Error('Invalid access token in URL');
            }
          } else {
            // Retry getSession fallback
            for (let i = 0; i < 5; i++) {
              await new Promise((r) => setTimeout(r, 800));
              const { data } = await supabase.auth.getSession();
              if (data?.session) {
                activeSession = data.session;
                break;
              }
            }
            if (!activeSession) {
              const { data: userCheck } = await supabase.auth.getUser();
              if (!userCheck?.user) {
                throw new Error('No authentication credentials found.');
              }
            }
          }
        } else if (!isValidToken(activeSession.access_token)) {
          console.warn('[AuthCallback] Session token invalid, attempting refresh...');
          const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();
          if (
            refreshError ||
            !refreshData?.session ||
            !isValidToken(refreshData.session.access_token)
          ) {
            sessionTokenExplicitlyInvalid = true;
            throw new Error('Invalid or expired session token');
          }
          activeSession = refreshData.session;
        }

        console.log('✅ [AuthCallback] Auth successful');
        const destination = resolvePostAuthDestination();

        if (isMountedRef.current) {
          setStatus('success');
        }

        setTimeout(() => {
          if (isMountedRef.current) {
            navigate(destination, { replace: true });
          }
        }, 1200);
      } catch (err) {
        console.error('❌ [AuthCallback] Error:', err);

        // Before EVER calling signOut(), re-check getSession() in case detectSessionInUrl succeeded concurrently!
        if (!sessionTokenExplicitlyInvalid) {
          try {
            const { data: fallbackSessionData } = await supabase.auth.getSession();
            const recoveredSession = fallbackSessionData?.session;
            if (recoveredSession?.access_token && isValidToken(recoveredSession.access_token)) {
              console.log('✅ [AuthCallback] Recovered active session established by detectSessionInUrl');
              const destination = resolvePostAuthDestination();
              if (isMountedRef.current) {
                setStatus('success');
              }
              setTimeout(() => {
                if (isMountedRef.current) {
                  navigate(destination, { replace: true });
                }
              }, 1000);
              return;
            }
          } catch (recheckErr) {
            console.warn('[AuthCallback] Session re-check failed:', recheckErr);
          }
        }

        await supabase.auth.signOut().catch(() => {});
        if (isMountedRef.current) {
          setStatus('error');
          setErrorMessage(err.message || 'Authentication failed');
        }
      }
    };

    handleAuthCallback();

    return () => {
      isMountedRef.current = false;
    };
  }, [navigate]);

  if (status === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-rose-50 p-4">
        <div className="bg-white p-8 rounded-2xl shadow-xl max-w-md w-full text-center">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <XCircle className="w-8 h-8 text-red-500" />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Login Failed</h2>
          <p className="text-gray-600 mb-6">{errorMessage}</p>
          <button
            onClick={() => navigate('/auth')}
            className="w-full bg-rose-500 text-white py-3 rounded-xl font-semibold hover:bg-rose-600 transition-colors"
          >
            Back to Login
          </button>
        </div>
      </div>
    );
  }

  if (status === 'success') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-green-50">
        <div className="text-center animate-in fade-in zoom-in duration-300">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-10 h-10 text-green-600" />
          </div>
          <h2 className="text-3xl font-bold text-gray-900 mb-2">Success!</h2>
          <p className="text-green-700">Redirecting you to Famo...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white">
      <div className="relative">
        <Loader2 className="w-16 h-16 animate-spin text-rose-500" />
        <div className="absolute inset-0 bg-rose-200 blur-xl opacity-20 animate-pulse rounded-full"></div>
      </div>
      <h2 className="text-xl font-semibold text-gray-900 mt-6 animate-pulse">Verifying Credentials...</h2>
      <p className="text-gray-500 text-sm mt-2">Please wait a moment</p>
    </div>
  );
};

export default AuthCallback;
