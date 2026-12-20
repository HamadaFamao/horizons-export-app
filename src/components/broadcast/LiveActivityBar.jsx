import CatalogGiftPresentation from '@/components/gifts/CatalogGiftPresentation';
import ProfileIdentityBadges from '@/components/ProfileIdentityBadges';
import VehicleEntranceOverlay from '@/components/cosmetics/VehicleEntranceOverlay';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GiftAsset } from '@/components/room/GiftPanel';
import { RoomEmojiAsset } from '@/components/room/RoomChat';
import useCommunityAnnouncement from '@/hooks/useCommunityAnnouncement';
import GlobalMessageBanner from '@/components/room/GlobalMessageBanner';
import GiftActivityBanner from '@/components/room/GiftActivityBanner';
import { getGiftTier } from '@/lib/roomGiftTier';
import useParticipantIdentities from '@/hooks/useParticipantIdentities';
import { useAuth } from '@/contexts/AuthContext';
import useRoomGiftActivity from '@/hooks/useRoomGiftActivity';
import { collectLiveActivities, globalGiftPayload, LIVE_GIFT_BANNER_MIN_COINS } from '@/lib/liveActivityEvents';
import { dedupeTeamPkGifts, useResolvedGiftCatalog } from '@/lib/pkGiftCatalog';
import {
  fromGlobalBannerBroadcastPayload,
  isGameWinBanner,
  resolveGameBannerParts,
} from '@/lib/gameEventBanner';
import { supabase } from '@/lib/supabaseClient';

export default function LiveActivityBar({ state, following, pkActive = false, teamPk = null }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const ended = state.broadcast.state === 'ended';
  const announcement = useCommunityAnnouncement(state.broadcast.state !== 'ended');
  const previous = useRef(null);
  const seen = useRef(new Set());
  const [activity, setActivity] = useState(null);
  const [vehicleEntrance, setVehicleEntrance] = useState(null);
  const seenVehicleRef = useRef(new Set());
  const previousFollowing = useRef(following);

  const teamHosts = useMemo(() => teamPk?.snapshot?.hosts || [], [teamPk?.snapshot?.hosts]);
  const teamRecentGifts = useMemo(() => teamPk?.snapshot?.scores?.recent_gifts || [], [teamPk?.snapshot?.scores?.recent_gifts]);
  const resolvedTeamGifts = useResolvedGiftCatalog(teamRecentGifts.map((g) => g.gift_id));
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const teamHostBroadcastIdsRef = useRef(new Set());
  useEffect(() => {
    const ids = new Set((teamHosts || []).map((h) => h.broadcastId).filter(Boolean));
    if (state?.broadcast?.id) ids.add(state.broadcast.id);
    teamHostBroadcastIdsRef.current = ids;
  }, [teamHosts, state?.broadcast?.id]);

  const identityFor = useParticipantIdentities([
    ...(state.audience || []).map((p) => ({
      id: p.user_id,
      name: p.name,
      avatar_url: p.avatar_url,
    })),
    ...teamHosts.map((h) => ({
      id: h.actorId,
      name: h.name,
      avatar_url: h.avatarUrl,
    })),
    ...(state.giftEvents || []).flatMap((g) => [
      { id: g.sender_id, name: g.sender_name },
      { id: g.recipient_id, name: g.recipient_name },
    ]),
    ...teamRecentGifts.flatMap((g) => [{ id: g.sender_id }, { id: g.recipient_id }]),
    ...(announcement ? [{ id: announcement.user_id }] : []),
  ]);

  const [queue, setQueue] = useState([]);
  const publishGlobal = useRoomGiftActivity(!ended, (p) => {
    if (p.broadcast_id === state.broadcast.id && p.banner_kind !== 'coin_drop') return;
    if (teamHostBroadcastIdsRef.current.has(p.broadcast_id) && p.banner_kind !== 'coin_drop') return;
    const rawCoins = p.coins_spent ?? p.total_coins ?? p.coins;
    if (!isGameWinBanner(p) && rawCoins != null && Number.isFinite(Number(rawCoins)) && Number(rawCoins) < LIVE_GIFT_BANNER_MIN_COINS) {
      return;
    }
    const dedupeKey = p.sent_gift_id
      ? 'gift:' + String(p.sent_gift_id)
      : (p.event_id || 'global:' + p.ts);
    if (seen.current.has(dedupeKey)) return;
    seen.current.add(dedupeKey);
    while (seen.current.size > 500) seen.current.delete(seen.current.values().next().value);
    setQueue((v) => [...v, { key: dedupeKey, global: p }].slice(-20));
  });

  useEffect(() => {
    if (ended || typeof window === 'undefined') return undefined;
    const onLocalCoinDropBanner = (event) => {
      const p = event?.detail;
      if (!p || (p.broadcast_id && p.broadcast_id !== state.broadcast.id)) return;
      const dedupeKey = p.event_id || `coin_drop:${p.id || p.ts}`;
      if (seen.current.has(dedupeKey)) return;
      seen.current.add(dedupeKey);
      while (seen.current.size > 500) seen.current.delete(seen.current.values().next().value);
      setQueue((v) => [...v, { key: dedupeKey, global: p }].slice(-20));
    };
    window.addEventListener('famo:coin-drop-global-banner', onLocalCoinDropBanner);
    return () => window.removeEventListener('famo:coin-drop-global-banner', onLocalCoinDropBanner);
  }, [ended, state.broadcast.id]);

  const triggerVehicleEntrance = useCallback(
    async (person) => {
      if (ended || !person?.user_id || !state.broadcast?.id) return;
      const dedupeKey = `${state.broadcast.id}:${person.user_id}`;
      if (seenVehicleRef.current.has(dedupeKey)) return;
      seenVehicleRef.current.add(dedupeKey);
      try {
        const { data, error } = await supabase.rpc('cosmetic_appearance_read', {
          p_surface: 'broadcast',
          p_context: state.broadcast.id,
          p_targets: [person.user_id],
        });
        if (error || !Array.isArray(data?.items)) return;
        const veh = data.items.find((x) => x.slot === 'vehicle');
        if (!veh) return;
        const prof = identityFor({ id: person.user_id });
        setVehicleEntrance({
          ...veh,
          key: `${person.user_id}:${Date.now()}`,
          user_id: person.user_id,
          user_name: prof?.name || person.name || t('s3.activityBar.user_fallback'),
          user_avatar: prof?.avatar_url || person.avatar_url || '/default-avatar.svg',
        });
      } catch {
        /* ignore unavailable appearance lookup */
      }
    },
    [ended, state.broadcast?.id, identityFor, t]
  );

  useEffect(() => {
    if (previousFollowing.current === false && following === true) {
      setActivity({ key: 'follow:' + Date.now(), kind: 'follow' });
    }
    previousFollowing.current = following;
  }, [following]);

  useEffect(() => {
    if (ended || !user?.id || !state.broadcast?.id) return;
    void triggerVehicleEntrance({
      user_id: user.id,
      name: user.name || t('s3.activityBar.user_fallback'),
    });
  }, [ended, state.broadcast?.id, user?.id, user?.name, triggerVehicleEntrance, t]);

  useEffect(() => {
    if (state.broadcast.state === 'ended') {
      setActivity(null);
      setQueue([]);
      setVehicleEntrance(null);
      return;
    }
    const events = collectLiveActivities(state, previous.current, seen.current);
    previous.current = state;
    if (events.length) {
      setQueue((v) => [...v, ...events].slice(-20));
      for (const ev of events) {
        if (ev.joined?.user_id) {
          void triggerVehicleEntrance(ev.joined);
        }
      }
    }
    for (const event of events) {
      if (event.gift) {
        const payload = globalGiftPayload(state, event.gift, user?.id, identityFor);
        if (payload) void publishGlobal(payload).catch(() => {});
      }
    }
  }, [state]);

  useEffect(() => {
    if (ended || !teamRecentGifts.length) return;
    const fresh = dedupeTeamPkGifts({ recentGifts: teamRecentGifts, seenSet: seen.current });
    if (!fresh.length) return;
    const queued = fresh.map((g) => {
      const cat = resolvedTeamGifts[Number(g.gift_id)];
      const senderProf = identityFor({ id: g.sender_id });
      const recipientHost = teamHosts.find((h) => h.actorId === g.recipient_id);
      const recipientProf = identityFor({ id: g.recipient_id });
      return {
        key: 'gift:' + String(g.sent_gift_id),
        gift: {
          id: g.sent_gift_id,
          gift_id: g.gift_id,
          sender_id: g.sender_id,
          recipient_id: g.recipient_id,
          sender_name: senderProf?.name || t('s3.activityBar.user_fallback'),
          recipient_name: recipientHost?.name || recipientProf?.name || t('s3.activityBar.user_fallback'),
          coins_spent: Number(g.coins_spent || 0),
          gift_name: (isAr ? cat?.name_ar : cat?.name_en) || cat?.name_en || cat?.name_ar || t('s3.pk.arena.giftAlt'),
          icon_url: cat?.icon_url || '',
          animation_url: cat?.animation_asset_url || cat?.icon_url || '',
          created_at: g.accepted_at,
        },
      };
    });
    setQueue((v) => [...v, ...queued].slice(-20));
  }, [ended, teamRecentGifts, resolvedTeamGifts, teamHosts, identityFor, isAr, t]);

  useEffect(() => {
    if (!ended && !announcement && !activity && queue.length) {
      setActivity(queue[0]);
      setQueue((v) => v.slice(1));
    }
  }, [ended, announcement, activity, queue]);

  useEffect(() => {
    if (!activity || announcement || activity.gift) return;
    const timer = setTimeout(() => setActivity(null), 3500);
    return () => clearTimeout(timer);
  }, [activity, announcement]);

  const gift = activity?.gift;
  const global = activity?.global;
  const tier = getGiftTier(gift?.coins_spent);
  const giftEligibleForBanner = Boolean(gift && Number(gift.coins_spent || 0) >= LIVE_GIFT_BANNER_MIN_COINS);
  const presentationGift = gift || null;
  const banner = global
    ? fromGlobalBannerBroadcastPayload(global)
    : giftEligibleForBanner
      ? {
          senderName: gift.sender_name,
          senderAvatar: identityFor({ id: gift.sender_id })?.avatar_url,
          receiverName: gift.recipient_name,
          receiverAvatar: identityFor({ id: gift.recipient_id })?.avatar_url,
          giftName: gift.gift_name,
          giftIcon: gift.icon_url,
          isGlobal: tier === 'global',
        }
      : null;
  const isGameWin = Boolean(banner && isGameWinBanner(banner));
  const gameBannerParts = isGameWin
    ? resolveGameBannerParts(t, banner, i18n.language)
    : null;
  const bannerAsset = banner?.giftIcon || gift?.animation_url || global?.animation_url;
  const joinedTarget = document.querySelector('.classic-chat-activity');
  const joined = activity?.joined;
  const joinedProfile = joined && identityFor({ id: joined.user_id });

  const activityText = (act) => {
    if (!act) return '';
    if (act.kind === 'follow') return t('s3.activityBar.following_channel');
    if (act.joined) {
      return t('s3.activityBar.user_joined', {
        name: joinedProfile?.name || act.joined.name,
      });
    }
    if (typeof act.text === 'string' && act.text.endsWith(' joined the Stage')) {
      return t('s3.activityBar.joined_stage', { name: act.text.slice(0, -17) });
    }
    if (typeof act.text === 'string' && act.text.endsWith(' left the Stage')) {
      return t('s3.activityBar.left_stage', { name: act.text.slice(0, -15) });
    }
    return act.text || '';
  };

  const stageContainer = document.querySelector('.broadcast-stage');
  const overlayContainer = (pkActive ? document.querySelector('.broadcast-page') : null) || stageContainer;

  return (
    <>
      {!ended && !announcement && joined && joinedTarget &&
        createPortal(
          <div key={activity.key} className="live-joined-activity live-chat-joined">
            <img
              src={joinedProfile?.avatar_url || joined.avatar_url || '/default-avatar.svg'}
              alt=""
            />
            <strong>{joinedProfile?.name || joined.name}</strong>
            <ProfileIdentityBadges profile={{ ...joined, ...joinedProfile }} />
            <span>{t('s3.activityBar.joined')}</span>
          </div>,
          joinedTarget,
          activity.key
        )}
      {!ended && ((activity && !joined && (!gift || giftEligibleForBanner)) || announcement) && (
        <div className="live-parity-activity" role="status">
          {announcement ? (
            <GlobalMessageBanner
              activeGlobalMsg={{
                ...announcement,
                senderName:
                  identityFor({ id: announcement.user_id })?.name ||
                  t('s3.activityBar.user_fallback'),
                senderAvatar: identityFor({ id: announcement.user_id })?.avatar_url,
              }}
            />
          ) : banner ? (
            pkActive ? (
              isGameWin && gameBannerParts ? (
                <div
                  className="pk-gift-activity"
                  data-banner-kind="game_win"
                  data-game-type={gameBannerParts.gameType || undefined}
                >
                  <span className="pk-gift-person">
                    {gameBannerParts.isTeamAvatars && gameBannerParts.teamWinnerAvatars.length > 0 ? (
                      gameBannerParts.teamWinnerAvatars.map((avatar, idx) => (
                        <img
                          key={`pk_team_winner_${idx}`}
                          src={avatar || '/default-avatar.svg'}
                          alt={gameBannerParts.teamWinnerNames[idx] || ''}
                        />
                      ))
                    ) : (
                      <img src={banner.senderAvatar || '/default-avatar.svg'} alt="" />
                    )}
                    <strong>{gameBannerParts.subjectName}</strong>
                  </span>
                  <span>{t('s2.roomCore.wonVerb', { defaultValue: 'won' })}</span>
                  <span className="pk-gift-item">
                    {gameBannerParts.giftIconUrl ? (
                      <img src={gameBannerParts.giftIconUrl} alt={banner.giftName || ''} />
                    ) : null}
                    <span>{gameBannerParts.rewardText}</span>
                  </span>
                  <span>{t('s2.roomCore.inGamePreposition', { defaultValue: 'in' })}</span>
                  <span className="pk-gift-person">
                    <strong>{gameBannerParts.gameLabel}</strong>
                  </span>
                </div>
              ) : (
                <div className="pk-gift-activity" data-banner-kind="gift">
                  <span className="pk-gift-person">
                    <img src={banner.senderAvatar || '/default-avatar.svg'} alt="" />
                    <strong>{banner.senderName}</strong>
                  </span>
                  <span aria-hidden="true">→</span>
                  <span className="pk-gift-item">
                    {/\.(json|lottie)(\?|$)/i.test(bannerAsset || '') ? (
                      <RoomEmojiAsset src={bannerAsset} loop={false} />
                    ) : (
                      <GiftAsset url={bannerAsset} alt={banner.giftName} />
                    )}
                    <span>{banner.giftName}</span>
                  </span>
                  <span aria-hidden="true">→</span>
                  <span className="pk-gift-person">
                    <img src={banner.receiverAvatar || '/default-avatar.svg'} alt="" />
                    <strong>{banner.receiverName}</strong>
                  </span>
                </div>
              )
            ) : (
              <GiftActivityBanner
                largeGiftBanner={banner}
                onLargeGiftBannerClick={(clicked) => {
                  const targetRoomId = clicked?.roomId || clicked?.room_id;
                  const targetBroadcastId = clicked?.broadcastId || clicked?.broadcast_id;
                  if (targetRoomId && String(targetRoomId) !== 'null') {
                    navigate(`/rooms/${targetRoomId}`);
                  } else if (targetBroadcastId && String(targetBroadcastId) !== String(state.broadcast.id)) {
                    navigate(`/live/${targetBroadcastId}`);
                  }
                }}
              />
            )
          ) : (
            <div className="live-joined-activity">
              {activity.avatar && <img src={activity.avatar} alt="" />}
              {activityText(activity)}
            </div>
          )}
        </div>
      )}
      {!ended && !announcement && presentationGift && (
        <CatalogGiftPresentation
          key={activity.key}
          gift={presentationGift}
          surface="broadcast"
          container={overlayContainer}
          zIndex={pkActive ? 36 : undefined}
          onComplete={() =>
            setActivity((current) => (current?.key === activity.key ? null : current))
          }
        />
      )}
      {!ended && vehicleEntrance && (
        <VehicleEntranceOverlay
          key={vehicleEntrance.key}
          entrance={vehicleEntrance}
          container={stageContainer}
          onComplete={() => setVehicleEntrance(null)}
        />
      )}
    </>
  );
}
