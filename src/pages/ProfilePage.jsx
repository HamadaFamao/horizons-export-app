import ProfileCollectionsEntry from '@/components/profile/ProfileCollectionsEntry';
import '@/components/agency-responsive.css';
import FamoEmptyState from '@/components/FamoEmptyState';
import OwnerProfileLinks from '@/components/profile/OwnerProfileLinks';
import ProfileSocialSummary from '@/components/profile/ProfileSocialSummary';
import VipBadge from '@/components/VipBadge';
import '@/components/profile/owner-profile.css';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import FamilyHeadquarters, { FamilyHeadquartersEntry } from '@/components/family/FamilyHeadquarters';
import FamilyStudio from '@/components/family/FamilyStudio';
import { headquartersFamily } from '@/lib/familyHeadquarters';
import { cn } from '@/lib/utils';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { getLevelFromXp } from '@/lib/xpLevelUtils';
import { getLevelStats } from '@/utils/levels';
import { getVipInfo, getVipStyle } from '@/utils/vip';
import AgencySection from '@/components/AgencySection';
import AgentDashboard from '@/components/AgentDashboard';
import AgencyMembersSection from '@/components/AgencyMembersSection';
import LevelBadge from '@/components/LevelBadge';
import ProfileLocation from '@/components/profile/ProfileLocation';
import { getOnlineStatus } from '@/lib/lastSeenUtils';
import OwnerProfileStats from '@/components/profile/OwnerProfileStats';
import ProfileCollection from '@/components/profile/ProfileCollection';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import UserWall from '@/components/UserWall';
import MediaViewer from '@/components/MediaViewer';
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
import { Loader2, History, Zap, MessageSquare, Bookmark, Heart, Grid, Image, Film, Trophy, Users, Settings, Pencil, Copy, ChevronRight, Sparkles } from 'lucide-react';

const PROFILE_TABS = [
  { key: 'posts', label: 'Posts', icon: Grid },
  { key: 'photos', label: 'Photos', icon: Image },
  { key: 'videos', label: 'Videos', icon: Film },
  { key: 'saved', label: 'Saved', icon: Bookmark },
  { key: 'liked', label: 'Liked', icon: Heart },
  { key: 'achievements', label: 'Achievements', icon: Trophy },
];

export default function ProfilePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const showHeadquarters = searchParams.get('space') === 'family-hq';
  const showStudio = searchParams.get('space') === 'family-studio';
  const { user: authUser, refreshUserProfile } = useAuth();
  const { toast } = useToast();
  const { staffRole } = useAdminPermissions();

  const fileInputRef = useRef(null);
  const panelsRef = useRef(null);
  const [activeTab, setActiveTab] = useState('posts');
  const [visitedTabs, setVisitedTabs] = useState(() => new Set(['posts']));
  const agencySectionRef = useRef(null);
  const handleTabChange = (tab) => {
    panelsRef.current?.querySelectorAll('video').forEach(video => video.pause());
    setActiveTab(tab);
    setVisitedTabs(previous => previous.has(tab) ? previous : new Set([...previous, tab]));
  };

  const [profile, setProfile] = useState(null);
  const [galleryPhotos, setGalleryPhotos] = useState([]);
  const [galleryIndex, setGalleryIndex] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [settingProfilePhoto, setSettingProfilePhoto] = useState(null);
  const [copiedId, setCopiedId] = useState(false);

  const [isRechargeAgent, setIsRechargeAgent] = useState(false);

  // ✅ Agent flag from profile (tolerant)
  const isAgent = useMemo(() => {
    return (
      profile?.is_agent === true ||
      profile?.agent === true ||
      profile?.role === 'agent' ||
      profile?.account_type === 'agent' ||
      false
    );
  }, [profile]);

  // ✅ Joined family/agency (tolerant mapping)
  const joinedFamilyId = useMemo(() => {
    return profile?.family_id ?? profile?.agency_id ?? null;
  }, [profile]);

  const joinedFamilyName = useMemo(() => {
    return profile?.family_name ?? profile?.agency_name ?? null;
  }, [profile]);

  const joinedFamilyCode = useMemo(() => {
    return profile?.family_code ?? profile?.agency_code ?? null;
  }, [profile]);

  const isInFamily = useMemo(() => {
    return !!joinedFamilyId || !!joinedFamilyName;
  }, [joinedFamilyId, joinedFamilyName]);

  // Conversion States
  const [isConvertModalOpen, setIsConvertModalOpen] = useState(false);
  const [conversionAmount, setConversionAmount] = useState('');
  const [isConverting, setIsConverting] = useState(false);

  // ============================================
  // EFFECT: Fetch current user's profile + attach v_user_agency
  // ============================================
  useEffect(() => {
    const fetchProfile = async () => {
      try {
        setLoading(true);
        setError(null);

        if (!authUser?.id) {
          console.warn('No authenticated user found');
          setError('Not authenticated');
          setLoading(false);
          return;
        }

        // 1) Base profile
        const { data: profileData, error: profileError } = await supabase
          .from('v_user_profile_with_wallet')
          .select('*')
          .eq('id', authUser.id)
          .single();

        if (profileError || !profileData) {
          console.error('Failed to load profile:', profileError?.message || 'No data returned');
          setError('Could not load profile');
          setLoading(false);
          return;
        }

        // 2) Attach membership from v_user_agency (source of truth)
        let merged = { ...profileData };

        try {
          const { data: ua, error: uaErr } = await supabase
            .from('v_user_agency')
            .select('*')
            .eq('user_id', authUser.id)
            .maybeSingle();

          if (uaErr) {
            console.warn('[ProfilePage] v_user_agency error:', uaErr.message);
          } else if (ua) {
            merged = {
              ...merged,
              agency_id: ua.agency_id ?? merged.agency_id ?? null,
              agency_name: ua.agency_name ?? merged.agency_name ?? null,

              // mirror as family_*
              family_id: ua.agency_id ?? merged.family_id ?? merged.agency_id ?? null,
              family_name: ua.agency_name ?? merged.family_name ?? merged.agency_name ?? null,
            };
          }
        } catch (e) {
          console.warn('[ProfilePage] v_user_agency fetch failed:', e?.message || e);
        }

        setProfile(merged);

        // 3) Check if recharge agent
        const { data: raData } = await supabase
          .from('recharge_agents')
          .select('id')
          .eq('user_id', authUser.id)
          .eq('is_active', true)
          .maybeSingle();

        setIsRechargeAgent(!!raData);

        setLoading(false);
      } catch (err) {
        console.error('Unexpected error fetching profile:', err);
        setError('Error loading profile');
        setLoading(false);
      }
    };

    fetchProfile();
  }, [authUser?.id]);

  // ============================================
  // EFFECT: Fetch gallery photos
  // ============================================
  useEffect(() => {
    const fetchGalleryPhotos = async () => {
      try {
        if (!authUser?.id) {
          setGalleryPhotos([]);
          return;
        }
        const { data: photos, error: photosError } = await supabase
          .from('photos')
          .select('*')
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: false });

        if (photosError) throw photosError;
        setGalleryPhotos(photos || []);
      } catch (err) {
        setGalleryPhotos([]);
      }
    };
    fetchGalleryPhotos();
  }, [authUser?.id]);

  // ============================================
  // HELPERS & HANDLERS
  // ============================================
  const handleCopyProfileId = async () => {
    try {
      if (!profile?.profile_id) return;
      await navigator.clipboard.writeText(String(profile.profile_id));
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch (err) { }
  };

  const handleAddPhotosClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelect = async (event) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    try {
      setUploadingPhotos(true);
      setUploadError(null);

      const uploadedPhotosData = [];

      for (let i = 0; i < files.length; i++) {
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
          uploadedPhotosData.push({ url: publicUrlData.publicUrl, file_path: filePath });
        }
      }

      if (uploadedPhotosData.length === 0) {
        setUploadError('No photos were uploaded');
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
    } catch (err) {
      setUploadError('An error occurred while uploading photos');
      setUploadingPhotos(false);
    }
  };

  const handleSetProfilePhoto = async (photoUrl) => {
    try {
      setSettingProfilePhoto(photoUrl);
      await supabase.from('profiles').update({ avatar_url: photoUrl }).eq('id', authUser.id);
      setProfile((prev) => (prev ? { ...prev, avatar_url: photoUrl } : prev));
      setSettingProfilePhoto(null);
    } catch (err) {
      setSettingProfilePhoto(null);
    }
  };

  const handleDeletePhoto = async (photoId, photoUrl) => {
    try {
      if (!window.confirm('Are you sure you want to delete this photo?')) return;
      await supabase.from('photos').delete().eq('id', photoId);
      setGalleryPhotos((prev) => prev.filter((p) => p.id !== photoId));

      if (profile?.avatar_url === photoUrl) {
        setProfile((prev) => ({ ...prev, avatar_url: null }));
        await supabase.from('profiles').update({ avatar_url: null }).eq('id', authUser.id);
      }
    } catch (err) { }
  };

  const handleProfileUpdate = (updates) => {
    setProfile((prev) => ({ ...prev, ...updates }));
    refreshUserProfile();
  };

  const handleConversionClick = () => {
    if ((profile?.gems || 0) < 1000) return;
    setConversionAmount('1000');
    setIsConvertModalOpen(true);
  };

  const handleConvertConfirm = async () => {
    const gemsToConvert = parseInt(conversionAmount, 10);
    if (isNaN(gemsToConvert) || gemsToConvert < 1000 || gemsToConvert % 10 !== 0) return;

    try {
      setIsConverting(true);
      const { data, error } = await supabase.rpc('convert_gems_to_coins', {
        p_gems_to_convert: gemsToConvert,
      });
      if (error) throw error;

      if (data && data.success) {
        toast({
          title: 'Conversion Successful! 🎉',
          description: `Converted ${data.gems_spent} gems into ${data.coins_added} coins.`,
        });

        setProfile((prev) => ({
          ...prev,
          gems: (prev.gems || 0) - data.gems_spent,
          coins: (prev.coins || 0) + data.coins_added,
        }));

        await refreshUserProfile(authUser.id);
        setIsConvertModalOpen(false);
      }
    } catch (err) {
      toast({
        title: 'Conversion Failed',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setIsConverting(false);
    }
  };

  // ============================================
  // RENDER
  // ============================================
  if (loading)
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <p className="text-gray-600">Loading profile...</p>
      </div>
    );

  if (error || !profile)
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <p className="text-red-600 font-semibold">{error || 'Profile not found'}</p>
      </div>
    );

  const displayLevel = profile?.xp ? getLevelFromXp(profile.xp)?.currentLevel : (profile?.level || 1);
  const onlineStatus = getOnlineStatus(profile);
  const vipInfo = getVipInfo(profile);
  const vipStyle = getVipStyle(profile?.vip_number);
  const canManagePhotos = Boolean(authUser?.id && profile?.id && authUser.id === profile.id);
  const interests = Array.isArray(profile?.interests) ? profile.interests : [];
  const levelStats = profile?.xp !== undefined ? getLevelStats(profile.xp) : null;

  /**
   * ✅ Rules
   * - If joined family/agency: show Family card + Members list (and Leave/Remove handled inside AgencyMembersSection)
   * - If NOT joined: show AgencySection to browse/join
   *
   * IMPORTANT:
   * - We should NOT hide AgencySection just because user isAgent.
   *   A lot of agent tools (invites/requests dashboard) will live there.
   */
  const showJoinBrowse = !isInFamily;

  // Reuse the profile's existing Family identity and loading flow. No HQ queries.
  const family = headquartersFamily(profile);
  if (showStudio) return <FamilyStudio family={family} />;
  if (showHeadquarters) return <FamilyHeadquarters family={family} />;

  return (
    <div className="owner-profile min-h-screen bg-gray-50 pb-20">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*"
        onChange={handleFileSelect}
        className="hidden"
      />


      <main className="owner-profile__main">
        <section aria-label="Your profile" className="owner-profile__header">
          <div className="owner-profile__cover" aria-hidden="true"><span>FAMO</span><div className="owner-profile__orbit" /></div>
          <div className="owner-profile__header-body">
          <div className="owner-profile__identity">
            <div className="relative shrink-0 self-start">
              <img src={profile.avatar_url || '/default-avatar.svg'} alt={profile.name || 'Your avatar'}
                data-vip-tier={vipInfo.isVip ? vipInfo.tier : undefined}
                className={cn('famo-identity-avatar owner-profile__avatar w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover border-4 border-white shadow-lg', vipStyle.avatarRingClassName)}
                onError={event => { if (!event.currentTarget.src.endsWith('/default-avatar.svg')) event.currentTarget.src = '/default-avatar.svg'; }} />
              <button onClick={() => navigate('/profile/edit')} aria-label="Change avatar" className="absolute bottom-0 right-0 rounded-full bg-rose-500 text-white p-2 border-2 border-white shadow-sm hover:bg-rose-600"><Pencil className="w-4 h-4" /></button>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-rose-500 mb-1">My profile</p>
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-gray-900 break-words">{profile.name}{profile.age ? <span className="font-medium text-gray-400">, {profile.age}</span> : ''}</h1>
                  {profile.username && profile.username !== profile.name && <p className="text-sm text-gray-500 break-all mt-1">@{profile.username}</p>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <LevelBadge level={displayLevel} size="sm" showName={true} />
                {staffRole && <span className={cn('rounded-full px-3 py-1 text-xs font-semibold border', staffRole === 'manager' ? 'bg-purple-100 text-purple-800 border-purple-200' : staffRole === 'admin' ? 'bg-red-100 text-red-800 border-red-200' : 'bg-blue-100 text-blue-800 border-blue-200')}>🛡️ {staffRole === 'manager' ? 'Manager' : staffRole === 'admin' ? 'Admin' : 'Moderator'}</span>}
                {vipInfo.isVip && <VipBadge tier={vipInfo.tier} title={vipInfo.expiresLabel || undefined} />}
                <span className="inline-flex items-center gap-1.5 text-xs text-gray-500"><span className={cn('w-2 h-2 rounded-full', onlineStatus.isOnline ? 'bg-emerald-500' : 'bg-gray-300')} />{onlineStatus.text}</span>
              </div>
              {vipInfo.isVip && vipInfo.expiresLabel && <p className="text-xs text-gray-400 mt-2">{vipInfo.expiresLabel}</p>}
              <div className="flex flex-wrap items-center gap-3 mt-3">
                {profile.profile_id && <button onClick={handleCopyProfileId} className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-500 hover:bg-gray-200" aria-label="Copy profile ID"><Copy className="w-3 h-3" /> ID: {profile.profile_id}<span aria-live="polite">{copiedId ? 'Copied ✓' : ''}</span></button>}
                <ProfileLocation profile={profile} />
                {profile.gender && <span className="text-xs font-medium text-gray-600 rounded-full border border-gray-100 px-2.5 py-1">{profile.gender}</span>}
              </div>
            </div>
          </div>
          <div className="owner-profile__actions flex flex-wrap gap-2 mt-6 pt-5 border-t border-gray-100">
            <Button onClick={() => navigate('/profile/edit')} className="bg-gradient-to-r from-rose-500 to-pink-500 text-white rounded-xl shadow-sm shadow-rose-200 hover:opacity-90"><Pencil className="w-4 h-4 mr-2" />Edit Profile</Button>
            <Button variant="outline" onClick={() => agencySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="rounded-xl text-indigo-700 border-indigo-100 bg-indigo-50/50 max-w-full" aria-controls="owner-agency-tools"><Users className="w-4 h-4 mr-2 shrink-0" /><span className="truncate">{isInFamily ? `${joinedFamilyName || 'Family'} · Agency tools` : 'Family & Agency'}</span><ChevronRight className="w-4 h-4 ml-1 shrink-0" /></Button>
            <button onClick={() => navigate('/settings')} aria-label="Settings" className="p-2.5 rounded-xl bg-gray-50 text-gray-500 hover:bg-gray-100"><Settings className="w-5 h-5" /></button>
          </div>
          </div>
        </section>

        <div className="owner-profile__body">
        <aside className="owner-profile__sidebar" aria-label="Profile overview">
        <section className="owner-profile__about"><p className="owner-profile__eyebrow">About me</p>
          {profile.bio && <p className="text-sm sm:text-base leading-relaxed text-gray-600 whitespace-pre-wrap break-words mt-5">{profile.bio}</p>}
          {interests.length > 0 && <div aria-label="Interests" className="flex flex-wrap gap-2 mt-4">{interests.map((interest, index) => <span key={index} className="rounded-full border border-indigo-100/50 bg-gradient-to-r from-indigo-50 to-purple-50 px-3 py-1 text-xs font-semibold text-indigo-700">{interest}</span>)}</div>}


        </section>
        <section className="owner-profile__wallet"><div className="owner-profile__section-heading"><h2>My wallet & growth</h2><Sparkles className="w-4 h-4" /></div>
        <OwnerProfileStats profile={profile} levelStats={levelStats} onCoins={() => navigate('/plans?tab=coins')} onConvert={handleConversionClick} />
        <div className="owner-profile__wallet-actions"><Button variant="ghost" size="sm" onClick={() => navigate('/wallet-activity')} className="rounded-xl self-center text-gray-500 sm:ml-auto"><History className="w-4 h-4 mr-1.5" />Wallet Activity</Button>{isRechargeAgent && <Button variant="outline" size="sm" onClick={() => navigate('/recharge-agent')} className="rounded-xl self-center text-indigo-600 border-indigo-100"><Zap className="w-4 h-4 mr-1.5" />Recharge Agent</Button>}</div>
        </section>
        <ProfileSocialSummary profileId={profile.profile_id}/>
        <OwnerProfileLinks profileId={profile.profile_id} />
        </aside>
        <section className="owner-profile__content" aria-label="Profile content area">
        <div className="owner-profile__content-heading"><div><p className="owner-profile__eyebrow">Your collection</p><h2>Made of moments.</h2></div></div>
        <ProfileCollectionsEntry />
        <Tabs value={activeTab} onValueChange={handleTabChange} className="min-w-0">
          <TabsList aria-label="Profile content" className="owner-profile__tabs flex w-full h-auto justify-start sm:justify-between overflow-x-auto rounded-2xl bg-white border border-gray-100 p-1.5 shadow-sm gap-1">
            {PROFILE_TABS.map(({ key, label, icon: Icon }) => <TabsTrigger key={key} value={key} className="shrink-0 sm:flex-1 gap-1.5 rounded-xl px-3 py-3 text-xs sm:text-sm font-bold data-[state=active]:bg-rose-500 data-[state=active]:text-white data-[state=active]:shadow-md"><Icon className="w-4 h-4" />{label}</TabsTrigger>)}
          </TabsList>
          <div ref={panelsRef} className="owner-profile__panels mt-5 rounded-3xl bg-white border border-gray-100 shadow-sm p-4 sm:p-6">
            <TabsContent value="posts" forceMount className="mt-0 data-[state=inactive]:hidden"><UserWall profileId={profile.profile_id} isOwner={true} /></TabsContent>
            <TabsContent value="photos" forceMount className="mt-0 data-[state=inactive]:hidden">
        {/* Add Photos - hidden for staff/admin */}
        {canManagePhotos && (
          <div className="bg-white rounded-2xl shadow-lg p-4 sm:p-6 mb-5">
            <h2 className="text-2xl font-bold text-gray-900 mb-4">Add Photos</h2>

            <button
              onClick={handleAddPhotosClick}
              disabled={uploadingPhotos}
              className="w-full border-2 border-dashed border-gray-300 rounded-lg p-8 text-center hover:border-blue-500 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <p className="text-4xl mb-2">{uploadingPhotos ? '⏳' : '📸'}</p>
              <p className="text-gray-600">{uploadingPhotos ? 'Uploading...' : 'Click to upload photos'}</p>
              <p className="text-sm text-gray-500 mt-1">JPG, PNG and other image formats</p>
            </button>

            {uploadError && <p className="text-red-600 text-sm mt-2">{uploadError}</p>}
          </div>
        )}

        {galleryPhotos.length > 0 && (
          <div className="bg-white rounded-2xl shadow-lg p-4 sm:p-6 mb-5">
            <h2 className="text-2xl font-bold text-gray-900 mb-6">Photos</h2>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {galleryPhotos.map((photo, photoIndex) => (
                <div key={photo.id} className="aspect-square rounded-lg overflow-hidden bg-gray-200 relative group">
                  <button onClick={() => setGalleryIndex(photoIndex)} className="w-full h-full" aria-label={`View photo ${photoIndex + 1}`}>
                  <img
                    src={photo.url}
                    alt="Gallery photo" loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                  </button>
                  {canManagePhotos && (
                    <div className="absolute bottom-2 right-2 transition-all flex items-center justify-center gap-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                      <button
                        onClick={() => handleSetProfilePhoto(photo.url)}
                        disabled={settingProfilePhoto === photo.url}
                        className="bg-blue-500 hover:bg-blue-600 disabled:bg-gray-500 text-white rounded-full p-2 transition-colors"
                        title="Set as profile photo"
                      >
                        {settingProfilePhoto === photo.url ? '⏳' : '✓'}
                      </button>
                      <button
                        onClick={() => handleDeletePhoto(photo.id, photo.url)}
                        className="bg-red-500 hover:bg-red-600 text-white rounded-full p-2 transition-colors"
                        title="Delete photo"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}


              {!galleryPhotos.length && <FamoEmptyState title="Your moments belong here">Add a photo and let your Famo story begin.</FamoEmptyState>}
            </TabsContent>
            <TabsContent value="videos" forceMount className="mt-0 data-[state=inactive]:hidden">{visitedTabs.has('videos') && <UserWall profileId={profile.profile_id} isOwner initialFilter="video" />}</TabsContent>
            {['saved', 'liked'].map(tab => <TabsContent key={tab} value={tab} forceMount className="mt-0 data-[state=inactive]:hidden">{visitedTabs.has(tab) && <ProfileCollection embeddedTab={tab} />}</TabsContent>)}
            <TabsContent value="achievements" className="mt-0 py-10 text-center"><div className="w-16 h-16 mx-auto rounded-full bg-amber-50 flex items-center justify-center mb-4"><Trophy className="w-8 h-8 text-amber-500" /></div><h2 className="text-lg font-bold text-gray-800">Achievements</h2><p className="text-sm text-gray-400 mt-1">Coming soon to this profile</p></TabsContent>
          </div>
        </Tabs>
        </section>
        </div>
      </main>

      <MediaViewer rememberLast items={galleryPhotos.map(photo => ({url:photo.url,type:'photo'}))} index={galleryIndex} onIndexChange={setGalleryIndex} onClose={() => setGalleryIndex(null)} />
      <section ref={agencySectionRef} id="owner-agency-tools" className="agency-layout max-w-[1200px] mx-auto px-3 sm:px-6 pb-10 scroll-mt-4" aria-labelledby="owner-agency-title">
          <h2 id="owner-agency-title" className="text-xl font-bold mb-4">Family & Agency</h2>
        <FamilyHeadquartersEntry family={family} />
        {/* ✅ Agent Dashboard داخل البروفايل (لو هو Agent فعلاً) */}
        {isAgent && (
          <div className="mb-8">
            <AgentDashboard profile={profile} embedded={true} />
          </div>
        )}

        {/* ✅ لو المستخدم منضم لعائلة/وكالة: نظهر Family + Members */}
        {isInFamily && (
          <>
            <div className="bg-white rounded-2xl shadow-lg p-8 mb-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold text-gray-900">Family</h2>
                  <p className="text-sm text-gray-600 mt-1">You are already in a family.</p>

                  <div className="mt-4">
                    <p className="text-xs text-gray-500 mb-1">Your Family</p>
                    <p className="text-lg font-semibold text-gray-900">{joinedFamilyName || '—'}</p>

                    {joinedFamilyCode ? (
                      <p className="text-sm text-gray-600 mt-1">
                        Code: <span className="font-mono">{joinedFamilyCode}</span>
                      </p>
                    ) : null}

                    {/* ✅ Agency Chat Button */}
                    <div className="mt-4">
                      <Button onClick={() => navigate('/agency/chat')} className="w-full sm:w-auto">
                        <MessageSquare className="w-4 h-4 mr-2" />
                        Agency Chat
                      </Button>
                    </div>
                  </div>
                </div>

                <span className="inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Joined
                </span>
              </div>
            </div>

            <div className="mb-8">
              <AgencyMembersSection profile={profile} agencyId={joinedFamilyId} />
            </div>
          </>
        )}


          {showJoinBrowse && <AgencySection profile={profile} onProfileUpdate={handleProfileUpdate} />}
      </section>

      {/* Convert modal */}
      <Dialog open={isConvertModalOpen} onOpenChange={setIsConvertModalOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Convert Gems to Coins</DialogTitle>
            <DialogDescription>
              Enter the amount of gems you want to convert.
              <br />
              <span className="text-xs text-muted-foreground mt-1 inline-block">
                Rate: 10 Gems = 1 Coin (Min 1000 Gems)
              </span>
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Available Gems:</span>
                <span className="font-semibold">{profile?.gems || 0}</span>
              </div>

              <Input
                id="gems-amount"
                type="number"
                placeholder="Enter amount (e.g. 1000)"
                value={conversionAmount}
                onChange={(e) => setConversionAmount(e.target.value)}
                className="col-span-3"
                min={1000}
                step={10}
              />

              <div className="text-xs text-muted-foreground text-right">
                Will receive:{' '}
                <span className="font-medium text-foreground">
                  {parseInt(conversionAmount) >= 1000 ? Math.floor(parseInt(conversionAmount) / 10) : 0} Coins
                </span>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsConvertModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleConvertConfirm} disabled={isConverting}>
              {isConverting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Converting...
                </>
              ) : (
                'Convert Now'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
