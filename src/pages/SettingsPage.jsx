import React, { useState, useEffect, useCallback } from 'react';
import { Helmet } from 'react-helmet';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Lock,
  Globe,
  UserX,
  Sun,
  Moon,
  Monitor,
  FileText,
  Scale,
  HelpCircle,
  Loader2,
  Eye,
  EyeOff,
  AlertTriangle,
  Trash2,
  KeyRound,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import ProfilePrivacySettings from '@/components/profile/ProfilePrivacySettings';
import { useTheme } from '@/contexts/ThemeContext';
import LanguageSwitcher from '@/components/LanguageSwitcher';

const RTL_LANGS = new Set(['ar', 'ur', 'fa', 'he']);

const parseNotificationSettings = (raw) => {
  const safe = raw && typeof raw === 'object' ? raw : {};
  const notif =
    safe.notifications &&
    typeof safe.notifications === 'object' &&
    !Array.isArray(safe.notifications)
      ? safe.notifications
      : {};

  return {
    pushNotifications:
      typeof notif.push === 'boolean'
        ? notif.push
        : typeof safe.notifications === 'boolean'
          ? safe.notifications
          : true,
    messageNotifications: typeof notif.messages === 'boolean' ? notif.messages : true,
    matchNotifications:
      typeof notif.matches === 'boolean'
        ? notif.matches
        : typeof safe.matchNotifications === 'boolean'
          ? safe.matchNotifications
          : true,
    emailNotifications:
      typeof notif.email === 'boolean'
        ? notif.email
        : typeof safe.emailNotifications === 'boolean'
          ? safe.emailNotifications
          : true,
  };
};

const formatDeleteAccountError = (err, isAr) => {
  const rawMessage = String(err?.message || err || '').trim();
  const lower = rawMessage.toLowerCase();
  const isBlockerCode = String(err?.code || '') === '55000';

  if (lower.includes('agency leadership') || lower.includes('active members')) {
    return isAr
      ? 'لا يمكن حذف الحساب حالياً لأنك تقود عائلة (Family) تضم أعضاء نشطين. يرجى نقل قيادة العائلة أو إزالة الأعضاء النشطين أولاً قبل حذف حسابك.'
      : 'Cannot delete account while you lead a Family with active members. Please transfer Family leadership or remove active members before deleting your account.';
  }

  if (
    lower.includes('financial transactions') ||
    lower.includes('game sessions') ||
    lower.includes('pending')
  ) {
    const detail = rawMessage.replace(/\bagency\b/gi, 'Family').replace(/\bagencies\b/gi, 'Families');
    return isAr
      ? `لا يمكن حذف الحساب أثناء وجود معاملات مالية أو طلبات سحب أو جلسات ألعاب معلقة. يرجى انتظار اكتمالها أولاً. (${detail})`
      : detail;
  }

  if (lower.includes('settlement') || lower.includes('immutable')) {
    return isAr
      ? 'لا يمكن حذف الحساب تلقائياً لوجود سجلات تسوية مالية مرتبطة بحسابك. يرجى التواصل مع فريق دعم Famo لإتمام الطلب.'
      : rawMessage.replace(/\bagency\b/gi, 'Family').replace(/\bagencies\b/gi, 'Families');
  }

  if (isBlockerCode && rawMessage) {
    return rawMessage.replace(/\bagency\b/gi, 'Family').replace(/\bagencies\b/gi, 'Families');
  }

  if (rawMessage) {
    return rawMessage.replace(/\bagency\b/gi, 'Family').replace(/\bagencies\b/gi, 'Families');
  }

  return isAr
    ? 'تعذر حذف الحساب حالياً. يرجى المحاولة مرة أخرى أو التواصل مع الدعم.'
    : 'Failed to delete account. Please try again or contact support.';
};

const SettingsPage = () => {
  const navigate = useNavigate();
  const { user, signOut, refreshUserProfile } = useAuth();
  const { t, i18n } = useTranslation();
  const { preference, setTheme } = useTheme();
  const { toast } = useToast();

  const rawLang = String(i18n.resolvedLanguage || i18n.language || 'en').toLowerCase();
  const baseLang = rawLang.split('-')[0];
  const isAr = baseLang === 'ar';
  const isRTL = RTL_LANGS.has(baseLang);

  const [notifications, setNotifications] = useState(() =>
    parseNotificationSettings(user?.settings)
  );
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Change Password Dialog State
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  // Delete Account Dialog State
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteAcknowledged, setDeleteAcknowledged] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteBlockerError, setDeleteBlockerError] = useState('');

  const persistSettingsPatch = useCallback(
    async (patch) => {
      if (!user?.id) return { error: new Error('Not authenticated') };

      const { data: rpcData, error: rpcError } = await supabase.rpc('update_my_user_settings', {
        p_patch: patch,
      });

      if (rpcError) {
        return { data: null, error: rpcError };
      }

      if (rpcData && typeof rpcData === 'object' && rpcData.error) {
        return { data: rpcData, error: new Error(String(rpcData.error)) };
      }

      return { data: rpcData, error: null };
    },
    [user?.id]
  );

  // Hydrate notification preferences from v_user_profile_with_wallet.settings / user.settings
  useEffect(() => {
    let cancelled = false;

    const loadInitialSettings = async () => {
      if (!user?.id) {
        setLoadingSettings(false);
        return;
      }

      try {
        setLoadingSettings(true);
        const { data, error } = await supabase
          .from('v_user_profile_with_wallet')
          .select('settings')
          .eq('id', user.id)
          .maybeSingle();

        if (!cancelled) {
          const sourceSettings = !error && data?.settings ? data.settings : user?.settings;
          setNotifications(parseNotificationSettings(sourceSettings));
        }
      } catch (err) {
        console.error('[SettingsPage] Failed to load settings:', err);
      } finally {
        if (!cancelled) {
          setLoadingSettings(false);
        }
      }
    };

    loadInitialSettings();
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.settings]);

  const buildNotificationsPatch = (nextNotifications) => ({
    notifications: {
      push: nextNotifications.pushNotifications,
      messages: nextNotifications.messageNotifications,
      matches: nextNotifications.matchNotifications,
      email: nextNotifications.emailNotifications,
    },
  });

  const handleNotificationToggle = async (field, checked) => {
    const previous = notifications;
    const next = { ...notifications, [field]: checked };
    setNotifications(next);

    if (!user?.id) return;

    const { error } = await persistSettingsPatch(buildNotificationsPatch(next));
    if (error) {
      console.error('[SettingsPage] Failed to persist notification toggle:', error);
      setNotifications(previous);
      toast({
        title: t('common.error', { defaultValue: isAr ? 'خطأ' : 'Error' }),
        description:
          error?.message ||
          t('settings.saveErrorDesc', {
            defaultValue: isAr
              ? 'تعذر حفظ إعدادات الإشعارات. حاول مرة أخرى.'
              : 'Failed to update notification settings. Please try again.',
          }),
        variant: 'destructive',
      });
      return;
    }

    if (typeof refreshUserProfile === 'function') {
      refreshUserProfile(user.id).catch(() => {});
    }
  };

  const handleSave = async () => {
    if (!user?.id || isSaving) return;

    setIsSaving(true);
    try {
      const { error } = await persistSettingsPatch(buildNotificationsPatch(notifications));
      if (error) throw error;

      if (typeof refreshUserProfile === 'function') {
        await refreshUserProfile(user.id);
      }

      toast({
        title: t('settings.savedTitle', {
          defaultValue: isAr ? 'تم حفظ الإعدادات' : 'Settings Saved',
        }),
        description: t('settings.savedDesc', {
          defaultValue: isAr
            ? 'تم تحديث تفضيلات حسابك والإشعارات بنجاح.'
            : 'Your account and notification preferences have been saved.',
        }),
      });
    } catch (err) {
      console.error('[SettingsPage] Error saving settings:', err);
      toast({
        title: t('common.error', { defaultValue: isAr ? 'خطأ' : 'Error' }),
        description:
          err?.message ||
          t('settings.saveErrorDesc', {
            defaultValue: isAr
              ? 'تعذر حفظ الإعدادات. حاول مرة أخرى.'
              : 'Failed to save settings. Please try again.',
          }),
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (isUpdatingPassword) return;

    if (!newPassword || newPassword.length < 6) {
      toast({
        title: t('settings.passwordTooShortTitle', {
          defaultValue: isAr ? 'كلمة المرور قصيرة' : 'Password Too Short',
        }),
        description: t('settings.passwordTooShortDesc', {
          defaultValue: isAr
            ? 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.'
            : 'Password must be at least 6 characters long.',
        }),
        variant: 'destructive',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      toast({
        title: t('settings.passwordMismatchTitle', {
          defaultValue: isAr ? 'كلمتا المرور غير متطابقتين' : 'Passwords Do Not Match',
        }),
        description: t('settings.passwordMismatchDesc', {
          defaultValue: isAr
            ? 'يرجى التأكد من تطابق كلمة المرور الجديدة وتأكيدها.'
            : 'Please make sure both password fields match.',
        }),
        variant: 'destructive',
      });
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;

      toast({
        title: t('settings.passwordUpdatedTitle', {
          defaultValue: isAr ? 'تم تحديث كلمة المرور' : 'Password Updated',
        }),
        description: t('settings.passwordUpdatedDesc', {
          defaultValue: isAr
            ? 'تم تغيير كلمة المرور الخاصة بحسابك بنجاح.'
            : 'Your account password has been changed successfully.',
        }),
      });

      setNewPassword('');
      setConfirmPassword('');
      setPasswordModalOpen(false);
    } catch (err) {
      console.error('[SettingsPage] Password update error:', err);
      toast({
        title: t('common.error', { defaultValue: isAr ? 'خطأ' : 'Error' }),
        description:
          err?.message ||
          t('settings.passwordUpdateError', {
            defaultValue: isAr
              ? 'تعذر تحديث كلمة المرور.'
              : 'Failed to update password.',
          }),
        variant: 'destructive',
      });
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const normalizedConfirm = deleteConfirmText.trim().toUpperCase();
  const isDeleteConfirmValid =
    deleteAcknowledged && (normalizedConfirm === 'DELETE' || deleteConfirmText.trim() === 'حذف');

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    if (!user?.id || isDeletingAccount || !isDeleteConfirmValid) return;

    setDeleteBlockerError('');
    setIsDeletingAccount(true);
    try {
      const { data, error } = await supabase.rpc('delete_my_account', {
        p_reason: deleteReason.trim() || null,
      });

      if (error) throw error;
      if (data && data.deleted === false) {
        throw new Error(data.error || 'Account deletion could not be completed.');
      }

      toast({
        title: t('settings.accountDeletedTitle', {
          defaultValue: isAr ? 'تم حذف الحساب نهائياً' : 'Account Deleted',
        }),
        description: t('settings.accountDeletedDesc', {
          defaultValue: isAr
            ? 'تم حذف حسابك وجميع بياناتك الشخصية بنجاح.'
            : 'Your account and personal data have been permanently deleted.',
        }),
      });

      setDeleteModalOpen(false);
      await signOut();
      navigate('/auth', { replace: true });
    } catch (err) {
      console.error('[SettingsPage] Delete account error:', err);
      const formattedMessage = formatDeleteAccountError(err, isAr);
      setDeleteBlockerError(formattedMessage);
      toast({
        title: t('common.error', { defaultValue: isAr ? 'تعذر حذف الحساب' : 'Cannot Delete Account' }),
        description: formattedMessage,
        variant: 'destructive',
      });
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const BackIcon = isRTL ? ArrowRight : ArrowLeft;
  const ForwardChevron = isRTL ? ChevronLeft : ChevronRight;

  return (
    <>
      <Helmet>
        <title>
          {t('settings.pageTitle', {
            defaultValue: isAr ? 'الإعدادات - Famo' : 'Settings - Famo',
          })}
        </title>
        <meta
          name="description"
          content={t('settings.metaDescription', {
            defaultValue: isAr
              ? 'إدارة إعدادات حسابك في Famo والخصوصية والمظهر والإشعارات واللغة.'
              : 'Manage your Famo account settings, appearance, privacy preferences, and notifications.',
          })}
        />
      </Helmet>

      <div dir={isRTL ? 'rtl' : 'ltr'} className="settings-page pb-16">
        {/* Header */}
        <header className="settings-page__header backdrop-blur-md border-b sticky top-0 z-40">
          <div className="container mx-auto px-4 py-4 max-w-3xl">
            <div className="flex items-center justify-between gap-3">
              <Button variant="ghost" onClick={() => navigate(-1)}>
                <BackIcon className="w-5 h-5 me-2" />
                {t('common.back', { defaultValue: isAr ? 'رجوع' : 'Back' })}
              </Button>
              <h1 className="text-xl sm:text-2xl font-bold gradient-text">
                {t('common.settings', { defaultValue: isAr ? 'الإعدادات' : 'Settings' })}
              </h1>
              <Button
                type="button"
                onClick={handleSave}
                disabled={isSaving || loadingSettings}
                className="btn-gradient text-white min-w-[88px]"
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  t('common.save', { defaultValue: isAr ? 'حفظ' : 'Save' })
                )}
              </Button>
            </div>
          </div>
        </header>

        <div className="container mx-auto px-4 py-8 max-w-3xl">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-6"
          >
            {/* Appearance */}
            <section className="settings-page__card p-6 rounded-2xl" aria-labelledby="appearance-title">
              <div className="flex items-center gap-3 mb-2">
                <Monitor className="w-6 h-6 settings-page__icon" />
                <h2 id="appearance-title" className="text-xl font-bold">
                  {t('settings.appearance', {
                    defaultValue: isAr ? 'المظهر' : 'Appearance',
                  })}
                </h2>
              </div>
              <p className="settings-page__muted text-sm mb-5">
                {t('settings.appearanceDesc', {
                  defaultValue: isAr
                    ? 'اختر المظهر الأنسب لك.'
                    : 'Choose the look that feels right for you.',
                })}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="group" aria-label="Color theme">
                {[
                  {
                    id: 'light',
                    label: t('settings.appearanceLight', { defaultValue: isAr ? 'فاتح' : 'Light' }),
                    detail: t('settings.themeLightDesc', {
                      defaultValue: isAr ? 'مشرق وواضح' : 'Bright and warm',
                    }),
                    Icon: Sun,
                  },
                  {
                    id: 'dark',
                    label: t('settings.appearanceDark', { defaultValue: isAr ? 'داكن' : 'Dark' }),
                    detail: t('settings.themeDarkDesc', {
                      defaultValue: isAr ? 'مريح للعينين' : 'Easy on the eyes',
                    }),
                    Icon: Moon,
                  },
                  {
                    id: 'system',
                    label: t('settings.appearanceSystem', { defaultValue: isAr ? 'النظام' : 'System' }),
                    detail: t('settings.themeSystemDesc', {
                      defaultValue: isAr ? 'يتبع إعدادات جهازك' : 'Follow your device',
                    }),
                    Icon: Monitor,
                  },
                ].map(({ id, label, detail, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={preference === id}
                    className="theme-choice rounded-xl p-4 text-start"
                    onClick={() => setTheme(id)}
                  >
                    <Icon className="w-5 h-5 settings-page__icon mb-3" aria-hidden="true" />
                    <span className="block font-semibold">{label}</span>
                    <span className="settings-page__muted block text-xs mt-1">{detail}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Language Switcher (21 Languages) */}
            <section className="settings-page__card p-6 rounded-2xl" aria-labelledby="language-title">
              <div className="flex items-center gap-3 mb-4">
                <Globe className="w-6 h-6 settings-page__icon" />
                <h2 id="language-title" className="text-xl font-bold">
                  {t('settings.languageTitle', {
                    defaultValue: isAr ? 'اللغة' : 'Language',
                  })}
                </h2>
              </div>
              <div>
                <Label className="mb-2 block">
                  {t('settings.selectLanguage', {
                    defaultValue: isAr ? 'اختر لغة التطبيق' : 'Select Application Language',
                  })}
                </Label>
                <LanguageSwitcher variant="inline" className="mt-1" />
              </div>
            </section>

            {/* Blocked Users Link */}
            <section className="settings-page__card p-6 rounded-2xl" aria-labelledby="blocked-users-title">
              <div className="flex items-center gap-3 mb-4">
                <UserX className="w-6 h-6 settings-page__icon" />
                <h2 id="blocked-users-title" className="text-xl font-bold">
                  {t('settings.blockedUsersTitle', {
                    defaultValue: isAr ? 'المستخدمون المحظورون' : 'Blocked Users',
                  })}
                </h2>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="settings-page__muted text-sm">
                  {t('settings.blockedUsersDesc', {
                    defaultValue: isAr
                      ? 'عرض وإدارة الحسابات التي قمت بحظرها.'
                      : 'Manage people you have blocked.',
                  })}
                </div>
                <Button variant="outline" onClick={() => navigate('/blocked')}>
                  {t('settings.manageBlockList', {
                    defaultValue: isAr ? 'إدارة قائمة الحظر' : 'Manage Block List',
                  })}
                </Button>
              </div>
            </section>

            {/* Canonical Famo Profile Privacy Settings (profile_privacy_get_v1 / set_v1) */}
            <ProfilePrivacySettings />

            {/* Notification Settings */}
            <section className="settings-page__card p-6 rounded-2xl" aria-labelledby="notifications-title">
              <div className="flex items-center gap-3 mb-4">
                <Bell className="w-6 h-6 settings-page__icon" />
                <h2 id="notifications-title" className="text-xl font-bold">
                  {t('settings.notificationsTitle', {
                    defaultValue: isAr ? 'الإشعارات' : 'Notifications',
                  })}
                </h2>
              </div>
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium">
                      {t('settings.pushNotifications', {
                        defaultValue: isAr ? 'الإشعارات الفورية' : 'Push Notifications',
                      })}
                    </div>
                    <div className="settings-page__muted text-sm">
                      {t('settings.pushNotificationsDesc', {
                        defaultValue: isAr
                          ? 'تلقي تنبيهات فورية على جهازك'
                          : 'Receive notifications on your device',
                      })}
                    </div>
                  </div>
                  <Switch
                    checked={notifications.pushNotifications}
                    disabled={loadingSettings}
                    onCheckedChange={(checked) =>
                      handleNotificationToggle('pushNotifications', checked)
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium">
                      {t('settings.messageNotifications', {
                        defaultValue: isAr ? 'إشعارات الرسائل والهدايا' : 'Messages & Gifts',
                      })}
                    </div>
                    <div className="settings-page__muted text-sm">
                      {t('settings.messageNotificationsDesc', {
                        defaultValue: isAr
                          ? 'تنبيهك عند استلام رسالة جديدة أو هدية'
                          : 'Get notified when someone sends you a message or gift',
                      })}
                    </div>
                  </div>
                  <Switch
                    checked={notifications.messageNotifications}
                    disabled={loadingSettings}
                    onCheckedChange={(checked) =>
                      handleNotificationToggle('messageNotifications', checked)
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium">
                      {t('settings.matchNotifications', {
                        defaultValue: isAr ? 'إشعارات المطابقات والمتابعة' : 'Match Notifications',
                      })}
                    </div>
                    <div className="settings-page__muted text-sm">
                      {t('settings.matchNotificationsDesc', {
                        defaultValue: isAr
                          ? 'التنبيه عند وجود اتصال أو مطابقة جديدة'
                          : 'Get notified when you have a new match or connection',
                      })}
                    </div>
                  </div>
                  <Switch
                    checked={notifications.matchNotifications}
                    disabled={loadingSettings}
                    onCheckedChange={(checked) =>
                      handleNotificationToggle('matchNotifications', checked)
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium">
                      {t('settings.emailNotifications', {
                        defaultValue: isAr ? 'إشعارات البريد الإلكتروني' : 'Email Notifications',
                      })}
                    </div>
                    <div className="settings-page__muted text-sm">
                      {t('settings.emailNotificationsDesc', {
                        defaultValue: isAr
                          ? 'استلام التحديثات المهمة عبر البريد الإلكتروني'
                          : 'Receive updates via email',
                      })}
                    </div>
                  </div>
                  <Switch
                    checked={notifications.emailNotifications}
                    disabled={loadingSettings}
                    onCheckedChange={(checked) =>
                      handleNotificationToggle('emailNotifications', checked)
                    }
                  />
                </div>
              </div>
            </section>

            {/* Legal & Support Links */}
            <section className="settings-page__card p-6 rounded-2xl" aria-labelledby="legal-title">
              <div className="flex items-center gap-3 mb-4">
                <Scale className="w-6 h-6 settings-page__icon" />
                <h2 id="legal-title" className="text-xl font-bold">
                  {t('settings.legalAndSupport', {
                    defaultValue: isAr ? 'القوانين والدعم الفني' : 'Legal & Support',
                  })}
                </h2>
              </div>
              <div className="divide-y divide-gray-200/50 dark:divide-white/10">
                <Link
                  to="/privacy"
                  className="flex items-center justify-between py-3 hover:text-cyan-600 transition-colors"
                >
                  <span className="flex items-center gap-3 font-medium">
                    <FileText className="w-4 h-4 settings-page__icon" />
                    {t('settings.privacyPolicy', {
                      defaultValue: isAr ? 'سياسة الخصوصية' : 'Privacy Policy',
                    })}
                  </span>
                  <ForwardChevron className="w-4 h-4 settings-page__muted" />
                </Link>

                <Link
                  to="/terms"
                  className="flex items-center justify-between py-3 hover:text-cyan-600 transition-colors"
                >
                  <span className="flex items-center gap-3 font-medium">
                    <Scale className="w-4 h-4 settings-page__icon" />
                    {t('settings.termsOfService', {
                      defaultValue: isAr ? 'شروط الاستخدام' : 'Terms of Service',
                    })}
                  </span>
                  <ForwardChevron className="w-4 h-4 settings-page__muted" />
                </Link>

                <Link
                  to="/contact"
                  className="flex items-center justify-between py-3 hover:text-cyan-600 transition-colors"
                >
                  <span className="flex items-center gap-3 font-medium">
                    <HelpCircle className="w-4 h-4 settings-page__icon" />
                    {t('settings.contactSupport', {
                      defaultValue: isAr ? 'تواصل معنا / الدعم' : 'Contact Us & Support',
                    })}
                  </span>
                  <ForwardChevron className="w-4 h-4 settings-page__muted" />
                </Link>
              </div>
            </section>

            {/* Account Actions */}
            <section className="settings-page__card p-6 rounded-2xl" aria-labelledby="account-title">
              <div className="flex items-center gap-3 mb-4">
                <Lock className="w-6 h-6 settings-page__icon" />
                <h2 id="account-title" className="text-xl font-bold">
                  {t('settings.accountSecurity', {
                    defaultValue: isAr ? 'إدارة الحساب والأمان' : 'Account & Security',
                  })}
                </h2>
              </div>
              <div className="space-y-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setNewPassword('');
                    setConfirmPassword('');
                    setPasswordModalOpen(true);
                  }}
                  className="w-full justify-start gap-2.5"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>
                    {t('settings.changePassword', {
                      defaultValue: isAr ? 'تغيير كلمة المرور' : 'Change Password',
                    })}
                  </span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDeleteReason('');
                    setDeleteConfirmText('');
                    setDeleteAcknowledged(false);
                    setDeleteBlockerError('');
                    setDeleteModalOpen(true);
                  }}
                  className="w-full justify-start gap-2.5 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>
                    {t('settings.deleteAccount', {
                      defaultValue: isAr ? 'حذف الحساب نهائياً' : 'Delete Account',
                    })}
                  </span>
                </Button>
              </div>
            </section>
          </motion.div>
        </div>
      </div>

      {/* Change Password Dialog */}
      <Dialog open={passwordModalOpen} onOpenChange={setPasswordModalOpen}>
        <DialogContent dir={isRTL ? 'rtl' : 'ltr'} className="sm:max-w-md bg-white text-gray-900">
          <DialogHeader className="text-start">
            <DialogTitle>
              {t('settings.changePassword', {
                defaultValue: isAr ? 'تغيير كلمة المرور' : 'Change Password',
              })}
            </DialogTitle>
            <DialogDescription>
              {t('settings.changePasswordDesc', {
                defaultValue: isAr
                  ? 'أدخل كلمة مرور جديدة قوية لحماية حسابك (6 أحرف على الأقل).'
                  : 'Enter a strong new password for your account (minimum 6 characters).',
              })}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleChangePassword} className="space-y-4 py-2">
            <div>
              <Label htmlFor="newPassword">
                {t('settings.newPassword', {
                  defaultValue: isAr ? 'كلمة المرور الجديدة' : 'New Password',
                })}
              </Label>
              <div className="relative mt-1.5">
                <Input
                  id="newPassword"
                  type={showNewPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  minLength={6}
                  required
                  autoComplete="new-password"
                  className="pe-10"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  className="absolute top-1/2 -translate-y-1/2 end-3 text-gray-400 hover:text-gray-600"
                  aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <Label htmlFor="confirmPassword">
                {t('settings.confirmNewPassword', {
                  defaultValue: isAr ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password',
                })}
              </Label>
              <Input
                id="confirmPassword"
                type={showNewPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={6}
                required
                autoComplete="new-password"
                className="mt-1.5"
                placeholder="••••••••"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPasswordModalOpen(false)}
                disabled={isUpdatingPassword}
              >
                {t('common.cancel', { defaultValue: isAr ? 'إلغاء' : 'Cancel' })}
              </Button>
              <Button
                type="submit"
                disabled={isUpdatingPassword}
                className="btn-gradient text-white"
              >
                {isUpdatingPassword ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin me-2" />
                    {isAr ? 'جاري التحديث...' : 'Updating...'}
                  </>
                ) : (
                  t('settings.updatePasswordBtn', {
                    defaultValue: isAr ? 'تحديث كلمة المرور' : 'Update Password',
                  })
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Account Confirmation Dialog */}
      <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
        <DialogContent dir={isRTL ? 'rtl' : 'ltr'} className="sm:max-w-md bg-white text-gray-900">
          <DialogHeader className="text-start">
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
              <span>
                {t('settings.deleteAccountModalTitle', {
                  defaultValue: isAr ? 'حذف الحساب نهائياً' : 'Permanently Delete Account',
                })}
              </span>
            </DialogTitle>
            <DialogDescription className="text-gray-600 pt-1">
              {t('settings.deleteAccountWarning', {
                defaultValue: isAr
                  ? 'هذا الإجراء نهائي ولا يمكن التراجع عنه. سيتم حذف ملفك الشخصي وصورك ومحادثاتك وأرصدة المحفظة بشكل دائم.'
                  : 'This action is permanent and irreversible. Your profile, photos, conversations, and wallet balances will be permanently erased.',
              })}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleDeleteAccount} className="space-y-4 py-2">
            {deleteBlockerError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                <span>{deleteBlockerError}</span>
              </div>
            )}

            <div>
              <Label htmlFor="deleteReason">
                {t('settings.deleteReasonLabel', {
                  defaultValue: isAr
                    ? 'سبب مغادرة التطبيق (اختياري)'
                    : 'Reason for leaving (optional)',
                })}
              </Label>
              <Input
                id="deleteReason"
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                maxLength={250}
                className="mt-1.5"
                placeholder={
                  isAr
                    ? 'أخبرنا كيف يمكننا تحسين تجربتك...'
                    : 'Tell us why you are deleting your account...'
                }
              />
            </div>

            <div>
              <Label htmlFor="deleteConfirmInput" className="text-gray-800">
                {isAr
                  ? 'اكتب كلمة DELETE أو "حذف" لتأكيد الحذف النهائي:'
                  : 'Type DELETE to confirm permanent account deletion:'}
              </Label>
              <Input
                id="deleteConfirmInput"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                className="mt-1.5 border-red-200 focus-visible:ring-red-500"
                placeholder={isAr ? 'حذف / DELETE' : 'DELETE'}
                autoComplete="off"
              />
            </div>

            <label className="flex items-start gap-2.5 text-sm text-gray-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={deleteAcknowledged}
                onChange={(e) => setDeleteAcknowledged(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-gray-300 text-red-600 focus:ring-red-500"
              />
              <span>
                {isAr
                  ? 'أدرك أن حذف الحساب نهائي ولا يمكن استرجاع أي بيانات أو عملات بعد التنفيذ.'
                  : 'I understand that deleting my account is permanent and cannot be undone.'}
              </span>
            </label>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteModalOpen(false)}
                disabled={isDeletingAccount}
              >
                {t('common.cancel', { defaultValue: isAr ? 'إلغاء' : 'Cancel' })}
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={!isDeleteConfirmValid || isDeletingAccount}
              >
                {isDeletingAccount ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin me-2" />
                    {isAr ? 'جاري حذف الحساب...' : 'Deleting...'}
                  </>
                ) : (
                  t('settings.confirmDeleteBtn', {
                    defaultValue: isAr ? 'تأكيد الحذف النهائي' : 'Delete My Account',
                  })
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default SettingsPage;
