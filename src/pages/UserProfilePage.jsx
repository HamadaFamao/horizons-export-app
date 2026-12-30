import useCosmeticAppearance from '@/features/inventory/useCosmeticAppearance';
import { CosmeticAvatar, CosmeticBadge } from '@/features/inventory/CosmeticAppearance';
import { premiumIdEnabled } from '@/lib/premiumIdFeature';
import { resolvePremiumNumber } from '@/lib/premiumIdIdentity';
import usePremiumId from '@/hooks/usePremiumId';
import ProfileIdBadge from '@/components/ProfileIdBadge';
import { giftRequest } from '@/lib/giftRequest';
import PersistentProfileCover from '@/components/profile/PersistentProfileCover';
import { PublicProfilePhoto } from '@/components/profile/PublicProfilePhoto';
import ProfileStoryVideos from '@/components/profile/ProfileStoryVideos';
import ProfileEpisodeAlbums from '@/components/profile/ProfileEpisodeAlbums';
import useConnectionStats from '@/hooks/useConnectionStats';
import {
  setConnectionFollow,
  connectionCommand,
  connectionError,
} from '@/lib/connections';
import VipBadge from '@/components/VipBadge';
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import Layout from '@/components/Layout';
import {
  Loader2,
  MessageCircle,
  Gift,
  ArrowLeft,
  MoreVertical,
  Users,
  UserCheck,
  UserMinus,
  Home,
  Navigation,
  Shield,
  ShieldCheck,
  Flag,
  Ban,
  Briefcase,
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/components/ui/use-toast';
import { getLevelFromXp } from '@/lib/xpLevelUtils';
import LevelBadge from '@/components/LevelBadge';
import { getVipInfo, getVipStyle } from '@/utils/vip';
import { getStaffPresentation } from '@/lib/staffPresentation';
import { getOnlineStatus } from '@/lib/lastSeenUtils';
import { getOrCreateThread } from '@/lib/messagingUtils';
const GiftPanel = React.lazy(() => import('@/components/GiftPanel'));
import ReportModal from '@/components/ReportModal';
import UserWall from '@/components/UserWall';
import PhotoGallery from '@/components/PhotoGallery';
import ProfileLocation from '@/components/profile/ProfileLocation';
import ProfileChampionshipAchievements from '@/features/competitions/ProfileChampionshipAchievements';
import { cn } from '@/lib/utils';
import '@/components/profile/visitor-profile.css';
import InviteToRoomDialog from '@/components/profile/InviteToRoomDialog';
import { getSocialProfile, socialApiEnabled } from '@/lib/socialIdentity';
import { friendState, sectionDisplay } from '@/lib/socialIdentityModel';
import ProfileSection from '@/components/profile/ProfileSection';
import FamilyBadge, { FamilyLeaderBadge } from '@/components/family/FamilyBadge';
import RegionalDirectorBadge from '@/components/RegionalDirectorBadge';
import { getUserRegionalDivisionBadge } from '@/lib/regionalDivisionService';
import {
  loadProfileFamilyIdentity,
  profileFamilyIdentity,
} from '@/lib/familyIdentity';
import { canUserReceiveProfileGifts } from '@/lib/phase6Service';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';

export default function UserProfilePage() {
  const { profileId } = useParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const activeLocale = i18n.resolvedLanguage || i18n.language || 'en';
  const isRtl = i18n.dir() === 'rtl';

  const { user: currentUser, family: currentFamily } = useAuth();
  const { toast } = useToast();

  const [profile, setProfile] = useState(null);
  const premiumIdentity = usePremiumId(profile?.id);
  const [familyIdentity, setFamilyIdentity] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [photoAlbums, setPhotoAlbums] = useState([]);
  const [selectedVisitorAlbumId, setSelectedVisitorAlbumId] = useState('all');
  const [photosLoading, setPhotosLoading] = useState(false);
  const [photosError, setPhotosError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showGiftPanel, setShowGiftPanel] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [showRoomInvite, setShowRoomInvite] = useState(false);
  const [sectionAccess, setSectionAccess] = useState(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [creatingThread, setCreatingThread] = useState(false);
  const [canReceiveGifts, setCanReceiveGifts] = useState(true);

  useEffect(() => {
    let active = true;
    if (!profile?.id) return undefined;
    canUserReceiveProfileGifts(profile.id).then((ok) => {
      if (active) setCanReceiveGifts(Boolean(ok));
    });
    return () => {
      active = false;
    };
  }, [profile?.id]);

  // Social state
  const [socialStats, setSocialStats] = useState(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [friendStatus, setFriendStatus] = useState('none');
  const connection = useConnectionStats(profile?.profile_id);

  useEffect(() => {
    if (connection.stats) {
      setSocialStats(connection.stats);
      setIsFollowing(connection.stats.is_following);
      setFriendStatus(connection.stats.friend_status);
    }
  }, [connection.stats]);

  const [followLoading, setFollowLoading] = useState(false);
  const [friendLoading, setFriendLoading] = useState(false);
  const [showUnfollowConfirm, setShowUnfollowConfirm] = useState(false);

  // Room state
  const [activeRoom, setActiveRoom] = useState(null);
  const [userOwnRoomId, setUserOwnRoomId] = useState(null);
  const [divisionBadge, setDivisionBadge] = useState(null);

  // Active tab
  const [activeTab, setActiveTab] = useState('posts');
  const appearanceMap = useCosmeticAppearance({
    surface: 'profile',
    contextId: profile?.id,
    targets: [profile?.id],
    enabled:
      !loading &&
      !error &&
      !!profile &&
      (String(profile.profile_id) === String(profileId) ||
        profile.id === profileId),
  });
  const cosmeticAppearance = appearanceMap[profile?.id];

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [profileId]);

  useEffect(() => {
    let cancelled = false;
    setFamilyIdentity(null);
    if (socialApiEnabled || !profile?.id || profile.id === currentUser?.id) {
      return undefined;
    }
    loadProfileFamilyIdentity(supabase, profile.id)
      .then((family) => {
        if (!cancelled) setFamilyIdentity({ userId: profile.id, family });
      })
      .catch(() => {
        /* Omit an unavailable badge rather than showing stale identity. */
      });
    return () => {
      cancelled = true;
    };
  }, [profile?.id, currentUser?.id]);

  const displayedFamily = profileFamilyIdentity({
    profile,
    currentUser,
    currentFamily,
    familyIdentity,
    privacyAware: socialApiEnabled,
  });

  // Fetch profile
  useEffect(() => {
    let cancelled = false;
    const fetchProfile = async () => {
      try {
        setLoading(true);
        setError(null);
        setActiveTab('posts');
        setSectionAccess(null);
        setSocialStats(null);
        if (!profileId) {
          setError(t('feed_moments.profile_visitor.err_user_id_missing'));
          return;
        }
        if (
          premiumIdEnabled &&
          currentUser?.id &&
          /^[1-9][0-9]{3,5}$/.test(profileId)
        ) {
          const alias = await resolvePremiumNumber(supabase, profileId);
          if (cancelled) return;
          if (alias && String(alias.profile_id) !== String(profileId)) {
            navigate(`/user/${alias.profile_id}`, { replace: true });
            return;
          }
        }

        if (socialApiEnabled) {
          const result = await getSocialProfile(profileId);
          if (cancelled) return;
          setProfile(result.profile);
          setSectionAccess(result.access);
          setSocialStats(result.social);
          setIsFollowing(!!result.social?.is_following);
          setFriendStatus(friendState(result.social?.friend_status));
          return;
        }

        const isNumeric = /^\d+$/.test(profileId);
        let query = supabase.from('v_user_profile_public').select('*');
        if (isNumeric) query = query.eq('profile_id', Number(profileId));
        else query = query.eq('id', profileId);

        const { data, error: queryError } = await query.maybeSingle();
        if (cancelled) return;
        if (queryError) throw queryError;
        if (!data) {
          setError(t('feed_moments.profile_visitor.err_profile_not_found'));
          return;
        }
        setProfile(data);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchProfile();
    return () => {
      cancelled = true;
    };
  }, [profileId, currentUser?.id, navigate, t]);

  // Fetch social stats + room
  useEffect(() => {
    if (!profile?.profile_id) return undefined;
    let cancelled = false;
    setActiveRoom(null);
    setUserOwnRoomId(null);
    const fetchExtra = async () => {
      if (profile?.id) {
        getUserRegionalDivisionBadge(profile.id)
          .then((b) => { if (!cancelled) setDivisionBadge(b?.has_badge ? b : null); })
          .catch(() => { if (!cancelled) setDivisionBadge(null); });
      }
      const [socialRes, roomRes] = await Promise.all([
        socialApiEnabled
          ? Promise.resolve({ data: null })
          : supabase.rpc('get_profile_social_stats', {
              p_profile_id: profile.profile_id,
            }),
        socialApiEnabled && sectionDisplay(sectionAccess, 'online') !== 'full'
          ? Promise.resolve({ data: null })
          : supabase.rpc('get_user_active_room', {
              p_profile_id: profile.profile_id,
            }),
      ]);
      if (cancelled) return;
      if (socialRes.data?.success) {
        setSocialStats(socialRes.data);
        setIsFollowing(socialRes.data.is_following);
        setFriendStatus(socialRes.data.friend_status || 'none');
      }
      if (roomRes.data?.success) setActiveRoom(roomRes.data);
      if (roomRes.data?.own_room_id) {
        setUserOwnRoomId(roomRes.data.own_room_id);
      }
    };
    fetchExtra();
    return () => {
      cancelled = true;
    };
  }, [profile?.profile_id, sectionAccess]);

  const isOwnProfile = currentUser?.id === profile?.id;

  useEffect(() => {
    let cancelled = false;
    setPhotos([]);
    setPhotoAlbums([]);
    setSelectedVisitorAlbumId('all');
    setPhotosError(null);
    if (!profile?.id || activeTab !== 'photos' || socialApiEnabled) {
      return undefined;
    }
    setPhotosLoading(true);
    (async () => {
      try {
        const [photosRes, albumsRes] = await Promise.all([
          supabase
            .from('photos')
            .select('id,url,caption,visibility,linked_post_id,album_id')
            .eq('user_id', profile.id)
            .order('created_at', { ascending: false }),
          supabase
            .from('photo_albums')
            .select('id,title,description,visibility,cover_photo_url')
            .eq('user_id', profile.id)
            .order('created_at', { ascending: false }),
        ]);
        if (photosRes.error) throw photosRes.error;
        if (!cancelled) {
          setPhotos(photosRes.data || []);
          setPhotoAlbums(albumsRes.error ? [] : albumsRes.data || []);
        }
      } catch (fetchErr) {
        if (!cancelled) setPhotosError(fetchErr.message);
      } finally {
        if (!cancelled) setPhotosLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profile?.id, activeTab]);

  const staffPresentation = getStaffPresentation(profile);
  const vipInfo = staffPresentation ? { isVip: false } : getVipInfo(profile);
  const vipStyle = getVipStyle(staffPresentation ? null : profile?.vip_number);
  const xpNum = Number(profile?.xp);
  const levelNum = Number(profile?.level);
  const displayLevel =
    (profile?.xp != null && Number.isFinite(xpNum) && xpNum > 0
      ? getLevelFromXp(xpNum)?.currentLevel
      : Number.isFinite(levelNum) && levelNum > 0
        ? levelNum
        : 1) || 1;
  const onlineStatus = profile ? getOnlineStatus(profile) : null;

  const getAdminBadge = () => {
    if (!profile) return null;
    const role = profile.public_badge;
    if (role === 'manager') {
      return {
        label: t('feed_moments.profile_visitor.role_manager'),
        icon: ShieldCheck,
        className: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/70 dark:text-purple-200 dark:border-purple-800',
      };
    }
    if (role === 'admin') {
      return {
        label: t('feed_moments.profile_visitor.role_admin'),
        icon: Shield,
        className: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-950/70 dark:text-red-200 dark:border-red-800',
      };
    }
    if (role === 'moderator') {
      return {
        label: t('feed_moments.profile_visitor.role_mod'),
        icon: Shield,
        className: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/70 dark:text-blue-200 dark:border-blue-800',
      };
    }
    return null;
  };
  const adminBadge = getAdminBadge();

  const handleMessage = async () => {
    if (!currentUser?.id || !profile?.id) return;
    setCreatingThread(true);
    try {
      const threadId = await getOrCreateThread(currentUser.id, profile.id);
      navigate(`/messages/${threadId}`);
    } catch (err) {
      toast({
        title: t('feed_moments.profile_visitor.error_title'),
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setCreatingThread(false);
    }
  };

  const handleGiftSent = async (payload) => {
    try {
      const { data, error: rpcError } = await giftRequest(
        supabase,
        currentUser.id,
        'send_profile_gift',
        {
          p_receiver_id: profile.id,
          p_gift_id: payload.gift_id,
          p_message: payload.message || null,
        }
      );
      if (rpcError) throw rpcError;
      if (data?.success === false) throw new Error(data.error);
      toast({
        title: t('feed_moments.profile_visitor.gift_sent_title'),
        description: t('feed_moments.profile_visitor.gift_sent_desc', {
          name: profile.name,
        }),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
      setShowGiftPanel(false);
    } catch (err) {
      toast({
        title: t('feed_moments.profile_visitor.error_title'),
        description:
          err.message === 'insufficient_coins'
            ? t('feed_moments.profile_visitor.insufficient_coins')
            : err.message,
        variant: 'destructive',
      });
    }
  };

  const executeFollowChange = async (nextFollowing) => {
    if (!currentUser?.id || !profile?.id) return;
    setFollowLoading(true);
    try {
      const data = await setConnectionFollow(profile.id, nextFollowing);
      if (!data?.success) {
        throw new Error(
          data?.error || t('feed_moments.profile_visitor.err_follow_update')
        );
      }
      setIsFollowing(data.following);
      setSocialStats((prev) =>
        prev ? { ...prev, followers: data.follower_count } : prev
      );
    } catch (err) {
      toast({
        title: t('feed_moments.profile_visitor.unable_to_follow'),
        description: connectionError(err),
        variant: 'destructive',
      });
    } finally {
      setFollowLoading(false);
    }
  };

  const handleFollow = () => {
    if (!currentUser?.id || !profile?.id || followLoading) return;
    if (isFollowing) {
      setShowUnfollowConfirm(true);
      return;
    }
    void executeFollowChange(true);
  };

  const handleFriendAction = async (action) => {
    if (!currentUser?.id || !profile?.id) return;
    setFriendLoading(true);
    try {
      const data = await connectionCommand('legacy', {
        target: profile.id,
        action,
      });
      if (!data?.success) {
        throw new Error(
          data?.error || t('feed_moments.profile_visitor.err_friendship_update')
        );
      }
      setFriendStatus(friendState(data.status));
      if (socialApiEnabled) {
        const result = await getSocialProfile(profile.profile_id);
        setSocialStats(result.social);
      } else {
        const { data: stats } = await supabase.rpc('get_profile_social_stats', {
          p_profile_id: profile.profile_id,
        });
        if (stats?.success) setSocialStats(stats);
      }
    } catch (err) {
      toast({
        title: t('feed_moments.profile_visitor.unable_to_update_friendship'),
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setFriendLoading(false);
    }
  };

  const handleBlock = async () => {
    setShowMoreMenu(false);
    if (!window.confirm(t('feed_moments.profile_visitor.block_confirm'))) {
      return;
    }
    if (!currentUser?.id || !profile?.id) return;
    let { data: blockData, error: blockErr } = await supabase.rpc(
      'toggle_user_block',
      {
        p_target_user_id: profile.id,
      }
    );
    if (!blockErr && blockData?.blocked === false) {
      ({ error: blockErr } = await supabase.rpc('toggle_user_block', {
        p_target_user_id: profile.id,
      }));
    }
    if (blockErr) {
      toast({
        title: t('feed_moments.profile_visitor.unable_to_block'),
        description: blockErr.message,
        variant: 'destructive',
      });
      return;
    }
    toast({ title: t('feed_moments.profile_visitor.user_blocked_toast') });
    navigate(-1);
  };

  const tabs = [
    { key: 'posts', label: t('feed_moments.profile_visitor.tab_posts') },
    {
      key: 'reposts',
      label: t('feed_moments.profile_visitor.tab_reposts', {
        defaultValue: i18n.language?.startsWith('ar') ? 'إعادة النشر' : 'Reposts',
      }),
    },
    { key: 'moments', label: t('feed_moments.profile_visitor.tab_moments') },
    { key: 'stories', label: t('feed_moments.profile_visitor.tab_stories') },
    { key: 'photos', label: t('feed_moments.profile_visitor.tab_photos') },
    { key: 'videos', label: t('feed_moments.profile_visitor.tab_videos') },
    {
      key: 'episodes',
      label: i18n.language?.startsWith('ar') ? 'ألبومات الحلقات' : 'Episode Albums',
    },
    { key: 'saved', label: t('feed_moments.profile_visitor.tab_saved') },
    { key: 'liked', label: t('feed_moments.profile_visitor.tab_liked') },
    {
      key: 'achievements',
      label: t('feed_moments.profile_visitor.tab_achievements'),
    },
  ];

  const statLabels = {
    followers: t('feed_moments.profile_visitor.stat_followers'),
    following: t('feed_moments.profile_visitor.stat_following'),
    friends: t('feed_moments.profile_visitor.stat_friends'),
  };

  if (loading) {
    return (
      <Layout>
        <div className="flex min-h-screen items-center justify-center">
          <Loader2 className="h-10 w-10 animate-spin text-rose-500" />
        </div>
      </Layout>
    );
  }

  if (sectionAccess?.profile?.display === 'hidden') {
    return (
      <Layout>
        <section
          dir={isRtl ? 'rtl' : 'ltr'}
          className="social-state mx-auto my-12 max-w-lg"
        >
          <Shield className="mx-auto mb-3" />
          <h1 className="text-xl font-bold">
            {t('feed_moments.profile_visitor.private_profile_title')}
          </h1>
          <p className="my-3">
            {t('feed_moments.profile_visitor.private_profile_desc')}
          </p>
          <button
            type="button"
            className="social-action"
            onClick={() => navigate(-1)}
          >
            {t('feed_moments.profile_visitor.go_back')}
          </button>
        </section>
      </Layout>
    );
  }

  if (error || !profile) {
    return (
      <Layout>
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          className="flex min-h-[60vh] flex-col items-center justify-center gap-4"
        >
          <p className="text-lg text-gray-500 dark:text-slate-400">
            {error || t('feed_moments.profile_visitor.err_profile_not_found')}
          </p>
          <button
            type="button"
            aria-label={t('feed_moments.profile_visitor.go_back')}
            onClick={() => navigate(-1)}
            className="font-semibold text-rose-500 transition hover:text-rose-600 dark:text-cyan-400 dark:hover:text-cyan-300"
          >
            {t('feed_moments.profile_visitor.go_back')}
          </button>
        </div>
      </Layout>
    );
  }

  const genderLabel =
    profile.gender?.toLowerCase() === 'male'
      ? t('feed_moments.profile_visitor.gender_male')
      : profile.gender?.toLowerCase() === 'female'
        ? t('feed_moments.profile_visitor.gender_female')
        : profile.gender;

  return (
    <Layout>
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="visitor-profile min-h-screen bg-slate-50 pb-20 dark:bg-slate-950 dark:text-slate-100"
      >
        {/* Cover + Back */}
        <div className="visitor-header relative">
          <PersistentProfileCover
            key={`${profile.id}:${currentUser?.id}`}
            userId={profile.id}
            actorId={currentUser?.id}
            fallback={
              <div className="visitor-cover relative h-48 overflow-hidden shadow-inner">
                <div className="absolute inset-0 bg-white/10 backdrop-blur-[2px]" />
              </div>
            }
          />

          <button
            type="button"
            aria-label={t('feed_moments.profile_visitor.go_back')}
            onClick={() => navigate(-1)}
            className="absolute start-4 top-4 rounded-full border border-white/20 bg-white/20 p-2.5 text-white shadow-lg backdrop-blur-md transition-all hover:scale-105 hover:bg-white/30"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          {/* More Menu */}
          {!isOwnProfile && (
            <div className="absolute end-4 top-4">
              <button
                type="button"
                aria-label={t('feed_moments.profile_visitor.more_actions_aria')}
                aria-expanded={showMoreMenu}
                onClick={() => setShowMoreMenu(!showMoreMenu)}
                className="rounded-full border border-white/20 bg-white/20 p-2.5 text-white shadow-lg backdrop-blur-md transition-all hover:scale-105 hover:bg-white/30"
              >
                <MoreVertical className="h-5 w-5" />
              </button>
              {showMoreMenu && (
                <div className="absolute end-0 top-14 z-50 w-44 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-2xl animate-in fade-in slide-in-from-top-2 dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowReport(true);
                    }}
                    className="flex w-full items-center gap-2 px-4 py-3.5 text-start text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Flag className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                    <span>{t('feed_moments.profile_visitor.report')}</span>
                  </button>
                  <div className="h-px w-full bg-gray-100 dark:bg-slate-800" />
                  <button
                    type="button"
                    onClick={handleBlock}
                    className="flex w-full items-center gap-2 px-4 py-3.5 text-start text-sm font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50"
                  >
                    <Ban className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t('feed_moments.profile_visitor.block')}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Profile Card */}
          <div className="visitor-summary relative z-10 mx-auto -mt-20 px-4">
            <div className="visitor-summary-card rounded-[2rem] border border-white bg-white/95 p-6 shadow-xl backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/95">
              {/* Avatar + Info */}
              <div className="visitor-identity flex items-start gap-5">
                <div className="relative shrink-0">
                  <CosmeticAvatar appearance={cosmeticAppearance}>
                    <PublicProfilePhoto
                      key={`${profile.id}:${currentUser?.id}`}
                      userId={profile.id}
                      actorId={currentUser?.id}
                      name={profile.name}
                    >
                      <img
                        src={profile.avatar_url || '/default-avatar.svg'}
                        alt={profile.name}
                        data-vip-tier={vipInfo.isVip ? vipInfo.tier : undefined}
                        className={cn(
                          'famo-identity-avatar h-24 w-24 rounded-full border-4 border-white object-cover shadow-lg dark:border-slate-900',
                          vipStyle.avatarRingClassName
                        )}
                        onError={(e) => {
                          e.currentTarget.src = '/default-avatar.svg';
                        }}
                      />
                    </PublicProfilePhoto>
                  </CosmeticAvatar>
                  {onlineStatus?.isOnline && (
                    <div className="absolute bottom-1.5 end-1.5 h-4 w-4 rounded-full border-2 border-white bg-green-500 shadow-sm dark:border-slate-900">
                      <div className="absolute inset-0 animate-ping rounded-full bg-green-500 opacity-75" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 pt-1">
                  <h1 className="truncate text-2xl font-extrabold tracking-tight text-gray-900 flex flex-wrap items-center gap-2 dark:text-slate-100">
                    <span className="truncate">
                      {profile.name}
                      {profile.age ? (
                        <span className="text-xl font-medium text-gray-500 dark:text-slate-400">
                          , {profile.age}
                        </span>
                      ) : (
                        ''
                      )}
                    </span>
                    <VerifiedCheckBadge verified={Boolean(profile.verified)} size="md" tone="light" />
                  </h1>

                  <CosmeticBadge appearance={cosmeticAppearance} />
                  {/* Badges Row */}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {profile.verified && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-700 shadow-sm dark:border-sky-800/80 dark:bg-sky-950/70 dark:text-sky-300">
                        <ShieldCheck className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400" />
                        {t('phase6.kyc.verified_badge_label', { defaultValue: 'Verified Account' })}
                      </span>
                    )}
                    {!staffPresentation && (
                      <div className="rounded-full shadow-sm">
                        <LevelBadge
                          level={displayLevel}
                          size="sm"
                          showName={false}
                        />
                      </div>
                    )}
                    {adminBadge && (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold shadow-sm',
                          adminBadge.className
                        )}
                      >
                        <adminBadge.icon className="h-3.5 w-3.5" />
                        {adminBadge.label}
                      </span>
                    )}
                    {vipInfo.isVip && <VipBadge tier={vipInfo.tier} />}
                  </div>

                  {/* ID + Country */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <ProfileIdBadge
                      originalId={profile.profile_id}
                      identity={premiumIdentity}
                    />
                    <ProfileLocation profile={profile} />
                  </div>
                </div>
              </div>

              {/* Social Stats */}
              {(displayedFamily || divisionBadge) && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {divisionBadge && <RegionalDirectorBadge badge={divisionBadge} />}
                  {displayedFamily && (
                    <FamilyBadge
                      name={displayedFamily.name}
                      headquarters={
                        !!displayedFamily.id &&
                        displayedFamily.id === currentFamily?.id
                      }
                    />
                  )}
                  {displayedFamily?.isLeader && (
                    <FamilyLeaderBadge agencyType={displayedFamily.agencyType} />
                  )}
                </div>
              )}

              {connection.error && (
                <p role="alert" className="mt-3 text-sm text-rose-600">
                  {connection.error}{' '}
                  <button type="button" onClick={connection.refresh}>
                    {t('feed_moments.profile_visitor.retry_connections')}
                  </button>
                </p>
              )}

              {socialStats && (
                <div className="mt-6 flex items-center gap-2 border-t border-gray-100 pt-5 dark:border-slate-800">
                  {['followers', 'following', 'friends']
                    .filter(
                      (kind) => sectionDisplay(sectionAccess, kind) !== 'hidden'
                    )
                    .map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        onClick={() =>
                          navigate(`/user/${profile.profile_id}/connections/${kind}`)
                        }
                        className="min-h-[44px] flex-1 text-center"
                      >
                        <strong className="block text-xl font-black text-slate-800 dark:text-slate-100">
                          {socialStats[kind] == null
                            ? t('feed_moments.profile_visitor.stat_private')
                            : Number(socialStats[kind]).toLocaleString(
                                activeLocale
                              )}
                        </strong>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {statLabels[kind]}
                        </span>
                      </button>
                    ))}
                </div>
              )}

              {/* About Me */}
              {!isOwnProfile && (
                <button
                  type="button"
                  className="social-action mt-3 w-full"
                  onClick={() =>
                    navigate(`/user/${profile.profile_id}/connections/mutual`)
                  }
                >
                  {t('feed_moments.profile_visitor.view_mutual_friends')}
                </button>
              )}

              {profile.bio && (
                <div className="mt-5 border-t border-gray-100/80 pt-5 dark:border-slate-800">
                  <p
                    dir="auto"
                    className="rounded-xl border border-gray-100 bg-gray-50/50 p-3 text-sm font-medium leading-relaxed text-gray-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300"
                  >
                    {profile.bio}
                  </p>
                </div>
              )}

              {/* Action Buttons */}
              {!isOwnProfile && currentUser && (
                <div className="visitor-actions mt-5 border-t border-gray-100/80 pt-4 dark:border-slate-800">
                  <div className="visitor-actions-primary-row">
                    {/* Follow / Following */}
                    <button
                      type="button"
                      onClick={handleFollow}
                      disabled={followLoading || !connection.stats}
                      aria-pressed={isFollowing}
                      className={cn(
                        'visitor-action-primary',
                        isFollowing && 'is-following'
                      )}
                    >
                      {followLoading ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                      ) : isFollowing ? (
                        <UserCheck className="h-4 w-4 shrink-0" />
                      ) : (
                        <Users className="h-4 w-4 shrink-0" />
                      )}
                      <span>
                        {isFollowing
                          ? t('feed_moments.profile_visitor.action_following', {
                              defaultValue: 'Following',
                            })
                          : t('feed_moments.profile_visitor.action_follow')}
                      </span>
                    </button>

                    {/* Message */}
                    <button
                      type="button"
                      onClick={handleMessage}
                      disabled={creatingThread}
                      className="visitor-action-primary visitor-action-message"
                    >
                      {creatingThread ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                      ) : (
                        <MessageCircle className="h-4 w-4 shrink-0" />
                      )}
                      <span>
                        {t('feed_moments.profile_visitor.action_message')}
                      </span>
                    </button>
                  </div>

                  <div className="visitor-actions-secondary-grid">
                    <button
                      type="button"
                      onClick={() => setShowRoomInvite(true)}
                      className="group flex flex-col items-center gap-1.5"
                    >
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-100 dark:bg-indigo-950/70 dark:text-indigo-300 dark:group-hover:bg-indigo-900/70">
                        <Home size={20} />
                      </span>
                      <span className="text-[11px] font-bold text-gray-600 dark:text-slate-300">
                        {t('feed_moments.profile_visitor.action_invite')}
                      </span>
                    </button>

                    {/* Gift (unlocked at Creator Tier 3) */}
                    {canReceiveGifts && (
                      <button
                        type="button"
                        onClick={() => setShowGiftPanel(true)}
                        className="group flex flex-col items-center gap-1.5"
                      >
                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-rose-400 to-pink-600 shadow-md shadow-rose-200 transition-all duration-200 group-hover:scale-105 dark:shadow-none">
                          <Gift className="h-5 w-5 text-white" />
                        </div>
                        <span className="text-[11px] font-bold text-gray-600 transition-colors group-hover:text-rose-500 dark:text-slate-300 dark:group-hover:text-cyan-300">
                          {t('feed_moments.profile_visitor.action_gift')}
                        </span>
                      </button>
                    )}

                    {friendStatus === 'friends' && (
                      <div className="flex flex-col items-center gap-1.5">
                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                          <UserCheck className="h-5 w-5" />
                        </div>
                        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          {t('feed_moments.profile_visitor.status_friends')}
                        </span>
                      </div>
                    )}

                    {friendStatus === 'pending_received' && (
                      <>
                        <button
                          type="button"
                          className="social-action"
                          disabled={friendLoading}
                          onClick={() => handleFriendAction('accept')}
                        >
                          {t('feed_moments.profile_visitor.accept_request')}
                        </button>
                        <button
                          type="button"
                          className="social-action"
                          disabled={friendLoading}
                          onClick={() => handleFriendAction('reject')}
                        >
                          {t('feed_moments.profile_visitor.decline_request')}
                        </button>
                      </>
                    )}

                    {friendStatus === 'pending_sent' && (
                      <button
                        type="button"
                        className="social-action"
                        disabled={friendLoading}
                        onClick={() => handleFriendAction('cancel')}
                      >
                        {t('feed_moments.profile_visitor.cancel_request')}
                      </button>
                    )}

                    {userOwnRoomId && (
                      <button
                        type="button"
                        onClick={() => navigate(`/rooms/${userOwnRoomId}`)}
                        className="group flex flex-col items-center gap-1.5"
                      >
                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-500 shadow-sm transition group-hover:bg-amber-600">
                          <Home className="h-5 w-5 text-white" />
                        </div>
                        <span className="text-[11px] font-bold text-gray-600 dark:text-slate-300">
                          {t('feed_moments.profile_visitor.action_room')}
                        </span>
                      </button>
                    )}

                    {friendStatus === 'friends' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!activeRoom?.success) return;
                          if (
                            window.confirm(
                              t('feed_moments.profile_visitor.track_join_confirm', {
                                name: profile.name,
                                room:
                                  activeRoom.room_title ||
                                  t('feed_moments.profile_visitor.room_fallback'),
                              })
                            )
                          ) {
                            navigate(`/rooms/${activeRoom.room_id}`);
                          }
                        }}
                        disabled={!activeRoom?.success}
                        className="group flex flex-col items-center gap-1.5 disabled:cursor-not-allowed"
                      >
                        <div
                          className={cn(
                            'flex h-11 w-11 items-center justify-center rounded-full shadow-sm transition',
                            activeRoom?.success
                              ? 'animate-pulse bg-cyan-600 group-hover:bg-cyan-700'
                              : 'bg-gray-300 dark:bg-slate-700'
                          )}
                        >
                          <Navigation className="h-5 w-5 text-white" />
                        </div>
                        <span className="text-[11px] font-bold text-gray-600 dark:text-slate-300">
                          {t('feed_moments.profile_visitor.action_track')}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Details */}
        <div className="visitor-content mx-auto mt-6 px-4">
          {(profile.occupation || profile.gender) && (
            <div className="mb-5 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
              <div className="grid grid-cols-2 gap-4">
                {profile.occupation && (
                  <div className="rounded-2xl border border-gray-100 bg-gray-50/50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-400">
                      {t('feed_moments.profile_visitor.occupation_label')}
                    </p>
                    <p className="flex items-center gap-2 text-sm font-bold text-gray-800 dark:text-slate-100">
                      <Briefcase className="h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                      <span>{profile.occupation}</span>
                    </p>
                  </div>
                )}
                {profile.gender && (
                  <div className="rounded-2xl border border-gray-100 bg-gray-50/50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-400">
                      {t('feed_moments.profile_visitor.gender_label')}
                    </p>
                    <p className="flex items-center gap-2 text-sm font-bold text-gray-800 dark:text-slate-100">
                      <span
                        className={cn(
                          'inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white',
                          profile.gender?.toLowerCase() === 'male'
                            ? 'bg-blue-500'
                            : profile.gender?.toLowerCase() === 'female'
                              ? 'bg-pink-500'
                              : 'bg-gray-400'
                        )}
                      >
                        {profile.gender?.toLowerCase() === 'male'
                          ? '♂'
                          : profile.gender?.toLowerCase() === 'female'
                            ? '♀'
                            : '?'}
                      </span>{' '}
                      {genderLabel}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Interests */}
          {Array.isArray(profile.interests) && profile.interests.length > 0 && (
            <div className="mb-5 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
              <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-slate-400">
                {t('feed_moments.profile_visitor.interests_label')}
              </p>
              <div className="flex flex-wrap gap-2.5">
                {profile.interests.map((interest, i) => (
                  <span
                    key={i}
                    className="cursor-default rounded-full border border-indigo-100/50 bg-gradient-to-r from-indigo-50 to-purple-50 px-4 py-1.5 text-xs font-bold text-indigo-700 shadow-sm transition-all hover:scale-105 hover:shadow dark:border-indigo-800/70 dark:from-indigo-950/70 dark:to-purple-950/70 dark:text-indigo-200"
                  >
                    {interest}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Tabs */}
          <div
            className="visitor-profile-tabs mb-5 flex gap-2 overflow-x-auto rounded-2xl border border-gray-100 bg-white p-1.5 shadow-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden dark:border-slate-800 dark:bg-slate-900"
            aria-label={t('feed_moments.profile_visitor.profile_sections_aria')}
          >
            {tabs
              .filter(
                (tab) =>
                  sectionDisplay(
                    sectionAccess,
                    tab.key === 'moments' || tab.key === 'stories' || tab.key === 'episodes'
                      ? 'videos'
                      : tab.key
                  ) !== 'hidden'
              )
              .map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={activeTab === tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    'shrink-0 flex-1 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-bold transition-all duration-300',
                    activeTab === tab.key
                      ? 'scale-[1.02] bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-md shadow-rose-200 dark:shadow-none'
                      : 'text-gray-500 hover:bg-gray-50 hover:text-gray-800 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  )}
                >
                  {tab.label}
                </button>
              ))}
          </div>

          {/* Tab Content */}
          <div className="animate-in fade-in slide-in-from-bottom-2 duration-500">
            {activeTab === 'posts' &&
              (socialApiEnabled ? (
                <ProfileSection
                  profileId={profile.profile_id}
                  section="posts"
                />
              ) : (
                <UserWall
                  profileId={profile.profile_id}
                  userId={profile.id}
                  isOwner={isOwnProfile}
                  repostMode="original"
                />
              ))}

            {activeTab === 'reposts' && (
              <UserWall
                profileId={profile.profile_id}
                userId={profile.id}
                isOwner={isOwnProfile}
                repostMode="reposts"
              />
            )}

            {activeTab === 'moments' && (
              <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <ProfileStoryVideos
                  profileId={profile.profile_id}
                  userId={profile.id}
                  contentKind="moment"
                  isOwner={isOwnProfile}
                />
              </div>
            )}

            {activeTab === 'stories' && (
              <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <ProfileStoryVideos
                  profileId={profile.profile_id}
                  userId={profile.id}
                  contentKind="story"
                  isOwner={isOwnProfile}
                />
              </div>
            )}

            {activeTab === 'episodes' && (
              <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <ProfileEpisodeAlbums userId={profile.id} isOwner={isOwnProfile} />
              </div>
            )}

            {activeTab === 'photos' && (
              <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                {socialApiEnabled ? (
                  <ProfileSection
                    profileId={profile.profile_id}
                    section="photos"
                  />
                ) : photosLoading ? (
                  <p role="status">
                    {t('feed_moments.profile_visitor.loading_photos')}
                  </p>
                ) : photosError ? (
                  <p role="alert">
                    {t('feed_moments.profile_visitor.unable_to_load_photos', {
                      error: photosError,
                    })}
                  </p>
                ) : (
                  <div className="space-y-4">
                    {photoAlbums.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedVisitorAlbumId('all')}
                          className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                            selectedVisitorAlbumId === 'all'
                              ? 'border-rose-500 bg-rose-500 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {i18n.language?.startsWith('ar') ? 'كل الصور' : 'All Photos'} ({photos.length})
                        </button>
                        {photoAlbums.map((alb) => {
                          const cnt = photos.filter((p) => p.album_id === alb.id).length;
                          const active = selectedVisitorAlbumId === alb.id;
                          return (
                            <button
                              key={alb.id}
                              type="button"
                              onClick={() => setSelectedVisitorAlbumId(alb.id)}
                              className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                                active
                                  ? 'border-rose-500 bg-rose-500 text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {alb.title} ({cnt})
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <PhotoGallery
                      userId={profile.id}
                      photos={(selectedVisitorAlbumId === 'all'
                        ? photos
                        : photos.filter((p) => p.album_id === selectedVisitorAlbumId)
                      ).map((photo) => photo.url)}
                      isOwner={false}
                    />
                  </div>
                )}
              </div>
            )}

            {activeTab === 'videos' &&
              (socialApiEnabled ? (
                <ProfileSection
                  profileId={profile.profile_id}
                  section="videos"
                />
              ) : (
                <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <UserWall
                    profileId={profile.profile_id}
                    userId={profile.id}
                    isOwner={isOwnProfile}
                    initialFilter="video"
                    repostMode="original"
                  />
                </div>
              ))}

            {['saved', 'liked'].includes(activeTab) && (
              <ProfileSection
                key={activeTab}
                profileId={profile.profile_id}
                section={activeTab}
              />
            )}

            {activeTab === 'achievements' && (
              <ProfileChampionshipAchievements
                userId={profile?.id}
                isOwnProfile={Boolean(currentUser?.id && profile?.id === currentUser.id)}
                hiddenByPrivacy={Boolean(
                  socialApiEnabled && sectionDisplay(sectionAccess, 'achievements') === 'hidden'
                )}
              />
            )}
          </div>
        </div>

        {/* Gift Panel */}
        {showGiftPanel && profile && (
          <div className="fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
            <div className="max-h-[75vh] w-full overflow-y-auto rounded-t-[2.5rem] bg-white shadow-2xl animate-in slide-in-from-bottom-full duration-300 dark:bg-slate-900">
              <React.Suspense fallback={null}>
                <GiftPanel
                  recipientId={profile.id}
                  recipientName={profile.name}
                  onClose={() => setShowGiftPanel(false)}
                  onGiftSent={handleGiftSent}
                />
              </React.Suspense>
            </div>
          </div>
        )}

        {/* Unfollow Confirmation Dialog */}
        <AlertDialog open={showUnfollowConfirm} onOpenChange={setShowUnfollowConfirm}>
          <AlertDialogContent
            dir={isRtl ? 'rtl' : 'ltr'}
            className="max-w-sm rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
          >
            <AlertDialogHeader className="text-start">
              <AlertDialogTitle className="text-slate-900 dark:text-slate-100">
                {t('feed_moments.profile_visitor.unfollow_confirm_title', {
                  defaultValue: 'Unfollow {{name}}?',
                  name: profile.name,
                })}
              </AlertDialogTitle>
              <AlertDialogDescription className="text-slate-600 dark:text-slate-300">
                {t('feed_moments.profile_visitor.unfollow_confirm_desc', {
                  defaultValue: 'Are you sure you want to unfollow {{name}}?',
                  name: profile.name,
                })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="gap-2 sm:justify-end">
              <AlertDialogCancel className="border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700">
                {t('s1.common.cancel')}
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setShowUnfollowConfirm(false);
                  void executeFollowChange(false);
                }}
                className="inline-flex items-center gap-1.5 bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:text-white dark:hover:bg-red-500"
              >
                <UserMinus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {t('feed_moments.profile_visitor.unfollow_confirm_action', {
                    defaultValue: 'Unfollow',
                  })}
                </span>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Report & Invite Modals */}
        <InviteToRoomDialog
          recipient={profile}
          open={showRoomInvite}
          onOpenChange={setShowRoomInvite}
        />
        {showReport && (
          <ReportModal
            isOpen={showReport}
            onClose={() => setShowReport(false)}
            reportedUserId={profile?.id}
            reportedUserName={profile?.name}
          />
        )}
      </div>
    </Layout>
  );
}
