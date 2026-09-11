import VipBadge from '@/components/VipBadge';
import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import Layout from '@/components/Layout';
import { Loader2, MessageCircle, Gift, ArrowLeft, MoreVertical, Users, UserPlus, UserCheck, UserMinus, Home, Navigation, Shield, ShieldCheck } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { getLevelFromXp } from '@/lib/xpLevelUtils';
import LevelBadge from '@/components/LevelBadge';
import { getVipInfo, getVipStyle } from '@/utils/vip';
import { getOnlineStatus } from '@/lib/lastSeenUtils';
import { getOrCreateThread } from '@/lib/messagingUtils';
import GiftPanel from '@/components/GiftPanel';
import ReportModal from '@/components/ReportModal';
import UserWall from '@/components/UserWall';
import PhotoGallery from '@/components/PhotoGallery';
import ProfileLocation from '@/components/profile/ProfileLocation';
import { cn } from '@/lib/utils';
import '@/components/profile/visitor-profile.css';
import InviteToRoomDialog from '@/components/profile/InviteToRoomDialog';
import { getSocialProfile, socialApiEnabled } from '@/lib/socialIdentity';
import { friendState, sectionDisplay } from '@/lib/socialIdentityModel';
import ProfileSection from '@/components/profile/ProfileSection';
import FamilyBadge, { FamilyLeaderBadge } from '@/components/family/FamilyBadge';
import { loadProfileFamilyIdentity } from '@/lib/familyIdentity';

export default function UserProfilePage() {
  const { profileId } = useParams();
  const navigate = useNavigate();
  const { user: currentUser, family: currentFamily } = useAuth();
  const { toast } = useToast();

  const [profile, setProfile] = useState(null);
  const [familyIdentity, setFamilyIdentity] = useState(null);
  const [photos, setPhotos] = useState([]);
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
  const [walletRefresh, setWalletRefresh] = useState(0);

  // Social state
  const [socialStats, setSocialStats] = useState(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [friendStatus, setFriendStatus] = useState('none');
  const [followLoading, setFollowLoading] = useState(false);
  const [friendLoading, setFriendLoading] = useState(false);

  // Room state
  const [activeRoom, setActiveRoom] = useState(null);
  const [userOwnRoomId, setUserOwnRoomId] = useState(null);

  // Active tab
  const [activeTab, setActiveTab] = useState('posts');

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [profileId]);

  useEffect(() => {
    let cancelled = false;
    setFamilyIdentity(null);
    // When the privacy-aware API is enabled, only use the identity it returns.
    if (socialApiEnabled || !profile?.id || profile.id === currentUser?.id) return;
    loadProfileFamilyIdentity(supabase, profile.id).then(family => {
      if (!cancelled) setFamilyIdentity({ userId: profile.id, family });
    }).catch(() => { /* Omit an unavailable badge rather than showing stale identity. */ });
    return () => { cancelled = true; };
  }, [profile?.id, currentUser?.id]);

  const suppliedFamily = profile?.memberships?.family || profile?.memberships?.agency;
  const displayedFamily = profile?.id === currentUser?.id ? currentFamily
    : socialApiEnabled ? (suppliedFamily && {
      name: suppliedFamily.name,
      isLeader: !!profile?.id && suppliedFamily.owner_user_id === profile.id,
    }) : familyIdentity?.userId === profile?.id ? familyIdentity.family : null;

  // Fetch profile
  useEffect(() => {
    let cancelled = false;
    const fetchProfile = async () => {
      try {
        setLoading(true);
        setError(null);
        setActiveTab('posts'); setSectionAccess(null); setSocialStats(null);
        if (!profileId) { setError('User ID not provided'); return; }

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
        let query = supabase.from('v_user_profile_with_wallet').select('*');
        if (isNumeric) query = query.eq('profile_id', Number(profileId));
        else query = query.eq('id', profileId);

        const { data, error } = await query.maybeSingle();
        if (cancelled) return;
        if (error) throw error;
        if (!data) { setError('Profile not found'); return; }
        setProfile(data);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchProfile();
    return () => { cancelled = true; };
  }, [profileId]);

  // Fetch social stats + room
  useEffect(() => {
    if (!profile?.profile_id) return;
    let cancelled = false;
    setActiveRoom(null); setUserOwnRoomId(null);
    const fetchExtra = async () => {
      const [socialRes, roomRes] = await Promise.all([
        socialApiEnabled ? Promise.resolve({data:null}) : supabase.rpc('get_profile_social_stats', { p_profile_id: profile.profile_id }),
        socialApiEnabled && sectionDisplay(sectionAccess,'online') !== 'full' ? Promise.resolve({data:null}) : supabase.rpc('get_user_active_room', { p_profile_id: profile.profile_id }),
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
    return () => { cancelled = true; };
  }, [profile?.profile_id, sectionAccess]);

  const isOwnProfile = currentUser?.id === profile?.id;

  useEffect(() => {
    let cancelled = false;
    setPhotos([]);
    setPhotosError(null);
    if (!profile?.id || activeTab !== 'photos' || socialApiEnabled) return;
    setPhotosLoading(true);
    (async () => {
      try {
        const { data, error } = await supabase.from('photos').select('id,url').eq('user_id', profile.id).order('created_at', { ascending: false });
        if (error) throw error;
        if (!cancelled) setPhotos((data || []).map(photo => photo.url));
      } catch (error) { if (!cancelled) setPhotosError(error.message); }
      finally { if (!cancelled) setPhotosLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [profile?.id, activeTab]);

  const vipInfo = getVipInfo(profile);
  const vipStyle = getVipStyle(profile?.vip_number);
  const displayLevel = profile?.xp ? getLevelFromXp(profile.xp)?.currentLevel : profile?.level;
  const onlineStatus = profile ? getOnlineStatus(profile) : null;

  const getAdminBadge = () => {
    if (!profile) return null;
    const role = profile.staff_role || profile.admin_role;
    if (role === 'manager') return { label: 'Manager', icon: ShieldCheck, className: 'bg-purple-100 text-purple-800 border-purple-200' };
    if (role === 'admin') return { label: 'Admin', icon: Shield, className: 'bg-red-100 text-red-800 border-red-200' };
    if (role === 'moderator') return { label: 'Mod', icon: Shield, className: 'bg-blue-100 text-blue-800 border-blue-200' };
    if (profile.isadmin) return { label: 'Admin', icon: Shield, className: 'bg-red-100 text-red-800 border-red-200' };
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
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setCreatingThread(false);
    }
  };

  const handleGiftSent = async (payload) => {
    try {
      const { data, error } = await supabase.rpc('send_profile_gift', {
        p_receiver_id: profile.id,
        p_gift_id: payload.gift_id,
        p_message: payload.message || null,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);
      toast({
        title: '🎁 Gift Sent!',
        description: `Successfully sent gift to ${profile.name}`,
        className: 'bg-green-50 border-green-200 text-green-800',
      });
      setShowGiftPanel(false);
      setWalletRefresh(w => w + 1);
    } catch (err) {
      toast({
        title: 'Error',
        description: err.message === 'insufficient_coins' ? 'Not enough coins!' : err.message,
        variant: 'destructive',
      });
    }
  };

  const handleFollow = async () => {
    if (!currentUser?.id || !profile?.id) return;
    setFollowLoading(true);
    try {
      const { data, error } = await supabase.rpc('toggle_follow', { p_target_id: profile.id });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Could not update follow status');
      if (data?.success) {
        setIsFollowing(data.following);
        setSocialStats(prev => prev ? { ...prev, followers: data.follower_count } : prev);
      }
    } catch (error) { toast({ title: 'Unable to follow', description: error.message, variant: 'destructive' }); }
    finally { setFollowLoading(false); }
  };

  const handleFriendAction = async (action) => {
    if (!currentUser?.id || !profile?.id) return;
    setFriendLoading(true);
    try {
      const { data, error } = await supabase.rpc('handle_friend_request', {
        p_target_id: profile.id,
        p_action: action,
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Could not update friendship');
      setFriendStatus(friendState(data.status));
      if (socialApiEnabled) { const result = await getSocialProfile(profile.profile_id); setSocialStats(result.social); }
      else { const { data: stats } = await supabase.rpc('get_profile_social_stats', { p_profile_id: profile.profile_id }); if (stats?.success) setSocialStats(stats); }
    } catch (error) { toast({ title: 'Unable to update friendship', description: error.message, variant: 'destructive' }); }
    finally { setFriendLoading(false); }
  };

  const handleBlock = async () => {
    setShowMoreMenu(false);
    if (!window.confirm('Block this user?')) return;
    if (!currentUser?.id || !profile?.id) return;
    const { error } = await supabase.from('blocks').insert({ blocker: currentUser.id, blocked: profile.id });
    if (error) { toast({ title: 'Unable to block', description: error.message, variant: 'destructive' }); return; }
    toast({ title: 'User blocked' });
    navigate(-1);
  };

  const TABS = [
    { key: 'posts', label: '📝 Posts' },
    { key: 'photos', label: '🖼️ Photos' },
    { key: 'videos', label: 'Videos' },
    { key: 'saved', label: 'Saved' },
    { key: 'liked', label: 'Liked' },
    { key: 'achievements', label: '🏆 Achievements' },
  ];

  if (loading) return (
    <Layout><div className="flex items-center justify-center min-h-screen"><Loader2 className="w-10 h-10 animate-spin text-rose-500" /></div></Layout>
  );
  if (sectionAccess?.profile?.display === 'hidden') return <Layout><section className="social-state max-w-lg mx-auto my-12"><Shield className="mx-auto mb-3"/><h1 className="text-xl font-bold">This profile is private</h1><p className="my-3">This profile is not shared with you.</p><button className="social-action" onClick={() => navigate(-1)}>Go back</button></section></Layout>;
  if (error || !profile) return (
    <Layout><div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
      <p className="text-gray-500 text-lg">{error || 'Profile not found'}</p>
      <button aria-label="Go back" onClick={() => navigate(-1)} className="text-rose-500 font-semibold hover:text-rose-600 transition">Go Back</button>
    </div></Layout>
  );

  return (
    <Layout>
      <div className="visitor-profile min-h-screen bg-slate-50 pb-20">

        {/* Cover + Back */}
        <div className="visitor-header relative">
          <div className="visitor-cover h-48 shadow-inner relative overflow-hidden">
            {/* Decorative subtle overlay */}
            <div className="absolute inset-0 bg-white/10 backdrop-blur-[2px]"></div>
          </div>
          
          <button
            aria-label="Go back" onClick={() => navigate(-1)}
            className="absolute top-4 left-4 bg-white/20 backdrop-blur-md p-2.5 rounded-full text-white hover:bg-white/30 hover:scale-105 transition-all shadow-lg border border-white/20"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          {/* More Menu */}
          {!isOwnProfile && (
            <div className="absolute top-4 right-4">
              <button
                aria-label="More profile actions" aria-expanded={showMoreMenu} onClick={() => setShowMoreMenu(!showMoreMenu)}
                className="bg-white/20 backdrop-blur-md p-2.5 rounded-full text-white hover:bg-white/30 hover:scale-105 transition-all shadow-lg border border-white/20"
              >
                <MoreVertical className="w-5 h-5" />
              </button>
              {showMoreMenu && (
                <div className="absolute right-0 top-14 bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden w-44 z-50 animate-in fade-in slide-in-from-top-2">
                  <button
                    onClick={() => { setShowMoreMenu(false); setShowReport(true); }}
                    className="w-full text-left px-4 py-3.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors flex items-center gap-2"
                  >
                    <span>🚩</span> Report
                  </button>
                  <div className="h-px bg-gray-100 w-full"></div>
                  <button
                    onClick={handleBlock}
                    className="w-full text-left px-4 py-3.5 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors flex items-center gap-2"
                  >
                    <span>🚫</span> Block
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Profile Card */}
          <div className="visitor-summary mx-auto px-4 -mt-20 relative z-10">
            <div className="visitor-summary-card bg-white/95 backdrop-blur-xl rounded-[2rem] shadow-xl border border-white p-6">
              {/* Avatar + Info */}
              <div className="visitor-identity flex items-start gap-5">
                <div className="relative shrink-0">
                  <img
                    src={profile.avatar_url || '/default-avatar.svg'}
                    alt={profile.name}
                    data-vip-tier={vipInfo.isVip ? vipInfo.tier : undefined}
                    className={cn(
                      'famo-identity-avatar w-24 h-24 rounded-full object-cover border-4 border-white shadow-lg',
                      vipStyle.avatarRingClassName
                    )}
                    onError={(e) => { e.currentTarget.src = '/default-avatar.svg'; }}
                  />
                  {onlineStatus?.isOnline && (
                    <div className="absolute bottom-1.5 right-1.5 w-4 h-4 bg-green-500 border-2 border-white rounded-full shadow-sm">
                      <div className="absolute inset-0 rounded-full bg-green-500 animate-ping opacity-75"></div>
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0 pt-1">
                  <h1 className="text-2xl font-extrabold text-gray-900 truncate tracking-tight">
                    {profile.name}{profile.age ? <span className="text-gray-500 font-medium text-xl">, {profile.age}</span> : ''}
                  </h1>

                  {/* Badges Row */}
                  <div className="flex flex-wrap gap-2 mt-2">
                    {displayLevel > 0 && (
                      <div className="shadow-sm rounded-full">
                        <LevelBadge level={displayLevel} size="sm" showName={false} />
                      </div>
                    )}
                    {adminBadge && (
                      <span className={cn('inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border shadow-sm', adminBadge.className)}>
                        <adminBadge.icon className="w-3.5 h-3.5" />
                        {adminBadge.label}
                      </span>
                    )}
                    {vipInfo.isVip && (
                      <VipBadge tier={vipInfo.tier} />
                    )}
                  </div>

                  {/* ID + Country */}
                  <div className="flex flex-wrap items-center gap-2 mt-2.5">
                    {profile.profile_id && (
                      <span className="text-xs font-semibold text-gray-500 bg-gray-100/80 px-2.5 py-1 rounded-full shadow-inner">
                        ID: {profile.profile_id}
                      </span>
                    )}
                    <ProfileLocation profile={profile} />
                  </div>
                </div>
              </div>

              {/* Social Stats */}
              {displayedFamily && <div className="flex flex-wrap items-center gap-2 mt-4">
                <FamilyBadge name={displayedFamily.name} />
                {displayedFamily.isLeader && <FamilyLeaderBadge />}
              </div>}
              {socialStats && <div className="flex items-center gap-2 mt-6 pt-5 border-t border-gray-100">
                {['followers','following','friends'].filter(kind => sectionDisplay(sectionAccess,kind) !== 'hidden').map(kind => <button key={kind} onClick={() => navigate(`/user/${profile.profile_id}/connections/${kind}`)} className="flex-1 min-h-[44px] text-center">
                  <strong className="text-xl font-black text-slate-800 block">{socialStats[kind] == null ? 'Private' : Number(socialStats[kind]).toLocaleString()}</strong>
                  <span className="text-[11px] font-semibold text-slate-500 capitalize">{kind}</span>
                </button>)}
              </div>}
              {/* About Me */}
              {!isOwnProfile && <button className="social-action w-full mt-3" onClick={() => navigate(`/user/${profile.profile_id}/connections/mutual`)}>View mutual friends</button>}
              {profile.bio && (
                <div className="mt-5 pt-5 border-t border-gray-100/80">
                  <p className="text-sm text-gray-600 leading-relaxed font-medium bg-gray-50/50 p-3 rounded-xl border border-gray-100">
                    {profile.bio}
                  </p>
                </div>
              )}

              {/* Action Buttons - Icon Style */}
              {!isOwnProfile && currentUser && (
                <div className="visitor-actions mt-6 pt-5 border-t border-gray-100/80">
                  <div className="flex items-center justify-center gap-5 flex-wrap">
                    <button onClick={() => setShowRoomInvite(true)} className="flex flex-col items-center gap-1.5 group"><span className="w-12 h-12 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center"><Home size={24}/></span><span className="text-[11px] font-bold text-gray-500">Invite</span></button>
                    {/* Message */}
                    <button
                      onClick={handleMessage}
                      disabled={creatingThread}
                      className="visitor-action-primary visitor-action-message flex flex-col items-center gap-1.5 group"
                    >
                      <div className="w-12 h-12 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-full flex items-center justify-center shadow-lg shadow-indigo-200 group-hover:shadow-indigo-300 group-hover:scale-110 transition-all duration-300">
                        {creatingThread ? <Loader2 className="w-6 h-6 text-white animate-spin" /> : <MessageCircle className="w-6 h-6 text-white" />}
                      </div>
                      <span className="text-[11px] font-bold text-gray-500 group-hover:text-indigo-600 transition-colors">Message</span>
                    </button>

                    {/* Gift */}
                    <button
                      onClick={() => setShowGiftPanel(true)}
                      className="flex flex-col items-center gap-1.5 group"
                    >
                      <div className="w-12 h-12 bg-gradient-to-br from-rose-400 to-pink-600 rounded-full flex items-center justify-center shadow-lg shadow-rose-200 group-hover:shadow-rose-300 group-hover:scale-110 transition-all duration-300">
                        <Gift className="w-6 h-6 text-white" />
                      </div>
                      <span className="text-[11px] font-bold text-gray-500 group-hover:text-rose-500 transition-colors">Gift</span>
                    </button>

                    {/* Follow */}
                    <button
                      onClick={handleFollow}
                      disabled={followLoading}
                      className="visitor-action-primary flex flex-col items-center gap-1.5 group"
                    >
                      <div className={cn(
                        'w-12 h-12 rounded-full flex items-center justify-center shadow-lg transition-all duration-300',
                        isFollowing
                          ? 'bg-gray-100 shadow-inner group-hover:bg-gray-200'
                          : 'bg-gradient-to-br from-violet-500 to-fuchsia-600 shadow-violet-200 group-hover:shadow-violet-300 group-hover:scale-110'
                      )}>
                        {followLoading ? <Loader2 className={cn("w-6 h-6 animate-spin", isFollowing ? "text-gray-500" : "text-white")} /> :
                          isFollowing ? <UserMinus className="w-6 h-6 text-gray-500" /> : <Users className="w-6 h-6 text-white" />}
                      </div>
                      <span className={cn("text-[11px] font-bold transition-colors", isFollowing ? "text-gray-500" : "text-gray-500 group-hover:text-violet-600")}>
                        {isFollowing ? 'Unfollow' : 'Follow'}
                      </span>
                    </button>

                    {/* Add Friend */}
                    <button
                      onClick={() => {
                        if (friendStatus === 'none') handleFriendAction('send');
                        else if (friendStatus === 'pending_sent') handleFriendAction('cancel');
                        else if (friendStatus === 'pending_received') handleFriendAction('accept');
                        else if (friendStatus === 'friends') handleFriendAction('unfriend');
                      }}
                      disabled={friendLoading}
                      className="flex flex-col items-center gap-1.5 group"
                    >
                      <div className={cn(
                        'w-12 h-12 rounded-full flex items-center justify-center shadow-lg transition-all duration-300',
                        friendStatus === 'friends' ? 'bg-gradient-to-br from-emerald-400 to-green-500 shadow-green-200 group-hover:shadow-green-300 group-hover:scale-110' :
                        friendStatus === 'pending_sent' ? 'bg-gray-100 shadow-inner group-hover:bg-gray-200' :
                        friendStatus === 'pending_received' ? 'bg-gradient-to-br from-amber-400 to-orange-500 shadow-amber-200 group-hover:shadow-amber-300 group-hover:scale-110' :
                        'bg-gradient-to-br from-teal-400 to-emerald-600 shadow-teal-200 group-hover:shadow-teal-300 group-hover:scale-110'
                      )}>
                        {friendLoading ? <Loader2 className={cn("w-6 h-6 animate-spin", friendStatus === 'pending_sent' ? "text-gray-500" : "text-white")} /> :
                          friendStatus === 'friends' ? <UserCheck className="w-6 h-6 text-white" /> :
                          friendStatus === 'pending_sent' ? <UserCheck className="w-6 h-6 text-gray-500" /> :
                          <UserPlus className="w-6 h-6 text-white" />}
                      </div>
                      <span className={cn("text-[11px] font-bold transition-colors",
                        friendStatus === 'friends' ? 'text-gray-500 group-hover:text-green-600' :
                        friendStatus === 'pending_sent' ? 'text-gray-500' :
                        friendStatus === 'pending_received' ? 'text-gray-500 group-hover:text-amber-600' :
                        'text-gray-500 group-hover:text-teal-600'
                      )}>
                        {friendStatus === 'friends' ? 'Friends' :
                         friendStatus === 'pending_sent' ? 'Pending' :
                         friendStatus === 'pending_received' ? 'Accept' : 'Add'}
                      </span>
                    </button>

                    {/* Room - ثابت دايماً، ينقل لروم المستخدم الخاص به */}
                    {userOwnRoomId && (
                      <button
                        onClick={() => navigate(`/rooms/${userOwnRoomId}`)}
                        className="flex flex-col items-center gap-1 group"
                      >
                        <div className="w-11 h-11 bg-amber-500 rounded-full flex items-center justify-center shadow-sm group-hover:bg-amber-600 transition">
                          <Home className="w-5 h-5 text-white" />
                        </div>
                        <span className="text-[10px] text-gray-500">Room</span>
                      </button>
                    )}

                    {/* Track - ثابت دايماً للأصدقاء، يتفعّل ويضيء بس لو متواجد فعلياً */}
                    {friendStatus === 'friends' && (
                      <button
                        onClick={() => {
                          if (!activeRoom?.success) return;
                          if (window.confirm(
                            `${profile.name} is in "${activeRoom.room_title || 'a room'}"\nWould you like to join?`
                          )) {
                            navigate(`/rooms/${activeRoom.room_id}`);
                          }
                        }}
                        disabled={!activeRoom?.success}
                        className="flex flex-col items-center gap-1 group disabled:cursor-not-allowed"
                      >
                        <div className={cn(
                          'w-11 h-11 rounded-full flex items-center justify-center shadow-sm transition',
                          activeRoom?.success
                            ? 'bg-cyan-600 group-hover:bg-cyan-700 animate-pulse'
                            : 'bg-gray-300'
                        )}>
                          <Navigation className="w-5 h-5 text-white" />
                        </div>
                        <span className="text-[10px] text-gray-500">Track</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Details */}
        <div className="visitor-content mx-auto px-4 mt-6">
          {(profile.occupation || profile.gender) && (
            <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-5 mb-5 hover:shadow-md transition-shadow">
              <div className="grid grid-cols-2 gap-4">
                {profile.occupation && (
                  <div className="bg-gray-50/50 p-3 rounded-2xl border border-gray-100">
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5">Occupation</p>
                    <p className="text-sm font-bold text-gray-800 flex items-center gap-2">
                      <span className="text-lg">💼</span> {profile.occupation}
                    </p>
                  </div>
                )}
                {profile.gender && (
                  <div className="bg-gray-50/50 p-3 rounded-2xl border border-gray-100">
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5">Gender</p>
                    <p className="text-sm font-bold text-gray-800 flex items-center gap-2">
                      <span className={cn(
                        'inline-flex items-center justify-center w-7 h-7 rounded-full text-white text-xs font-bold',
                        profile.gender?.toLowerCase() === 'male' ? 'bg-blue-500' : 
                        profile.gender?.toLowerCase() === 'female' ? 'bg-pink-500' : 'bg-gray-400'
                      )}>
                        {profile.gender?.toLowerCase() === 'male' ? '♂' :
                         profile.gender?.toLowerCase() === 'female' ? '♀' : '?'}
                      </span> {profile.gender}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Interests */}
          {Array.isArray(profile.interests) && profile.interests.length > 0 && (
            <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-5 mb-5 hover:shadow-md transition-shadow">
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-3">Interests</p>
              <div className="flex flex-wrap gap-2.5">
                {profile.interests.map((interest, i) => (
                  <span key={i} className="bg-gradient-to-r from-indigo-50 to-purple-50 text-indigo-700 border border-indigo-100/50 px-4 py-1.5 rounded-full text-xs font-bold shadow-sm hover:shadow hover:scale-105 transition-all cursor-default">
                    {interest}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Tabs */}
          <div className="visitor-profile-tabs flex gap-2 bg-white rounded-2xl p-1.5 shadow-sm border border-gray-100 mb-5" aria-label="Profile sections">
            {TABS.filter(tab => sectionDisplay(sectionAccess, tab.key) !== 'hidden').map(tab => (
              <button
                key={tab.key}
                aria-pressed={activeTab === tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  'flex-1 py-2.5 rounded-xl text-sm font-bold transition-all duration-300',
                  activeTab === tab.key
                    ? 'bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-md shadow-rose-200 scale-[1.02]'
                    : 'text-gray-500 hover:bg-gray-50 hover:text-gray-800'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="animate-in fade-in slide-in-from-bottom-2 duration-500">
            {activeTab === 'posts' && (
              socialApiEnabled ? <ProfileSection profileId={profile.profile_id} section="posts"/> : <UserWall profileId={profile.profile_id} isOwner={false} />
            )}
            {activeTab === 'photos' && (
              <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-5">
                {socialApiEnabled ? <ProfileSection profileId={profile.profile_id} section="photos" /> : photosLoading ? <p role="status">Loading photos…</p> : photosError ? <p role="alert">Unable to load photos: {photosError}</p> : <PhotoGallery
                  userId={profile.id}
                  photos={photos}
                  isOwner={false}
                />}
              </div>
            )}
            {['videos','saved','liked'].includes(activeTab) && <ProfileSection key={activeTab} profileId={profile.profile_id} section={activeTab} />}
            {activeTab === 'achievements' && (
              <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-5">
                <div className="py-12 text-center">
                  <div className="w-20 h-20 bg-amber-50 rounded-full flex items-center justify-center mx-auto mb-4 shadow-inner">
                    <p className="text-4xl">🏆</p>
                  </div>
                  <p className="text-gray-800 font-bold text-lg mb-1">Achievements</p>
                  <p className="text-gray-400 text-sm font-medium">Coming soon to this profile</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Gift Panel */}
        {showGiftPanel && profile && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end animate-in fade-in duration-300">
            <div className="bg-white w-full rounded-t-[2.5rem] max-h-[75vh] overflow-y-auto shadow-2xl animate-in slide-in-from-bottom-full duration-300">
              <GiftPanel
                recipientId={profile.id}
                recipientName={profile.name}
                onClose={() => setShowGiftPanel(false)}
                onGiftSent={handleGiftSent}
              />
            </div>
          </div>
        )}

        {/* Report Modal */}
        <InviteToRoomDialog recipient={profile} open={showRoomInvite} onOpenChange={setShowRoomInvite} />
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
