import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, ChevronLeft, ChevronRight, Flame, Sparkles, UserPlus, Users } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { formatSuggestionReason } from '@/lib/suggestedAccounts';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { toggleFollow } from '@/lib/postsService';
import { hasRealAvatar } from '@/lib/avatarPolicy';
import { cn } from '@/lib/utils';

export { formatSuggestionReason };

export default function SuggestedAccountsStrip({ className = '', onFollowChanged }) {
  const { t, i18n } = useTranslation();
  const { user, profile } = useAuth();
  const isRtl = i18n.dir() === 'rtl';
  const scrollerRef = useRef(null);

  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [followedMap, setFollowedMap] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  const loadSuggestions = useCallback(async () => {
    if (!user?.id) {
      setSuggestions([]);
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase.rpc('get_suggested_accounts_to_follow', {
        p_limit: 16,
      });
      if (error) throw error;
      const rows = (Array.isArray(data?.suggestions) ? data.suggestions : []).filter((item) =>
        hasRealAvatar(item)
      );
      setSuggestions(rows);
    } catch {
      setSuggestions([]);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadSuggestions();
  }, [loadSuggestions]);

  const handleToggleFollow = async (targetUserId) => {
    if (!user?.id || !targetUserId || busyId) return;
    setBusyId(targetUserId);
    try {
      const res = await toggleFollow(targetUserId);
      if (res?.success === false) return;
      const isFollowingNow = Boolean(res?.following ?? res?.isFollowing);
      setFollowedMap((prev) => ({
        ...prev,
        [targetUserId]: isFollowingNow,
      }));
      onFollowChanged?.(targetUserId, isFollowingNow);
    } catch {
      // Non-blocking error; keep UI responsive
    } finally {
      setBusyId(null);
    }
  };

  const scrollStrip = (dir) => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = (isRtl ? -dir : dir) * 240;
    el.scrollBy({ left: step, behavior: 'smooth' });
  };

  if (!user?.id || dismissed) return null;
  if (!loading && suggestions.length === 0) return null;

  return (
    <section
      aria-label={t('phase21.suggestions.title', { defaultValue: 'Suggested Accounts to Follow' })}
      className={cn(
        'w-full rounded-2xl border border-sky-100/90 bg-white/95 px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900/95',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-xs">
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
              {t('phase21.suggestions.title', { defaultValue: 'Suggested Accounts to Follow' })}
            </h2>
            <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {t('phase21.suggestions.subtitle', {
                defaultValue: 'Based on mutual friends, shared interests & trending creators',
              })}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => scrollStrip(-1)}
            aria-label={t('common.previous', { defaultValue: 'Previous' })}
            className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {isRtl ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => scrollStrip(1)}
            aria-label={t('common.next', { defaultValue: 'Next' })}
            className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {isRtl ? <ChevronLeft className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="rounded-full px-2 py-1 text-[10px] font-semibold text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            {t('phase21.suggestions.hide_btn', { defaultValue: 'Hide' })}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex gap-2.5 overflow-hidden">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-36 w-36 shrink-0 animate-pulse rounded-2xl border border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60"
            />
          ))}
        </div>
      ) : (
        <div
          ref={scrollerRef}
          className="flex gap-2.5 overflow-x-auto pb-1 snap-x snap-mandatory scrollbar-none"
        >
          {suggestions
            .filter((item) => item?.user_id && item.user_id !== profile?.id && hasRealAvatar(item))
            .map((item) => {
              const targetId = item.user_id;
              const displayName =
                item.name || item.display_name || (item.profile_id ? `#${item.profile_id}` : 'Famo');
              const isVerified = Boolean(item.verified || item.is_verified);
              const reasonCode = item.reason_code || item.reason_type || 'high_engagement';
              const isFollowing = Boolean(followedMap[targetId]);
              const isBusy = busyId === targetId;
              const reasonText = formatSuggestionReason(
                reasonCode,
                {
                  mutual_count: item.mutual_count,
                  interest_matches: item.interest_matches,
                  shared_topic: item.shared_topic,
                },
                t
              );

              const ReasonIcon =
                reasonCode === 'mutual_friends'
                  ? Users
                  : reasonCode === 'shared_interests'
                    ? Sparkles
                    : Flame;

              return (
                <div
                  key={targetId}
                  className="snap-start flex w-[148px] sm:w-[162px] shrink-0 flex-col items-center justify-between rounded-2xl border border-slate-200/90 bg-slate-50/70 p-2.5 text-center transition hover:border-sky-200 dark:border-slate-800 dark:bg-slate-950/75 dark:hover:border-cyan-700/60"
                >
                  <Link
                    to={`/user/${targetId}`}
                    className="flex flex-col items-center w-full min-w-0 group"
                  >
                    <div className="relative">
                      <Avatar className="h-12 w-12 border-2 border-white shadow-xs dark:border-slate-800">
                        <AvatarImage src={item.avatar_url || ''} alt={displayName} />
                        <AvatarFallback className="bg-gradient-to-br from-sky-500 to-indigo-600 text-xs font-bold text-white">
                          {displayName.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      {item.is_online && (
                        <span
                          className="absolute bottom-0 end-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500 dark:border-slate-900"
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    <div className="mt-1.5 flex items-center justify-center gap-1 max-w-full">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate group-hover:text-sky-700 dark:group-hover:text-cyan-300">
                        {displayName}
                      </span>
                      {isVerified && <VerifiedCheckBadge size="xs" />}
                    </div>

                    {item.profile_id && (
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-full" dir="ltr">
                        #{item.profile_id}
                      </span>
                    )}

                    <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-sky-50/70 px-2 py-0.5 text-[10px] font-semibold text-sky-700 border border-sky-200/80 max-w-full truncate dark:bg-sky-950/50 dark:text-cyan-300 dark:border-sky-800/60">
                      <ReasonIcon className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{reasonText}</span>
                    </span>
                  </Link>

                  <Button
                    type="button"
                    size="sm"
                    disabled={isBusy}
                    variant={isFollowing ? 'outline' : 'default'}
                    onClick={() => handleToggleFollow(targetId)}
                    className={`mt-2 h-7 w-full rounded-full text-[11px] font-bold ${
                      isFollowing
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-gradient-to-r from-sky-600 to-indigo-600 text-white hover:from-sky-700 hover:to-indigo-700'
                    }`}
                  >
                    {isFollowing ? (
                      <>
                        <Check className="h-3 w-3 me-1" aria-hidden="true" />
                        {t('phase21.suggestions.following_btn', { defaultValue: 'Following' })}
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-3 w-3 me-1" aria-hidden="true" />
                        {t('phase21.suggestions.follow_btn', { defaultValue: 'Follow' })}
                      </>
                    )}
                  </Button>
                </div>
              );
            })}
        </div>
      )}
    </section>
  );
}
