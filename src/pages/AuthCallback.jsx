import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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

function resolveCallbackErrorKey(rawError) {
  const lower = String(rawError || '').toLowerCase();
  if (!lower) return 's2.auth.errors.unexpected';
  if (
    lower.includes('access_denied') ||
    lower.includes('user_cancelled') ||
    lower.includes('user_denied') ||
    lower.includes('user denied') ||
    lower.includes('popup_closed')
  ) {
    return 's2.auth.errors.cancelled';
  }
  if (
    lower.includes('error getting user email') ||
    lower.includes('email address not provided') ||
    (lower.includes('facebook') && lower.includes('email'))
  ) {
    return 's2.auth.errors.facebookEmailMissing';
  }
  if (
    lower.includes('provider is not enabled') ||
    lower.includes('unsupported provider') ||
    lower.includes('missing oauth') ||
    lower.includes('missing client_id') ||
    lower.includes('client_id is required') ||
    lower.includes('invalid_client') ||
    lower.includes('unauthorized_client')
  ) {
    return 's2.auth.errors.providerConfiguringGeneric';
  }
  if (lower.includes('callback_no_session')) return 's2.authCallback.noSessionAfterExchange';
  if (lower.includes('callback_invalid_provider_token')) return 's2.authCallback.invalidProviderToken';
  if (lower.includes('callback_invalid_url_token')) return 's2.authCallback.invalidUrlToken';
  if (lower.includes('callback_no_credentials')) return 's2.authCallback.noCredentialsFound';
  if (lower.includes('callback_expired_session') || lower.includes('expired')) {
    return 's2.authCallback.expiredSessionToken';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 's2.auth.errors.networkError';
  }
  return null;
}

const AuthCallback = () => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState('loading');
  const [rawError, setRawError] = useState('');
  const processedRef = useRef(false);
  const isMountedRef = useRef(true);
  const dir = i18n.dir();

  useEffect(() => {
    isMountedRef.current = true;

    if (processedRef.current) {
      return () => {
        isMountedRef.current = false;
      };
    }
    processedRef.current = true;

    const waitForDetectedSession = (timeoutMs = 2500) =>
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
      let sessionTokenExplicitlyInvalid = false;

      try {
        const params = new URLSearchParams(window.location.search);
        const hashString = window.location.hash.substring(1);
        const hashParams = new URLSearchParams(hashString);

        // 1. URL errors (including Facebook/Google/Apple OAuth callback error params)
        const error =
          params.get('error') ||
          hashParams.get('error') ||
          params.get('error_reason') ||
          hashParams.get('error_reason');
        const errorDesc =
          params.get('error_description') || hashParams.get('error_description');
        if (error || errorDesc) {
          throw new Error(errorDesc || error || 'callback_auth_failed');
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
          activeSession = await waitForDetectedSession(2500);
        }

        if (!activeSession) {
          if (code) {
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
                const delayedSession = await waitForDetectedSession(1200);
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
              throw new Error('callback_no_session');
            }

            if (!isValidToken(activeSession.access_token)) {
              sessionTokenExplicitlyInvalid = true;
              throw new Error('callback_invalid_provider_token');
            }
          } else if (accessToken && refreshToken) {
            if (!isValidToken(accessToken)) {
              sessionTokenExplicitlyInvalid = true;
              throw new Error('callback_invalid_url_token');
            }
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
              throw new Error('callback_invalid_url_token');
            }
          } else {
            for (let i = 0; i < 5; i += 1) {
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
                throw new Error('callback_no_credentials');
              }
            }
          }
        } else if (!isValidToken(activeSession.access_token)) {
          const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();
          if (
            refreshError ||
            !refreshData?.session ||
            !isValidToken(refreshData.session.access_token)
          ) {
            sessionTokenExplicitlyInvalid = true;
            throw new Error('callback_expired_session');
          }
          activeSession = refreshData.session;
        }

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
        console.error('[AuthCallback] Error:', err);

        if (!sessionTokenExplicitlyInvalid) {
          try {
            const { data: fallbackSessionData } = await supabase.auth.getSession();
            const recoveredSession = fallbackSessionData?.session;
            if (recoveredSession?.access_token && isValidToken(recoveredSession.access_token)) {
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
          setRawError(String(err?.message || err || ''));
        }
      }
    };

    handleAuthCallback();

    return () => {
      isMountedRef.current = false;
    };
  }, [navigate]);

  const mappedErrorKey = resolveCallbackErrorKey(rawError);
  const localizedErrorMessage = mappedErrorKey
    ? t(mappedErrorKey)
    : rawError || t('s2.auth.errors.unexpected');

  if (status === 'error') {
    return (
      <div
        dir={dir}
        className="min-h-screen flex items-center justify-center bg-rose-50 p-4"
      >
        <div className="bg-white p-8 rounded-2xl shadow-xl max-w-md w-full text-center">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <XCircle className="w-8 h-8 text-red-500" />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">
            {t('s2.authCallback.loginFailedTitle')}
          </h2>
          <p className="text-gray-600 mb-6">{localizedErrorMessage}</p>
          <button
            type="button"
            onClick={() => navigate('/auth', { replace: true, state: { error: rawError } })}
            className="w-full bg-rose-500 text-white py-3 rounded-xl font-semibold hover:bg-rose-600 transition-colors"
          >
            {t('s2.authCallback.backToLogin')}
          </button>
        </div>
      </div>
    );
  }

  if (status === 'success') {
    return (
      <div dir={dir} className="min-h-screen flex items-center justify-center bg-green-50">
        <div className="text-center animate-in fade-in zoom-in duration-300">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-10 h-10 text-green-600" />
          </div>
          <h2 className="text-3xl font-bold text-gray-900 mb-2">
            {t('s2.authCallback.successTitle')}
          </h2>
          <p className="text-green-700">{t('s2.authCallback.redirectingToFamo')}</p>
        </div>
      </div>
    );
  }

  return (
    <div dir={dir} className="min-h-screen flex flex-col items-center justify-center bg-white dark:bg-slate-950">
      <div className="relative">
        <Loader2 className="w-16 h-16 animate-spin text-sky-600 dark:text-cyan-400" />
        <div className="absolute inset-0 bg-sky-200 dark:bg-cyan-500/30 blur-xl opacity-25 animate-pulse rounded-full" />
      </div>
      <h2 className="text-xl font-semibold text-gray-900 dark:text-white mt-6 animate-pulse">
        {t('s2.authCallback.verifyingCredentials')}
      </h2>
      <p className="text-gray-500 dark:text-slate-400 text-sm mt-2">{t('s2.authCallback.pleaseWait')}</p>
    </div>
  );
};

export default AuthCallback;
