import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  CheckCircle2,
  Clock,
  Coins,
  ExternalLink,
  Gift,
  Loader2,
  Megaphone,
  Sparkles,
} from 'lucide-react';
import { useCoinsOptional } from '@/contexts/CoinsContext';
import {
  claimVoiceRoomPromoMission,
  listActiveVoiceRoomMissions,
} from '@/lib/dualTrackAgency';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';

const MIN_WATCH_SECONDS = 30;

export default function VoiceRoomPromoMissionPill({
  roomId,
  currentUserId = null,
  onRefreshWallet = null,
}) {
  const { fetchWalletData } = useCoinsOptional();
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';

  const [missions, setMissions] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [secondsInRoom, setSecondsInRoom] = useState(0);
  const [visitedMap, setVisitedMap] = useState({});
  const [claimingId, setClaimingId] = useState('');
  const [lastClaimedMissionId, setLastClaimedMissionId] = useState('');

  const loadMissions = useCallback(async () => {
    if (!roomId) {
      setMissions([]);
      setLoaded(true);
      return;
    }
    try {
      const list = await listActiveVoiceRoomMissions(roomId);
      setMissions(Array.isArray(list) ? list : []);
    } catch {
      // Keep prior missions on transient fetch error so pill doesn't flicker
    } finally {
      setLoaded(true);
    }
  }, [roomId]);

  useEffect(() => {
    setSecondsInRoom(0);
    setVisitedMap({});
    setLastClaimedMissionId('');
    setLoaded(false);
    loadMissions();
  }, [roomId, currentUserId, loadMissions]);

  // Tick presence timer once per second while mounted in an active Voice Room
  useEffect(() => {
    if (!roomId) return undefined;
    const timer = setInterval(() => {
      setSecondsInRoom((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [roomId]);

  // Periodically sync active missions while in room
  useEffect(() => {
    if (!roomId) return undefined;
    const poll = setInterval(() => {
      loadMissions();
    }, 45000);
    return () => clearInterval(poll);
  }, [roomId, loadMissions]);

  const unclaimedMissions = useMemo(
    () => missions.filter((m) => !m.already_claimed && Number(m.remaining_claims || 0) > 0),
    [missions]
  );

  const featuredMission = unclaimedMissions[0] || missions[0] || null;

  const resolveVisitUrl = (mission) => {
    if (mission?.target_url) return mission.target_url;
    if (mission?.business_page?.slug) return `/business/${mission.business_page.slug}`;
    if (mission?.business_page?.id) return `/business/${mission.business_page.id}`;
    return '';
  };

  const handleOpenVisit = (mission) => {
    const url = resolveVisitUrl(mission);
    if (url && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    setVisitedMap((prev) => ({ ...prev, [mission.id]: true }));
  };

  const mapClaimError = (err) => {
    const code = err?.code;
    if (code === 'advertiser_cannot_claim_own_mission') {
      return t('phase21.missions.errOwnMission', {
        defaultValue: 'Advertisers cannot claim their own promotional mission.',
      });
    }
    if (code === 'minimum_watch_time_30s') {
      return t('phase21.missions.errMinWatchTime', {
        defaultValue: 'Stay in this room for at least 30 seconds before claiming.',
      });
    }
    if (code === 'already_claimed') {
      return t('phase21.missions.errAlreadyClaimed', {
        defaultValue: 'You have already claimed this mission.',
      });
    }
    if (code === 'mission_quota_exhausted' || code === 'mission_unavailable') {
      return t('phase21.missions.errUnavailable', {
        defaultValue: 'This sponsored mission has reached its claim limit or ended.',
      });
    }
    return err?.message || t('phase21.missions.claimFailed', { defaultValue: 'Could not claim reward.' });
  };

  const handleClaim = async (mission) => {
    if (!mission?.id || !roomId || claimingId) return;
    setClaimingId(mission.id);
    try {
      const res = await claimVoiceRoomPromoMission({
        missionId: mission.id,
        roomId,
        watchSeconds: secondsInRoom,
      });
      const rewarded = Number(res?.reward_coins ?? mission.reward_per_user_coins ?? 0);
      setLastClaimedMissionId(mission.id);
      setMissions((prev) =>
        prev.map((m) =>
          m.id === mission.id
            ? {
                ...m,
                already_claimed: true,
                remaining_claims: Math.max(0, Number(m.remaining_claims || 1) - 1),
              }
            : m
        )
      );
      toast({
        title: t('phase21.missions.claimedToastTitle', {
          coins: rewarded.toLocaleString(locale),
          defaultValue: '+{{coins}} Coins Claimed!',
        }),
        description: t('phase21.missions.claimedToastDesc', {
          title: mission.title,
          defaultValue: 'Sponsored mission "{{title}}" reward credited to your wallet.',
        }),
      });
      await Promise.all([fetchWalletData?.(), onRefreshWallet?.()]);
      loadMissions();
    } catch (err) {
      toast({
        title: t('phase21.missions.claimFailedTitle', { defaultValue: 'Mission Claim Failed' }),
        description: mapClaimError(err),
        variant: 'destructive',
      });
    } finally {
      setClaimingId('');
    }
  };

  if (!roomId || !loaded) return null;
  if (missions.length === 0 && !claimingId && !lastClaimedMissionId) return null;
  if (!featuredMission && !claimingId && !lastClaimedMissionId) return null;

  const activePillMission = featuredMission;
  const allClaimed = unclaimedMissions.length === 0;
  const remainingWatchSecs = Math.max(0, MIN_WATCH_SECONDS - secondsInRoom);

  return (
    <>
      {activePillMission ? (
        <button
          type="button"
          data-testid="voice-room-promo-mission-pill"
          dir={dir}
          onClick={() => {
            setOpen(true);
            loadMissions();
          }}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold shadow-md backdrop-blur-md transition active:scale-95 max-w-[260px] sm:max-w-[320px] ${
            allClaimed
              ? 'border-emerald-300/60 bg-emerald-950/75 text-emerald-200 hover:bg-emerald-900/80'
              : 'border-amber-300/70 bg-gradient-to-r from-amber-500/90 to-orange-500/90 text-slate-950 hover:brightness-105'
          }`}
        >
          {allClaimed ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Gift className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="truncate">
            {activePillMission.business_page?.name || activePillMission.title}
          </span>
          {!allClaimed ? (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-950/85 text-amber-300 px-1.5 py-0.5 text-[10px] font-extrabold shrink-0">
              +{Number(activePillMission.reward_per_user_coins || 0).toLocaleString(locale)}
            </span>
          ) : (
            <span className="text-[10px] opacity-90 shrink-0">
              {t('phase21.missions.claimedShort', { defaultValue: 'Claimed' })}
            </span>
          )}
          {!allClaimed &&
          activePillMission.mission_type !== 'business_visit' &&
          remainingWatchSecs > 0 ? (
            <span className="text-[10px] font-semibold opacity-80 shrink-0">
              {remainingWatchSecs}s
            </span>
          ) : null}
        </button>
      ) : null}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          dir={dir}
          className="max-w-md w-[94vw] max-h-[85dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 p-4 sm:p-5"
        >
          <DialogHeader className="text-start space-y-1">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
              <span>
                {t('phase21.missions.dialogTitle', {
                  defaultValue: 'Sponsored Room Missions',
                })}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-slate-400">
              {t('phase21.missions.dialogSubtitle', {
                defaultValue:
                  'Advertiser-funded Coin rewards for active room listeners and Business Page visitors.',
              })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 mt-1">
            {missions.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                {t('phase21.missions.noneActiveNow', {
                  defaultValue: 'No active sponsored missions remain in this room.',
                })}
              </div>
            ) : (
              missions.map((m) => {
                const isVisitMission = m.mission_type === 'business_visit';
                const visitUrl = resolveVisitUrl(m);
                const needsVisit = isVisitMission && Boolean(visitUrl);
                const visitDone = !needsVisit || Boolean(visitedMap[m.id]);
                const watchPct = Math.min(100, Math.round((secondsInRoom / MIN_WATCH_SECONDS) * 100));
                const watchReady = secondsInRoom >= MIN_WATCH_SECONDS;
                const readyToClaim = isVisitMission ? visitDone : watchReady;
                const isClaiming = claimingId === m.id;

                return (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60 space-y-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                          <Megaphone className="h-3 w-3 shrink-0" />
                          <span>
                            {m.disclosure_label ||
                              t('phase21.missions.sponsoredBadge', {
                                defaultValue: 'Sponsored Room Mission',
                              })}
                          </span>
                        </span>

                        <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                          {m.title}
                        </h4>

                        {m.business_page?.name ? (
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                            {m.business_page.logo_url ? (
                              <img
                                src={m.business_page.logo_url}
                                alt={m.business_page.name}
                                className="h-4 w-4 rounded object-cover"
                              />
                            ) : (
                              <Building2 className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>{m.business_page.name}</span>
                          </div>
                        ) : null}
                      </div>

                      <div className="text-end shrink-0 space-y-1">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-500/30 px-2.5 py-1 font-extrabold">
                          <Coins className="h-3.5 w-3.5" />
                          +{Number(m.reward_per_user_coins || 0).toLocaleString(locale)}
                        </span>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {t('phase21.missions.remainingClaims', {
                            count: Number(m.remaining_claims || 0).toLocaleString(locale),
                            defaultValue: '{{count}} claims left',
                          })}
                        </div>
                      </div>
                    </div>

                    {m.description ? (
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        {m.description}
                      </p>
                    ) : null}

                    {Number(m.host_bonus_coins || 0) > 0 ? (
                      <div className="text-[11px] text-purple-700 dark:text-purple-300 font-medium">
                        {t('phase21.missions.hostBonusNote', {
                          bonus: Number(m.host_bonus_coins).toLocaleString(locale),
                          defaultValue: 'Room host also receives +{{bonus}} Coins bonus per claim.',
                        })}
                      </div>
                    ) : null}

                    {m.already_claimed ? (
                      <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200 font-semibold w-full justify-center">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>
                          {t('phase21.missions.alreadyClaimedLabel', {
                            defaultValue: 'Reward Already Claimed',
                          })}
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {!isVisitMission ? (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5 text-amber-500" />
                                {t('phase21.missions.watchProgressLabel', {
                                  defaultValue: 'Active Room Listening Progress',
                                })}
                              </span>
                              <span className="font-mono font-bold">
                                {Math.min(secondsInRoom, MIN_WATCH_SECONDS)}s / {MIN_WATCH_SECONDS}s
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-500 transition-all duration-300"
                                style={{ width: `${watchPct}%` }}
                              />
                            </div>
                          </div>
                        ) : null}

                        <div className="flex flex-wrap items-center gap-2">
                          {needsVisit ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenVisit(m)}
                              className="dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            >
                              <ExternalLink className="h-3.5 w-3.5 me-1.5" />
                              {visitDone
                                ? t('phase21.missions.revisitPageBtn', {
                                    defaultValue: 'Re-open Business Page',
                                  })
                                : t('phase21.missions.visitPageBtn', {
                                    defaultValue: 'Visit Business Page',
                                  })}
                            </Button>
                          ) : null}

                          <Button
                            type="button"
                            size="sm"
                            disabled={!readyToClaim || Boolean(claimingId)}
                            onClick={() => handleClaim(m)}
                            className="flex-1 bg-gradient-to-r from-amber-500 to-orange-500 hover:opacity-95 text-slate-950 font-bold"
                          >
                            {isClaiming ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
                            ) : (
                              <Gift className="h-3.5 w-3.5 me-1.5" />
                            )}
                            {!readyToClaim
                              ? isVisitMission
                                ? t('phase21.missions.visitFirstBtn', {
                                    defaultValue: 'Visit Page First to Unlock',
                                  })
                                : t('phase21.missions.waitTimerBtn', {
                                    seconds: remainingWatchSecs,
                                    defaultValue: 'Wait {{seconds}}s to Claim',
                                  })
                              : t('phase21.missions.claimRewardBtn', {
                                  coins: Number(m.reward_per_user_coins || 0).toLocaleString(locale),
                                  defaultValue: 'Claim +{{coins}} Coins',
                                })}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
