import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ParticipantRosterRow from '@/components/room/ParticipantRosterRow';
import useSharedIdentities from '@/hooks/useParticipantIdentities';
import { broadcast, broadcastMessage } from '@/lib/broadcast';
import { supabase } from '@/lib/supabaseClient';
import { tickSurfaceDemoVisitors } from '@/lib/demoVisitorsService';

const DEMO_POLL_MS = 25000;
const DEMO_PRUNE_MS = 5000;
const FALLBACK_AVATAR = '/default-avatar.svg';

export default function BroadcastAudience({
  state,
  isHost,
  canModerate,
  busy,
  act,
  onSelect,
  engagementSummary = null,
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState([]);
  const [error, setError] = useState('');
  const [demoVisitors, setDemoVisitors] = useState([]);
  const [fetchedSummary, setFetchedSummary] = useState(null);

  const broadcastId = state?.broadcast?.id || null;
  const broadcastState = state?.broadcast?.state || '';
  const hostId = state?.broadcast?.host_id || null;

  useEffect(() => {
    if (engagementSummary || !broadcastId || !open) return undefined;
    let active = true;
    supabase
      .rpc('get_broadcast_engagement_summary', { p_broadcast_id: broadcastId })
      .then(({ data }) => {
        if (active && data?.success) setFetchedSummary(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [engagementSummary, broadcastId, open]);

  useEffect(() => {
    if (!open || !offset || !broadcastId) return;
    let active = true;
    const load = async () => {
      try {
        const r = await broadcast('audience', { broadcastId, offset });
        if (active) {
          setPage(r.audience);
          setError('');
        }
      } catch (e) {
        if (active) {
          setPage([]);
          setError(broadcastMessage(e));
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [open, offset, broadcastId, state?.broadcast?.observed_at]);

  // Poll demo visitors for active broadcasts and automatically drop on disable or expiry
  useEffect(() => {
    if (!broadcastId || broadcastState === 'ended') {
      setDemoVisitors([]);
      return undefined;
    }

    let active = true;
    const pollDemoVisitors = async () => {
      try {
        const res = await tickSurfaceDemoVisitors('broadcast', broadcastId);
        if (!active) return;
        if (!res || res.enabled === false || !Array.isArray(res.visitors)) {
          setDemoVisitors([]);
          return;
        }
        const nowMs = Date.now();
        setDemoVisitors(
          res.visitors.filter((v) => {
            if (!v?.user_id) return false;
            if (!v.leave_after) return true;
            const leaveMs = Date.parse(v.leave_after);
            return !Number.isFinite(leaveMs) || leaveMs > nowMs;
          })
        );
      } catch {
        if (active) setDemoVisitors([]);
      }
    };

    void pollDemoVisitors();
    const pollTimer = setInterval(pollDemoVisitors, DEMO_POLL_MS);
    const pruneTimer = setInterval(() => {
      const nowMs = Date.now();
      setDemoVisitors((prev) => {
        if (prev.length === 0) return prev;
        const filtered = prev.filter((v) => {
          if (!v?.leave_after) return true;
          const leaveMs = Date.parse(v.leave_after);
          return !Number.isFinite(leaveMs) || leaveMs > nowMs;
        });
        return filtered.length === prev.length ? prev : filtered;
      });
    }, DEMO_PRUNE_MS);
    const realtimeChannel = supabase
      .channel(`demo-visitors-broadcast-${broadcastId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'demo_visitor_settings' },
        () => {
          void pollDemoVisitors();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'demo_targeted_visits',
          filter: `context_id=eq.${broadcastId}`,
        },
        () => {
          void pollDemoVisitors();
        }
      )
      .subscribe();

    return () => {
      active = false;
      clearInterval(pollTimer);
      clearInterval(pruneTimer);
      void supabase.removeChannel(realtimeChannel);
    };
  }, [broadcastId, broadcastState]);

  const realAudience = useMemo(() => state?.audience || [], [state?.audience]);
  const realGuests = useMemo(() => state?.guests || [], [state?.guests]);

  const uniqueDemoVisitors = useMemo(() => {
    if (!demoVisitors.length) return [];
    const realIds = new Set(
      [...realAudience, ...page, ...realGuests]
        .map((p) => String(p?.user_id || ''))
        .filter(Boolean)
    );
    if (hostId) realIds.add(String(hostId));

    const seen = new Set();
    const nowMs = Date.now();
    const merged = [];
    for (const v of demoVisitors) {
      const uid = String(v?.user_id || '');
      if (!uid || realIds.has(uid) || seen.has(uid)) continue;
      if (v.leave_after) {
        const leaveMs = Date.parse(v.leave_after);
        if (Number.isFinite(leaveMs) && leaveMs <= nowMs) continue;
      }
      seen.add(uid);
      merged.push({
        user_id: v.user_id,
        name: v.name || t('s2.roomCore.defaultUser'),
        avatar_url: v.avatar_url || FALLBACK_AVATAR,
        country: v.country || null,
        role: 'viewer',
        joined_at: v.entered_at || new Date().toISOString(),
        moderator: false,
        chat_muted: false,
        confirmed_gift_value: 0,
        interaction_score: 0,
        competition_excluded: true,
        is_demo_visitor: true,
        entered_at: v.entered_at,
        leave_after: v.leave_after,
      });
    }
    return merged;
  }, [demoVisitors, realAudience, page, realGuests, hostId, t]);

  const publicRankMap = useMemo(() => {
    const map = new Map();
    const ranking = (engagementSummary || fetchedSummary)?.public_ranking;
    if (Array.isArray(ranking)) {
      for (const r of ranking) {
        if (r?.user_id) {
          map.set(String(r.user_id), {
            gift_coins: Number(r.gift_coins || 0),
            engagement_rank: Number(r.engagement_rank || 0),
          });
        }
      }
    }
    return map;
  }, [engagementSummary, fetchedSummary]);

  const people = useMemo(() => {
    const source = offset ? page : [...realAudience, ...uniqueDemoVisitors];
    const enriched = source.map((p) => {
      const rankInfo = publicRankMap.get(String(p.user_id));
      if (!rankInfo) return p;
      return {
        ...p,
        confirmed_gift_value: Math.max(Number(p.confirmed_gift_value || 0), rankInfo.gift_coins),
        _engagement_rank: rankInfo.engagement_rank,
      };
    });
    return [...enriched].sort((a, b) => {
      const aDemo = a.competition_excluded === true ? 1 : 0;
      const bDemo = b.competition_excluded === true ? 1 : 0;
      if (aDemo !== bDemo) return aDemo - bDemo;
      if (aDemo === 1 && bDemo === 1) return 0;
      const aGift = Number(a.confirmed_gift_value || 0);
      const bGift = Number(b.confirmed_gift_value || 0);
      const aHasGift = aGift > 0 ? 1 : 0;
      const bHasGift = bGift > 0 ? 1 : 0;
      if (aHasGift !== bHasGift) return bHasGift - aHasGift;
      if (bGift !== aGift) return bGift - aGift;
      const aEng = Number(a._engagement_rank || a.interaction_score || 0);
      const bEng = Number(b._engagement_rank || b.interaction_score || 0);
      if (bEng !== aEng) return bEng - aEng;
      return (
        Date.parse(a.joined_at || a.first_seen_at || 0) -
        Date.parse(b.joined_at || b.first_seen_at || 0) ||
        String(a.user_id).localeCompare(String(b.user_id))
      );
    });
  }, [offset, page, realAudience, uniqueDemoVisitors, publicRankMap]);

  const headerStripPeople = useMemo(
    () => [...realAudience, ...uniqueDemoVisitors].slice(0, 6),
    [realAudience, uniqueDemoVisitors]
  );

  const identityFor = useSharedIdentities(
    people.map((p) => ({ ...p, id: p.user_id }))
  );

  const watchingCount = Number(state?.watching || 0) + uniqueDemoVisitors.length;
  const joinedCount = Number(state?.joined || 0) + uniqueDemoVisitors.length;

  return (
    <section className="broadcast-audience">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span>
          {t('s3.audience.watchingAndJoined', {
            watching: watchingCount,
            joined: joinedCount,
          })}
        </span>
        <span className="broadcast-avatar-strip">
          {headerStripPeople.map((p) => (
            <img
              key={p.user_id}
              src={p.avatar_url || FALLBACK_AVATAR}
              alt={p.name || ''}
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = FALLBACK_AVATAR;
              }}
            />
          ))}
        </span>
      </button>

      {open && (
        <>
          <h2>{t('s3.audience.title')}</h2>
          <p>{t('s3.audience.description')}</p>
          {people.map((p) =>
            onSelect ? (
              <ParticipantRosterRow
                key={p.user_id}
                person={{
                  ...p,
                  identity: { ...p, id: p.user_id },
                  avatar: p.avatar_url || FALLBACK_AVATAR,
                  support_coins: Number(p.confirmed_gift_value || 0),
                  roleLabel: [
                    p.role === 'guest'
                      ? t('s3.audience.roleGuest')
                      : p.is_demo_visitor
                        ? t('s3.audience.rolePreview')
                        : t('s3.audience.roleJoined'),
                    p.moderator ? t('s3.audience.roleModerator') : null,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                }}
                hideZeroSupport
                openUserCard={() => {
                  if (!p.is_demo_visitor) onSelect(p);
                }}
                identityFor={identityFor}
              />
            ) : (
              <article key={p.user_id}>
                <img
                  className="broadcast-avatar"
                  src={p.avatar_url || FALLBACK_AVATAR}
                  alt=""
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = FALLBACK_AVATAR;
                  }}
                />
                <strong>{p.name}</strong>
                <small>
                  {' '}
                  ·{' '}
                  {p.role === 'guest'
                    ? t('s3.audience.roleGuest')
                    : p.is_demo_visitor
                      ? t('s3.audience.rolePreview')
                      : p.joined_at
                        ? t('s3.audience.roleJoined')
                        : t('s3.audience.rolePreview')}
                  {p.moderator ? ` · ${t('s3.audience.roleModerator')}` : ''}
                </small>
                {canModerate &&
                  !p.is_demo_visitor &&
                  p.user_id !== hostId &&
                  (isHost || !p.moderator) && (
                    <div className="broadcast-controls">
                      {isHost && p.joined_at && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            act('moderator_set', { userId: p.user_id, enabled: !p.moderator })
                          }
                        >
                          {p.moderator
                            ? t('s3.audience.removeModerator')
                            : t('s3.audience.makeModerator')}
                        </button>
                      )}
                      <button
                        disabled={busy}
                        onClick={() =>
                          act('chat_mute', { userId: p.user_id, enabled: !p.chat_muted })
                        }
                      >
                        {p.chat_muted ? t('s3.audience.allowChat') : t('s3.audience.muteChat')}
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => act('audience_kick', { userId: p.user_id })}
                      >
                        {t('s3.audience.removeFromLive')}
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(t('s3.audience.confirmBan'))) {
                            void act('audience_ban', { userId: p.user_id });
                          }
                        }}
                      >
                        {t('s3.audience.banFromLive')}
                      </button>
                    </div>
                  )}
              </article>
            )
          )}
          {error && <p role="alert">{error}</p>}
          {!people.length && <p>{t('s3.audience.empty')}</p>}
          <div className="broadcast-controls">
            <button disabled={!offset} onClick={() => setOffset((v) => Math.max(0, v - 100))}>
              {t('s3.audience.previousAudience')}
            </button>
            <button disabled={people.length < 100} onClick={() => setOffset((v) => v + 100)}>
              {t('s3.audience.nextAudience')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
