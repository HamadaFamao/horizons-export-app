import React, { useState, useEffect, useCallback, useRef } from 'react';
import useSharedIdentities from '@/hooks/useSharedIdentities';
import { Helmet } from 'react-helmet';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { SlidersHorizontal, Loader2, RefreshCw, WifiOff } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import UserCard from '@/components/UserCard';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabaseClient';
import { useTranslation } from 'react-i18next';
import { useToast } from '@/components/ui/use-toast';

const PAGE_SIZE = 50;
const FIRST_LOAD_TIMEOUT_MS = 20000;
const NORMAL_TIMEOUT_MS = 12000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DiscoverPage = () => {
  const [profiles, setProfiles] = useState([]);
  const identityFor = useSharedIdentities(profiles);
  const [loading, setLoading] = useState(true);
  const [errorKey, setErrorKey] = useState(null);
  const [rawError, setRawError] = useState('');

  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const dir = i18n.dir();

  const isMounted = useRef(true);
  const hasFetched = useRef(false);
  const firstAttempt = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const withTimeout = (promise, ms) =>
    Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('REQUEST_TIMED_OUT')), ms)),
    ]);

  const resolveDiscoverErrorKey = (err) => {
    const msg = (err?.message || '').trim();
    if (msg === 'REQUEST_TIMED_OUT' || msg.toLowerCase().includes('timed out')) {
      return 's2.discover.timeoutError';
    }
    if (msg.toLowerCase().includes('failed to fetch') || msg.toLowerCase().includes('network')) {
      return 's2.discover.networkError';
    }
    return null;
  };

  const isRpcNotVisibleError = (rpcError) => {
    const m = (rpcError?.message || '').toLowerCase();
    return (
      (m.includes('could not find the function') && m.includes('schema cache')) ||
      (m.includes('function') && m.includes('does not exist')) ||
      (m.includes('rpc') && m.includes('not found')) ||
      m.includes('schema cache') ||
      (m.includes('not found') && m.includes('function'))
    );
  };

  const warmUp = async () => {
    try {
      await supabase.auth.getSession();
      await supabase.from('v_user_profile_public').select('id').limit(1);
    } catch {
      // Ignore warmup errors
    }
  };

  const fetchViaRpc = async () =>
    supabase.rpc('search_profiles_rpc', {
      p_limit: PAGE_SIZE,
      p_offset: 0,
      p_query: null,
      p_min_age: null,
      p_max_age: null,
      p_gender: null,
      p_living_in: null,
      p_interests: null,
    });

  const fetchViaFallback = async () => fetchViaRpc();

  const fetchOnce = async (timeoutMs) => {
    const rpcResult = await withTimeout(fetchViaRpc(), timeoutMs);
    const { data: rpcData, error: rpcError } = rpcResult || {};

    if (!rpcError && Array.isArray(rpcData)) {
      return { ok: true, data: rpcData };
    }

    if (isRpcNotVisibleError(rpcError)) {
      const fbResult = await withTimeout(fetchViaFallback(), timeoutMs);
      const { data: fbData, error: fbError } = fbResult || {};
      if (fbError) throw fbError;
      return { ok: true, data: fbData || [] };
    }

    throw rpcError || new Error('RPC_FAILED');
  };

  const fetchProfiles = useCallback(
    async (isRetry = false) => {
      if (hasFetched.current && !isRetry && profiles.length > 0) return;

      if (isMounted.current) {
        setLoading(true);
        setErrorKey(null);
        setRawError('');
      }

      try {
        if (firstAttempt.current) {
          await warmUp();
        }

        const timeoutMs = firstAttempt.current ? FIRST_LOAD_TIMEOUT_MS : NORMAL_TIMEOUT_MS;

        let res;
        try {
          res = await fetchOnce(timeoutMs);
        } catch (e) {
          const msg = (e?.message || '').toLowerCase();
          const isTimeout = msg.includes('timed out') || msg.includes('timeout');

          if (firstAttempt.current && isTimeout) {
            await sleep(800);
            res = await fetchOnce(NORMAL_TIMEOUT_MS);
          } else {
            throw e;
          }
        } finally {
          firstAttempt.current = false;
        }

        if (res?.ok && isMounted.current) {
          setProfiles(res.data || []);
          hasFetched.current = true;
        }
      } catch (err) {
        console.error('[DiscoverPage] Error:', err);

        if (isMounted.current) {
          const key = resolveDiscoverErrorKey(err);
          const cleanRaw =
            err?.message && err.message !== 'RPC_FAILED' ? String(err.message).trim() : '';
          setErrorKey(key || 's2.discover.genericError');
          setRawError(key ? '' : cleanRaw);

          toast({
            title: t('s2.discover.errorToastTitle'),
            description: key ? t(key) : cleanRaw || t('s2.discover.genericError'),
            variant: 'destructive',
          });
        }
      } finally {
        if (isMounted.current) setLoading(false);
      }
    },
    [toast, profiles.length, t]
  );

  useEffect(() => {
    if (!hasFetched.current) fetchProfiles(false);
  }, [fetchProfiles]);

  useEffect(() => {
    const SIMULATE_KEY = 'last_simulate_ts';
    const INTERVAL_MS = 5 * 60 * 1000;

    const simulate = async () => {
      const last = parseInt(localStorage.getItem(SIMULATE_KEY) || '0', 10);
      const now = Date.now();
      if (now - last < INTERVAL_MS) return;

      localStorage.setItem(SIMULATE_KEY, String(now));
      await supabase.rpc('simulate_online_activity');
    };

    simulate();
    const interval = setInterval(simulate, INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  const handleRetry = () => fetchProfiles(true);
  const displayedError = rawError || (errorKey ? t(errorKey) : '');

  return (
    <>
      <Helmet>
        <title>{t('s2.discover.pageTitle')}</title>
        <meta name="description" content={t('s2.discover.pageDescription')} />
      </Helmet>

      <div
        dir={dir}
        className="min-h-screen bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50"
      >
        <AppHeader />

        <main className="container mx-auto px-4 py-8 pb-20 md:pb-8">
          <div className="flex justify-between items-center mb-6">
            <h1 className="text-3xl font-bold gradient-text">{t('s2.discover.heading')}</h1>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('s2.discover.adjustFilters')}
                onClick={() => navigate('/search')}
              >
                <SlidersHorizontal className="w-5 h-5" />
              </Button>
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col justify-center items-center py-32 gap-4">
              <div className="relative">
                <Loader2 className="w-12 h-12 animate-spin text-rose-500" />
                <div className="absolute inset-0 bg-rose-200 blur-xl opacity-20 animate-pulse rounded-full" />
              </div>
              <p className="text-gray-500 font-medium animate-pulse">
                {t('s2.discover.findingPeople')}
              </p>
            </div>
          ) : errorKey ? (
            <div className="flex flex-col items-center justify-center py-20 px-4">
              <div className="bg-white/90 backdrop-blur rounded-2xl border border-red-100 p-8 max-w-md w-full shadow-xl text-center">
                <div className="bg-red-50 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6">
                  <WifiOff className="w-8 h-8 text-red-500" />
                </div>
                <h3 className="text-xl font-bold text-gray-900 mb-2">
                  {t('s2.discover.connectionIssueTitle')}
                </h3>
                <p className="text-gray-600 mb-8">{displayedError}</p>
                <Button
                  onClick={handleRetry}
                  size="lg"
                  className="w-full gap-2 btn-gradient text-white shadow-lg hover:shadow-xl transition-all"
                >
                  <RefreshCw className="w-4 h-4" />
                  {t('s2.discover.tryAgain')}
                </Button>
              </div>
            </div>
          ) : profiles.length > 0 ? (
            <motion.div
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 md:gap-6"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
            >
              {profiles.map((profile, idx) => (
                <motion.div
                  key={profile.profile_id ?? profile.id ?? idx}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: idx * 0.05 }}
                >
                  <UserCard profile={identityFor(profile)} />
                </motion.div>
              ))}
            </motion.div>
          ) : (
            <div className="text-center py-20 bg-white/50 rounded-xl border border-dashed border-gray-300">
              <p className="text-xl font-semibold text-gray-700">
                {t('s2.discover.noProfilesTitle')}
              </p>
              <p className="mt-2 text-gray-500 mb-6">{t('s2.discover.noProfilesDesc')}</p>
              <Button onClick={() => navigate('/search')} variant="secondary">
                {t('s2.discover.adjustFilters')}
              </Button>
            </div>
          )}
        </main>
      </div>
    </>
  );
};

export default DiscoverPage;
