import { staffRoleErrorMessage } from '@/lib/staffRoleError';
import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useAdminPermissions } from '@/contexts/AdminPermissionsContext';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { CheckSquare, Loader2, RefreshCw, Plus, Shield, Square } from 'lucide-react';
import { cn } from '@/lib/utils';
import AdminUserLookupField from '@/components/admin/AdminUserLookupField';

const PERMISSIONS = [
  { key: 'can_manage_users',              label: '👥 Users',                 tKey: 'phase6.admin.perm_users' },
  { key: 'can_manage_rooms',              label: '🎙️ Rooms',                 tKey: 'phase6.admin.perm_rooms' },
  { key: 'can_manage_gifts',              label: '🎁 Gifts',                 tKey: 'phase6.admin.perm_gifts' },
  { key: 'can_manage_store',              label: '🛍️ Store',                 tKey: 'phase6.admin.perm_store' },
  { key: 'can_manage_coins',              label: '🪙 Coins',                 tKey: 'phase6.admin.perm_coins' },
  { key: 'can_manage_plans',              label: '📋 Plans & Gateway',       tKey: 'phase6.admin.perm_plans' },
  { key: 'can_manage_finance',            label: '💳 Finance',               tKey: 'phase6.admin.perm_finance' },
  { key: 'can_manage_withdrawals',        label: '💰 Withdrawals',           tKey: 'phase6.admin.perm_withdrawals' },
  { key: 'can_manage_agencies',           label: '🏢 Agencies',              tKey: 'phase6.admin.perm_agencies' },
  { key: 'can_manage_business_pages',     label: '🏪 Business Pages',        tKey: 'phase6.admin.perm_business_pages' },
  { key: 'can_manage_ads_verification',   label: '🛡️ Ads & Verification',    tKey: 'phase6.admin.perm_ads_verification' },
  { key: 'can_manage_rewards',            label: '🏆 Championships & Rewards', tKey: 'phase6.admin.perm_rewards' },
  { key: 'can_manage_reports',            label: '📊 Reports',               tKey: 'phase6.admin.perm_reports' },
  { key: 'can_manage_banners',            label: '🖼️ Banners',               tKey: 'phase6.admin.perm_banners' },
  { key: 'can_send_notifications',        label: '🔔 Notifications',         tKey: 'phase6.admin.perm_notifications' },
  { key: 'can_manage_tools',              label: '🔧 Tools',                 tKey: 'phase6.admin.perm_tools' },
  { key: 'can_manage_settings',           label: '⚙️ Settings',              tKey: 'phase6.admin.perm_settings' },
  { key: 'can_manage_seed',               label: '🌱 Seed Data',             tKey: 'phase6.admin.perm_seed' },
  { key: 'can_manage_staff',              label: '👤 Staff',                 tKey: 'phase6.admin.perm_staff' },
  { key: 'can_manage_project_notes',      label: '📋 Project Notes & Tasks', tKey: 'phase6.admin.perm_project_notes' },
  { key: 'can_manage_audio_library',      label: '🎵 Audio Library',          tKey: 'phase6.admin.perm_audio_library' },
  { key: 'can_manage_ar_effects',         label: '🎭 AR Studio Effects',      tKey: 'phase6.admin.perm_ar_effects' },
  { key: 'can_manage_support',            label: '🎧 Support Desk',           tKey: 'phase6.admin.perm_support' },
];

const ROLES = ['moderator', 'admin', 'finance', 'support', 'manager'];

const ROLE_COLORS = {
  manager: 'bg-purple-100 text-purple-700',
  admin: 'bg-blue-100 text-blue-700',
  finance: 'bg-amber-100 text-amber-700',
  support: 'bg-teal-100 text-teal-700',
  moderator: 'bg-green-100 text-green-700',
};

const ROLE_TKEYS = {
  manager: 's4.admin.layout.roles.manager',
  admin: 's4.admin.layout.roles.admin',
  finance: 's4.admin.layout.roles.finance',
  support: 's4.admin.layout.roles.support',
  moderator: 's4.admin.layout.roles.moderator',
};

const DEFAULT_AVATAR = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">
    <rect width="64" height="64" rx="14" fill="#e5e7eb"/>
    <text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-size="24">👤</text>
  </svg>
`);

export default function AdminStaff() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { user } = useAuth();
  const { staffRole, permissions, refreshPermissions } = useAdminPermissions() || {};
  const isManager =
    user?.isadmin === true ||
    staffRole === 'manager' ||
    staffRole === 'super_admin' ||
    permissions?.can_manage_staff === true;

  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);

  const [showAdd, setShowAdd] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const [newRole, setNewRole] = useState('moderator');
  const [adding, setAdding] = useState(false);

  const [edits, setEdits] = useState({});

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.from('v_staff_users').select('*');
      if (error) throw error;
      setStaff(data || []);

      const initial = {};
      (data || []).forEach((member) => {
        initial[member.id] = {
          can_manage_agencies: Boolean(member.can_manage_agencies),
          can_manage_withdrawals: Boolean(member.can_manage_withdrawals),
          can_manage_rooms: Boolean(member.can_manage_rooms),
          can_manage_users: Boolean(member.can_manage_users),
          can_manage_banners: Boolean(member.can_manage_banners),
          can_send_notifications: Boolean(member.can_send_notifications),
          can_manage_finance: Boolean(member.can_manage_finance),
          can_manage_gifts: Boolean(member.can_manage_gifts),
          can_manage_rewards: Boolean(member.can_manage_rewards),
          can_manage_plans: Boolean(member.can_manage_plans),
          can_manage_coins: Boolean(member.can_manage_coins),
          can_manage_reports: Boolean(member.can_manage_reports),
          can_manage_settings: Boolean(member.can_manage_settings),
          can_manage_seed: Boolean(member.can_manage_seed),
          can_manage_tools: Boolean(member.can_manage_tools),
          can_manage_business_pages: Boolean(member.can_manage_business_pages),
          can_manage_ads_verification: Boolean(member.can_manage_ads_verification),
          can_manage_store: Boolean(member.can_manage_store),
          can_manage_staff: Boolean(member.can_manage_staff),
          can_manage_project_notes: member.can_manage_project_notes ?? true,
          can_manage_audio_library: Boolean(member.can_manage_audio_library),
          can_manage_ar_effects: Boolean(member.can_manage_ar_effects),
          can_manage_support: Boolean(member.can_manage_support),
        };
      });
      setEdits(initial);
    } catch (e) {
      toast({ title: t('common.error'), description: staffRoleErrorMessage(e), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast, t]);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  const togglePermission = (userId, key) => {
    if (!isManager) return;
    setEdits((prev) => ({
      ...prev,
      [userId]: { ...prev[userId], [key]: !prev[userId]?.[key] },
    }));
  };

  const setAllPermissions = (userId, value) => {
    if (!isManager) return;
    setEdits((prev) => {
      const nextMember = { ...(prev[userId] || {}) };
      PERMISSIONS.forEach((p) => {
        nextMember[p.key] = value;
      });
      return { ...prev, [userId]: nextMember };
    });
  };

  const handleSavePermissions = async (userId) => {
    setSavingId(userId);
    try {
      const perms = edits[userId];
      const { data, error } = await supabase.rpc('admin_update_staff_permissions', {
        p_user_id: userId,
        p_can_manage_agencies: Boolean(perms.can_manage_agencies),
        p_can_manage_withdrawals: Boolean(perms.can_manage_withdrawals),
        p_can_manage_rooms: Boolean(perms.can_manage_rooms),
        p_can_manage_users: Boolean(perms.can_manage_users),
        p_can_manage_banners: Boolean(perms.can_manage_banners),
        p_can_send_notifications: Boolean(perms.can_send_notifications),
        p_can_manage_finance: Boolean(perms.can_manage_finance),
        p_can_manage_gifts: Boolean(perms.can_manage_gifts),
        p_can_manage_rewards: Boolean(perms.can_manage_rewards),
        p_can_manage_plans: Boolean(perms.can_manage_plans),
        p_can_manage_coins: Boolean(perms.can_manage_coins),
        p_can_manage_reports: Boolean(perms.can_manage_reports),
        p_can_manage_settings: Boolean(perms.can_manage_settings),
        p_can_manage_seed: Boolean(perms.can_manage_seed),
        p_can_manage_tools: Boolean(perms.can_manage_tools),
        p_can_manage_staff: Boolean(perms.can_manage_staff),
        p_can_manage_business_pages: Boolean(perms.can_manage_business_pages),
        p_can_manage_ads_verification: Boolean(perms.can_manage_ads_verification),
        p_can_manage_store: Boolean(perms.can_manage_store),
        p_can_manage_project_notes: Boolean(perms.can_manage_project_notes),
        p_can_manage_audio_library: Boolean(perms.can_manage_audio_library),
        p_can_manage_ar_effects: Boolean(perms.can_manage_ar_effects),
        p_can_manage_support: Boolean(perms.can_manage_support),
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);
      toast({
        title: t('phase8.staff.permissions_saved'),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
      await fetchStaff();
      await refreshPermissions?.();
    } catch (e) {
      toast({ title: t('common.error'), description: staffRoleErrorMessage(e), variant: 'destructive' });
    } finally {
      setSavingId(null);
    }
  };

  const handleChangeRole = async (userId, role) => {
    if (!isManager) return;
    try {
      const { data, error } = await supabase.rpc('admin_update_staff_role', {
        p_user_id: userId,
        p_role: role,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);
      toast({
        title: t('phase8.staff.role_updated'),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
      await fetchStaff();
      await refreshPermissions?.();
    } catch (e) {
      toast({ title: t('common.error'), description: staffRoleErrorMessage(e), variant: 'destructive' });
    }
  };

  const handleRemoveMember = async (userId) => {
    if (!isManager) return;
    if (!window.confirm(t('phase8.staff.confirm_remove'))) return;
    try {
      const { data, error } = await supabase.rpc('admin_update_staff_role', {
        p_user_id: userId,
        p_role: null,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);
      toast({ title: t('phase8.staff.member_removed') });
      await fetchStaff();
      await refreshPermissions?.();
    } catch (e) {
      toast({ title: t('common.error'), description: staffRoleErrorMessage(e), variant: 'destructive' });
    }
  };

  const handleAddMember = async () => {
    if (!selectedCandidate?.profile_id) {
      toast({
        title: t('common.error'),
        description: t('phase7.user_lookup.required'),
        variant: 'destructive',
      });
      return;
    }
    setAdding(true);
    try {
      const { data, error } = await supabase.rpc('admin_add_staff_member', {
        p_profile_id: Number(selectedCandidate.profile_id),
        p_role: newRole,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);
      toast({
        title: t('phase8.staff.member_added'),
        className: 'bg-green-50 border-green-200 text-green-800',
      });
      setShowAdd(false);
      setSelectedCandidate(null);
      setNewRole('moderator');
      await fetchStaff();
      await refreshPermissions?.();
    } catch (e) {
      toast({ title: t('common.error'), description: staffRoleErrorMessage(e), variant: 'destructive' });
    } finally {
      setAdding(false);
    }
  };

  const hasChanges = (member) => {
    const edit = edits[member.id];
    if (!edit) return false;
    return PERMISSIONS.some((perm) => Boolean(edit[perm.key]) !== Boolean(member[perm.key]));
  };

  return (
    <div className="space-y-6" dir={i18n.dir()}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900">
            {t('phase6.admin.staff_title', { defaultValue: 'Staff Management' })}
          </h1>
          <p className="text-muted-foreground mt-1">
            {t('phase6.admin.staff_subtitle', { defaultValue: 'Manage team members and their permissions' })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isManager && (
            <Button
              size="sm"
              onClick={() => setShowAdd(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              <Plus className="w-4 h-4 me-1" /> {t('phase6.admin.add_member', { defaultValue: 'Add Member' })}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={fetchStaff} disabled={loading}>
            <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="py-20 text-center">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-indigo-500" />
        </div>
      ) : (
        <div className="space-y-4">
          {staff.map((member) => {
            const enabledCount = PERMISSIONS.filter((p) => edits[member.id]?.[p.key]).length;
            return (
              <div key={member.id} className="bg-white rounded-2xl border shadow-sm p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-3">
                    <img
                      src={member.avatar_url || DEFAULT_AVATAR}
                      alt={member.name}
                      className="w-12 h-12 rounded-full object-cover border"
                      onError={(e) => {
                        e.currentTarget.src = DEFAULT_AVATAR;
                      }}
                    />
                    <div>
                      <p className="font-bold text-gray-900">{member.name || 'Unknown'}</p>
                      <p className="text-xs text-gray-500" dir="ltr">#{member.profile_id}</p>
                    </div>
                    {member.has_individual_permissions && (
                      <Badge className="bg-amber-100 text-amber-700 text-xs">
                        <Shield className="w-3 h-3 me-1" /> {t('phase6.admin.custom', { defaultValue: 'Custom' })}
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-xs text-slate-600">
                      {enabledCount} / {PERMISSIONS.length}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isManager && member.staff_role !== 'manager' && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setAllPermissions(member.id, true)}
                          className="text-xs h-8"
                        >
                          <CheckSquare className="w-3.5 h-3.5 me-1 text-indigo-600" />
                          {t('phase8.staff.select_all')}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setAllPermissions(member.id, false)}
                          className="text-xs h-8"
                        >
                          <Square className="w-3.5 h-3.5 me-1 text-slate-400" />
                          {t('phase8.staff.clear_all')}
                        </Button>
                      </>
                    )}

                    {isManager ? (
                      <select
                        className="text-xs border rounded-lg px-2.5 py-1.5 font-semibold bg-white"
                        value={member.staff_role || ''}
                        onChange={(e) => handleChangeRole(member.id, e.target.value)}
                      >
                        {ROLES.map((role) => (
                          <option key={role} value={role}>
                            {t(ROLE_TKEYS[role] || role, { defaultValue: role })}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Badge className={cn('text-xs', ROLE_COLORS[member.staff_role] || 'bg-gray-100 text-gray-700')}>
                        {t(ROLE_TKEYS[member.staff_role] || member.staff_role, {
                          defaultValue: member.staff_role,
                        })}
                      </Badge>
                    )}

                    {isManager && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-500 hover:text-red-700 hover:bg-red-50 text-xs"
                        onClick={() => handleRemoveMember(member.id)}
                      >
                        {t('phase6.admin.remove', { defaultValue: 'Remove' })}
                      </Button>
                    )}
                  </div>
                </div>

                {member.staff_role === 'manager' && (
                  <p className="text-xs text-purple-700 bg-purple-50 border border-purple-200 rounded-xl px-3 py-2 mb-3">
                    {t('phase8.staff.manager_full_note')}
                  </p>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {PERMISSIONS.map((perm) => {
                    const val = member.staff_role === 'manager' ? true : (edits[member.id]?.[perm.key] ?? false);
                    return (
                      <button
                        key={perm.key}
                        type="button"
                        disabled={!isManager || member.staff_role === 'manager'}
                        onClick={() => togglePermission(member.id, perm.key)}
                        className={cn(
                          'px-3 py-2 rounded-lg text-xs font-medium border transition text-start',
                          val
                            ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                            : 'bg-gray-50 border-gray-200 text-gray-400',
                          isManager && member.staff_role !== 'manager' && 'cursor-pointer hover:opacity-85',
                          (!isManager || member.staff_role === 'manager') && 'cursor-default'
                        )}
                      >
                        {val ? '✅' : '⬜'} {t(perm.tKey, { defaultValue: perm.label })}
                      </button>
                    );
                  })}
                </div>

                {isManager && member.staff_role !== 'manager' && hasChanges(member) && (
                  <div className="mt-3 flex justify-end">
                    <Button
                      size="sm"
                      className="bg-indigo-600 hover:bg-indigo-700 text-white"
                      disabled={savingId === member.id}
                      onClick={() => handleSavePermissions(member.id)}
                    >
                      {savingId === member.id ? (
                        <>
                          <Loader2 className="w-4 h-4 me-1 animate-spin" /> {t('phase6.admin.saving', { defaultValue: 'Saving...' })}
                        </>
                      ) : (
                        `💾 ${t('phase6.admin.save_changes', { defaultValue: 'Save Changes' })}`
                      )}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="max-w-md" dir={i18n.dir()}>
          <DialogHeader>
            <DialogTitle>{t('phase6.admin.add_staff_member', { defaultValue: 'Add Staff Member' })}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <AdminUserLookupField
              label={t('phase7.user_lookup.label', { defaultValue: 'Find User (Name or #ID)' })}
              valueUser={selectedCandidate}
              disabled={adding}
              onSelect={setSelectedCandidate}
            />
            <div className="space-y-2">
              <Label>{t('phase6.admin.role', { defaultValue: 'Role' })}</Label>
              <select
                className="w-full border rounded-lg px-3 py-2 text-sm bg-white"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                disabled={adding}
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {t(ROLE_TKEYS[role] || role, { defaultValue: role })}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowAdd(false)} disabled={adding}>
              {t('phase6.admin.cancel', { defaultValue: 'Cancel' })}
            </Button>
            <Button
              onClick={handleAddMember}
              disabled={adding || !selectedCandidate?.profile_id}
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : t('phase6.admin.add_member', { defaultValue: 'Add Member' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
