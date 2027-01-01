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
  Headphones,
  Loader2,
  Eye,
  EyeOff,
  AlertTriangle,
  Trash2,
  KeyRound,
  ChevronRight,
  ChevronLeft,
  BadgeCheck,
  Clock,
} from 'lucide-react';
import KycVerificationModal from '@/components/verification/KycVerificationModal';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { getMyKycAndFamilyRequests } from '@/lib/phase6Service';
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

const formatDeleteAccountError = (err, t) => {
  const rawMessage = String(err?.message || err || '').trim();
  const lower = rawMessage.toLowerCase();
  const isBlockerCode = String(err?.code || '') === '55000';

  if (lower.includes('agency leadership') || lower.includes('active members')) {
    return t('s2.settings.deleteErrors.familyLeadership');
  }

  if (
    lower.includes('financial transactions') ||
    lower.includes('game sessions') ||
    lower.includes('pending')
  ) {
    const detail = rawMessage.replace(/\bagency\b/gi, 'Family').replace(/\bagencies\b/gi, 'Families');
    return t('s2.settings.deleteErrors.pendingTransactions', { detail });
  }

  if (lower.includes('settlement') || lower.includes('immutable')) {
    return t('s2.settings.deleteErrors.settlementRecords');
  }

  if (isBlockerCode && rawMessage) {
    return rawMessage.replace(/\bagency\b/gi, 'Family').replace(/\bagencies\b/gi, 'Families');
  }

  if (rawMessage && rawMessage !== 'DELETE_INCOMPLETE') {
    return rawMessage.replace(/\bagency\b/gi, 'Family').replace(/\bagencies\b/gi, 'Families');
  }

  return t('s2.settings.deleteErrors.generic');
};

const SettingsPage = () => {
  const navigate = useNavigate();
  const { user, signOut, refreshUserProfile } = useAuth();
  const { t, i18n } = useTranslation();
  const { preference, setTheme } = useTheme();
  const { toast } = useToast();

  const dir = i18n.dir();
  const isRTL = dir === 'rtl';

  const [notifications, setNotifications] = useState(() =>
    parseNotificationSettings(user?.settings)
  );
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [kycModalOpen, setKycModalOpen] = useState(false);
  const [pendingUserKyc, setPendingUserKyc] = useState(false);

  const loadVerificationStatus = useCallback(async () => {
    if (!user?.id) return;
    try {
      const data = await getMyKycAndFamilyRequests();
      const list = Array.isArray(data?.kyc_requests) ? data.kyc_requests : [];
      setPendingUserKyc(list.some((r) => r.target_type === 'user' && r.status === 'pending'));
    } catch {
      /* ignore optional pending lookup */
    }
  }, [user?.id]);

  useEffect(() => {
    loadVerificationStatus();
  }, [loadVerificationStatus]);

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
      if (!user?.id) return { error: new Error('NOT_AUTHENTICATED') };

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
        title: t('s2.settings.errorTitle'),
        description:
          error?.message && error.message !== 'NOT_AUTHENTICATED'
            ? error.message
            : t('s2.settings.saveErrorDesc'),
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
        title: t('s2.settings.savedTitle'),
        description: t('s2.settings.savedDesc'),
      });
    } catch (err) {
      console.error('[SettingsPage] Error saving settings:', err);
      toast({
        title: t('s2.settings.errorTitle'),
        description:
          err?.message && err.message !== 'NOT_AUTHENTICATED'
            ? err.message
            : t('s2.settings.saveErrorDesc'),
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
        title: t('s2.settings.passwordTooShortTitle'),
        description: t('s2.settings.passwordTooShortDesc'),
        variant: 'destructive',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      toast({
        title: t('s2.settings.passwordMismatchTitle'),
        description: t('s2.settings.passwordMismatchDesc'),
        variant: 'destructive',
      });
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;

      toast({
        title: t('s2.settings.passwordUpdatedTitle'),
        description: t('s2.settings.passwordUpdatedDesc'),
      });

      setNewPassword('');
      setConfirmPassword('');
      setPasswordModalOpen(false);
    } catch (err) {
      console.error('[SettingsPage] Password update error:', err);
      toast({
        title: t('s2.settings.errorTitle'),
        description: err?.message || t('s2.settings.passwordUpdateError'),
        variant: 'destructive',
      });
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const normalizedConfirm = deleteConfirmText.trim().toUpperCase();
  const localizedConfirmWord = t('s2.settings.deleteConfirmKeyword').trim().toUpperCase();
  const isDeleteConfirmValid =
    deleteAcknowledged &&
    (normalizedConfirm === 'DELETE' ||
      deleteConfirmText.trim() === 'حذف' ||
      (localizedConfirmWord && normalizedConfirm === localizedConfirmWord));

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
        throw new Error(data.error || 'DELETE_INCOMPLETE');
      }

      toast({
        title: t('s2.settings.accountDeletedTitle'),
        description: t('s2.settings.accountDeletedDesc'),
      });

      setDeleteModalOpen(false);
      await signOut();
      navigate('/auth', { replace: true });
    } catch (err) {
      console.error('[SettingsPage] Delete account error:', err);
      const formattedMessage = formatDeleteAccountError(err, t);
      setDeleteBlockerError(formattedMessage);
      toast({
        title: t('s2.settings.cannotDeleteTitle'),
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
        <title>{t('s2.settings.pageTitle')}</title>
        <meta name="description" content={t('s2.settings.metaDescription')} />
      </Helmet>

      <div dir={dir} className="settings-page pb-16">
        {/* Header */}
        <header className="settings-page__header backdrop-blur-md border-b sticky top-0 z-40">
          <div className="container mx-auto px-4 py-4 max-w-3xl">
            <div className="flex items-center justify-between gap-3">
              <Button variant="ghost" onClick={() => navigate(-1)}>
                <BackIcon className="w-5 h-5 me-2" />
                {t('s2.settings.back')}
              </Button>
              <h1 className="text-xl sm:text-2xl font-bold gradient-text">
                {t('s2.settings.title')}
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
                  t('s2.settings.save')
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
                  {t('s2.settings.appearance')}
                </h2>
              </div>
              <p className="settings-page__muted text-sm mb-5">
                {t('s2.settings.appearanceDesc')}
              </p>
              <div
                className="grid grid-cols-1 sm:grid-cols-3 gap-3"
                role="group"
                aria-label={t('s2.settings.colorThemeAria')}
              >
                {[
                  {
                    id: 'light',
                    label: t('s2.settings.appearanceLight'),
                    detail: t('s2.settings.themeLightDesc'),
                    Icon: Sun,
                  },
                  {
                    id: 'dark',
                    label: t('s2.settings.appearanceDark'),
                    detail: t('s2.settings.themeDarkDesc'),
                    Icon: Moon,
                  },
                  {
                    id: 'system',
                    label: t('s2.settings.appearanceSystem'),
                    detail: t('s2.settings.themeSystemDesc'),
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
                  {t('s2.settings.languageTitle')}
                </h2>
              </div>
              <div>
                <Label className="mb-2 block">{t('s2.settings.selectLanguage')}</Label>
                <LanguageSwitcher variant="inline" className="mt-1" />
              </div>
            </section>

            {/* Blocked Users Link */}
            <section className="settings-page__card p-6 rounded-2xl" aria-labelledby="blocked-users-title">
              <div className="flex items-center gap-3 mb-4">
                <UserX className="w-6 h-6 settings-page__icon" />
                <h2 id="blocked-users-title" className="text-xl font-bold">
                  {t('s2.settings.blockedUsersTitle')}
                </h2>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="settings-page__muted text-sm">
                  {t('s2.settings.blockedUsersDesc')}
                </div>
                <Button variant="outline" onClick={() => navigate('/blocked')}>
                  {t('s2.settings.manageBlockList')}
                </Button>
              </div>
            </section>

            {/* Official Account Verification */}
            {user?.id && (() => {
              const isActivelyVerified =
                Boolean(user?.verified) &&
                (!user?.verified_until || new Date(user.verified_until) > new Date());
              const isPermanentVerified = isActivelyVerified && !user?.verified_until;
              return (
                <section id="verification" className="settings-page__card p-6 rounded-2xl" aria-labelledby="verification-title">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <BadgeCheck className="w-6 h-6 text-sky-500 shrink-0" />
                        <h2 id="verification-title" className="text-xl font-bold">
                          {t('phase6.kyc.settings_card_title', { defaultValue: 'Official Account Verification' })}
                        </h2>
                        <VerifiedCheckBadge verified={isActivelyVerified} size="md" tone="light" />
                        {pendingUserKyc && !isActivelyVerified && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                            <Clock className="w-3.5 h-3.5" />
                            {t('phase7.kyc.pending_review_badge', { defaultValue: 'Pending Admin Review' })}
                          </span>
                        )}
                      </div>
                      <p className="settings-page__muted text-sm">
                        {isActivelyVerified
                          ? user?.verified_until
                            ? t('phase6.kyc.settings_verified_until_desc', {
                                date: new Date(user.verified_until).toLocaleDateString(),
                                defaultValue: `Your official badge is active until ${new Date(user.verified_until).toLocaleDateString()}.`,
                              })
                            : t('phase6.kyc.settings_verified_permanent_desc', {
                                defaultValue: 'Your official account verification badge is permanently active.',
                              })
                          : t('phase6.kyc.settings_unverified_desc', {
                              defaultValue: 'Subscribe to the official verification badge via ID + live camera check to unlock creator & family privileges.',
                            })}
                      </p>
                    </div>
                    {!isPermanentVerified && (
                      <Button
                        type="button"
                        onClick={() => setKycModalOpen(true)}
                        className="shrink-0 bg-sky-500 hover:bg-sky-600 text-white font-semibold gap-1.5"
                      >
                        <BadgeCheck className="w-4 h-4" />
                        {isActivelyVerified
                          ? t('phase6.kyc.renew_manage_btn', { defaultValue: 'Verified • Renew' })
                          : t('phase6.kyc.verify_account_btn', { defaultValue: 'Verify Account' })}
                      </Button>
                    )}
                  </div>
                  <KycVerificationModal
                    open={kycModalOpen}
                    onClose={() => setKycModalOpen(false)}
                    targetType="user"
                    onSubmitted={async () => {
                      await Promise.all([
                        refreshUserProfile?.(user.id),
                        loadVerificationStatus(),
                      ]);
                    }}
                  />
                </section>
              );
            })()}

            {/* Canonical Famo Profile Privacy Settings (profile_privacy_get_v1 / set_v1) */}
            <ProfilePrivacySettings />

            {/* Notification Settings */}
            <section className="settings-page__card p-6 rounded-2xl" aria-labelledby="notifications-title">
              <div className="flex items-center gap-3 mb-4">
                <Bell className="w-6 h-6 settings-page__icon" />
                <h2 id="notifications-title" className="text-xl font-bold">
                  {t('s2.settings.notificationsTitle')}
                </h2>
              </div>
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium">{t('s2.settings.pushNotifications')}</div>
                    <div className="settings-page__muted text-sm">
                      {t('s2.settings.pushNotificationsDesc')}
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
                    <div className="font-medium">{t('s2.settings.messageNotifications')}</div>
                    <div className="settings-page__muted text-sm">
                      {t('s2.settings.messageNotificationsDesc')}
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
                    <div className="font-medium">{t('s2.settings.matchNotifications')}</div>
                    <div className="settings-page__muted text-sm">
                      {t('s2.settings.matchNotificationsDesc')}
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
                    <div className="font-medium">{t('s2.settings.emailNotifications')}</div>
                    <div className="settings-page__muted text-sm">
                      {t('s2.settings.emailNotificationsDesc')}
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
                  {t('s2.settings.legalAndSupport')}
                </h2>
              </div>
              <div className="divide-y divide-gray-200/50 dark:divide-white/10">
                <Link
                  to="/privacy"
                  className="flex items-center justify-between py-3 hover:text-cyan-600 transition-colors"
                >
                  <span className="flex items-center gap-3 font-medium">
                    <FileText className="w-4 h-4 settings-page__icon" />
                    {t('s2.settings.privacyPolicy')}
                  </span>
                  <ForwardChevron className="w-4 h-4 settings-page__muted" />
                </Link>

                <Link
                  to="/terms"
                  className="flex items-center justify-between py-3 hover:text-cyan-600 transition-colors"
                >
                  <span className="flex items-center gap-3 font-medium">
                    <Scale className="w-4 h-4 settings-page__icon" />
                    {t('s2.settings.termsOfService')}
                  </span>
                  <ForwardChevron className="w-4 h-4 settings-page__muted" />
                </Link>

                <Link
                  to="/support"
                  data-testid="settings-open-support-center"
                  className="flex items-center justify-between gap-3 py-3 px-3 my-1 rounded-xl bg-gradient-to-r from-indigo-50 to-sky-50 border border-indigo-200/80 hover:border-indigo-400 dark:from-indigo-950/50 dark:to-sky-950/30 dark:border-indigo-800 transition-colors"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                      <Headphones className="w-4 h-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-bold text-sm text-indigo-950 dark:text-indigo-100 truncate">
                        {isRTL ? 'مركز الدعم الذكي والتذاكر' : 'FAMO AI Support Center'}
                      </span>
                      <span className="block text-[11px] text-indigo-700/80 dark:text-indigo-300 truncate">
                        {isRTL ? 'مساعد AI فوري 24/7 + فتح تذاكر الدعم' : '24/7 AI Assistant + Support Tickets'}
                      </span>
                    </span>
                  </span>
                  <ForwardChevron className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                </Link>

                <Link
                  to="/contact"
                  className="flex items-center justify-between py-3 hover:text-cyan-600 transition-colors"
                >
                  <span className="flex items-center gap-3 font-medium">
                    <HelpCircle className="w-4 h-4 settings-page__icon" />
                    {t('s2.settings.contactSupport')}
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
                  {t('s2.settings.accountSecurity')}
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
                  <span>{t('s2.settings.changePassword')}</span>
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
                  <span>{t('s2.settings.deleteAccount')}</span>
                </Button>
              </div>
            </section>
          </motion.div>
        </div>
      </div>

      {/* Change Password Dialog */}
      <Dialog open={passwordModalOpen} onOpenChange={setPasswordModalOpen}>
        <DialogContent dir={dir} className="sm:max-w-md bg-white text-gray-900">
          <DialogHeader className="text-start">
            <DialogTitle>{t('s2.settings.changePassword')}</DialogTitle>
            <DialogDescription>{t('s2.settings.changePasswordDesc')}</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleChangePassword} className="space-y-4 py-2">
            <div>
              <Label htmlFor="newPassword">{t('s2.settings.newPassword')}</Label>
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
                  aria-label={
                    showNewPassword
                      ? t('s2.settings.hidePassword')
                      : t('s2.settings.showPassword')
                  }
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <Label htmlFor="confirmPassword">{t('s2.settings.confirmNewPassword')}</Label>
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
                {t('s2.settings.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={isUpdatingPassword}
                className="btn-gradient text-white"
              >
                {isUpdatingPassword ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin me-2" />
                    {t('s2.settings.updatingPassword')}
                  </>
                ) : (
                  t('s2.settings.updatePasswordBtn')
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Account Confirmation Dialog */}
      <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
        <DialogContent dir={dir} className="sm:max-w-md bg-white text-gray-900">
          <DialogHeader className="text-start">
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
              <span>{t('s2.settings.deleteAccountModalTitle')}</span>
            </DialogTitle>
            <DialogDescription className="text-gray-600 pt-1">
              {t('s2.settings.deleteAccountWarning')}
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
              <Label htmlFor="deleteReason">{t('s2.settings.deleteReasonLabel')}</Label>
              <Input
                id="deleteReason"
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                maxLength={250}
                className="mt-1.5"
                placeholder={t('s2.settings.deleteReasonPlaceholder')}
              />
            </div>

            <div>
              <Label htmlFor="deleteConfirmInput" className="text-gray-800">
                {t('s2.settings.deleteConfirmPrompt')}
              </Label>
              <Input
                id="deleteConfirmInput"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                className="mt-1.5 border-red-200 focus-visible:ring-red-500"
                placeholder={t('s2.settings.deleteConfirmPlaceholder')}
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
              <span>{t('s2.settings.deleteAcknowledgeLabel')}</span>
            </label>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteModalOpen(false)}
                disabled={isDeletingAccount}
              >
                {t('s2.settings.cancel')}
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={!isDeleteConfirmValid || isDeletingAccount}
              >
                {isDeletingAccount ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin me-2" />
                    {t('s2.settings.deletingAccount')}
                  </>
                ) : (
                  t('s2.settings.confirmDeleteBtn')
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
