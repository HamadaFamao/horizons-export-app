import { staffRoleErrorMessage } from '@/lib/staffRoleError';
import { adminGetUserReferralSummary, adminListUserReferrals, adminSetUserReferralAccess } from '@/lib/userReferralApi';
import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, Search, Edit, Ban, Shield, Trash2, Eye, Mail, MailWarning, Users, Link2 } from 'lucide-react';
import { useAdminPermissions } from '@/contexts/AdminPermissionsContext';
import CountrySelect from '@/components/CountrySelect';
import { DEFAULT_AVATAR } from '@/lib/constants';
import { Textarea } from '@/components/ui/textarea';
import PostUploader from '@/components/PostUploader';
import UserPostsList from '@/components/UserPostsList';

export default function AdminUsers() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const initialSearchParam = (searchParams.get('search') || '').trim();
  const [users, setUsers] = useState([]);
  const [searchTerm, setSearchTerm] = useState(initialSearchParam);
  const [emailFilterTab, setEmailFilterTab] = useState(initialSearchParam ? 'all' : 'with_email'); // 'with_email' | 'without_email' | 'all'
  const [emailCounts, setEmailCounts] = useState({ with_email: 0, without_email: 0, all: 0 });
  const [loading, setLoading] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [editingOriginal, setEditingOriginal] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [banningUser, setBanningUser] = useState(null);
  const [banDuration, setBanDuration] = useState('24');
  const [banReason, setBanReason] = useState('');
  const [isBanning, setIsBanning] = useState(false);
  const [viewingUser, setViewingUser] = useState(null);
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [postsRefreshKey, setPostsRefreshKey] = useState(0);
  const [adminStudioKind, setAdminStudioKind] = useState('standard');
  const [referralsList, setReferralsList] = useState([]);
  const [referralsLoading, setReferralsLoading] = useState(false);
  const [referralSearchTerm, setReferralSearchTerm] = useState('');
  const [referralSearchResults, setReferralSearchResults] = useState([]);
  const [referralSearchLoading, setReferralSearchLoading] = useState(false);
  const [referralGrantRate, setReferralGrantRate] = useState(5);
  const [referralBusyUserId, setReferralBusyUserId] = useState(null);
  const [referralDialogUser, setReferralDialogUser] = useState(null);
  const [referralDialogState, setReferralDialogState] = useState({
    loading: false,
    enabled: false,
    commission_rate: 5,
    referral_code: '',
    referred_count: 0,
    total_recharged_coins: 0,
    total_commission_gems: 0,
  });
  const [referralAdminState, setReferralAdminState] = useState({
    loading: false,
    enabled: false,
    commission_rate: 5,
    referral_code: '',
    referred_count: 0,
    total_recharged_coins: 0,
    total_commission_gems: 0,
    orig_enabled: false,
    orig_rate: 5,
  });
  const PAGE_SIZE = 50;
  const addPhotoInputRef = useRef(null);

  const { staffRole } = useAdminPermissions();
  const { toast } = useToast();

  const VIP_TIERS = [
    { label: '— Free (Standard • 300 Coins/AI Video)', value: 0 },
    { label: '🥉 VIP Bronze (Tier 1 • 2 AI Videos/mo)', value: 1 },
    { label: '🥈 VIP Silver (Tier 2 • 4 AI Videos/mo)', value: 2 },
    { label: '🥇 VIP Gold (Tier 3 • 10 AI Videos/mo)', value: 3 },
    { label: '👑 VIP Platinum (Tier 4 • 25 AI Videos/mo)', value: 4 },
    { label: '💎 VIP Diamond Elite (Tier 5 • Unlimited AI Video)', value: 5 },
  ];

  const BAN_OPTIONS = [
    { label: '1 hour',   value: '1' },
    { label: '24 hours', value: '24' },
    { label: '3 days',   value: '72' },
    { label: '7 days',   value: '168' },
    { label: '30 days',  value: '720' },
    { label: 'Permanent', value: '0' },
  ];

  const STAFF_ROLES = [
    { label: '— None',        value: 'none' },
    { label: '👑 Manager',     value: 'manager' },
    { label: '🔵 Super Admin', value: 'super_admin' },
    { label: '🟢 Moderator',   value: 'moderator' },
    { label: '🟡 Finance',     value: 'finance' },
  ];

  const handleBanUser = async () => {
    if (!banningUser) return;
    setIsBanning(true);
    try {
      const hours = parseInt(banDuration);
      const bannedUntil = hours === 0 ? null : new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();

      const { error } = await supabase.from('user_bans').upsert({
        user_id: banningUser.user_uuid,
        banned_until: bannedUntil,
        reason: banReason || null,
        is_active: true,
        banned_by: (await supabase.auth.getUser()).data?.user?.id,
      }, { onConflict: 'user_id' });

      if (error) throw error;

      toast({ title: hours === 0 ? '⛔ User permanently banned' : `👢 User banned for ${banDuration}h` });
      setBanningUser(null);
      setBanReason('');
      setBanDuration('24');
    } catch (e) {
      toast({ title: 'Error', description: e.message, variant: 'destructive' });
    } finally {
      setIsBanning(false);
    }
  };

  const handleUnban = async (userId) => {
    const { error } = await supabase
      .from('user_bans')
      .update({ is_active: false })
      .eq('user_id', userId);
    if (!error) toast({ title: '✅ User unbanned' });
    fetchUsers();
  };

  const handleDeleteAvatar = async (user) => {
    if (!window.confirm('Delete this user\'s avatar?')) return;
    const { error } = await supabase
      .from('profiles')
      .update({ avatar_url: null })
      .eq('profile_id', user.profile_id);
    if (!error) {
      toast({ title: '🗑️ Avatar deleted' });
      fetchUsers();
    }
  };

  const handleSetStaffRole = async (userOrId, role) => {
    const targetUser =
      typeof userOrId === 'object' && userOrId !== null
        ? userOrId
        : users.find((u) => u.user_uuid === userOrId || u.profile_id === userOrId);
    const targetProfileId =
      targetUser?.profile_id ?? (typeof userOrId === 'number' ? userOrId : null);

    if (!targetProfileId) {
      toast({ title: 'Error', description: 'Could not resolve user profile_id.', variant: 'destructive' });
      return;
    }

    const { data: roleData, error } = await supabase.rpc('update_user_staff_role', {
      p_profile_id: targetProfileId,
      p_staff_role: role || 'none',
    });

    if (!error && roleData?.success !== false) {
      toast({ title: '✅ Role updated' });
      fetchUsers();
    } else {
      toast({ title: 'Error', description: staffRoleErrorMessage(error || roleData?.error), variant: 'destructive' });
    }
  };

  const fetchEmailCounts = async () => {
    try {
      const { data, error } = await supabase.rpc('admin_users_email_counts_secure');
      if (error || !data) return;
      setEmailCounts({
        all: Number(data.all || 0),
        with_email: Number(data.with_email || 0),
        without_email: Number(data.without_email || 0),
      });
    } catch {
      // non-fatal stats count error
    }
  };

  const fetchUsers = async (
    currentPage = page,
    currentTab = emailFilterTab,
    overrideSearch = searchTerm
  ) => {
    setLoading(true);

    const cleanSearch = (overrideSearch || '').trim();
    const { data: result, error } = await supabase.rpc('admin_list_users_secure', {
      p_tab: currentTab || 'all',
      p_search: cleanSearch || null,
      p_limit: PAGE_SIZE,
      p_offset: currentPage * PAGE_SIZE,
    });

    if (error) {
      toast({ title: "Error fetching users", description: staffRoleErrorMessage(error), variant: 'destructive' });
      setLoading(false);
      return;
    }

    const data = Array.isArray(result?.rows) ? result.rows : [];
    setTotalCount(Number(result?.total_count || 0));

    // جيب الـ bans
    const userIds = (data || []).map(u => u.user_uuid).filter(Boolean);
    let bansMap = {};
    if (userIds.length > 0) {
      const { data: bansData } = await supabase
        .from('user_bans')
        .select('user_id, banned_until, reason, is_active')
        .in('user_id', userIds)
        .eq('is_active', true);

      (bansData || []).forEach(b => {
        const isStillBanned = !b.banned_until || new Date(b.banned_until) > new Date();
        if (isStillBanned) bansMap[b.user_id] = b;
      });
    }

    setUsers((data || []).map(u => ({
      ...u,
      ban: bansMap[u.user_uuid] || null,
    })));
    setLoading(false);
  };

  const fetchReferralsDirectory = async () => {
    setReferralsLoading(true);
    try {
      const items = await adminListUserReferrals();
      setReferralsList(items);
    } catch (err) {
      toast({ title: 'Error loading referrals', description: staffRoleErrorMessage(err), variant: 'destructive' });
    } finally {
      setReferralsLoading(false);
    }
  };

  useEffect(() => {
    const paramSearch = (searchParams.get('search') || '').trim();
    fetchEmailCounts();
    void fetchReferralsDirectory();
    if (paramSearch) {
      setSearchTerm(paramSearch);
      setEmailFilterTab('all');
      setPage(0);
      fetchUsers(0, 'all', paramSearch);
    } else {
      fetchUsers(0, 'with_email', '');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleTabChange = (nextTab) => {
    setEmailFilterTab(nextTab);
    if (nextTab === 'referrals') {
      void fetchReferralsDirectory();
      return;
    }
    setPage(0);
    fetchUsers(0, nextTab);
  };

  const handleSearchUsersForReferral = async (e) => {
    e?.preventDefault();
    const clean = referralSearchTerm.trim();
    setReferralSearchLoading(true);
    try {
      const { data: result, error } = await supabase.rpc('admin_list_users_secure', {
        p_tab: 'all',
        p_search: clean || null,
        p_limit: 20,
        p_offset: 0,
      });
      if (error) throw error;
      setReferralSearchResults(Array.isArray(result?.rows) ? result.rows : []);
    } catch (err) {
      toast({ title: 'Search failed', description: staffRoleErrorMessage(err), variant: 'destructive' });
    } finally {
      setReferralSearchLoading(false);
    }
  };

  const handleQuickToggleReferral = async (userId, nextEnabled, nextRate = 5) => {
    if (!userId || referralBusyUserId) return;
    setReferralBusyUserId(userId);
    try {
      const res = await adminSetUserReferralAccess(userId, nextEnabled, nextRate);
      toast({
        title: nextEnabled ? '✅ Referral Link Enabled' : '⏸️ Referral Link Disabled',
        description: res?.referral_code ? `Code: ${res.referral_code} (${res.commission_rate}%)` : undefined,
      });
      await fetchReferralsDirectory();
      if (referralDialogUser?.user_uuid === userId && res?.success) {
        setReferralDialogState({
          loading: false,
          enabled: Boolean(res.enabled),
          commission_rate: Number(res.commission_rate ?? 5),
          referral_code: res.referral_code || '',
          referred_count: Number(res.referred_count || 0),
          total_recharged_coins: Number(res.total_recharged_coins || 0),
          total_commission_gems: Number(res.total_commission_gems || 0),
        });
      }
    } catch (err) {
      toast({ title: 'Failed to update referral', description: staffRoleErrorMessage(err), variant: 'destructive' });
    } finally {
      setReferralBusyUserId(null);
    }
  };

  const openReferralDialogForUser = (user) => {
    setReferralDialogUser(user);
    setReferralDialogState({
      loading: true,
      enabled: false,
      commission_rate: 5,
      referral_code: '',
      referred_count: 0,
      total_recharged_coins: 0,
      total_commission_gems: 0,
    });
    if (user?.user_uuid) {
      void adminGetUserReferralSummary(user.user_uuid)
        .then((res) => {
          if (!res?.success) return;
          setReferralDialogState({
            loading: false,
            enabled: Boolean(res.enabled),
            commission_rate: Number(res.commission_rate ?? 5),
            referral_code: res.referral_code || '',
            referred_count: Number(res.referred_count || 0),
            total_recharged_coins: Number(res.total_recharged_coins || 0),
            total_commission_gems: Number(res.total_commission_gems || 0),
          });
        })
        .catch(() => setReferralDialogState((prev) => ({ ...prev, loading: false })));
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(0);
    fetchUsers(0, emailFilterTab);
  };

  const handleSaveChanges = async () => {
    if (!editingUser) return;
    setIsSaving(true);

    const {
      profile_id,
      name,
      gender,
      age,
      living_in_code,
      from_code,
      avatar_url,
      bio,
      occupation,
      marital_status,
      lookingfor,
      staff_role,
      user_uuid,
      verified,
      vip_tier_select,
    } = editingUser;

    const profilePatch = {
      name,
      gender,
      age: Number.isFinite(age) ? age : null,
      living_in_code,
      from_code,
      avatar_url,
      bio,
      occupation,
      marital_status,
      lookingfor,
    };

    const { error } = await supabase
      .from('profiles')
      .update(profilePatch)
      .eq('profile_id', profile_id);

    if (error) {
      toast({ title: 'Error saving user', description: staffRoleErrorMessage(error), variant: 'destructive' });
      setIsSaving(false);
      return;
    }

    const origVipTier = editingOriginal?.is_vip ? Number(editingOriginal?.vip_number) || 1 : 0;
    const nextVipTier = vip_tier_select !== undefined ? Number(vip_tier_select) || 0 : origVipTier;
    if (nextVipTier !== origVipTier) {
      if (nextVipTier === 0 || origVipTier > nextVipTier) {
        const { data: revokeData, error: revokeErr } = await supabase.rpc('admin_manage_vip_subscription', {
          p_target_user_id: user_uuid,
          p_action: 'revoke',
        });
        if (revokeErr || !revokeData?.success) {
          toast({
            title: '⚠️ Profile saved but VIP update failed',
            description: staffRoleErrorMessage(revokeErr || revokeData?.error),
            variant: 'destructive',
          });
          setIsSaving(false);
          return;
        }
      }

      if (nextVipTier >= 1 && nextVipTier <= 5) {
        const { data: vipData, error: vipError } = await supabase.rpc('admin_manage_vip_subscription', {
          p_target_user_id: user_uuid,
          p_action: 'grant_or_extend',
          p_tier: nextVipTier,
          p_days: 365,
        });
        if (vipError || !vipData?.success) {
          toast({
            title: '⚠️ Profile saved but VIP update failed',
            description: staffRoleErrorMessage(vipError || vipData?.error),
            variant: 'destructive',
          });
          setIsSaving(false);
          return;
        }
      }
    }

    const nextVerified = Boolean(verified);
    const origVerified = Boolean(editingOriginal?.verified);
    if (nextVerified !== origVerified) {
      const { data: verifyData, error: verifyError } = await supabase.rpc('admin_set_verification_badge', {
        p_target_type: 'user',
        p_target_id: user_uuid,
        p_verified: nextVerified,
        p_note: null,
        p_duration_months: 12,
      });
      if (verifyError || !verifyData?.success) {
        toast({
          title: '⚠️ Profile saved but verification badge update failed',
          description: staffRoleErrorMessage(verifyError || verifyData?.error),
          variant: 'destructive',
        });
        setIsSaving(false);
        return;
      }
    }

    const nextStaffRole = staff_role || null;
    const origStaffRole = editingOriginal?.staff_role || null;
    if (staffRole === 'manager' && nextStaffRole !== origStaffRole) {
      const { data: roleData, error: roleError } = await supabase.rpc('update_user_staff_role', {
        p_profile_id: profile_id,
        p_staff_role: nextStaffRole || 'none',
      });
      if (roleError || !roleData?.success) {
        console.error('[STAFF_ROLE_UPDATE_ERROR]', roleError || roleData?.error);
        toast({
          title: '⚠️ Profile saved but role update failed',
          description: staffRoleErrorMessage(roleError || roleData?.error),
          variant: 'destructive',
        });
        setIsSaving(false);
        return;
      }
    }

    const nextRefEnabled = Boolean(referralAdminState.enabled);
    const nextRefRate = Math.max(0, Math.min(25, Number(referralAdminState.commission_rate ?? 5) || 0));
    if (
      user_uuid &&
      (nextRefEnabled !== Boolean(referralAdminState.orig_enabled) ||
        nextRefRate !== Number(referralAdminState.orig_rate ?? 5))
    ) {
      try {
        await adminSetUserReferralAccess(user_uuid, nextRefEnabled, nextRefRate);
      } catch (refErr) {
        toast({
          title: '⚠️ Profile saved but referral settings failed',
          description: staffRoleErrorMessage(refErr),
          variant: 'destructive',
        });
        setIsSaving(false);
        return;
      }
    }

    toast({ title: '✅ User updated successfully' });
    setEditingUser(null);
    setEditingOriginal(null);
    fetchUsers();
    setIsSaving(false);
  };

  const handleEditFieldChange = (key, value) => {
    setEditingUser(prev => ({...prev, [key]: value}));
  }

  const parsePhotos = (photos) => {
    if (!photos) return [];
    if (Array.isArray(photos)) return photos;
    try { return JSON.parse(photos); } catch { return []; }
  };

  const handleEditCountryChange = (key, opt) => {
    console.log('[COUNTRY_SELECT]', key, opt);
    const code = opt?.code || opt?.value || opt || null;
    setEditingUser(prev => ({...prev, [key]: code}));
  }

  return (
    <div className="p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-2xl font-bold">Users Management</h1>
      </div>

      {/* Separate Real Email Accounts vs No-Email (Virtual/Demo) Accounts */}
      <div className="flex flex-wrap gap-2 mb-4">
        <button
          type="button"
          onClick={() => handleTabChange('with_email')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
            emailFilterTab === 'with_email'
              ? 'border-sky-600 bg-sky-600 text-white shadow-sm'
              : 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
          }`}
        >
          <Mail className="h-3.5 w-3.5" />
          <span>Real Users With Email ({emailCounts.with_email})</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('without_email')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
            emailFilterTab === 'without_email'
              ? 'border-amber-600 bg-amber-600 text-white shadow-sm'
              : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
          }`}
        >
          <MailWarning className="h-3.5 w-3.5" />
          <span>Without Email — Virtual / Demo ({emailCounts.without_email})</span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('all')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
            emailFilterTab === 'all'
              ? 'border-slate-800 bg-slate-800 text-white shadow-sm'
              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          <span>All Accounts ({emailCounts.all})</span>
        </button>

        <button
          type="button"
          data-testid="admin-users-referrals-tab"
          onClick={() => handleTabChange('referrals')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
            emailFilterTab === 'referrals'
              ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
          }`}
        >
          <Link2 className="h-3.5 w-3.5" />
          <span>
            User Referrals · صلاحيات الإحالة ({referralsList.filter((r) => r.enabled).length})
          </span>
        </button>
      </div>

      {emailFilterTab === 'referrals' ? (
        <div className="space-y-6" data-testid="admin-referrals-panel">
          {/* Quick Search & Grant Referral Permission */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-4">
            <div>
              <h2 className="text-base font-bold text-emerald-950">
                🔗 Grant User Referral Link Permission · منح صلاحية رابط الإحالة لمستخدم
              </h2>
              <p className="text-xs text-slate-600">
                Search for any account by name, email, or Profile ID, set commission % in Gems (default 5% = 5 💎 per 100 coins), and click Enable.
              </p>
            </div>

            <form onSubmit={handleSearchUsersForReferral} className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[220px]">
                <Label className="text-xs">Search User (Name / Email / Profile ID)</Label>
                <Input
                  placeholder="Type name, email, or profile_id..."
                  value={referralSearchTerm}
                  onChange={(e) => setReferralSearchTerm(e.target.value)}
                />
              </div>
              <div className="w-36">
                <Label className="text-xs">Default Rate (% 💎)</Label>
                <Input
                  type="number"
                  min="0"
                  max="25"
                  step="0.5"
                  value={referralGrantRate}
                  onChange={(e) => setReferralGrantRate(e.target.value === '' ? 5 : Number(e.target.value))}
                />
              </div>
              <Button type="submit" disabled={referralSearchLoading}>
                {referralSearchLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Search className="h-4 w-4 mr-1" />}
                Search
              </Button>
            </form>

            {referralSearchResults.length > 0 && (
              <div className="rounded-lg border bg-white divide-y max-h-72 overflow-y-auto">
                {referralSearchResults.map((u) => {
                  const existing = referralsList.find((r) => r.user_id === u.user_uuid);
                  const isBusy = referralBusyUserId === u.user_uuid;
                  return (
                    <div key={u.user_uuid} className="flex flex-wrap items-center justify-between gap-3 p-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={u.avatar_url || DEFAULT_AVATAR}
                          alt={u.name}
                          onError={(e) => { e.target.src = DEFAULT_AVATAR; }}
                          className="h-9 w-9 rounded-full object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">
                            {u.name} <span className="text-xs font-mono text-slate-500">#{u.profile_id}</span>
                          </p>
                          <p className="text-xs text-slate-500 truncate">{u.email || 'No email'}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {existing?.enabled ? (
                          <>
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                              ✓ Active · {existing.referral_code} ({existing.commission_rate}%)
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isBusy}
                              onClick={() => handleQuickToggleReferral(u.user_uuid, false, existing.commission_rate)}
                            >
                              Disable
                            </Button>
                          </>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleQuickToggleReferral(u.user_uuid, true, referralGrantRate)}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                          >
                            {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Link2 className="h-3.5 w-3.5 mr-1" />}
                            Grant Referral ({referralGrantRate}%)
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Configured Referrers Directory */}
          <div className="bg-white rounded-lg shadow-md overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Profile ID</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Referral Code</TableHead>
                  <TableHead>Rate (% 💎)</TableHead>
                  <TableHead>Invited</TableHead>
                  <TableHead>Recharged (🪙)</TableHead>
                  <TableHead>Earned (💎)</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {referralsLoading ? (
                  <TableRow><TableCell colSpan={9} className="text-center p-6"><Loader2 className="mx-auto animate-spin" /></TableCell></TableRow>
                ) : referralsList.length === 0 ? (
                  <TableRow><TableCell colSpan={9} className="text-center p-6 text-slate-500">No users have referral permission yet. Search above to grant access.</TableCell></TableRow>
                ) : referralsList.map((row) => {
                  const isBusy = referralBusyUserId === row.user_id;
                  return (
                    <TableRow key={row.user_id}>
                      <TableCell className="flex items-center gap-2">
                        <img
                          src={row.avatar_url || DEFAULT_AVATAR}
                          alt={row.display_name}
                          onError={(e) => { e.target.src = DEFAULT_AVATAR; }}
                          className="h-8 w-8 rounded-full object-cover shrink-0"
                        />
                        <span className="font-semibold text-sm text-slate-900">{row.display_name}</span>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{row.profile_id || '—'}</TableCell>
                      <TableCell>
                        {row.enabled ? (
                          <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">Active</span>
                        ) : (
                          <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">Disabled</span>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs font-bold">{row.referral_code}</TableCell>
                      <TableCell className="font-bold text-emerald-700">{row.commission_rate}%</TableCell>
                      <TableCell className="tabular-nums">{Number(row.referred_count || 0)}</TableCell>
                      <TableCell className="tabular-nums">🪙 {Number(row.total_recharged_coins || 0).toLocaleString()}</TableCell>
                      <TableCell className="tabular-nums font-bold text-cyan-700">💎 {Number(row.total_commission_gems || 0).toLocaleString()}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant={row.enabled ? 'outline' : 'default'}
                            disabled={isBusy}
                            onClick={() => handleQuickToggleReferral(row.user_id, !row.enabled, row.commission_rate)}
                          >
                            {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : row.enabled ? 'Disable' : 'Enable'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              openReferralDialogForUser({
                                user_uuid: row.user_id,
                                name: row.display_name,
                                profile_id: row.profile_id,
                              })
                            }
                          >
                            Rate
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : (
      <>
      <form onSubmit={handleSearch} className="flex gap-2 mb-6">
        <Input
          placeholder="Search by name, email, or profile_id..."
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
        />
        <Button type="submit" disabled={loading}>
          {loading ? <Loader2 className="animate-spin" /> : <Search />}
        </Button>
      </form>

      <div className="bg-white rounded-lg shadow-md overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Profile ID</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Gender</TableHead>
              <TableHead>Age</TableHead>
              <TableHead>From</TableHead>
              <TableHead>Living In</TableHead>
              <TableHead>Created At</TableHead>
              <TableHead>Ban</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
                <TableRow><TableCell colSpan={10} className="text-center"><Loader2 className="mx-auto animate-spin" /></TableCell></TableRow>
            ) : users.map(user => (
              <TableRow key={user.user_uuid}>
                <TableCell className="flex items-center gap-2.5">
                    <img
                        src={user.avatar_url || DEFAULT_AVATAR}
                        onError={(e) => { e.target.src = DEFAULT_AVATAR; }}
                        alt="avatar"
                        className="w-10 h-10 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{user.name}</div>
                      {user.email ? (
                        <div className="text-[11px] font-mono text-sky-700 truncate max-w-[200px]">
                          {user.email}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-200">
                          No Email (Virtual)
                        </span>
                      )}
                    </div>
                </TableCell>
                <TableCell>{user.profile_id}</TableCell>
                <TableCell>
                  {user.email ? (
                    <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-2 py-0.5 font-mono text-xs text-sky-800 border border-sky-200">
                      {user.email}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 border border-amber-200">
                      {t('phase6.admin.no_email', { defaultValue: 'No Email' })}
                    </span>
                  )}
                </TableCell>
                <TableCell>{user.gender}</TableCell>
                <TableCell>{user.age}</TableCell>
                <TableCell>{user.from_country}</TableCell>
                <TableCell>{user.living_in_country}</TableCell>
                <TableCell>{new Date(user.profile_created_at).toLocaleDateString()}</TableCell>
                <TableCell>
                  {user.ban ? (
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-bold text-red-600">⛔ Banned</span>
                      {user.ban.banned_until && (
                        <span className="text-[10px] text-slate-500">
                          Until: {new Date(user.ban.banned_until).toLocaleDateString()}
                        </span>
                      )}
                      {!user.ban.banned_until && (
                        <span className="text-[10px] text-red-500">Permanent</span>
                      )}
                      <button
                        className="text-[10px] text-blue-600 underline text-left"
                        onClick={() => handleUnban(user.user_uuid)}
                      >
                        Unban
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-green-600">✅ Active</span>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => window.open(`/user/${user.profile_id}`, '_blank')}
                      title="View Public Profile"
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                   <Dialog open={editingUser?.user_uuid === user.user_uuid} onOpenChange={(isOpen) => { if (!isOpen) { setEditingUser(null); setEditingOriginal(null); } }}>
                        <DialogTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setAdminStudioKind('standard');
                                setEditingOriginal(user);
                                setEditingUser(user);
                                setReferralAdminState({
                                  loading: true,
                                  enabled: false,
                                  commission_rate: 5,
                                  referral_code: '',
                                  referred_count: 0,
                                  total_recharged_coins: 0,
                                  total_commission_gems: 0,
                                  orig_enabled: false,
                                  orig_rate: 5,
                                });
                                if (user?.user_uuid) {
                                  void adminGetUserReferralSummary(user.user_uuid)
                                    .then((res) => {
                                      if (!res?.success) return;
                                      const rate = Number(res.commission_rate ?? 5);
                                      setReferralAdminState({
                                        loading: false,
                                        enabled: Boolean(res.enabled),
                                        commission_rate: rate,
                                        referral_code: res.referral_code || '',
                                        referred_count: Number(res.referred_count || 0),
                                        total_recharged_coins: Number(res.total_recharged_coins || 0),
                                        total_commission_gems: Number(res.total_commission_gems || 0),
                                        orig_enabled: Boolean(res.enabled),
                                        orig_rate: rate,
                                      });
                                    })
                                    .catch(() => {
                                      setReferralAdminState((prev) => ({ ...prev, loading: false }));
                                    });
                                }
                              }}
                              title="Edit"
                            >
                                <Edit className="h-4 w-4" />
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                          <DialogHeader>
                            <DialogTitle>Edit User: {editingUser?.name} ({editingUser?.profile_id})</DialogTitle>
                          </DialogHeader>
                          {editingUser && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
                                <div>
                                    <Label htmlFor="name">Name</Label>
                                    <Input id="name" value={editingUser.name || ''} onChange={(e) => handleEditFieldChange('name', e.target.value)} />
                                </div>
                                <div>
                                    <Label htmlFor="age">Age</Label>
                                    <Input id="age" type="number" value={editingUser.age || ''} onChange={(e) => handleEditFieldChange('age', e.target.valueAsNumber)} />
                                </div>
                                <div>
                                    <Label htmlFor="gender">Gender</Label>
                                    <select
                                        value={editingUser.gender || ''}
                                        onChange={e => handleEditFieldChange('gender', e.target.value)}
                                        className="w-full border rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-300"
                                    >
                                        <option value="">Select gender</option>
                                        <option value="male">Male</option>
                                        <option value="female">Female</option>
                                    </select>
                                </div>
                                <div>
                                    <Label htmlFor="avatar_url">Avatar URL</Label>
                                    <Input id="avatar_url" value={editingUser.avatar_url || ''} onChange={(e) => handleEditFieldChange('avatar_url', e.target.value)} />
                                </div>
                                <div>
                                    <CountrySelect
                                        label="Living In"
                                        value={editingUser.living_in_code}
                                        onChange={(opt) => handleEditCountryChange('living_in_code', opt)}
                                    />
                                </div>
                                <div>
                                     <CountrySelect
                                        label="From"
                                        value={editingUser.from_code}
                                        onChange={(opt) => handleEditCountryChange('from_code', opt)}
                                    />
                                </div>
                                <div className="md:col-span-2">
                                    <Label htmlFor="bio">Bio</Label>
                                    <Textarea id="bio" rows={3} value={editingUser.bio || ''} onChange={(e) => handleEditFieldChange('bio', e.target.value)} />
                                </div>
                                <div>
                                    <Label htmlFor="occupation">Occupation</Label>
                                    <Input id="occupation" value={editingUser.occupation || ''} onChange={(e) => handleEditFieldChange('occupation', e.target.value)} />
                                </div>
                                <div>
                                  <Label htmlFor="marital_status">Marital Status</Label>
                                  <select
                                    value={editingUser.marital_status || ''}
                                    onChange={e => handleEditFieldChange('marital_status', e.target.value || null)}
                                    className="w-full border rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-300"
                                  >
                                    <option value="">—</option>
                                    <option value="single">Single</option>
                                    <option value="married">Married</option>
                                    <option value="divorced">Divorced</option>
                                    <option value="widowed">Widowed</option>
                                  </select>
                                </div>
                                <div>
                                  <Label htmlFor="lookingfor">Looking For</Label>
                                  <select
                                    value={editingUser.lookingfor || ''}
                                    onChange={e => handleEditFieldChange('lookingfor', e.target.value || null)}
                                    className="w-full border rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-300"
                                  >
                                    <option value="">—</option>
                                    <option value="friendship">Friendship</option>
                                    <option value="dating">Dating</option>
                                    <option value="relationship">Relationship</option>
                                    <option value="marriage">Marriage</option>
                                  </select>
                                </div>
                                <div>
                                  <Label htmlFor="vip_tier_select">💎 VIP Subscription Tier</Label>
                                  <select
                                    id="vip_tier_select"
                                    value={
                                      editingUser.vip_tier_select !== undefined
                                        ? editingUser.vip_tier_select
                                        : editingUser.is_vip
                                          ? Number(editingUser.vip_number) || 1
                                          : 0
                                    }
                                    onChange={(e) =>
                                      handleEditFieldChange('vip_tier_select', Number(e.target.value))
                                    }
                                    className="w-full border rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-300"
                                  >
                                    {VIP_TIERS.map((tier) => (
                                      <option key={tier.value} value={tier.value}>
                                        {tier.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="flex items-center gap-2 pt-6">
                                  <input
                                    id="verified_toggle"
                                    type="checkbox"
                                    checked={Boolean(editingUser.verified)}
                                    onChange={(e) => handleEditFieldChange('verified', e.target.checked)}
                                    className="h-4 w-4 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
                                  />
                                  <Label htmlFor="verified_toggle" className="cursor-pointer font-medium">
                                    ✓ Verified Account Badge
                                  </Label>
                                </div>
                                <div className="md:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <input
                                        id="user_referral_toggle"
                                        type="checkbox"
                                        disabled={referralAdminState.loading}
                                        checked={Boolean(referralAdminState.enabled)}
                                        onChange={(e) =>
                                          setReferralAdminState((prev) => ({
                                            ...prev,
                                            enabled: e.target.checked,
                                          }))
                                        }
                                        className="h-4 w-4 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                                      />
                                      <Label htmlFor="user_referral_toggle" className="cursor-pointer font-semibold text-emerald-950">
                                        🔗 Enable Personal Referral Link (Admin-Gated)
                                      </Label>
                                    </div>
                                    {referralAdminState.referral_code && (
                                      <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-mono font-bold text-emerald-700 border border-emerald-200">
                                        {referralAdminState.referral_code}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-3">
                                    <div className="w-40">
                                      <Label htmlFor="user_referral_rate" className="text-xs text-slate-600">
                                        Commission % (in Gems 💎)
                                      </Label>
                                      <Input
                                        id="user_referral_rate"
                                        type="number"
                                        min="0"
                                        max="25"
                                        step="0.5"
                                        disabled={referralAdminState.loading}
                                        value={referralAdminState.commission_rate ?? 5}
                                        onChange={(e) =>
                                          setReferralAdminState((prev) => ({
                                            ...prev,
                                            commission_rate: e.target.value === '' ? 0 : Number(e.target.value),
                                          }))
                                        }
                                      />
                                    </div>
                                    <div className="text-xs text-slate-600 space-y-0.5 pt-3">
                                      <p>
                                        Default: <b>5%</b> = <b>5 💎</b> per 100 recharged coins (permanent).
                                      </p>
                                      <p>
                                        Invited: <b>{referralAdminState.referred_count}</b> · Recharged:{' '}
                                        <b>{Number(referralAdminState.total_recharged_coins || 0).toLocaleString()}</b> 🪙 · Earned:{' '}
                                        <b>{Number(referralAdminState.total_commission_gems || 0).toLocaleString()}</b> 💎
                                      </p>
                                    </div>
                                  </div>
                                </div>
                                {staffRole === 'manager' && (
                                  <div>
                                      <Label htmlFor="staff_role">Staff Role</Label>
                                      <select
                                          value={(editingUser.staff_role || 'none').toLowerCase()}
                                          onChange={e => handleEditFieldChange('staff_role', e.target.value === 'none' ? null : e.target.value)}
                                          className="w-full border rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-300"
                                      >
                                          {STAFF_ROLES.map(r => (
                                              <option key={r.value} value={r.value}>{r.label}</option>
                                          ))}
                                      </select>
                                      <p className="text-xs text-slate-400 mt-1">
                                          Current: {editingUser.staff_role || 'none'}
                                      </p>
                                  </div>
                                )}
                                <div className="md:col-span-2">
                                    <Label>Avatar Preview</Label>
                                    <div className="flex items-center gap-3 mt-1">
                                        <img src={editingUser.avatar_url || DEFAULT_AVATAR} alt="avatar"
                                            className="w-16 h-16 rounded-full object-cover border"
                                            onError={e => e.target.src = DEFAULT_AVATAR} />
                                        <div className="flex flex-col gap-2">
                                            <label className="cursor-pointer">
                                                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-200 text-sm hover:bg-slate-50 transition">
                                                    📤 Upload Avatar
                                                </span>
                                                <input type="file" accept="image/*" className="hidden"
                                                    onChange={async (e) => {
                                                        const file = e.target.files?.[0];
                                                        if (!file) return;
                                                        console.log('[ADD_PHOTO]', { file: file.name, size: file.size, userId: editingUser.user_uuid });
                                                        const ext = file.name.split('.').pop();
                                                        const path = `${editingUser.user_uuid}/${Date.now()}.${ext}`;
                                                        console.log('[ADD_PHOTO_PATH]', path);
                                                        const { error: upErr, data: upData } = await supabase.storage
                                                            .from('profile-photos')
                                                            .upload(path, file, { upsert: false });
                                                        console.log('[ADD_PHOTO_RESULT]', { upErr, upData });
                                                        if (upErr) { toast({ title: 'Upload failed', description: upErr.message, variant: 'destructive' }); return; }
                                                        const { data: urlData } = supabase.storage.from('profile-photos').getPublicUrl(path);
                                                        handleEditFieldChange('avatar_url', urlData.publicUrl);
                                                        toast({ title: '✅ Avatar uploaded' });
                                                    }}
                                                />
                                            </label>
                                            <Button variant="outline" size="sm" className="text-red-600"
                                                onClick={() => handleEditFieldChange('avatar_url', null)}>
                                                <Trash2 className="h-4 w-4 mr-1" /> Clear Avatar
                                            </Button>
                                        </div>
                                    </div>
                                </div>

                                <div className="md:col-span-2 border-t pt-4 mt-2">
                                    <Label className="text-base font-semibold">📸 Profile Photos ({parsePhotos(editingUser.photos).length})</Label>
                                    <div className="mt-3 grid grid-cols-3 gap-2">
                                        {parsePhotos(editingUser.photos).map((photo) => (
                                            <div key={photo.id} className="relative group rounded-lg overflow-hidden border aspect-square bg-slate-100">
                                                <img src={photo.url} alt="photo"
                                                    className="w-full h-full object-cover"
                                                    onError={e => e.target.src = DEFAULT_AVATAR} />
                                                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition flex flex-col items-center justify-center gap-1.5 p-1">
                                                    {!photo.is_primary && (
                                                        <button
                                                            className="text-xs text-white bg-blue-500 rounded px-2 py-1 w-full text-center"
                                                            onClick={async () => {
                                                                await supabase.from('photos').update({ is_primary: false }).eq('user_id', editingUser.user_uuid);
                                                                await supabase.from('photos').update({ is_primary: true }).eq('id', photo.id);
                                                                await supabase.from('profiles').update({ avatar_url: photo.url }).eq('id', editingUser.user_uuid);
                                                                handleEditFieldChange('avatar_url', photo.url);
                                                                const updated = parsePhotos(editingUser.photos).map(p => ({ ...p, is_primary: p.id === photo.id }));
                                                                handleEditFieldChange('photos', updated);
                                                                toast({ title: '⭐ Set as primary' });
                                                            }}
                                                        >⭐ Set Primary</button>
                                                    )}
                                                    <button
                                                        className="text-xs text-white bg-red-500 rounded px-2 py-1 w-full text-center"
                                                        onClick={async () => {
                                                            if (!window.confirm('Delete this photo?')) return;
                                                            const { error } = await supabase.from('photos').delete().eq('id', photo.id);
                                                            if (!error) {
                                                                const updated = parsePhotos(editingUser.photos).filter(p => p.id !== photo.id);
                                                                handleEditFieldChange('photos', updated);
                                                                toast({ title: '🗑️ Photo deleted' });
                                                            }
                                                        }}
                                                    >🗑️ Delete</button>
                                                </div>
                                                {photo.is_primary && (
                                                    <div className="absolute top-1 left-1 bg-yellow-400 text-[10px] font-bold px-1.5 py-0.5 rounded">⭐ PRIMARY</div>
                                                )}
                                            </div>
                                        ))}

                                        <div className="cursor-pointer aspect-square border-2 border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center hover:border-blue-400 hover:bg-blue-50 transition"
                                            onClick={() => addPhotoInputRef.current?.click()}>
                                            <span className="text-3xl text-slate-400">+</span>
                                            <span className="text-xs text-slate-500 mt-1">Add Photo</span>
                                            <input ref={addPhotoInputRef} type="file" accept="image/*" style={{display:'none'}}
                                                onChange={async (e) => {
                                                    const file = e.target.files?.[0];
                                                    if (!file) return;
                                                    console.log('[ADD_PHOTO]', { file: file.name, size: file.size, userId: editingUser.user_uuid });
                                                    const ext = file.name.split('.').pop();
                                                    const path = `${editingUser.user_uuid}/${Date.now()}.${ext}`;
                                                    console.log('[ADD_PHOTO_PATH]', path);
                                                    const { error: upErr, data: upData } = await supabase.storage
                                                        .from('profile-photos')
                                                        .upload(path, file, { upsert: false });
                                                    console.log('[ADD_PHOTO_RESULT]', { upErr, upData });
                                                    if (upErr) { toast({ title: 'Upload failed', description: upErr.message, variant: 'destructive' }); return; }
                                                    const { data: urlData } = supabase.storage.from('profile-photos').getPublicUrl(path);
                                                    const isPrimary = parsePhotos(editingUser.photos).length === 0;
                                                    const { data: newPhoto, error: dbErr } = await supabase.from('photos').insert({
                                                        user_id: editingUser.user_uuid,
                                                        profile_id: editingUser.profile_id,
                                                        url: urlData.publicUrl,
                                                        is_primary: isPrimary,
                                                        is_public: true,
                                                    }).select().single();
                                                    if (!dbErr && newPhoto) {
                                                        const updated = [...parsePhotos(editingUser.photos), newPhoto];
                                                        handleEditFieldChange('photos', updated);
                                                        if (isPrimary) handleEditFieldChange('avatar_url', urlData.publicUrl);
                                                        toast({ title: '✅ Photo uploaded' });
                                                    }
                                                }}
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Posts / Moments / Stories Studio Section */}
                                <div className="md:col-span-2 border-t pt-4 mt-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <Label className="text-base font-semibold">
                                        📱 Posts, Moments (9:16) & Stories (24h) Studio
                                      </Label>
                                      <div className="inline-flex rounded-full border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
                                        {[
                                          { id: 'standard', label: '📝 Post' },
                                          { id: 'moment', label: '🎬 Moment (9:16)' },
                                          { id: 'story', label: '✨ Story (24h)' },
                                        ].map((mode) => (
                                          <button
                                            key={mode.id}
                                            type="button"
                                            onClick={() => setAdminStudioKind(mode.id)}
                                            className={`rounded-full px-3 py-1 transition ${
                                              adminStudioKind === mode.id
                                                ? 'bg-slate-900 text-white shadow-sm'
                                                : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                          >
                                            {mode.label}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                    <p className="mt-1 text-xs text-slate-500">
                                      Includes AI Video Studio, AI & Beauty Filters, Virtual Backgrounds, Music Library, Overlays, and Trim.
                                    </p>
                                    <div className="mt-4 space-y-4">
                                      {/* Full Studio Uploader */}
                                      <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                                        <PostUploader
                                          key={`${editingUser.user_uuid}-${adminStudioKind}`}
                                          adminManagement
                                          userId={editingUser.user_uuid}
                                          contentKind={adminStudioKind === 'standard' ? null : adminStudioKind}
                                          momentLayout={adminStudioKind === 'moment'}
                                          onPostCreated={(info) => {
                                            setPostsRefreshKey(k => k + 1);
                                            const isScheduled = Boolean(info?.scheduledAt);
                                            toast({
                                              title: isScheduled
                                                ? '📅 Post scheduled successfully for user'
                                                : adminStudioKind === 'moment'
                                                  ? '✅ Moment (9:16) published for user'
                                                  : adminStudioKind === 'story'
                                                    ? '✅ 24h Story published for user'
                                                    : '✅ Post published for user',
                                            });
                                          }}
                                        />
                                      </div>

                                      {/* User Posts, Moments & Stories List */}
                                      <div className="border-t pt-4">
                                        <p className="text-sm font-medium text-gray-700 mb-2">
                                          User's Posts, Moments & Stories
                                        </p>
                                        <UserPostsList
                                          key={postsRefreshKey}
                                          userId={editingUser.user_uuid}
                                          userName={editingUser.name}
                                          onPostDeleted={() => {
                                            setPostsRefreshKey(k => k + 1);
                                          }}
                                        />
                                      </div>
                                    </div>
                                </div>
                            </div>
                          )}
                          <DialogFooter>
                            <Button variant="ghost" onClick={() => { setEditingUser(null); setEditingOriginal(null); }}>Cancel</Button>
                            <Button onClick={handleSaveChanges} disabled={isSaving}>
                                {isSaving ? <Loader2 className="animate-spin" /> : 'Save Changes'}
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                    </Dialog>

                    <Button
                      variant="outline"
                      size="sm"
                      data-testid="admin-row-referral-btn"
                      className="text-emerald-700 hover:bg-emerald-50 border-emerald-200"
                      onClick={() => openReferralDialogForUser(user)}
                      title="Grant / Manage Referral Link"
                    >
                      <Link2 className="h-4 w-4" />
                    </Button>

                    <Button variant="outline" size="sm"
                      className="text-orange-600 hover:bg-orange-50"
                      onClick={() => { setBanningUser(user); setBanDuration('24'); setBanReason(''); }}
                      title="Ban User">
                      <Ban className="h-4 w-4" />
                    </Button>

                    <Button variant="outline" size="sm"
                      className="text-red-600 hover:bg-red-50"
                      onClick={() => handleDeleteAvatar(user)}
                      title="Delete Avatar">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!loading && users.length === 0 && <TableRow><TableCell colSpan={10} className="text-center p-4 text-gray-500">No users found.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between mt-4 px-2">
        <span className="text-sm text-slate-500">
          Showing {totalCount === 0 ? 0 : page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, totalCount)} of {totalCount} users
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline" size="sm"
            disabled={page === 0 || loading}
            onClick={() => { setPage(p => p - 1); fetchUsers(page - 1); }}
          >← Prev</Button>
          <span className="text-sm font-medium">Page {page + 1} of {Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}</span>
          <Button
            variant="outline" size="sm"
            disabled={(page + 1) * PAGE_SIZE >= totalCount || loading}
            onClick={() => { setPage(p => p + 1); fetchUsers(page + 1); }}
          >Next →</Button>
        </div>
      </div>

      {/* Ban Dialog */}
      <Dialog open={!!banningUser} onOpenChange={(o) => !o && setBanningUser(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>🚫 Ban User: {banningUser?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label>Ban Duration</Label>
              <select
                value={banDuration}
                onChange={e => setBanDuration(e.target.value)}
                className="w-full border rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-300"
              >
                {BAN_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <div>
              <Label>Reason (optional)</Label>
              <Textarea value={banReason} onChange={e => setBanReason(e.target.value)} placeholder="Reason for ban..." rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBanningUser(null)}>Cancel</Button>
            <Button className="bg-red-600 hover:bg-red-700 text-white" onClick={handleBanUser} disabled={isBanning}>
              {isBanning ? <Loader2 className="animate-spin" /> : '⛔ Ban User'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Focused Referral Permission Dialog */}
      <Dialog open={!!referralDialogUser} onOpenChange={(o) => !o && setReferralDialogUser(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>🔗 Referral Permission: {referralDialogUser?.name} (#{referralDialogUser?.profile_id})</DialogTitle>
          </DialogHeader>
          {referralDialogState.loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                <Label htmlFor="dialog_ref_enabled" className="cursor-pointer font-semibold">
                  Enable Personal Referral Link
                </Label>
                <input
                  id="dialog_ref_enabled"
                  type="checkbox"
                  checked={Boolean(referralDialogState.enabled)}
                  onChange={(e) =>
                    setReferralDialogState((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-emerald-400 text-emerald-600"
                />
              </div>

              <div>
                <Label htmlFor="dialog_ref_rate">Commission % (paid in Gems 💎)</Label>
                <Input
                  id="dialog_ref_rate"
                  type="number"
                  min="0"
                  max="25"
                  step="0.5"
                  value={referralDialogState.commission_rate ?? 5}
                  onChange={(e) =>
                    setReferralDialogState((prev) => ({
                      ...prev,
                      commission_rate: e.target.value === '' ? 0 : Number(e.target.value),
                    }))
                  }
                />
                <p className="text-xs text-slate-500 mt-1">Default 5% = 5 💎 per 100 coins recharged (permanent).</p>
              </div>

              <div className="rounded-xl border bg-slate-50 p-3 text-xs space-y-1">
                <p>Code: <b>{referralDialogState.referral_code || 'Will generate on enable'}</b></p>
                <p>Invited Accounts: <b>{referralDialogState.referred_count}</b></p>
                <p>Total Recharged: <b>🪙 {Number(referralDialogState.total_recharged_coins || 0).toLocaleString()}</b> · Earned: <b>💎 {Number(referralDialogState.total_commission_gems || 0).toLocaleString()}</b></p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReferralDialogUser(null)}>Cancel</Button>
            <Button
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              disabled={referralDialogState.loading || referralBusyUserId === referralDialogUser?.user_uuid}
              onClick={async () => {
                if (!referralDialogUser?.user_uuid) return;
                await handleQuickToggleReferral(
                  referralDialogUser.user_uuid,
                  referralDialogState.enabled,
                  referralDialogState.commission_rate
                );
                setReferralDialogUser(null);
              }}
            >
              {referralBusyUserId === referralDialogUser?.user_uuid ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Save Permission
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </>
      )}
    </div>
  );
}
