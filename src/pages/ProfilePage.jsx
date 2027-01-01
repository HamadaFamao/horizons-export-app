import useCosmeticAppearance from '@/features/inventory/useCosmeticAppearance';
import { CosmeticAvatar, CosmeticBadge } from '@/features/inventory/CosmeticAppearance';
import usePremiumId from '@/hooks/usePremiumId';
import ProfileIdBadge from '@/components/ProfileIdBadge';
import PersistentProfileCover from '@/components/profile/PersistentProfileCover';
import { PublicProfilePhoto } from '@/components/profile/PublicProfilePhoto';
import PhotoAlbumSection from '@/components/profile/PhotoAlbumSection';
import ProfileStoryVideos from '@/components/profile/ProfileStoryVideos';
import ProfileEpisodeAlbums from '@/components/profile/ProfileEpisodeAlbums';
import FamoEmptyState from '@/components/FamoEmptyState';
import ProfileSocialSummary from '@/components/profile/ProfileSocialSummary';
import VipBadge from '@/components/VipBadge';
import ProfileInventory from '@/features/inventory/ProfileInventory';
import WithdrawalModal from '@/components/agency/WithdrawalModal';
import '@/components/profile/owner-profile.css';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import FamilyHome from '@/components/family/FamilyHome';
import { FamilyEvents } from '@/components/family/FamilyMeetingAnnouncements';
import FamilyStudio from '@/components/family/FamilyStudio';
import FamilyMeetingRoom from '@/components/family/FamilyMeetingRoom';
import FamilyMeetingArchive from '@/components/family/FamilyMeetingArchive';
import FamilyBadge, { FamilyLeaderBadge } from '@/components/family/FamilyBadge';
import RegionalDirectorBadge from '@/components/RegionalDirectorBadge';
import { FAMILY_HQ_PATH, headquartersFamily } from '@/lib/familyHeadquarters';
import { profileWithFamily } from '@/lib/currentFamily';
import { cn } from '@/lib/utils';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useFamilyMeetingSession } from '@/contexts/FamilyMeetingContext';
import { getLevelFromXp } from '@/lib/xpLevelUtils';
import { getLevelStats } from '@/utils/levels';
import { getVipInfo, getVipStyle } from '@/utils/vip';
import { getStaffPresentation } from '@/lib/staffPresentation';
import AgencyChatPage from '@/pages/AgencyChatPage';
import LevelBadge from '@/components/LevelBadge';
import ProfileLocation from '@/components/profile/ProfileLocation';
import { getOnlineStatus } from '@/lib/lastSeenUtils';
import { homePresence } from '@/lib/homeExperience';
import OwnerProfileStats from '@/components/profile/OwnerProfileStats';
import ProfileCollection from '@/components/profile/ProfileCollection';
import ProfileChampionshipAchievements from '@/features/competitions/ProfileChampionshipAchievements';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import UserWall from '@/components/UserWall';
import MediaViewer from '@/components/MediaViewer';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { emitWalletUpdated, fetchEconomyConfig } from '@/lib/economyService';
import { getMyRegionalDivisionPortal } from '@/lib/regionalDivisionService';
import {
  getMyAgencyPendingCounts,
  getMyClientDelegations,
  listMyAdTeamMembershipsAndInvites,
} from '@/lib/dualTrackAgency';
import { useToast } from '@/components/ui/use-toast';
import { useAdminPermissions } from '@/contexts/AdminPermissionsContext';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Backpack,
  Banknote,
  Loader2,
  History,
  Zap,
  Bookmark,
  Heart,
  Grid,
  Image,
  Film,
  Layers,
  Trophy,
  Settings,
  Pencil,
  ShoppingBag,
  Sparkles,
  Clapperboard,
  BadgeCheck,
  Globe,
  Link2,
  Megaphone,
  Briefcase,
  Repeat2,
  User,
  Wallet,
} from 'lucide-react';
import { buildContextReferralOptions, getMyUserReferralHub } from '@/lib/userReferralApi';
import UserReferralPanel from '@/features/crush/UserReferralPanel';

export default function ProfilePage() {
  const { t, i18n } = useTranslation();
  const activeLocale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = activeLocale.toLowerCase().startsWith('ar');
  const isRtl = i18n.dir() === 'rtl';

  const navigate = useNavigate();
  const { hash } = useLocation();
  const [searchParams] = useSearchParams();
  const showHeadquarters = searchParams.get('space') === 'family-hq';
  const showFamilyChat = searchParams.get('space') === 'family-chat';
  const showFamilyManagement = searchParams.get('space') === 'family-management';
  const showStudio = searchParams.get('space') === 'family-studio';
  const showFamilyEvents = searchParams.get('space') === 'family-events';
  const showMeeting = searchParams.get('space') === 'family-meeting';
  const showArchive = searchParams.get('space') === 'family-archive';
  const meetingSessionCtx = useFamilyMeetingSession();
  const {
    user: authUser,
    refreshUserProfile,
    family: currentFamily,
    familyLoading,
    familyError,
    refreshFamily,
  } = useAuth();
  const { toast } = useToast();
  const { staffRole } = useAdminPermissions();

  const fileInputRef = useRef(null);
  const avatarFileInputRef = useRef(null);
  const panelsRef = useRef(null);
  const initialTab = searchParams.get('tab') || 'posts';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [visitedTabs, setVisitedTabs] = useState(() => new Set([initialTab]));

  const handleTabChange = (tab) => {
    panelsRef.current?.querySelectorAll('video').forEach((video) => video.pause());
    setActiveTab(tab);
    setVisitedTabs((previous) =>
      previous.has(tab) ? previous : new Set([...previous, tab])
    );
  };

  const [baseProfile, setProfile] = useState(null);
  const profile = useMemo(
    () => profileWithFamily(baseProfile, currentFamily),
    [baseProfile, currentFamily]
  );
  const activeMeetingFamily = useMemo(
    () => (showMeeting ? headquartersFamily(profile) : null),
    [showMeeting, profile]
  );

  useEffect(() => {
    if (!showMeeting || !activeMeetingFamily?.id || !meetingSessionCtx) return;
    if (
      meetingSessionCtx.session?.family?.id !== activeMeetingFamily.id ||
      meetingSessionCtx.minimized
    ) {
      meetingSessionCtx.openMeeting(activeMeetingFamily);
    }
  }, [showMeeting, activeMeetingFamily, meetingSessionCtx]);
  const premiumIdentity = usePremiumId(profile?.id);
  const appearanceMap = useCosmeticAppearance({
    surface: 'profile',
    contextId: authUser?.id,
    targets: [authUser?.id],
    enabled: profile?.id === authUser?.id,
  });
  const cosmeticAppearance = appearanceMap[authUser?.id];
  const [galleryPhotos, setGalleryPhotos] = useState([]);
  const [galleryAlbums, setGalleryAlbums] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorKey, setErrorKey] = useState(null);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [uploadErrorKey, setUploadErrorKey] = useState(null);
  const [settingProfilePhoto, setSettingProfilePhoto] = useState(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [isRechargeAgent, setIsRechargeAgent] = useState(false);
  const [agentPendingPayoutsCount, setAgentPendingPayoutsCount] = useState(0);
  const [pendingDelegationsCount, setPendingDelegationsCount] = useState(0);
  const [pendingAdTeamInvitesCount, setPendingAdTeamInvitesCount] = useState(0);
  const [agencyPendingCount, setAgencyPendingCount] = useState(0);
  const [hasDivisionAccess, setHasDivisionAccess] = useState(false);
  const [divisionBadge, setDivisionBadge] = useState(null);

  // Conversion & Quick Panel States
  const [isConvertModalOpen, setIsConvertModalOpen] = useState(false);
  const [conversionAmount, setConversionAmount] = useState('');
  const [isConverting, setIsConverting] = useState(false);
  const [gemsPer1000, setGemsPer1000] = useState(600);
  const [activeQuickSection, setActiveQuickSection] = useState(null); // null | 'about' | 'wallet'
  const [isBagModalOpen, setIsBagModalOpen] = useState(false);
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);
  const [referralHub, setReferralHub] = useState(null);
  const [referralHubLoading, setReferralHubLoading] = useState(false);
  const [isReferralModalOpen, setIsReferralModalOpen] = useState(false);

  const profileTabs = useMemo(
    () => [
      { key: 'posts', label: t('feed_moments.profile_owner.tab_posts'), icon: Grid },
      {
        key: 'reposts',
        label: t('feed_moments.profile_owner.tab_reposts', {
          defaultValue: isAr ? 'إعادة النشر' : 'Reposts',
        }),
        icon: Repeat2,
      },
      { key: 'moments', label: t('feed_moments.profile_owner.tab_moments'), icon: Clapperboard },
      { key: 'stories', label: t('feed_moments.profile_owner.tab_stories'), icon: Sparkles },
      { key: 'photos', label: t('feed_moments.profile_owner.tab_photos'), icon: Image },
      { key: 'videos', label: t('feed_moments.profile_owner.tab_videos'), icon: Film },
      {
        key: 'episodes',
        label: isAr ? 'ألبومات الحلقات' : 'Episode Albums',
        icon: Layers,
      },
      { key: 'saved', label: t('feed_moments.profile_owner.tab_saved'), icon: Bookmark },
      { key: 'liked', label: t('feed_moments.profile_owner.tab_liked'), icon: Heart },
      { key: 'achievements', label: t('feed_moments.profile_owner.tab_achievements'), icon: Trophy },
    ],
    [t, isAr]
  );

  useEffect(() => {
    let mounted = true;
    const fetchProfile = async () => {
      try {
        setLoading(true);
        setErrorKey(null);

        if (!authUser?.id) {
          setErrorKey('feed_moments.profile_owner.err_not_authenticated');
          setLoading(false);
          return;
        }

        const { data: profileData, error: profileError } = await supabase
          .from('v_user_profile_with_wallet')
          .select('*')
          .eq('id', authUser.id)
          .single();

        if (!mounted) return;

        if (profileError || !profileData) {
          setErrorKey('feed_moments.profile_owner.err_load_profile');
          setLoading(false);
          return;
        }

        setProfile(profileData);

        const { data: raData } = await supabase
          .from('recharge_agents')
          .select('id')
          .eq('user_id', authUser.id)
          .eq('is_active', true)
          .maybeSingle();
        if (!mounted) return;
        setIsRechargeAgent(!!raData);
        if (raData) {
          try {
            const { data: assignedSplits } = await supabase.rpc('get_recharge_agent_assigned_splits');
            if (mounted) {
              setAgentPendingPayoutsCount(
                (assignedSplits || []).filter((s) => s.status === 'approved').length
              );
            }
          } catch {
            /* ignore badge count error */
          }
        } else {
          setAgentPendingPayoutsCount(0);
        }

        // Best-effort pending Ad Agency delegation & team invite badges
        Promise.allSettled([
          getMyClientDelegations(),
          listMyAdTeamMembershipsAndInvites(),
          getMyAgencyPendingCounts(),
        ]).then(([delRes, teamRes, agRes]) => {
          if (!mounted) return;
          if (delRes.status === 'fulfilled') {
            const list = Array.isArray(delRes.value?.delegations) ? delRes.value.delegations : [];
            setPendingDelegationsCount(list.filter((d) => d.status === 'pending').length);
          }
          if (teamRes.status === 'fulfilled') {
            const list = Array.isArray(teamRes.value?.pending_invites) ? teamRes.value.pending_invites : [];
            setPendingAdTeamInvitesCount(list.length);
          }
          if (agRes.status === 'fulfilled') {
            setAgencyPendingCount(Number(agRes.value?.total || 0));
          }
        });

        setLoading(false);
      } catch {
        if (!mounted) return;
        setErrorKey('feed_moments.profile_owner.err_unexpected');
        setLoading(false);
      }
    };

    fetchProfile();
    return () => {
      mounted = false;
    };
  }, [authUser?.id]);

  useEffect(() => {
    if (!authUser?.id) return;
    const syncWallet = async () => {
      try {
        const { data: walletRow } = await supabase
          .from('v_user_profile_with_wallet')
          .select('gems, coins, gems_on_hold')
          .eq('id', authUser.id)
          .maybeSingle();
        if (walletRow) {
          setProfile((prev) => (prev ? { ...prev, ...walletRow } : prev));
        }
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('famo-wallet-updated', syncWallet);
    return () => window.removeEventListener('famo-wallet-updated', syncWallet);
  }, [authUser?.id]);

  const loadReferralHub = async (silent = true) => {
    if (!authUser?.id) return;
    if (!silent) setReferralHubLoading(true);
    try {
      const res = await getMyUserReferralHub();
      if (res?.success) setReferralHub(res);
    } catch {
      // Hidden unless admin-enabled
    } finally {
      if (!silent) setReferralHubLoading(false);
    }
  };

  useEffect(() => {
    if (!authUser?.id) {
      setReferralHub(null);
      return;
    }
    void loadReferralHub(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.id]);

  useEffect(() => {
    let active = true;
    if (!authUser?.id) {
      setHasDivisionAccess(false);
      return () => {
        active = false;
      };
    }
    getMyRegionalDivisionPortal()
      .then((res) => {
        if (!active) return;
        const ok = Boolean(res?.has_access);
        setHasDivisionAccess(ok);
        setDivisionBadge(
          ok && res?.division
            ? {
                has_badge: true,
                role: res.my_role || 'director',
                division_id: res.division.id,
                division_name: res.division.name,
                division_slug: res.division.slug,
                region_code: res.division.region_code,
              }
            : null
        );
      })
      .catch(() => {
        if (active) {
          setHasDivisionAccess(false);
          setDivisionBadge(null);
        }
      });
    return () => {
      active = false;
    };
  }, [authUser?.id]);

  useEffect(() => {
    const fetchGalleryPhotos = async () => {
      try {
        if (!authUser?.id) {
          setGalleryPhotos([]);
          setGalleryAlbums([]);
          return;
        }
        const [photosRes, albumsRes] = await Promise.all([
          supabase
            .from('photos')
            .select('*')
            .eq('user_id', authUser.id)
            .order('created_at', { ascending: false }),
          supabase
            .from('photo_albums')
            .select('*')
            .eq('user_id', authUser.id)
            .order('created_at', { ascending: false }),
        ]);

        if (photosRes.error) throw photosRes.error;
        setGalleryPhotos(photosRes.data || []);
        setGalleryAlbums(albumsRes.error ? [] : albumsRes.data || []);
      } catch {
        setGalleryPhotos([]);
        setGalleryAlbums([]);
      }
    };
    fetchGalleryPhotos();
  }, [authUser?.id]);

  const handleAddPhotosClick = () => {
    fileInputRef.current?.click();
  };

  const handleAvatarFileSelect = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !authUser?.id) return;
    if (!file.type.startsWith('image/')) {
      toast({
        title: t('feed_moments.profile_owner.choose_image_title'),
        description: t('feed_moments.profile_owner.choose_image_desc'),
        variant: 'destructive',
      });
      return;
    }
    setUploadingAvatar(true);
    try {
      const extension =
        file.name
          .split('.')
          .pop()
          ?.replace(/[^a-zA-Z0-9]/g, '') || 'jpg';
      const filePath = `photos/${authUser.id}/avatar-${crypto.randomUUID()}.${extension}`;
      const { error: storageError } = await supabase.storage
        .from('profile-photos')
        .upload(filePath, file, { contentType: file.type, upsert: false });
      if (storageError) throw storageError;
      const { data } = supabase.storage
        .from('profile-photos')
        .getPublicUrl(filePath);
      const avatarUrl = data?.publicUrl;
      if (!avatarUrl) {
        throw new Error(t('feed_moments.profile_owner.err_image_url_unavailable'));
      }
      const { error: profileError } = await supabase
        .from('profiles')
        .update({ avatar_url: avatarUrl })
        .eq('id', authUser.id);
      if (profileError) throw profileError;
      setProfile((previous) =>
        previous ? { ...previous, avatar_url: avatarUrl } : previous
      );
      try {
        const { data: pubRes } = await supabase.rpc('publish_avatar_update_post', {
          p_avatar_url: avatarUrl,
        });
        if (pubRes?.photo_id) {
          setGalleryPhotos((prev) => {
            if (prev.some((p) => p.id === pubRes.photo_id || p.url === avatarUrl)) {
              return prev.map((p) =>
                p.id === pubRes.photo_id
                  ? { ...p, is_primary: true, linked_post_id: pubRes.post_id || p.linked_post_id }
                  : { ...p, is_primary: false }
              );
            }
            return [
              {
                id: pubRes.photo_id,
                user_id: authUser.id,
                url: avatarUrl,
                is_public: true,
                visibility: 'public',
                is_primary: true,
                linked_post_id: pubRes.post_id || null,
                created_at: new Date().toISOString(),
              },
              ...prev.map((p) => ({ ...p, is_primary: false })),
            ];
          });
        }
        window.dispatchEvent(new CustomEvent('famo-wall-refresh'));
      } catch {
        /* avatar update still succeeded */
      }
      await refreshUserProfile(authUser.id);
      toast({ title: t('feed_moments.profile_owner.photo_updated_toast') });
    } catch (err) {
      toast({
        title: t('feed_moments.profile_owner.photo_update_failed_title'),
        description: err?.message || t('feed_moments.profile_owner.try_again'),
        variant: 'destructive',
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleFileSelect = async (event) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    try {
      setUploadingPhotos(true);
      setUploadErrorKey(null);

      const uploadedPhotosData = [];

      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const fileExt = file.name.split('.').pop();
        const fileName = `${authUser.id}-${Date.now()}-${i}.${fileExt}`;
        const filePath = `photos/${authUser.id}/${fileName}`;

        const { error: uploadErr } = await supabase.storage
          .from('profile-photos')
          .upload(filePath, file);

        if (uploadErr) continue;

        const { data: publicUrlData } = supabase.storage
          .from('profile-photos')
          .getPublicUrl(filePath);

        if (publicUrlData?.publicUrl) {
          uploadedPhotosData.push({
            url: publicUrlData.publicUrl,
            file_path: filePath,
          });
        }
      }

      if (uploadedPhotosData.length === 0) {
        setUploadErrorKey('feed_moments.profile_owner.err_no_photos_uploaded');
        setUploadingPhotos(false);
        return;
      }

      const { data: insertedPhotos, error: insertError } = await supabase
        .from('photos')
        .insert(
          uploadedPhotosData.map((photo) => ({
            user_id: authUser.id,
            url: photo.url,
            is_public: true,
            is_primary: false,
          }))
        )
        .select('*');

      if (insertError) throw insertError;

      setGalleryPhotos((prev) => [...(insertedPhotos || []), ...prev]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setUploadingPhotos(false);
    } catch {
      setUploadErrorKey('feed_moments.profile_owner.err_uploading_photos');
      setUploadingPhotos(false);
    }
  };

  const handleSetProfilePhoto = async (photoUrl) => {
    try {
      setSettingProfilePhoto(photoUrl);
      await supabase
        .from('profiles')
        .update({ avatar_url: photoUrl })
        .eq('id', authUser.id);
      setProfile((prev) => (prev ? { ...prev, avatar_url: photoUrl } : prev));
      setSettingProfilePhoto(null);
    } catch {
      setSettingProfilePhoto(null);
    }
  };

  const handleDeletePhoto = async (photoId, photoUrl) => {
    try {
      const isDeletingActiveAvatar = profile?.avatar_url === photoUrl;
      const replacementPhoto = isDeletingActiveAvatar
        ? galleryPhotos.find((p) => p.id !== photoId && p.url)
        : null;

      if (isDeletingActiveAvatar && !replacementPhoto) {
        toast({
          title: isAr
            ? 'لا يمكن حذف صورة البروفايل الوحيدة'
            : 'Cannot delete your only profile photo',
          description: isAr
            ? 'يرجى رفع أو اختيار صورة أخرى لحسابك أولاً قبل حذف هذه الصورة.'
            : 'Please upload or select another profile photo first before deleting this one.',
          variant: 'destructive',
        });
        return;
      }

      if (!window.confirm(t('feed_moments.profile_owner.delete_photo_confirm'))) {
        return;
      }

      const { data: rpcData, error: rpcError } = await supabase.rpc('delete_album_photo', {
        p_photo_id: photoId,
      });
      if (rpcError || rpcData?.success === false) {
        const errCode = rpcData?.error || rpcError?.message || '';
        if (errCode === 'cannot_delete_sole_profile_photo') {
          toast({
            title: isAr
              ? 'لا يمكن حذف صورة البروفايل الوحيدة'
              : 'Cannot delete your only profile photo',
            description: isAr
              ? 'يرجى رفع أو اختيار صورة أخرى لحسابك أولاً قبل حذف هذه الصورة.'
              : 'Please upload or select another profile photo first before deleting this one.',
            variant: 'destructive',
          });
          return;
        }
        throw new Error(errCode || 'delete_failed');
      }

      setGalleryPhotos((prev) => prev.filter((p) => p.id !== photoId));

      if (rpcData?.new_avatar_url) {
        setProfile((prev) => (prev ? { ...prev, avatar_url: rpcData.new_avatar_url } : prev));
        refreshUserProfile(authUser.id);
      } else if (isDeletingActiveAvatar && replacementPhoto?.url) {
        setProfile((prev) => (prev ? { ...prev, avatar_url: replacementPhoto.url } : prev));
        refreshUserProfile(authUser.id);
      }
    } catch {
      toast({
        title: isAr ? 'تعذر حذف الصورة' : 'Could not delete photo',
        variant: 'destructive',
      });
    }
  };

  const handleProfileUpdate = (updates) => {
    setProfile((prev) => ({ ...prev, ...updates }));
    refreshUserProfile(authUser?.id);
    refreshFamily();
  };

  const handleConversionClick = async () => {
    if ((profile?.gems || 0) < 1000) return;
    try {
      const cfg = await fetchEconomyConfig();
      if (cfg?.gems_to_coins_per_1000) {
        setGemsPer1000(Number(cfg.gems_to_coins_per_1000));
      }
    } catch {
      /* default 600 */
    }
    setConversionAmount('1000');
    setIsConvertModalOpen(true);
  };

  const handleConvertConfirm = async () => {
    const gemsToConvert = parseInt(conversionAmount, 10);
    if (
      Number.isNaN(gemsToConvert) ||
      gemsToConvert < 1000 ||
      gemsToConvert % 10 !== 0
    ) {
      return;
    }

    try {
      setIsConverting(true);
      const { data, error: rpcError } = await supabase.rpc(
        'convert_gems_to_coins',
        {
          p_gems_to_convert: gemsToConvert,
        }
      );
      if (rpcError) throw rpcError;

      if (data && data.success) {
        toast({
          title: t('feed_moments.profile_owner.conversion_success_title'),
          description: t('feed_moments.profile_owner.conversion_success_desc', {
            gems: Number(data.gems_spent || 0).toLocaleString(activeLocale),
            coins: Number(data.coins_added || 0).toLocaleString(activeLocale),
          }),
        });

        setProfile((prev) => ({
          ...prev,
          gems: (prev.gems || 0) - data.gems_spent,
          coins: (prev.coins || 0) + data.coins_added,
        }));

        emitWalletUpdated();
        await refreshUserProfile(authUser.id);
        setIsConvertModalOpen(false);
      }
    } catch (err) {
      toast({
        title: t('feed_moments.profile_owner.conversion_failed_title'),
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setIsConverting(false);
    }
  };

  if (
    loading ||
    familyLoading ||
    (baseProfile && baseProfile.id !== authUser?.id)
  ) {
    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="flex min-h-screen items-center justify-center bg-gray-50"
      >
        <p className="text-gray-600">
          {t('feed_moments.profile_owner.loading_profile')}
        </p>
      </div>
    );
  }

  if (errorKey || !profile) {
    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="flex min-h-screen items-center justify-center bg-gray-50"
      >
        <p className="font-semibold text-red-600">
          {errorKey
            ? t(errorKey)
            : t('feed_moments.profile_owner.err_profile_not_found')}
        </p>
      </div>
    );
  }

  const displayLevel = profile?.xp
    ? getLevelFromXp(profile.xp)?.currentLevel
    : profile?.level || 1;
  const rawOnlineStatus = getOnlineStatus(profile);
  const localizedPresence = homePresence(
    { last_seen: profile.last_seen || profile.last_seen_at },
    Date.now(),
    activeLocale
  );
  const onlineStatusText = rawOnlineStatus.isOnline
    ? t('feed_moments.presence.online_now')
    : localizedPresence.text;

  const staffPresentation = getStaffPresentation(profile);
  const vipInfo = staffPresentation ? { isVip: false } : getVipInfo(profile);
  const vipStyle = getVipStyle(staffPresentation ? null : profile?.vip_number);
  const canManagePhotos = Boolean(
    authUser?.id && profile?.id && authUser.id === profile.id
  );
  const interests = Array.isArray(profile?.interests) ? profile.interests : [];
  const levelStats =
    profile?.xp !== undefined ? getLevelStats(profile.xp) : null;

  const genderLabel =
    profile.gender?.toLowerCase() === 'male'
      ? t('feed_moments.profile_owner.gender_male')
      : profile.gender?.toLowerCase() === 'female'
        ? t('feed_moments.profile_owner.gender_female')
        : profile.gender;

  const family = headquartersFamily(profile);
  if (
    familyError &&
    (showArchive ||
      showFamilyEvents ||
      showMeeting ||
      showStudio ||
      showHeadquarters ||
      showFamilyChat ||
      showFamilyManagement)
  ) {
    return (
      <div dir={isRtl ? 'rtl' : 'ltr'} className="p-8 text-center">
        <p role="alert">{familyError}</p>
        <Button onClick={refreshFamily}>
          {t('feed_moments.profile_owner.retry_btn')}
        </Button>
      </div>
    );
  }
  if (showFamilyEvents) return <FamilyEvents family={family} />;
  if (showFamilyChat) return <AgencyChatPage />;
  if (
    showFamilyManagement ||
    (!showHeadquarters && hash === '#owner-agency-tools')
  ) {
    return <Navigate to={`${FAMILY_HQ_PATH}#hq-family`} replace />;
  }
  if (showStudio) return <FamilyStudio family={family} />;
  if (showMeeting) {
    if (family && meetingSessionCtx) {
      return <div className="min-h-screen bg-slate-950" />;
    }
    return <FamilyMeetingRoom family={family} />;
  }
  if (showArchive) return <FamilyMeetingArchive key={family?.id} family={family} />;
  if (showHeadquarters) {
    return (
      <FamilyHome
        family={family}
        profile={profile}
        onProfileUpdate={handleProfileUpdate}
        isRechargeAgent={isRechargeAgent}
        agentPendingPayoutsCount={agentPendingPayoutsCount}
      />
    );
  }

  const parsedConvertGems = parseInt(conversionAmount, 10);
  const expectedCoins =
    parsedConvertGems >= 1000
      ? Math.floor((parsedConvertGems * Math.min(750, Math.max(100, gemsPer1000))) / 1000)
      : 0;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="owner-profile min-h-screen bg-gray-50 pb-20"
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*"
        onChange={handleFileSelect}
        className="hidden"
      />
      <input
        ref={avatarFileInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarFileSelect}
        className="hidden"
      />

      <main className="owner-profile__main">
        <section
          aria-label={t('feed_moments.profile_owner.your_profile_aria')}
          className="owner-profile__header"
        >
          <PersistentProfileCover
            key={`${profile.id}:${authUser?.id}`}
            userId={profile.id}
            actorId={authUser?.id}
            fallback={
              <div className="owner-profile__cover" aria-hidden="true">
                <span>FAMO</span>
                <div className="owner-profile__orbit" />
              </div>
            }
          />
          <div className="owner-profile__header-body">
            <div className="owner-profile__identity">
              <div className="relative shrink-0 self-start">
                <CosmeticAvatar appearance={cosmeticAppearance}>
                  <PublicProfilePhoto
                    userId={profile.id}
                    actorId={authUser?.id}
                    name={profile.name}
                  >
                    <img
                      src={profile.avatar_url || '/default-avatar.svg'}
                      alt={
                        profile.name ||
                        t('feed_moments.profile_owner.your_avatar_alt')
                      }
                      data-vip-tier={vipInfo.isVip ? vipInfo.tier : undefined}
                      className={cn(
                        'famo-identity-avatar owner-profile__avatar h-24 w-24 rounded-full border-4 border-white object-cover shadow-lg sm:h-28 sm:w-28',
                        vipStyle.avatarRingClassName
                      )}
                      onError={(event) => {
                        if (
                          !event.currentTarget.src.endsWith(
                            '/default-avatar.svg'
                          )
                        ) {
                          event.currentTarget.src = '/default-avatar.svg';
                        }
                      }}
                    />
                  </PublicProfilePhoto>
                </CosmeticAvatar>
                <button
                  type="button"
                  onClick={() => avatarFileInputRef.current?.click()}
                  aria-label={
                    uploadingAvatar
                      ? t('feed_moments.profile_owner.uploading_profile_photo_aria')
                      : t('feed_moments.profile_owner.change_profile_photo_aria')
                  }
                  disabled={uploadingAvatar}
                  className="owner-profile__avatar-edit absolute bottom-0 end-0 rounded-full border-2 border-white bg-rose-500 p-2 text-white shadow-sm hover:bg-rose-600 disabled:opacity-60"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-sky-600 dark:text-cyan-400">
                      {t('feed_moments.profile_owner.my_profile_kicker')}
                    </p>
                    <h1 className="break-words text-2xl font-extrabold tracking-tight text-gray-900 sm:text-3xl flex flex-wrap items-center gap-2">
                      <span>
                        {profile.name}
                        {profile.age ? (
                          <span className="font-medium text-gray-400">
                            , {profile.age}
                          </span>
                        ) : (
                          ''
                        )}
                      </span>
                      <VerifiedCheckBadge verified={Boolean(profile.verified)} size="md" tone="light" />
                    </h1>
                    {profile.username && profile.username !== profile.name && (
                      <p className="mt-1 break-all text-sm text-gray-500">
                        @{profile.username}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <CosmeticBadge appearance={cosmeticAppearance} />
                  {profile.verified && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700">
                      <BadgeCheck className="h-3.5 w-3.5 text-sky-500" />
                      {t('phase6.kyc.verified_badge_label', { defaultValue: 'Verified Account' })}
                      {profile.verified_until && (
                        <span className="text-[10px] text-sky-600/80 ms-1">
                          ({new Date(profile.verified_until).toLocaleDateString()})
                        </span>
                      )}
                    </span>
                  )}
                  {!staffPresentation && (
                    <LevelBadge level={displayLevel} size="sm" showName />
                  )}
                  {staffRole && (
                    <span
                      className={cn(
                        'rounded-full border px-3 py-1 text-xs font-semibold',
                        staffRole === 'manager'
                          ? 'border-purple-200 bg-purple-100 text-purple-800'
                          : staffRole === 'admin'
                            ? 'border-red-200 bg-red-100 text-red-800'
                            : 'border-blue-200 bg-blue-100 text-blue-800'
                      )}
                    >
                      🛡️{' '}
                      {staffRole === 'manager'
                        ? t('feed_moments.profile_owner.role_manager')
                        : staffRole === 'admin'
                          ? t('feed_moments.profile_owner.role_admin')
                          : t('feed_moments.profile_owner.role_moderator')}
                    </span>
                  )}
                  {vipInfo.isVip && (
                    <VipBadge
                      tier={vipInfo.tier}
                      title={vipInfo.expiresLabel || undefined}
                    />
                  )}
                  <span className="inline-flex items-center gap-1.5 text-xs text-gray-500">
                    <span
                      className={cn(
                        'h-2 w-2 rounded-full',
                        rawOnlineStatus.isOnline
                          ? 'bg-emerald-500'
                          : 'bg-gray-300'
                      )}
                    />
                    {onlineStatusText}
                  </span>
                </div>
                {vipInfo.isVip && vipInfo.expiresLabel && (
                  <p className="mt-2 text-xs text-gray-400">
                    {vipInfo.expiresLabel}
                  </p>
                )}
                {(currentFamily || divisionBadge) && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {divisionBadge && <RegionalDirectorBadge badge={divisionBadge} clickable />}
                    {currentFamily && (
                      <FamilyBadge
                        name={currentFamily.name}
                        headquarters
                        pendingCount={agencyPendingCount}
                      />
                    )}
                    {currentFamily?.isLeader && (
                      <FamilyLeaderBadge agencyType={currentFamily.agencyType} />
                    )}
                  </div>
                )}
                {(pendingDelegationsCount > 0 || pendingAdTeamInvitesCount > 0) && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {pendingDelegationsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => navigate('/ads?tab=delegations')}
                        className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-bold text-red-700 hover:bg-red-100 transition dark:border-red-800/60 dark:bg-red-950/50 dark:text-red-200"
                      >
                        <Megaphone className="h-3.5 w-3.5" />
                        <span>{isAr ? 'طلبات تفويض إعلانية' : 'Ad Delegation Requests'}</span>
                        <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold animate-pulse">
                          {pendingDelegationsCount}
                        </span>
                      </button>
                    )}
                    {pendingAdTeamInvitesCount > 0 && (
                      <button
                        type="button"
                        onClick={() => navigate('/profile?space=family-hq#ad-team-invites')}
                        className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 hover:bg-amber-100 transition dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200"
                      >
                        <Briefcase className="h-3.5 w-3.5" />
                        <span>{isAr ? 'دعوات فريق إعلانات' : 'Ad Team Invites'}</span>
                        <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold animate-pulse">
                          {pendingAdTeamInvitesCount}
                        </span>
                      </button>
                    )}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <ProfileIdBadge
                    originalId={profile.profile_id}
                    identity={premiumIdentity}
                  />
                  <ProfileLocation profile={profile} />
                  {genderLabel && (
                    <span className="rounded-full border border-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600">
                      {genderLabel}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="owner-profile__actions mt-6 flex flex-wrap gap-2 border-t border-gray-100 pt-5">
              <Button
                onClick={() => navigate('/profile/edit')}
                className="rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-sm shadow-rose-200 hover:opacity-90"
              >
                <Pencil className="me-2 h-4 w-4" />
                {t('feed_moments.profile_owner.edit_profile')}
              </Button>
              <button
                type="button"
                onClick={() => navigate('/settings')}
                aria-label={t('feed_moments.profile_owner.settings_aria')}
                className="rounded-xl bg-gray-50 p-2.5 text-gray-500 hover:bg-gray-100"
              >
                <Settings className="h-5 w-5" />
              </button>
            </div>
          </div>
        </section>

        <div className="owner-profile__body">
          <aside
            className="owner-profile__sidebar"
            aria-label={t('feed_moments.profile_owner.overview_aria')}
          >
            <ProfileSocialSummary profileId={profile.profile_id} />

            {/* Direct Quick-Access Badges replacing closed Tools & Explore drawers */}
            <div
              role="region"
              aria-label={isAr ? 'أدوات الملف الشخصي السريعة' : 'Quick profile tools'}
              className="grid grid-cols-4 gap-2"
            >
              <button
                type="button"
                onClick={() =>
                  setActiveQuickSection((prev) => (prev === 'about' ? null : 'about'))
                }
                aria-expanded={activeQuickSection === 'about'}
                className={cn(
                  'flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2.5 text-center transition shadow-2xs',
                  activeQuickSection === 'about'
                    ? 'border-cyan-500 bg-cyan-50 text-cyan-800 dark:border-cyan-500 dark:bg-cyan-950/60 dark:text-cyan-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                )}
              >
                <User className="h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-400" />
                <span className="text-[11px] font-bold leading-tight truncate max-w-full">
                  {isAr ? 'نبذة عني' : 'About Me'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveQuickSection((prev) => (prev === 'wallet' ? null : 'wallet'))
                }
                aria-expanded={activeQuickSection === 'wallet'}
                className={cn(
                  'flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2.5 text-center transition shadow-2xs',
                  activeQuickSection === 'wallet'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                )}
              >
                <Wallet className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="text-[11px] font-bold leading-tight truncate max-w-full">
                  {isAr ? 'محفظتي' : 'My Wallet'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsBagModalOpen(true)}
                className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-indigo-200 bg-white px-2 py-2.5 text-center text-slate-700 transition hover:bg-indigo-50 shadow-2xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Backpack className="h-4 w-4 shrink-0 text-indigo-500 dark:text-indigo-400" />
                <span className="text-[11px] font-bold leading-tight truncate max-w-full">
                  {t('s1.collections_entry.inventory_bag')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/store')}
                className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/70 to-orange-50/60 px-2 py-2.5 text-center text-slate-700 transition hover:bg-amber-50 shadow-2xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <ShoppingBag className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="text-[11px] font-bold leading-tight truncate max-w-full">
                  {t('s1.collections_entry.store')}
                </span>
              </button>

              {referralHub?.enabled && (
                <button
                  type="button"
                  data-testid="profile-referral-btn"
                  onClick={() => {
                    setIsReferralModalOpen(true);
                    void loadReferralHub(false);
                  }}
                  className="col-span-4 flex items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50/90 to-teal-50/80 px-3 py-2.5 text-center text-emerald-800 transition hover:bg-emerald-50 shadow-2xs dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
                >
                  <Link2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-[11px] font-bold leading-tight truncate max-w-full">
                    {isAr ? 'رابط الإحالة' : 'Referrals'}
                  </span>
                </button>
              )}
            </div>

            {activeQuickSection === 'about' && (
              <div className="owner-profile__about space-y-3">
                <div className="owner-profile__section-heading !mb-1">
                  <h2>{t('feed_moments.profile_owner.about_and_interests')}</h2>
                </div>
                {profile.bio ? (
                  <p
                    dir="auto"
                    className="whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-600 dark:text-slate-300"
                  >
                    {profile.bio}
                  </p>
                ) : (
                  <p className="text-xs text-gray-400">
                    {isAr
                      ? 'لم تُضف نبذة شخصية بعد. يمكنك تعديلها من زر تعديل الملف.'
                      : 'No bio added yet. Tap Edit Profile to add one.'}
                  </p>
                )}
                {interests.length > 0 && (
                  <div
                    aria-label={t('feed_moments.profile_owner.interests_aria')}
                    className="flex flex-wrap gap-2"
                  >
                    {interests.map((interest, index) => (
                      <span
                        key={index}
                        className="rounded-full border border-indigo-100/50 bg-gradient-to-r from-indigo-50 to-purple-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-800/40 dark:from-indigo-950/60 dark:to-purple-950/50 dark:text-indigo-200"
                      >
                        {interest}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeQuickSection === 'wallet' && (
              <div className="owner-profile__wallet space-y-3">
                <div className="owner-profile__section-heading !mb-1">
                  <h2>{t('feed_moments.profile_owner.wallet_and_growth')}</h2>
                </div>
                <OwnerProfileStats
                  profile={profile}
                  levelStats={levelStats}
                  onCoins={() => navigate('/wallet?tab=coins')}
                  onConvert={handleConversionClick}
                  onWithdraw={() => setIsWithdrawModalOpen(true)}
                />
                <div className="owner-profile__wallet-actions">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setIsWithdrawModalOpen(true)}
                    className="self-center rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                  >
                    <Banknote className="me-1.5 h-4 w-4" />
                    {isAr ? 'سحب الأرباح (وسائل السحب)' : 'Withdraw Cash Earnings'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate('/business')}
                    className="self-center rounded-xl border-amber-200 text-amber-700"
                  >
                    {t('phase6.home_shelf.title', { defaultValue: isAr ? 'مساحتك' : 'Your Space' })}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      navigate(pendingDelegationsCount > 0 ? '/ads?tab=delegations' : '/ads')
                    }
                    className="self-center rounded-xl border-sky-200 text-sky-700 relative"
                  >
                    <Megaphone className="me-1.5 h-4 w-4" />
                    {isAr ? 'مركز الإعلانات' : 'Ads Center'}
                    {pendingDelegationsCount > 0 && (
                      <span className="ms-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold shadow-sm animate-pulse">
                        {pendingDelegationsCount}
                      </span>
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate('/wallet-activity')}
                    className="self-center rounded-xl text-gray-500 sm:ms-auto"
                  >
                    <History className="me-1.5 h-4 w-4" />
                    {t('feed_moments.profile_owner.wallet_activity')}
                  </Button>
                  {isRechargeAgent && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => navigate('/recharge-agent')}
                      className="self-center rounded-xl border-indigo-100 text-indigo-600 relative"
                    >
                      <Zap className="me-1.5 h-4 w-4" />
                      {t('feed_moments.profile_owner.recharge_agent')}
                      {agentPendingPayoutsCount > 0 && (
                        <span className="ms-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold shadow-sm animate-pulse">
                          {agentPendingPayoutsCount}
                        </span>
                      )}
                    </Button>
                  )}
                  {hasDivisionAccess && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => navigate('/partner/division')}
                      className="self-center rounded-xl border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/50"
                    >
                      <Globe className="me-1.5 h-4 w-4" />
                      {t('phase21.divisions.profileShortcut', {
                        defaultValue: 'Regional Division Portal',
                      })}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </aside>

          <section
            className="owner-profile__content"
            aria-label={t('feed_moments.profile_owner.content_area_aria')}
          >
            <Tabs
              value={activeTab}
              onValueChange={handleTabChange}
              className="min-w-0"
            >
              <TabsList
                aria-label={t('feed_moments.profile_owner.content_tabs_aria')}
                className="owner-profile__tabs flex h-auto w-full justify-start gap-1 overflow-x-auto rounded-2xl border border-gray-100 bg-white p-1.5 shadow-sm sm:justify-between"
              >
                {profileTabs.map(({ key, label, icon: Icon }) => (
                  <TabsTrigger
                    key={key}
                    value={key}
                    className="shrink-0 gap-1.5 rounded-xl px-3 py-3 text-xs font-bold data-[state=active]:bg-rose-500 data-[state=active]:text-white data-[state=active]:shadow-md sm:flex-1 sm:text-sm"
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>

              <div
                ref={panelsRef}
                className="owner-profile__panels mt-5 rounded-3xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6"
              >
                <TabsContent
                  value="posts"
                  forceMount
                  className="mt-0 data-[state=inactive]:hidden"
                >
                  <UserWall
                    profileId={profile.profile_id}
                    userId={profile.id}
                    isOwner
                    repostMode="original"
                  />
                </TabsContent>

                <TabsContent
                  value="reposts"
                  forceMount
                  className="mt-0 data-[state=inactive]:hidden"
                >
                  {visitedTabs.has('reposts') && (
                    <UserWall
                      profileId={profile.profile_id}
                      userId={profile.id}
                      isOwner
                      repostMode="reposts"
                    />
                  )}
                </TabsContent>

                <TabsContent
                  value="moments"
                  forceMount
                  className="mt-0 data-[state=inactive]:hidden"
                >
                  {visitedTabs.has('moments') && (
                    <ProfileStoryVideos
                      profileId={profile.profile_id}
                      userId={profile.id}
                      contentKind="moment"
                      isOwner
                    />
                  )}
                </TabsContent>

                <TabsContent
                  value="stories"
                  forceMount
                  className="mt-0 data-[state=inactive]:hidden"
                >
                  {visitedTabs.has('stories') && (
                    <ProfileStoryVideos
                      profileId={profile.profile_id}
                      userId={profile.id}
                      contentKind="story"
                      isOwner
                    />
                  )}
                </TabsContent>

                <TabsContent
                  value="episodes"
                  forceMount
                  className="mt-0 data-[state=inactive]:hidden"
                >
                  {visitedTabs.has('episodes') && (
                    <ProfileEpisodeAlbums userId={profile.id} isOwner />
                  )}
                </TabsContent>

                <TabsContent
                  value="photos"
                  forceMount
                  className="mt-0 data-[state=inactive]:hidden"
                >
                  <PhotoAlbumSection
                    userId={authUser?.id}
                    albums={galleryAlbums}
                    onAlbumsChange={setGalleryAlbums}
                    photos={galleryPhotos}
                    onPhotosChange={setGalleryPhotos}
                    avatarUrl={profile?.avatar_url}
                    onAvatarUpdated={(nextUrl) => {
                      setProfile((prev) => (prev ? { ...prev, avatar_url: nextUrl } : prev));
                      if (authUser?.id) void refreshUserProfile(authUser.id);
                    }}
                    canManagePhotos={canManagePhotos}
                  />
                </TabsContent>

                <TabsContent
                  value="videos"
                  forceMount
                  className="mt-0 data-[state=inactive]:hidden"
                >
                  {visitedTabs.has('videos') && (
                    <UserWall
                      profileId={profile.profile_id}
                      userId={profile.id}
                      isOwner
                      initialFilter="video"
                      repostMode="original"
                    />
                  )}
                </TabsContent>

                {['saved', 'liked'].map((tab) => (
                  <TabsContent
                    key={tab}
                    value={tab}
                    forceMount
                    className="mt-0 data-[state=inactive]:hidden"
                  >
                    {visitedTabs.has(tab) && (
                      <ProfileCollection embeddedTab={tab} />
                    )}
                  </TabsContent>
                ))}

                <TabsContent value="achievements" className="mt-0 py-4">
                  <ProfileChampionshipAchievements
                    userId={profile?.id || authUser?.id}
                    isOwnProfile
                  />
                </TabsContent>
              </div>
            </Tabs>
          </section>
        </div>
      </main>

      {/* Convert modal */}
      <Dialog open={isConvertModalOpen} onOpenChange={setIsConvertModalOpen}>
        <DialogContent
          dir={isRtl ? 'rtl' : 'ltr'}
          className="sm:max-w-[425px]"
        >
          <DialogHeader>
            <DialogTitle>
              {t('feed_moments.profile_owner.convert_modal_title')}
            </DialogTitle>
            <DialogDescription>
              {t('feed_moments.profile_owner.convert_modal_desc')}
              <br />
              <span className="mt-1 inline-block text-xs text-muted-foreground">
                {t('phase7.wallet.convert_desc', {
                  min: (1000).toLocaleString(activeLocale),
                  coins: gemsPer1000.toLocaleString(activeLocale),
                })}
              </span>
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  {t('feed_moments.profile_owner.available_gems')}
                </span>
                <span className="font-semibold">
                  {Number(profile?.gems || 0).toLocaleString(activeLocale)}
                </span>
              </div>

              <Input
                id="gems-amount"
                type="number"
                placeholder={t('feed_moments.profile_owner.convert_placeholder')}
                value={conversionAmount}
                onChange={(e) => setConversionAmount(e.target.value)}
                className="col-span-3"
                min={1000}
                step={10}
              />

              <div className="text-end text-xs text-muted-foreground">
                {t('feed_moments.profile_owner.will_receive')}{' '}
                <span className="font-medium text-foreground">
                  {t('feed_moments.profile_owner.coins_amount', {
                    count: expectedCoins.toLocaleString(activeLocale),
                  })}
                </span>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsConvertModalOpen(false)}
            >
              {t('feed_moments.profile_owner.cancel')}
            </Button>
            <Button onClick={handleConvertConfirm} disabled={isConverting}>
              {isConverting ? (
                <>
                  <Loader2 className="me-2 h-4 w-4 animate-spin" />
                  {t('feed_moments.profile_owner.converting')}
                </>
              ) : (
                t('feed_moments.profile_owner.convert_now')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Inventory Bag Modal */}
      <Dialog open={isBagModalOpen} onOpenChange={setIsBagModalOpen}>
        <DialogContent
          dir={isRtl ? 'rtl' : 'ltr'}
          className="w-[calc(100vw-16px)] max-w-2xl max-h-[90dvh] p-0 overflow-hidden flex flex-col rounded-2xl"
        >
          <DialogHeader className="px-4 py-3 pr-12 border-b dark:border-slate-800 shrink-0 text-start">
            <DialogTitle>{t('s1.collections_entry.inventory_bag')}</DialogTitle>
            <DialogDescription className="text-xs">
              {t('s1.collections_entry.manage_desc')}
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-4">
            <ProfileInventory embedded />
          </div>
        </DialogContent>
      </Dialog>

      {/* User Gems Cash Withdrawal Modal */}
      <WithdrawalModal
        isOpen={isWithdrawModalOpen}
        onClose={() => setIsWithdrawModalOpen(false)}
        onSuccess={async (info) => {
          const deducted = Number(info?.gemsRequested || 0);
          if (deducted > 0) {
            setProfile((prev) =>
              prev ? { ...prev, gems: Math.max(0, Number(prev.gems || 0) - deducted) } : prev
            );
          }
          if (authUser?.id) {
            try {
              const { data: fresh } = await supabase
                .from('v_user_profile_with_wallet')
                .select('*')
                .eq('id', authUser.id)
                .maybeSingle();
              if (fresh) setProfile(fresh);
            } catch {
              /* ignore */
            }
          }
          refreshUserProfile(authUser?.id);
          emitWalletUpdated();
        }}
      />

      <UserReferralPanel
        open={isReferralModalOpen}
        onClose={() => setIsReferralModalOpen(false)}
        hub={referralHub}
        loading={referralHubLoading}
        onRefresh={() => void loadReferralHub(false)}
        defaultPath={profile?.profile_id ? `/user/${profile.profile_id}` : '/'}
        pathOptions={buildContextReferralOptions({
          currentPath: profile?.profile_id ? `/user/${profile.profile_id}` : '/',
          profileId: profile?.profile_id || null,
          isAr,
        })}
      />
    </div>
  );
}
