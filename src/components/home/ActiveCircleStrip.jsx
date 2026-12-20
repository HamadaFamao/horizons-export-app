import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Mic, Radio, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { isUserOnline } from '@/lib/lastSeenUtils';
import { useOnlinePresenceIds } from '@/hooks/useUpdateLastSeen';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { hasRealAvatar } from '@/lib/avatarPolicy';
import { cn } from '@/lib/utils';

const CIRCLE_REFRESH_INTERVAL_MS = 45_000;
const FOCUS_THROTTLE_MS = 5_000;

export function mergeCircleWithPresence(people = [], onlinePresenceIds = new Set()) {
  const safeSet =
    onlinePresenceIds instanceof Set
      ? onlinePresenceIds
      : new Set(Array.isArray(onlinePresenceIds) ? onlinePresenceIds : []);

  const enriched = (Array.isArray(people) ? people : [])
    .filter((person) => person && (person.user_id || person.profile_id) && hasRealAvatar(person))
    .map((person) => {
      const uid = String(person.user_id || '');
      const isOnline = Boolean(
        person.is_online ||
          (uid && safeSet.has(uid)) ||
          person.live_broadcast_id ||
          person.active_room_id ||
          isUserOnline(person.last_active_at)
      );
      return {
        ...person,
        is_online: isOnline,
      };
    });

  enriched.sort((a, b) => {
    if (Boolean(a.is_online) !== Boolean(b.is_online)) {
      return a.is_online ? -1 : 1;
    }
    if (Boolean(a.live_broadcast_id) !== Boolean(b.live_broadcast_id)) {
      return a.live_broadcast_id ? -1 : 1;
    }
    if (Boolean(a.active_room_id) !== Boolean(b.active_room_id)) {
      return a.active_room_id ? -1 : 1;
    }
    const aCircle = Boolean(a.is_friend || a.is_following) && !a.is_suggested;
    const bCircle = Boolean(b.is_friend || b.is_following) && !b.is_suggested;
    if (aCircle !== bCircle) {
      return aCircle ? -1 : 1;
    }
    if (Boolean(a.is_friend) !== Boolean(b.is_friend)) {
      return a.is_friend ? -1 : 1;
    }
    const aTime = a.last_active_at ? Date.parse(a.last_active_at) || 0 : 0;
    const bTime = b.last_active_at ? Date.parse(b.last_active_at) || 0 : 0;
    return bTime - aTime;
  });

  const onlineCount = enriched.filter((person) => person.is_online).length;
  return { people: enriched, onlineCount };
}

export function ActiveCircleStrip({ className = '' }) {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const onlinePresenceIds = useOnlinePresenceIds();
  const [rawPeople, setRawPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const lastFetchedAtRef = useRef(0);
  const mountedRef = useRef(true);

  const userId = user?.id || null;
  const isRtl = typeof i18n?.dir === 'function' ? i18n.dir() === 'rtl' : false;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchCircle = useCallback(
    async (force = false) => {
      if (!userId) {
        if (mountedRef.current) {
          setRawPeople([]);
          setLoading(false);
        }
        return;
      }

      const now = Date.now();
      if (!force && now - lastFetchedAtRef.current < FOCUS_THROTTLE_MS) {
        return;
      }
      lastFetchedAtRef.current = now;

      try {
        const { data, error } = await supabase.rpc('get_active_social_circle', {
          p_limit: 80,
        });
        if (!mountedRef.current) return;
        if (!error && data?.success && Array.isArray(data.people)) {
          setRawPeople(data.people);
        }
      } catch {
        /* Degrade gracefully without disrupting Home feed */
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    },
    [userId]
  );

  useEffect(() => {
    if (!userId) {
      setRawPeople([]);
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    void fetchCircle(true);

    const intervalId = setInterval(() => {
      if (
        typeof document === 'undefined' ||
        document.visibilityState === 'visible'
      ) {
        void fetchCircle(true);
      }
    }, CIRCLE_REFRESH_INTERVAL_MS);

    const handleFocus = () => {
      void fetchCircle(false);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchCircle(false);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleFocus);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    const settingsChannel = supabase
      .channel(`active-circle-demo-settings-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'demo_visitor_settings',
          filter: 'id=eq.1',
        },
        () => {
          void fetchCircle(true);
        }
      )
      .subscribe();

    return () => {
      clearInterval(intervalId);
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleFocus);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      void supabase.removeChannel(settingsChannel);
    };
  }, [userId, fetchCircle]);

  const { people, onlineCount } = useMemo(
    () => mergeCircleWithPresence(rawPeople, onlinePresenceIds),
    [rawPeople, onlinePresenceIds]
  );

  if (!userId || (loading && people.length === 0) || people.length === 0) {
    return null;
  }

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      aria-label={t('s1.active_circle.aria_label', {
        defaultValue: 'Online friends and people you follow',
      })}
      className={cn(
        'mx-3 mt-2.5 max-w-[720px] rounded-2xl border border-slate-200/80 bg-white/95 px-3.5 py-2.5 shadow-sm backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 sm:mx-auto sm:px-4',
        className
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Users
            className="h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-400"
            aria-hidden="true"
          />
          <h2 className="truncate text-xs font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            {t('s1.active_circle.title', { defaultValue: 'Active Circle' })}
          </h2>
        </div>

        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold',
            onlineCount > 0
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/70'
              : 'bg-slate-100 text-slate-600 border border-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
          )}
        >
          {onlineCount > 0 && (
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
          )}
          <span>
            {onlineCount > 0
              ? t('s1.active_circle.online_count', {
                  count: onlineCount,
                  defaultValue: '{{count}} online',
                })
              : t('s1.active_circle.offline_count', {
                  defaultValue: 'Recent circle',
                })}
          </span>
        </span>
      </div>

      <div className="hide-scrollbar flex items-start gap-2.5 overflow-x-auto pb-0.5">
        {people.map((person) => {
          const targetId = person.profile_id || person.user_id;
          const profileHref = `/user/${targetId}`;
          const displayName =
            person.name || t('s1.common.famo_member', { defaultValue: 'Famo member' });
          const levelVal = Math.max(1, Number(person.level) || 1);

          const ringClass = person.live_broadcast_id
            ? 'ring-2 ring-red-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
            : person.active_room_id
              ? 'ring-2 ring-cyan-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
              : person.is_online
                ? 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
                : person.is_vip
                  ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
                  : 'ring-1 ring-slate-200 dark:ring-slate-700';

          return (
            <div
              key={String(person.user_id || person.profile_id)}
              className="flex w-[72px] shrink-0 flex-col items-center gap-1 sm:w-[78px]"
            >
              <Link
                to={profileHref}
                aria-label={t('s1.active_circle.profile_aria', {
                  name: displayName,
                  defaultValue: "View {{name}}'s profile",
                })}
                className="group flex w-full flex-col items-center gap-1 rounded-xl p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
              >
                <span className={cn('relative inline-flex h-11 w-11 rounded-full', ringClass)}>
                  <img
                    src={person.avatar_url || '/default-avatar.svg'}
                    alt=""
                    loading="lazy"
                    className="h-11 w-11 rounded-full bg-slate-100 object-cover transition duration-150 group-hover:scale-105 dark:bg-slate-800"
                    onError={(e) => {
                      if (!e.currentTarget.src.endsWith('/default-avatar.svg')) {
                        e.currentTarget.src = '/default-avatar.svg';
                      }
                    }}
                  />
                  {person.is_online ? (
                    <span
                      role="img"
                      aria-label={t('s1.active_circle.online_dot_aria', {
                        defaultValue: 'Online now',
                      })}
                      className="absolute -bottom-0.5 -end-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-white bg-emerald-500 shadow-sm dark:border-slate-900"
                    >
                      <span className="h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    </span>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-0.5 -end-0.5 h-3 w-3 rounded-full border-2 border-white bg-slate-300 dark:border-slate-900 dark:bg-slate-600"
                    />
                  )}
                </span>

                <span className="flex w-full min-w-0 items-center justify-center gap-0.5">
                  <span className="truncate text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                    {displayName}
                  </span>
                  {person.verified && <VerifiedCheckBadge verified size="sm" />}
                </span>
              </Link>

              {person.live_broadcast_id ? (
                <Link
                  to={`/live/${person.live_broadcast_id}`}
                  aria-label={t('s1.active_circle.live_aria', {
                    name: displayName,
                    defaultValue: "Watch {{name}}'s live broadcast",
                  })}
                  className="inline-flex max-w-full items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wide text-white shadow-sm transition hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 dark:bg-red-500 dark:hover:bg-red-400"
                >
                  <Radio className="h-2.5 w-2.5 shrink-0 animate-pulse" aria-hidden="true" />
                  <span className="truncate">
                    {t('s1.active_circle.live_badge', { defaultValue: 'LIVE' })}
                  </span>
                </Link>
              ) : person.active_room_id ? (
                <Link
                  to={`/rooms/${person.active_room_id}`}
                  aria-label={t('s1.active_circle.room_aria', {
                    name: displayName,
                    defaultValue: "Join {{name}}'s active voice room",
                  })}
                  className="inline-flex max-w-full items-center gap-1 rounded-full border border-cyan-300 bg-cyan-50 px-2 py-0.5 text-[9.5px] font-bold text-cyan-800 shadow-sm transition hover:bg-cyan-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 dark:border-cyan-700/80 dark:bg-cyan-950/80 dark:text-cyan-200 dark:hover:bg-cyan-900"
                >
                  <Mic className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {t('s1.active_circle.room_badge', { defaultValue: 'Room' })}
                  </span>
                </Link>
              ) : person.is_suggested ? (
                <span className="inline-flex items-center rounded-full border border-sky-200/80 bg-sky-50 px-1.5 py-0.5 text-[9px] font-bold text-sky-700 dark:border-sky-800/70 dark:bg-sky-950/60 dark:text-cyan-300">
                  {t('phase21.active_circle.suggested_badge', {
                    defaultValue: 'Suggested',
                  })}
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {t('s1.active_circle.level_short', {
                    level: levelVal,
                    defaultValue: 'Lv.{{level}}',
                  })}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default memo(ActiveCircleStrip);
