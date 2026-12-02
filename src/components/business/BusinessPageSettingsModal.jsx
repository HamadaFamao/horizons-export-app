import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BadgeCheck,
  Edit3,
  Loader2,
  Megaphone,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import { findHomePeople } from '@/lib/homeApi';
import {
  listBusinessPageModerators,
  removeBusinessPageModerator,
  upsertBusinessPageModerator,
} from '@/lib/phase6Service';

/**
 * Page Settings modal housing Promotion, Agency Delegation, Verification, Edit Page,
 * and Moderator team assignment & permissions.
 */
export default function BusinessPageSettingsModal({
  open,
  onOpenChange,
  page,
  isOwner,
  canEdit,
  canManageTeam,
  onOpenEdit,
  onOpenKyc,
  onTeamChanged,
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');

  const [moderators, setModerators] = useState([]);
  const [loadingMods, setLoadingMods] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedRole, setSelectedRole] = useState('moderator');
  const [perms, setPerms] = useState({
    canPublish: true,
    canReplyMessages: true,
    canViewAnalytics: true,
    canEditPage: false,
  });
  const [busyUserId, setBusyUserId] = useState(null);

  const loadModerators = useCallback(async () => {
    if (!open || !page?.id) return;
    setLoadingMods(true);
    try {
      const list = await listBusinessPageModerators(page.id);
      setModerators(list);
    } catch {
      setModerators([]);
    } finally {
      setLoadingMods(false);
    }
  }, [open, page?.id]);

  useEffect(() => {
    if (open) {
      void loadModerators();
    } else {
      setSearchQuery('');
      setSearchResults([]);
    }
  }, [open, loadModerators]);

  useEffect(() => {
    if (!open || !canManageTeam) return undefined;
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return undefined;
    }
    let active = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const rows = await findHomePeople(q);
        if (active) {
          const existingIds = new Set([
            String(page?.owner_user_id || ''),
            ...moderators.map((m) => String(m.user_id)),
          ]);
          setSearchResults((rows || []).filter((r) => r?.id && !existingIds.has(String(r.id))));
        }
      } catch {
        if (active) setSearchResults([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 280);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, canManageTeam, searchQuery, page?.owner_user_id, moderators]);

  if (!page) return null;

  const handleAssignModerator = async (person) => {
    if (!person?.id || busyUserId) return;
    setBusyUserId(person.id);
    try {
      await upsertBusinessPageModerator(page.id, {
        userId: person.id,
        role: selectedRole,
        canPublish: selectedRole === 'admin' ? true : perms.canPublish,
        canReplyMessages: selectedRole === 'admin' ? true : perms.canReplyMessages,
        canViewAnalytics: selectedRole === 'admin' ? true : perms.canViewAnalytics,
        canEditPage: selectedRole === 'admin' ? true : perms.canEditPage,
      });
      toast({
        title: t('phase6.settings.mod_added', { defaultValue: isAr ? 'تمت إضافة المشرف بنجاح' : 'Moderator assigned' }),
      });
      setSearchQuery('');
      setSearchResults([]);
      await loadModerators();
      onTeamChanged?.();
    } catch (err) {
      toast({
        title: t('phase6.settings.mod_failed', { defaultValue: isAr ? 'تعذر حفظ المشرف' : 'Failed to assign moderator' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleModPerm = async (mod, patch) => {
    if (!mod?.user_id || busyUserId) return;
    setBusyUserId(mod.user_id);
    try {
      await upsertBusinessPageModerator(page.id, {
        userId: mod.user_id,
        role: patch.role ?? mod.role,
        canPublish: patch.can_publish ?? mod.can_publish,
        canReplyMessages: patch.can_reply_messages ?? mod.can_reply_messages,
        canViewAnalytics: patch.can_view_analytics ?? mod.can_view_analytics,
        canEditPage: patch.can_edit_page ?? mod.can_edit_page,
      });
      await loadModerators();
      onTeamChanged?.();
    } catch (err) {
      toast({
        title: t('phase6.settings.mod_failed', { defaultValue: isAr ? 'تعذر تحديث الصلاحية' : 'Update failed' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRemoveModerator = async (userId) => {
    if (!userId || busyUserId) return;
    setBusyUserId(userId);
    try {
      await removeBusinessPageModerator(page.id, userId);
      toast({
        title: t('phase6.settings.mod_removed', { defaultValue: isAr ? 'تمت إزالة المشرف' : 'Moderator removed' }),
      });
      await loadModerators();
      onTeamChanged?.();
    } catch (err) {
      toast({
        title: t('phase6.settings.mod_failed', { defaultValue: isAr ? 'تعذرت الإزالة' : 'Remove failed' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={isRtl ? 'rtl' : 'ltr'}
        className="max-w-xl w-[95vw] max-h-[88dvh] overflow-y-auto border border-slate-200 bg-white text-slate-900 p-4 sm:p-6 dark:border-white/15 dark:bg-[#0f111a] dark:text-white"
      >
        <DialogHeader className="rtl:ps-8 ltr:pe-8">
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <Settings className="w-5 h-5 text-amber-500" />
            <span>{t('phase6.settings.title', { defaultValue: isAr ? 'إعدادات وإدارة الصفحة' : 'Page Settings & Team' })}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500 dark:text-white/65">
            {t('phase6.settings.subtitle', {
              defaultValue: isAr
                ? 'أدِر الترويج وتفويض الوكالات والتوثيق وفريق المشرفين من مكان واحد.'
                : 'Manage promotion, agency delegation, verification, and page moderators in one place.',
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 text-xs">
          {/* Promotion, Delegation & Page Actions */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5 dark:border-white/10 dark:bg-white/[0.03]">
            <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Megaphone className="w-4 h-4 text-amber-500" />
              <span>{t('phase6.settings.growth_heading', { defaultValue: isAr ? 'الترويج والوكالات والبيانات' : 'Promotion, Agencies & Identity' })}</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button
                type="button"
                onClick={() => {
                  onOpenChange?.(false);
                  navigate(`/ads?page=${page.id}`);
                }}
                className="justify-start bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
              >
                <Megaphone className="w-4 h-4 me-2" />
                {isAr ? 'ترويج الصفحة' : 'Promote Page'}
              </Button>

              {isOwner && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    onOpenChange?.(false);
                    navigate(`/ads?tab=delegations&page=${page.id}`);
                  }}
                  className="justify-start border-emerald-500/40 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-200"
                >
                  <ShieldCheck className="w-4 h-4 me-2" />
                  {t('s4.dualTrack.delegateToAgencyCta', { defaultValue: isAr ? 'تفويض إلى وكالة إعلانات' : 'Delegate to Ad Agency' })}
                </Button>
              )}

              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    onOpenChange?.(false);
                    onOpenEdit?.();
                  }}
                  className="justify-start border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-white/20 dark:bg-white/10 dark:text-white"
                >
                  <Edit3 className="w-4 h-4 me-2" />
                  {isAr ? 'تعديل بيانات الصفحة' : 'Edit Page Details'}
                </Button>
              )}

              {isOwner && !page.is_permanent_verification && (
                <Button
                  type="button"
                  onClick={() => {
                    onOpenChange?.(false);
                    onOpenKyc?.();
                  }}
                  className="justify-start bg-sky-600 hover:bg-sky-700 text-white font-semibold"
                >
                  <BadgeCheck className="w-4 h-4 me-2" />
                  {page.is_verified || page.can_renew_verification
                    ? isAr ? 'تجديد / تمديد التوثيق' : 'Renew / Extend Verification'
                    : isAr ? 'طلب التوثيق الرسمي' : 'Request Verification'}
                </Button>
              )}
            </div>
          </div>

          {/* Moderators Management */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-sky-500" />
                <span>{t('phase6.settings.mods_heading', { defaultValue: isAr ? 'مشرفو الصفحة وفريق العمل' : 'Page Moderators & Team' })}</span>
              </h4>
              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-white/10 dark:text-white/80">
                {moderators.length}
              </span>
            </div>

            {canManageTeam && (
              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 dark:border-white/10 dark:bg-[#141724]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={isAr ? 'ابحث باسم العضو لإضافته مشرفاً...' : 'Search member to assign...'}
                      className="ps-8 h-9 text-xs bg-slate-50 border-slate-200 text-slate-900 dark:bg-white/5 dark:border-white/15 dark:text-white"
                    />
                  </div>
                  <select
                    value={selectedRole}
                    onChange={(e) => setSelectedRole(e.target.value)}
                    className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 dark:border-white/15 dark:bg-[#1a1e2e] dark:text-white"
                  >
                    <option value="moderator">{isAr ? 'مشرف (رد ونشر وإحصائيات)' : 'Moderator'}</option>
                    <option value="editor">{isAr ? 'محرر (نشر وتعديل محتوى)' : 'Editor'}</option>
                    <option value="admin">{isAr ? 'مدير كامل الصلاحيات' : 'Page Admin (Full)'}</option>
                  </select>
                </div>

                {selectedRole !== 'admin' && (
                  <div className="flex flex-wrap gap-3 text-[11px] text-slate-700 dark:text-white/80">
                    {[
                      { k: 'canPublish', label: isAr ? 'النشر باسم الصفحة' : 'Publish' },
                      { k: 'canReplyMessages', label: isAr ? 'الرد على الرسائل' : 'Messages' },
                      { k: 'canViewAnalytics', label: isAr ? 'عرض الإحصائيات' : 'Analytics' },
                      { k: 'canEditPage', label: isAr ? 'تعديل بيانات الصفحة' : 'Edit Page' },
                    ].map((opt) => (
                      <label key={opt.k} className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={perms[opt.k]}
                          onChange={(e) => setPerms((p) => ({ ...p, [opt.k]: e.target.checked }))}
                          className="accent-amber-500"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                )}

                {searching && (
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-white/60">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{isAr ? 'جارٍ البحث...' : 'Searching...'}</span>
                  </div>
                )}

                {searchResults.length > 0 && (
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-white/5 dark:border-white/10">
                    {searchResults.slice(0, 6).map((person) => (
                      <div key={person.id} className="p-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={person.avatar_url || '/default-avatar.svg'}
                            alt=""
                            className="h-7 w-7 rounded-full object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-slate-900 dark:text-white">{person.name}</div>
                            <div className="text-[10px] text-slate-400">#{person.profile_id}</div>
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyUserId === person.id}
                          onClick={() => handleAssignModerator(person)}
                          className="h-7 px-2.5 text-[11px] bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                        >
                          <UserPlus className="w-3 h-3 me-1" />
                          {isAr ? 'تعيين' : 'Assign'}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Existing Moderators */}
            {loadingMods ? (
              <div className="py-4 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
              </div>
            ) : moderators.length === 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-white/55 text-center py-3">
                {t('phase6.settings.no_mods', {
                  defaultValue: isAr ? 'لم يتم تعيين مشرفين إضافيين لهذه الصفحة بعد.' : 'No moderators assigned yet.',
                })}
              </p>
            ) : (
              <div className="space-y-2">
                {moderators.map((mod) => (
                  <div
                    key={mod.id}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2 dark:border-white/10 dark:bg-[#141724]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={mod.profile?.avatar_url || '/default-avatar.svg'}
                          alt=""
                          className="h-8 w-8 rounded-full object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-bold text-slate-900 dark:text-white">
                              {mod.profile?.name || 'Member'}
                            </span>
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                              <Shield className="inline w-2.5 h-2.5 me-0.5" />
                              {mod.role}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400">#{mod.profile?.profile_id}</div>
                        </div>
                      </div>

                      {canManageTeam && (
                        <button
                          type="button"
                          disabled={busyUserId === mod.user_id}
                          onClick={() => handleRemoveModerator(mod.user_id)}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 transition"
                          title={isAr ? 'إزالة المشرف' : 'Remove moderator'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {canManageTeam && (
                      <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100 dark:border-white/5 text-[10px]">
                        {[
                          { k: 'can_publish', label: isAr ? 'النشر' : 'Publish' },
                          { k: 'can_reply_messages', label: isAr ? 'الرسائل' : 'Inbox' },
                          { k: 'can_view_analytics', label: isAr ? 'الإحصائيات' : 'Analytics' },
                          { k: 'can_edit_page', label: isAr ? 'التعديل' : 'Edit' },
                        ].map((perm) => (
                          <button
                            key={perm.k}
                            type="button"
                            disabled={busyUserId === mod.user_id || mod.role === 'admin'}
                            onClick={() => handleToggleModPerm(mod, { [perm.k]: !mod[perm.k] })}
                            className={`rounded-full px-2 py-0.5 font-semibold border transition ${
                              mod[perm.k] || mod.role === 'admin'
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                                : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-white/40'
                            }`}
                          >
                            {perm.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
