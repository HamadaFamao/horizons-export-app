import { staffRoleErrorMessage } from '@/lib/staffRoleError';
import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import { useAdminPermissions } from '@/contexts/AdminPermissionsContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Loader2, RefreshCw, Plus, Shield } from 'lucide-react';
import { cn } from '@/lib/utils';
import AdminUserLookupField from '@/components/admin/AdminUserLookupField';

const PERMISSIONS = [
  { key: 'can_manage_agencies',           label: '🏢 Agencies',          tKey: 'phase6.admin.perm_agencies' },
  { key: 'can_manage_withdrawals',        label: '💰 Withdrawals',       tKey: 'phase6.admin.perm_withdrawals' },
  { key: 'can_manage_rooms',              label: '🎙️ Rooms',             tKey: 'phase6.admin.perm_rooms' },
  { key: 'can_manage_users',              label: '👥 Users',             tKey: 'phase6.admin.perm_users' },
  { key: 'can_manage_gifts',              label: '🎁 Gifts',             tKey: 'phase6.admin.perm_gifts' },
  { key: 'can_manage_rewards',            label: '🏆 Championships & Rewards', tKey: 'phase6.admin.perm_rewards' },
  { key: 'can_manage_plans',              label: '📋 Plans',             tKey: 'phase6.admin.perm_plans' },
  { key: 'can_manage_coins',              label: '🪙 Coins',             tKey: 'phase6.admin.perm_coins' },
  { key: 'can_manage_finance',            label: '💳 Finance',           tKey: 'phase6.admin.perm_finance' },
  { key: 'can_manage_reports',            label: '📊 Reports',           tKey: 'phase6.admin.perm_reports' },
  { key: 'can_manage_banners',            label: '🖼️ Banners',           tKey: 'phase6.admin.perm_banners' },
  { key: 'can_send_notifications',        label: '🔔 Notifications',     tKey: 'phase6.admin.perm_notifications' },
  { key: 'can_manage_settings',           label: '⚙️ Settings',          tKey: 'phase6.admin.perm_settings' },
  { key: 'can_manage_seed',               label: '🌱 Seed Data',         tKey: 'phase6.admin.perm_seed' },
  { key: 'can_manage_tools',              label: '🔧 Tools',             tKey: 'phase6.admin.perm_tools' },
  { key: 'can_manage_business_pages',     label: '🏪 Business Pages',    tKey: 'phase6.admin.perm_business_pages' },
  { key: 'can_manage_ads_verification',   label: '🛡️ Ads & Verification', tKey: 'phase6.admin.perm_ads_verification' },
  { key: 'can_manage_store',              label: '🛍️ Store',              tKey: 'phase6.admin.perm_store' },
  { key: 'can_manage_staff',              label: '👤 Staff',             tKey: 'phase6.admin.perm_staff' },
];

const ROLES = ['moderator', 'manager', 'admin'];

const ROLE_COLORS = {
  manager: 'bg-purple-100 text-purple-700',
  admin: 'bg-blue-100 text-blue-700',
  moderator: 'bg-green-100 text-green-700',
};

const DEFAULT_AVATAR = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">
    <rect width="64" height="64" rx="14" fill="#e5e7eb"/>
    <text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-size="24">👤</text>
  </svg>
`);

export default function AdminStaff() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { staffRole, refreshPermissions } = useAdminPermissions();
  const isManager = staffRole === 'manager' || staffRole === 'admin';

  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);

  const [showAdd, setShowAdd] = useState(false);
  const [newProfileId, setNewProfileId] = useState('');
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
          can_manage_agencies: member.can_manage_agencies,
          can_manage_withdrawals: member.can_manage_withdrawals,
          can_manage_rooms: member.can_manage_rooms,
          can_manage_users: member.can_manage_users,
          can_manage_banners: member.can_manage_banners,
          can_send_notifications: member.can_send_notifications,
          can_manage_finance: member.can_manage_finance,
          can_manage_gifts: member.can_manage_gifts,
          can_manage_rewards: member.can_manage_rewards,
          can_manage_plans: member.can_manage_plans,
          can_manage_coins: member.can_manage_coins,
          can_manage_reports: member.can_manage_reports,
          can_manage_settings: member.can_manage_settings,
          can_manage_seed: member.can_manage_seed,
          can_manage_tools: member.can_manage_tools,
          can_manage_business_pages: member.can_manage_business_pages,
          can_manage_ads_verification: member.can_manage_ads_verification,
          can_manage_store: member.can_manage_store,
          can_manage_staff: member.can_manage_staff,
        };
      });
      setEdits(initial);
    } catch (e) {
      toast({ title: 'Error', description: staffRoleErrorMessage(e), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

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

  const handleSavePermissions = async (userId) => {
    setSavingId(userId);
    try {
      const perms = edits[userId];
      const { data, error } = await supabase.rpc('admin_update_staff_permissions', {
        p_user_id: userId,
        p_can_manage_agencies:           perms.can_manage_agencies,
        p_can_manage_withdrawals:        perms.can_manage_withdrawals,
        p_can_manage_rooms:              perms.can_manage_rooms,
        p_can_manage_users:              perms.can_manage_users,
        p_can_manage_banners:            perms.can_manage_banners,
        p_can_send_notifications:        perms.can_send_notifications,
        p_can_manage_finance:            perms.can_manage_finance,
        p_can_manage_gifts:              perms.can_manage_gifts,
        p_can_manage_rewards:            perms.can_manage_rewards,
        p_can_manage_plans:              perms.can_manage_plans,
        p_can_manage_coins:              perms.can_manage_coins,
        p_can_manage_reports:            perms.can_manage_reports,
        p_can_manage_settings:           perms.can_manage_settings,
        p_can_manage_seed:               perms.can_manage_seed,
        p_can_manage_tools:              perms.can_manage_tools,
        p_can_manage_staff:              perms.can_manage_staff,
        p_can_manage_business_pages:     perms.can_manage_business_pages,
        p_can_manage_ads_verification:   perms.can_manage_ads_verification,
        p_can_manage_store:              perms.can_manage_store,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);
      toast({ title: '✅ Permissions saved', className: 'bg-green-50 border-green-200 text-green-800' });
      await fetchStaff();
      await refreshPermissions?.();
    } catch (e) {
      toast({ title: 'Error', description: staffRoleErrorMessage(e), variant: 'destructive' });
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
      toast({ title: '✅ Role updated', className: 'bg-green-50 border-green-200 text-green-800' });
      await fetchStaff();
      await refreshPermissions?.();
    } catch (e) {
      toast({ title: 'Error', description: staffRoleErrorMessage(e), variant: 'destructive' });
    }
  };

  const handleRemoveMember = async (userId) => {
    if (!isManager) return;
    if (!window.confirm('Remove this member from the team?')) return;
    try {
      const { data, error } = await supabase.rpc('admin_update_staff_role', {
        p_user_id: userId,
        p_role: null,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);
      toast({ title: '✅ Member removed' });
      await fetchStaff();
    } catch (e) {
      toast({ title: 'Error', description: staffRoleErrorMessage(e), variant: 'destructive' });
    }
  };

  const handleAddMember = async () => {
    if (!newProfileId.trim()) {
      toast({ title: 'Validation', description: 'Profile ID required.', variant: 'destructive' });
      return;
    }
    setAdding(true);
    try {
      const { data, error } = await supabase.rpc('admin_add_staff_member', {
        p_profile_id: Number(newProfileId.trim()),
        p_role: newRole,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);
      toast({ title: '✅ Member added!', className: 'bg-green-50 border-green-200 text-green-800' });
      setShowAdd(false);
      setNewProfileId('');
      setNewRole('moderator');
      await fetchStaff();
    } catch (e) {
      toast({ title: 'Error', description: staffRoleErrorMessage(e), variant: 'destructive' });
    } finally {
      setAdding(false);
    }
  };

  const hasChanges = (member) => {
    const edit = edits[member.id];
    if (!edit) return false;
    return PERMISSIONS.some((perm) => edit[perm.key] !== member[perm.key]);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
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
          {staff.map((member) => (
            <div key={member.id} className="bg-white rounded-2xl border shadow-sm p-5">
              <div className="flex items-center justify-between mb-4">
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
                    <p className="text-xs text-gray-500">#{member.profile_id}</p>
                  </div>
                  {member.has_individual_permissions && (
                    <Badge className="bg-amber-100 text-amber-700 text-xs">
                      <Shield className="w-3 h-3 me-1" /> {t('phase6.admin.custom', { defaultValue: 'Custom' })}
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {isManager ? (
                    <select
                      className="text-xs border rounded-lg px-2 py-1 font-medium"
                      value={member.staff_role || ''}
                      onChange={(e) => handleChangeRole(member.id, e.target.value)}
                    >
                      {ROLES.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Badge className={cn('text-xs', ROLE_COLORS[member.staff_role] || 'bg-gray-100 text-gray-700')}>
                      {member.staff_role}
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

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PERMISSIONS.map((perm) => {
                  const val = edits[member.id]?.[perm.key] ?? false;
                  return (
                    <button
                      key={perm.key}
                      type="button"
                      disabled={!isManager}
                      onClick={() => togglePermission(member.id, perm.key)}
                      className={cn(
                        'px-3 py-2 rounded-lg text-xs font-medium border transition text-start',
                        val
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                          : 'bg-gray-50 border-gray-200 text-gray-400',
                        isManager && 'cursor-pointer hover:opacity-80',
                        !isManager && 'cursor-default',
                      )}
                    >
                      {val ? '✅' : '⬜'} {t(perm.tKey, { defaultValue: perm.label })}
                    </button>
                  );
                })}
              </div>

              {isManager && hasChanges(member) && (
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
          ))}
        </div>
      )}

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('phase6.admin.add_staff_member', { defaultValue: 'Add Staff Member' })}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <AdminUserLookupField
              label={t('phase7.user_lookup.label', { defaultValue: 'Find User (Name or #ID)' })}
              valueUser={null}
              disabled={adding}
              onSelect={(u) => {
                if (u?.profile_id) setNewProfileId(String(u.profile_id));
              }}
            />
            <div className="space-y-2">
              <Label>{t('phase6.admin.profile_id', { defaultValue: 'Profile ID' })}</Label>
              <Input
                type="number"
                value={newProfileId}
                onChange={(e) => setNewProfileId(e.target.value)}
                placeholder="e.g. 200150"
                disabled={adding}
              />
            </div>
            <div className="space-y-2">
              <Label>{t('phase6.admin.role', { defaultValue: 'Role' })}</Label>
              <select
                className="w-full border rounded-lg px-3 py-2 text-sm"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                disabled={adding}
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {role}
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
              disabled={adding}
              className="bg-indigo-600 hover:bg-indigo-700"
            >
              {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : t('phase6.admin.add_member', { defaultValue: 'Add Member' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
