import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Edit3,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { supabase } from '@/lib/supabaseClient';
import {
  DIVISION_STAFF_PERMISSIONS,
  MAX_DIVISION_STAFF,
  regionalDirectorRemoveStaff,
  regionalDirectorUpsertStaff,
} from '@/lib/regionalDivisionService';

const DEFAULT_PERMS = {
  can_view_analytics: true,
  can_recruit_partners: false,
  can_review_withdrawals: false,
  can_moderate_temp_ban: false,
  can_view_earnings: false,
  can_review_events: false,
};

export default function DivisionTeamManagerTab({
  staff = [],
  maxLimit = MAX_DIVISION_STAFF,
  isDirector = false,
  isAr = false,
  onChanged,
}) {
  const { toast } = useToast();
  const activeCount = staff.filter((s) => s.is_active !== false).length;

  const [addOpen, setAddOpen] = useState(false);
  const [lookupId, setLookupId] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [foundUser, setFoundUser] = useState(null);
  const [role, setRole] = useState('coordinator');
  const [title, setTitle] = useState('');
  const [permissions, setPermissions] = useState(DEFAULT_PERMS);
  const [saving, setSaving] = useState(false);

  const [editingMember, setEditingMember] = useState(null);
  const [removingId, setRemovingId] = useState('');

  const handleLookup = async () => {
    const pid = Number(String(lookupId || '').replace(/[^0-9]/g, ''));
    if (!Number.isInteger(pid) || pid <= 0) {
      toast({
        variant: 'destructive',
        title: isAr ? 'أدخل رقم معرّف (#ID) صحيح' : 'Enter a valid numeric #ID',
      });
      return;
    }
    setLookingUp(true);
    setFoundUser(null);
    try {
      const { data, error } = await supabase
        .from('v_user_profile_public')
        .select('id, profile_id, name, avatar_url')
        .eq('profile_id', pid)
        .maybeSingle();
      if (error || !data) {
        toast({
          variant: 'destructive',
          title: isAr ? 'لم يتم العثور على المستخدم' : 'User not found',
        });
      } else {
        setFoundUser(data);
      }
    } finally {
      setLookingUp(false);
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (!isDirector || saving) return;
    const pid = Number(String(foundUser?.profile_id || lookupId || '').replace(/[^0-9]/g, ''));
    if (!Number.isInteger(pid) || pid <= 0) {
      toast({
        variant: 'destructive',
        title: isAr ? 'ابحث عن عضو أو أدخل رقمه أولاً' : 'Look up or enter a member #ID first',
      });
      return;
    }
    setSaving(true);
    try {
      await regionalDirectorUpsertStaff({
        profileId: pid,
        role,
        title: title.trim() || null,
        permissions,
        isActive: true,
      });
      toast({ title: isAr ? 'تمت إضافة/تحديث المساعد بنجاح' : 'Assistant added/updated' });
      setLookupId('');
      setFoundUser(null);
      setTitle('');
      setPermissions(DEFAULT_PERMS);
      setAddOpen(false);
      await onChanged?.();
    } catch (err) {
      toast({
        variant: 'destructive',
        title:
          err?.code === 'max_staff_limit_reached'
            ? isAr
              ? `الحد الأقصى للفريق هو ${maxLimit} مساعد`
              : `Maximum team limit is ${maxLimit} assistants`
            : isAr
              ? 'تعذر حفظ المساعد'
              : 'Failed to save assistant',
        description: err?.message,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingMember || saving) return;
    setSaving(true);
    try {
      await regionalDirectorUpsertStaff({
        profileId: editingMember.profile_id,
        role: editingMember.role || 'coordinator',
        title: editingMember.title || null,
        permissions: editingMember.permissions || {},
        isActive: editingMember.is_active !== false,
      });
      toast({ title: isAr ? 'تم تحديث الصلاحيات' : 'Permissions updated' });
      setEditingMember(null);
      await onChanged?.();
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذر تحديث الصلاحيات' : 'Update failed',
        description: err?.message,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (member) => {
    if (!isDirector || !member?.id) return;
    const msg = isAr
      ? `هل تريد إزالة "${member.name}" من فريق الإدارة؟`
      : `Remove "${member.name}" from your division team?`;
    if (!window.confirm(msg)) return;
    setRemovingId(member.id);
    try {
      await regionalDirectorRemoveStaff(member.id);
      toast({ title: isAr ? 'تمت إزالة المساعد' : 'Assistant removed' });
      await onChanged?.();
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذرت الإزالة' : 'Failed to remove',
        description: err?.message,
      });
    } finally {
      setRemovingId('');
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-800/70 dark:bg-blue-950/30">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-blue-600 text-white shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-blue-950 dark:text-blue-100">
              {isAr ? 'فريق الإدارة الإقليمية' : 'Division Team'}
            </div>
            <div className="text-[11px] text-blue-700/80 dark:text-blue-300">
              {activeCount} / {maxLimit} {isAr ? 'مساعدين نشطين' : 'active assistants'}
            </div>
          </div>
        </div>

        {isDirector && (
          <Button
            type="button"
            size="sm"
            disabled={activeCount >= maxLimit}
            onClick={() => setAddOpen(true)}
            className="h-9 bg-blue-600 hover:bg-blue-700 text-white font-bold gap-1.5 rounded-xl shadow-sm"
          >
            <Plus className="w-4 h-4" />
            {isAr ? 'إضافة مساعد' : 'Add Assistant'}
          </Button>
        )}
      </div>

      {/* Staff Cards */}
      {staff.length === 0 ? (
        <div className="rounded-xl border border-dashed border-blue-300 dark:border-blue-800/70 p-8 text-center text-xs text-slate-500">
          {isAr
            ? 'لا يوجد مساعدون أو مشرفون في هذه الإدارة حتى الآن.'
            : 'No assistants or supervisors assigned to this division yet.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {staff.map((st) => {
            const perms = st.permissions || {};
            const granted = DIVISION_STAFF_PERMISSIONS.filter((p) => Boolean(perms[p.key]));
            return (
              <div
                key={st.id}
                className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 shadow-xs dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={st.profile_id ? `/user/${st.profile_id}` : '#'}
                    className="flex items-center gap-2.5 min-w-0 group"
                  >
                    <Avatar className="w-9 h-9 border border-blue-200 dark:border-blue-800 shrink-0">
                      <AvatarImage src={st.avatar_url || ''} alt={st.name || ''} />
                      <AvatarFallback>{(st.name || 'S').slice(0, 1).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-slate-900 group-hover:underline dark:text-slate-100 truncate">
                        {st.name || '—'}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {st.title || st.role} • <span className="font-mono" dir="ltr">#{st.profile_id}</span>
                      </div>
                    </div>
                  </Link>
                  {isDirector && st.role !== 'director' && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setEditingMember({
                            ...st,
                            permissions: { ...DEFAULT_PERMS, ...(st.permissions || {}) },
                          })
                        }
                        className="h-7 w-7 p-0 border-blue-200 text-blue-700"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={removingId === st.id}
                        onClick={() => handleRemove(st)}
                        className="h-7 w-7 p-0 border-rose-200 text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-1">
                  {granted.length === 0 ? (
                    <Badge variant="outline" className="text-[10px] text-slate-400">
                      {isAr ? 'عرض فقط' : 'View only'}
                    </Badge>
                  ) : (
                    granted.map((g) => (
                      <Badge
                        key={g.key}
                        variant="outline"
                        className="text-[10px] border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200"
                      >
                        {isAr ? g.ar : g.en}
                      </Badge>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Assistant Modal */}
      <Dialog open={addOpen} onOpenChange={(o) => !saving && setAddOpen(o)}>
        <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <UserPlus className="w-5 h-5 text-blue-600" />
              {isAr ? 'إضافة مساعد أو مشرف جديد' : 'Add Assistant or Supervisor'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {isAr
                ? `الحد الأقصى ${maxLimit} مساعد. تحويل العملات والسحب النقدي وإدارة الفريق حصرية للمدير.`
                : `Up to ${maxLimit} assistants. Transfers, cashouts, and team controls stay Director-only.`}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddMember} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{isAr ? 'رقم معرّف المستخدم (#ID)' : 'User Profile #ID'}</Label>
              <div className="flex gap-2">
                <Input
                  dir="ltr"
                  inputMode="numeric"
                  value={lookupId}
                  onChange={(e) => {
                    setLookupId(e.target.value.replace(/[^0-9]/g, ''));
                    setFoundUser(null);
                  }}
                  placeholder="200152"
                  className="h-10 text-xs dark:bg-slate-950"
                />
                <Button type="button" size="sm" variant="outline" onClick={handleLookup} disabled={lookingUp} className="h-10 px-3">
                  {lookingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                </Button>
              </div>
              {foundUser && (
                <div className="mt-1.5 inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs dark:border-emerald-800 dark:bg-emerald-950/40">
                  <Avatar className="w-8 h-8 border border-emerald-300 shrink-0">
                    <AvatarImage src={foundUser.avatar_url || ''} alt={foundUser.name || ''} />
                    <AvatarFallback className="text-[10px]">
                      {(foundUser.name || 'U').slice(0, 1).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="font-bold text-emerald-900 dark:text-emerald-200 truncate">
                      {foundUser.name}
                    </div>
                    <div className="font-mono text-[11px] text-emerald-700/80 dark:text-emerald-300/80" dir="ltr">
                      #{foundUser.profile_id}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">{isAr ? 'الدور' : 'Role'}</Label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full h-10 rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="coordinator">{isAr ? 'منسق / مشرف' : 'Coordinator'}</option>
                  <option value="viewer">{isAr ? 'مراقب' : 'Viewer'}</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">{isAr ? 'المسمى (اختياري)' : 'Title (optional)'}</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={isAr ? 'مشرف إيصالات' : 'Payout Auditor'}
                  className="h-10 text-xs dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{isAr ? 'الصلاحيات الممنوحة' : 'Granted Permissions'}</Label>
              <div className="space-y-1.5">
                {DIVISION_STAFF_PERMISSIONS.map((perm) => (
                  <label
                    key={perm.key}
                    className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs cursor-pointer dark:border-slate-800 dark:bg-slate-950"
                  >
                    <Checkbox
                      checked={Boolean(permissions[perm.key])}
                      onCheckedChange={(v) =>
                        setPermissions((prev) => ({ ...prev, [perm.key]: Boolean(v) }))
                      }
                      className="mt-0.5"
                    />
                    <span className="leading-snug text-slate-800 dark:text-slate-200">
                      {isAr ? perm.ar : perm.en}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <DialogFooter className="gap-2 pt-1">
              <Button type="button" variant="outline" disabled={saving} onClick={() => setAddOpen(false)}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white font-bold gap-1.5">
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {isAr ? 'حفظ المساعد' : 'Save Assistant'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Permissions Modal */}
      <Dialog open={Boolean(editingMember)} onOpenChange={(o) => !o && setEditingMember(null)}>
        <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-base">
              {isAr ? 'تعديل صلاحيات المساعد' : 'Edit Assistant Permissions'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {editingMember && `${editingMember.name} (#${editingMember.profile_id})`}
            </DialogDescription>
          </DialogHeader>
          {editingMember && (
            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs">{isAr ? 'المسمى الوظيفي' : 'Title'}</Label>
                <Input
                  value={editingMember.title || ''}
                  onChange={(e) => setEditingMember((p) => ({ ...p, title: e.target.value }))}
                  className="h-9 text-xs dark:bg-slate-950"
                />
              </div>
              <div className="space-y-2">
                {DIVISION_STAFF_PERMISSIONS.map((perm) => (
                  <label
                    key={perm.key}
                    className="flex items-start gap-2 rounded-lg border border-slate-200 p-2.5 text-xs cursor-pointer dark:border-slate-800"
                  >
                    <Checkbox
                      checked={Boolean(editingMember.permissions?.[perm.key])}
                      onCheckedChange={(v) =>
                        setEditingMember((p) => ({
                          ...p,
                          permissions: { ...(p.permissions || {}), [perm.key]: Boolean(v) },
                        }))
                      }
                      className="mt-0.5"
                    />
                    <span>{isAr ? perm.ar : perm.en}</span>
                  </label>
                ))}
              </div>
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setEditingMember(null)}>
                  {isAr ? 'إلغاء' : 'Cancel'}
                </Button>
                <Button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white">
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />}
                  {isAr ? 'حفظ التعديلات' : 'Save Changes'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
