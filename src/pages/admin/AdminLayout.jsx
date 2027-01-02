import { premiumIdEnabled } from '@/lib/premiumIdFeature';
import {
  useCompetitionAdminAccess,
  canShowCompetitionAdmin,
} from '@/features/competitions/CompetitionAdminSession';
import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  Users,
  CreditCard,
  Database,
  Settings,
  Gem,
  Building,
  Building2,
  History,
  ArrowLeftRight,
  Shield,
  Video,
  Wallet,
  Trophy,
  BarChart,
  Gift,
  Heart,
  Bell,
  Home,
  Megaphone,
  Gamepad2,
  ClipboardList,
  Sparkles,
  KeyRound,
  Music2,
  Film,
  Clock,
  Headphones,
  CalendarDays,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAdminPermissions } from '@/contexts/AdminPermissionsContext';
import { supabase } from '@/lib/supabaseClient';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useUnsavedChanges } from '@/contexts/UnsavedChangesContext';
import ConfirmDialog from '@/components/ConfirmDialog';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';

const AdminLayout = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const competitionAccess = useCompetitionAdminAccess();
  const { permissions, staffRole } = useAdminPermissions();
  const navigate = useNavigate();
  const { isDirty, setDirty } = useUnsavedChanges();
  const [showConfirm, setShowConfirm] = useState(false);
  const [pendingPath, setPendingPath] = useState(null);
  const [pendingReportsCount, setPendingReportsCount] = useState(0);
  const [bannedAgenciesCount, setBannedAgenciesCount] = useState(0);
  const [pendingAgencyAppsCount, setPendingAgencyAppsCount] = useState(0);
  const [pendingWithdrawalsCount, setPendingWithdrawalsCount] = useState(0);
  const [pendingEventsCount, setPendingEventsCount] = useState(0);
  const [openSupportCount, setOpenSupportCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const formatStaffRole = (role) => {
    if (!role) return '';
    const knownKeys = {
      manager: 's4.admin.layout.roles.manager',
      super_admin: 's4.admin.layout.roles.superAdmin',
      moderator: 's4.admin.layout.roles.moderator',
      finance: 's4.admin.layout.roles.finance',
      admin: 's4.admin.layout.roles.admin',
      support: 's4.admin.layout.roles.support',
    };
    return knownKeys[role] ? t(knownKeys[role]) : role.replace('_', ' ').toUpperCase();
  };

  const allNavItems = [
    ...(premiumIdEnabled
      ? [
          {
            id: 'store',
            label: t('phase6.admin.nav_store', { defaultValue: 'Store' }),
            href: 'premium-ids',
            icon: Gem,
            iconEmoji: '🛍️',
            permission: 'can_manage_store',
          },
        ]
      : []),
    {
      id: 'overview',
      label: t('s4.admin.layout.nav.overview'),
      href: 'dashboard',
      icon: LayoutDashboard,
      iconEmoji: '📊',
      permission: null,
    },
    {
      id: 'projectNotes',
      label: t('s4.admin.layout.nav.projectNotes', { defaultValue: 'Project Notes & Tasks' }),
      href: 'project-notes',
      icon: ClipboardList,
      iconEmoji: '📋',
      permission: 'can_manage_project_notes',
    },
    {
      id: 'deferredEnhancements',
      label: 'تحسينات مؤجلة',
      href: 'deferred-enhancements',
      icon: Clock,
      iconEmoji: '⏳',
      permission: 'can_manage_project_notes',
    },
    {
      id: 'users',
      label: t('s4.admin.layout.nav.users'),
      href: 'users',
      icon: Users,
      iconEmoji: '👥',
      permission: 'can_manage_users',
    },
    {
      id: 'accountMigration',
      label: t('s4.admin.layout.nav.accountMigration'),
      href: 'users/migration',
      icon: ArrowLeftRight,
      iconEmoji: '🔄',
      permission: 'can_manage_tools',
    },
    {
      id: 'identityManager',
      label: t('s4.admin.layout.nav.identityManager'),
      href: 'users/identity-manager',
      icon: Shield,
      iconEmoji: '🪪',
      permission: 'can_manage_tools',
    },
    {
      id: 'migrationHistory',
      label: t('s4.admin.layout.nav.migrationHistory'),
      href: 'users/migration-history',
      icon: History,
      iconEmoji: '📜',
      permission: 'can_manage_tools',
    },
    {
      id: 'visualContent',
      label: t('s4.admin.layout.nav.visualContent'),
      href: 'visual-content',
      icon: Video,
      iconEmoji: '🖼️',
      permission: 'can_manage_banners',
    },
    {
      id: 'creatorEvents',
      label: t('s4.admin.layout.nav.creatorEvents', { defaultValue: 'Creator Events' }),
      href: 'events',
      icon: CalendarDays,
      iconEmoji: '🎪',
      permission: 'can_manage_banners',
    },
    {
      id: 'rooms',
      label: t('s4.admin.layout.nav.rooms'),
      href: 'rooms',
      icon: Video,
      iconEmoji: '🎙️',
      permission: 'can_manage_rooms',
    },
    {
      id: 'agencies',
      label: t('s4.admin.layout.nav.agencies'),
      href: '/admin/agencies',
      icon: Building,
      iconEmoji: '🏢',
      permission: 'can_manage_agencies',
    },
    {
      id: 'businessPages',
      label: t('phase6.admin.nav_business_pages', { defaultValue: 'Business Pages' }),
      href: 'business-pages',
      icon: Building2,
      iconEmoji: '🏪',
      permission: 'can_manage_business_pages',
    },
    {
      id: 'adsVerification',
      label: t('phase6.admin.nav_ads_verification', { defaultValue: 'Ads & Verification' }),
      href: 'ads-verification',
      icon: Megaphone,
      iconEmoji: '📢',
      permission: 'can_manage_ads_verification',
    },
    {
      id: 'support',
      label: t('s4.admin.layout.nav.support', { defaultValue: 'Support Desk' }),
      href: 'support',
      icon: Headphones,
      iconEmoji: '🎧',
      permission: 'can_manage_support',
    },
    {
      id: 'staff',
      label: t('s4.admin.layout.nav.staff'),
      href: 'staff',
      icon: Users,
      iconEmoji: '👤',
      permission: 'can_manage_staff',
    },
    {
      id: 'withdrawals',
      label: t('s4.admin.layout.nav.withdrawals'),
      href: 'withdrawals',
      icon: Wallet,
      iconEmoji: '💰',
      permission: 'can_manage_withdrawals',
    },
    {
      id: 'plans',
      label: t('s4.admin.layout.nav.plans'),
      href: 'plans',
      icon: CreditCard,
      iconEmoji: '📋',
      permission: 'can_manage_plans',
    },
    {
      id: 'coins',
      label: t('s4.admin.layout.nav.coins'),
      href: 'coins',
      icon: Gem,
      iconEmoji: '🪙',
      permission: 'can_manage_coins',
    },
    {
      id: 'competitions',
      label: t('s4.admin.layout.nav.championshipsRewards'),
      href: 'competitions',
      icon: Trophy,
      iconEmoji: '🏆',
      permission: 'can_manage_rewards',
    },
    {
      id: 'seasonalEvents',
      label: t('s4.admin.layout.nav.seasonalEvents', { defaultValue: 'Seasonal Calendars' }),
      href: 'seasonal-events',
      icon: Sparkles,
      iconEmoji: '🗓️',
      permission: 'can_manage_rewards',
    },
    {
      id: 'weeklyVault',
      label: t('s4.admin.layout.nav.weeklyVault', { defaultValue: 'Weekly Vault' }),
      href: 'weekly-vault',
      icon: KeyRound,
      permission: 'can_manage_rewards',
    },
    {
      id: 'games',
      label: t('s4.admin.layout.nav.games'),
      href: 'games',
      icon: Gamepad2,
      iconEmoji: '🎡',
      permission: 'can_manage_rewards',
    },
    {
      id: 'reports',
      label: t('s4.admin.layout.nav.reports'),
      href: 'reports',
      icon: BarChart,
      iconEmoji: '📊',
      permission: 'can_manage_reports',
    },
    {
      id: 'audioLibrary',
      label: t('s4.admin.layout.nav.audioLibrary', { defaultValue: 'Audio Library' }),
      href: 'audio-library',
      icon: Music2,
      iconEmoji: '🎵',
      permission: 'can_manage_audio_library',
    },
    {
      id: 'templates',
      label: t('s4.admin.layout.nav.templates', { defaultValue: 'Video Templates' }),
      href: 'templates',
      icon: Film,
      iconEmoji: '🎬',
      permission: 'can_manage_reports',
    },
    {
      id: 'arEffects',
      label: t('s4.admin.layout.nav.arEffects', { defaultValue: 'AR 3D Effects' }),
      href: 'ar-effects',
      icon: Sparkles,
      iconEmoji: '🎭',
      permission: 'can_manage_ar_effects',
    },
    {
      id: 'gifts',
      label: t('s4.admin.layout.nav.gifts'),
      href: 'gifts',
      icon: Gift,
      iconEmoji: '🎁',
      permission: 'can_manage_gifts',
    },
    {
      id: 'messages',
      label: t('s4.admin.layout.nav.messagesNotifications'),
      href: 'messages',
      icon: Bell,
      iconEmoji: '🔔',
      permission: 'can_send_notifications',
    },
    {
      id: 'datingCrush',
      label: t('s4.admin.layout.nav.datingCrush', { defaultValue: 'التعارف والمواعدة' }),
      href: 'dating',
      icon: Heart,
      iconEmoji: '💘',
      permission: 'can_manage_seed',
    },
    {
      id: 'seed',
      label: t('s4.admin.layout.nav.seedData'),
      href: 'seed',
      icon: Database,
      iconEmoji: '🌱',
      permission: 'can_manage_seed',
    },
    {
      id: 'settings',
      label: t('s4.admin.layout.nav.settings'),
      href: 'settings',
      icon: Settings,
      iconEmoji: '⚙️',
      permission: 'can_manage_settings',
    },
  ];

  const isTopManager =
    user?.isadmin === true ||
    staffRole === 'manager' ||
    staffRole === 'super_admin';

  const navItems = allNavItems.filter((item) => {
    if (!item.permission) return true;
    if (item.permission === 'can_manage_rewards') {
      return isTopManager || canShowCompetitionAdmin(competitionAccess);
    }
    if (isTopManager) return true;
    if (item.permission === 'can_send_notifications') {
      return Boolean(permissions?.can_send_notifications || permissions?.can_manage_notifications);
    }
    return permissions?.[item.permission] === true;
  });

  useEffect(() => {
    const fetchPendingCount = async () => {
      const { count } = await supabase
        .from('reports')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'pending');
      setPendingReportsCount(count || 0);
    };

    fetchPendingCount();

    const channel = supabase
      .channel('reports-count')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reports' }, () =>
        fetchPendingCount()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const fetchPendingEvents = async () => {
      const { count } = await supabase
        .from('creator_events')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'pending_review');
      setPendingEventsCount(count || 0);
    };
    fetchPendingEvents();
    const channel = supabase
      .channel('creator-events-pending-count')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'creator_events' },
        () => fetchPendingEvents()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const fetchAgencyCounts = async () => {
      const [{ count: bannedCnt }, { count: offersCnt }, { count: famReqCnt }, { count: depProofCnt }] = await Promise.all([
        supabase.from('agencies').select('*', { count: 'exact', head: true }).eq('is_active', false),
        supabase
          .from('partner_onboarding_offers')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'submitted'),
        supabase
          .from('family_creation_requests')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'pending'),
        supabase
          .from('partner_security_deposits')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'proof_submitted'),
      ]);
      setBannedAgenciesCount(bannedCnt || 0);
      setPendingAgencyAppsCount((offersCnt || 0) + (famReqCnt || 0) + (depProofCnt || 0));
    };

    fetchAgencyCounts();

    const channel = supabase
      .channel('agencies-pending-counts')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agencies' }, () =>
        fetchAgencyCounts()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'partner_onboarding_offers' },
        () => fetchAgencyCounts()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'family_creation_requests' },
        () => fetchAgencyCounts()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'partner_security_deposits' },
        () => fetchAgencyCounts()
      )
      .subscribe();

    const onRefreshEvent = () => fetchAgencyCounts();
    const onVisible = () => {
      if (document.visibilityState === 'visible') fetchAgencyCounts();
    };
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') fetchAgencyCounts();
    }, 30000);
    window.addEventListener('famo-admin-agencies-badge-refresh', onRefreshEvent);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearInterval(pollTimer);
      window.removeEventListener('famo-admin-agencies-badge-refresh', onRefreshEvent);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const fetchPendingWithdrawals = async () => {
      const [{ count: reqCount }, { count: proofCount }] = await Promise.all([
        supabase
          .from('gem_withdrawal_requests')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'pending'),
        supabase
          .from('gem_withdrawal_splits')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'proof_submitted'),
      ]);
      setPendingWithdrawalsCount((reqCount || 0) + (proofCount || 0));
    };

    fetchPendingWithdrawals();

    const channel = supabase
      .channel('withdrawals-pending-count')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gem_withdrawal_requests' },
        () => fetchPendingWithdrawals()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gem_withdrawal_splits' },
        () => fetchPendingWithdrawals()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const fetchPendingEvents = async () => {
      const { count } = await supabase
        .from('creator_events')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'pending_review');
      setPendingEventsCount(count || 0);
    };
    fetchPendingEvents();
    const channel = supabase
      .channel('creator-events-pending-count')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'creator_events' },
        () => fetchPendingEvents()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const fetchOpenSupport = async () => {
      const { data } = await supabase.rpc('admin_support_get_open_count');
      setOpenSupportCount(Number(data || 0));
    };
    void fetchOpenSupport();
    const channel = supabase
      .channel('support-open-count')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_conversations' }, () =>
        void fetchOpenSupport()
      )
      .subscribe();
    const onRefresh = () => void fetchOpenSupport();
    window.addEventListener('famo-admin-support-badge-refresh', onRefresh);
    return () => {
      window.removeEventListener('famo-admin-support-badge-refresh', onRefresh);
      supabase.removeChannel(channel);
    };
  }, []);

  const handleNavClick = (e, path) => {
    if (isDirty) {
      e.preventDefault();
      setPendingPath(path);
      setShowConfirm(true);
    }
  };

  const handleBackToSite = () => {
    const path = '/';
    if (isDirty) {
      setPendingPath(path);
      setShowConfirm(true);
    } else {
      navigate(path);
    }
  };

  const handleConfirmLeave = () => {
    setDirty(false);
    setShowConfirm(false);
    if (pendingPath) {
      if (pendingPath.startsWith('/')) {
        navigate(pendingPath);
      } else {
        navigate(`/admin/${pendingPath}`);
      }
    }
  };

  const agenciesAlertCount = pendingAgencyAppsCount + bannedAgenciesCount;
  const totalMobileAlertsCount =
    agenciesAlertCount + pendingReportsCount + pendingWithdrawalsCount + openSupportCount + pendingEventsCount;

  const handleStay = () => {
    setShowConfirm(false);
    setPendingPath(null);
  };

  return (
    <div
      dir={i18n.dir()}
      className="min-h-screen flex bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950"
    >
      <ConfirmDialog
        open={showConfirm}
        onStay={handleStay}
        onLeave={handleConfirmLeave}
        title={t('s4.admin.layout.unsavedTitle')}
        description={t('s4.admin.layout.unsavedDesc')}
      />

      <div className="md:hidden fixed top-0 left-0 right-0 z-50 bg-white border-b border-pink-100 px-4 py-3 flex items-center justify-between dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
        <div>
          <h2 className="text-lg font-bold text-rose-500">{t('s4.admin.layout.title')}</h2>
          {staffRole && (
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                staffRole === 'manager'
                  ? 'bg-purple-100 text-purple-700'
                  : staffRole === 'super_admin'
                    ? 'bg-blue-100 text-blue-700'
                    : staffRole === 'moderator'
                      ? 'bg-green-100 text-green-700'
                      : 'bg-amber-100 text-amber-700'
              }`}
            >
              {formatStaffRole(staffRole)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitcher variant="compact" align="end" />
          <button
            onClick={() => setMobileMenuOpen(true)}
            aria-label={t('s4.admin.layout.openMenuAria')}
            className="relative p-2 rounded-lg bg-rose-50 text-rose-600 dark:bg-slate-800 dark:text-rose-400"
          >
            ☰
            {totalMobileAlertsCount > 0 && (
              <span className="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center leading-none animate-pulse">
                {totalMobileAlertsCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 bg-white h-full flex flex-col p-4 shadow-xl dark:bg-slate-900 dark:text-slate-100">
            <div className="text-center mb-6">
              <h2 className="text-xl font-bold text-rose-500">{t('s4.admin.layout.title')}</h2>
              <p className="text-sm text-gray-600">
                {t('s4.admin.layout.welcomeUser', { name: user?.name || '' })}
              </p>
              {staffRole && (
                <span
                  className={`mt-1 inline-block text-xs font-bold px-2 py-0.5 rounded-full ${
                    staffRole === 'manager'
                      ? 'bg-purple-100 text-purple-700'
                      : staffRole === 'super_admin'
                        ? 'bg-blue-100 text-blue-700'
                        : staffRole === 'moderator'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {formatStaffRole(staffRole)}
                </span>
              )}
            </div>
            <nav className="flex-1 overflow-y-auto">
              <ul>
                {navItems.map((item) => (
                  <li key={item.id}>
                    <NavLink
                      to={item.href}
                      end={item.href === 'dashboard'}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-3 px-4 py-3 my-1 rounded-lg text-gray-700 transition-colors hover:bg-rose-100 hover:text-rose-600 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-rose-300',
                          { 'bg-rose-200 text-rose-700 font-semibold dark:bg-rose-950/70 dark:text-rose-200': isActive }
                        )
                      }
                    >
                      {item.iconEmoji ? (
                        <span className="text-base leading-none">{item.iconEmoji}</span>
                      ) : (
                        <item.icon className="w-5 h-5" />
                      )}
                      <span>{item.label}</span>
                      {item.href === 'reports' && pendingReportsCount > 0 && (
                        <span className="ms-auto bg-red-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                          {pendingReportsCount}
                        </span>
                      )}
                      {(item.href === '/admin/agencies' || item.href === 'agencies') &&
                        agenciesAlertCount > 0 && (
                          <span className="ms-auto bg-red-600 text-white text-xs font-bold px-2 py-0.5 rounded-full animate-pulse">
                            {agenciesAlertCount}
                          </span>
                        )}
                      {item.href === 'withdrawals' && pendingWithdrawalsCount > 0 && (
                        <span className="ms-auto bg-red-600 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                          {pendingWithdrawalsCount}
                        </span>
                      )}
                      {item.href === 'support' && openSupportCount > 0 && (
                        <span className="ms-auto bg-red-600 text-white text-xs font-bold px-2 py-0.5 rounded-full animate-pulse">
                          {openSupportCount}
                        </span>
                      )}
                      {item.href === 'events' && pendingEventsCount > 0 && (
                        <span className="ms-auto bg-red-600 text-white text-xs font-bold px-2 py-0.5 rounded-full animate-pulse">
                          {pendingEventsCount}
                        </span>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="mt-auto pt-4 border-t border-pink-100">
              <Button variant="ghost" className="w-full justify-start" onClick={handleBackToSite}>
                <Home className="w-5 h-5 me-3" />
                {t('s4.admin.layout.backToSite')}
              </Button>
            </div>
          </div>
        </div>
      )}

      <aside className="hidden md:flex w-64 bg-white/80 backdrop-blur-md border-e border-pink-100 p-4 flex-col h-screen sticky top-0 dark:bg-slate-900/95 dark:border-slate-800 dark:text-slate-100">
        <div className="text-center mb-6">
          <h2 className="text-2xl font-bold gradient-text">{t('s4.admin.layout.title')}</h2>
          <p className="text-sm text-gray-600 dark:text-slate-400">
            {t('s4.admin.layout.welcomeUser', { name: user?.name || '' })}
          </p>
          {staffRole && (
            <span
              className={`mt-1 inline-block text-xs font-bold px-2 py-0.5 rounded-full ${
                staffRole === 'manager'
                  ? 'bg-purple-100 text-purple-700'
                  : staffRole === 'super_admin'
                    ? 'bg-blue-100 text-blue-700'
                    : staffRole === 'moderator'
                      ? 'bg-green-100 text-green-700'
                      : staffRole === 'finance'
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-gray-100 text-gray-700'
              }`}
            >
              {formatStaffRole(staffRole)}
            </span>
          )}
          <div className="mt-3 flex justify-center">
            <LanguageSwitcher variant="compact" align="start" />
          </div>
        </div>
        <nav className="flex-grow overflow-y-auto pe-2 custom-scrollbar">
          <ul>
            {navItems.map((item) => (
              <li key={item.id}>
                <NavLink
                  to={item.href}
                  end={item.href === 'dashboard'}
                  onClick={(e) => handleNavClick(e, item.href)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 px-4 py-3 my-1 rounded-lg text-gray-700 transition-colors hover:bg-rose-100 hover:text-rose-600',
                      { 'bg-rose-200 text-rose-700 font-semibold': isActive }
                    )
                  }
                >
                  {item.iconEmoji ? (
                    <span className="text-base leading-none">{item.iconEmoji}</span>
                  ) : (
                    <item.icon className="w-5 h-5" />
                  )}
                  <span>{item.label}</span>
                  {item.href === 'reports' && pendingReportsCount > 0 && (
                    <span className="ms-auto bg-red-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                      {pendingReportsCount}
                    </span>
                  )}
                  {(item.href === '/admin/agencies' || item.href === 'agencies') &&
                    bannedAgenciesCount > 0 && (
                      <span className="ms-auto bg-rose-600 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                        {bannedAgenciesCount}
                      </span>
                    )}
                  {item.href === 'withdrawals' && pendingWithdrawalsCount > 0 && (
                    <span className="ms-auto bg-red-600 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                      {pendingWithdrawalsCount}
                    </span>
                  )}
                  {item.href === 'support' && openSupportCount > 0 && (
                    <span className="ms-auto bg-red-600 text-white text-xs font-bold px-2 py-0.5 rounded-full animate-pulse">
                      {openSupportCount}
                    </span>
                  )}
                  {item.href === 'events' && pendingEventsCount > 0 && (
                    <span className="ms-auto bg-red-600 text-white text-xs font-bold px-2 py-0.5 rounded-full animate-pulse">
                      {pendingEventsCount}
                    </span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-auto pt-4 border-t border-pink-100">
          <Button
            variant="ghost"
            className="w-full justify-start text-gray-600 hover:text-rose-600 hover:bg-rose-50"
            onClick={handleBackToSite}
          >
            <Home className="w-5 h-5 me-3" />
            {t('s4.admin.layout.backToSite')}
          </Button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 p-4 md:p-8 overflow-auto mt-14 md:mt-0">
        <Outlet />
      </main>
    </div>
  );
};

export default AdminLayout;
