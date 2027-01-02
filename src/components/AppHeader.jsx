import React, { useState, useEffect, useMemo } from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  LayoutGrid,
  User,
  Settings,
  LogOut,
  Mail,
  Flame,
  Home,
  Users,
  Mic,
  ShoppingBag,
  PlusSquare,
  Clapperboard,
  Trophy,
  CalendarDays,
  Search,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import WalletBadge from '@/components/WalletBadge';
import { DEFAULT_AVATAR } from '@/lib/constants';
import Logo from '@/components/Logo';
import NotificationBell from '@/components/NotificationBell';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { useUnread } from '@/context/UnreadContext';
import { useCrushUnread } from '@/hooks/useCrushUnread';

const AGENCY_DASHBOARD_PATH = '/agency/dashboard';

const FALLBACK_AVATAR_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe4e6"/>
      <stop offset="1" stop-color="#fce7f3"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="64" fill="url(#g)"/>
  <circle cx="64" cy="52" r="22" fill="#fb7185" opacity="0.35"/>
  <path d="M24 112c8-22 28-34 40-34s32 12 40 34" fill="#fb7185" opacity="0.35"/>
</svg>`);

const UserHeaderSkeleton = () => (
  <div className="flex items-center gap-3 min-w-[140px] justify-end opacity-60">
    <div className="h-8 w-16 bg-gray-200 dark:bg-slate-700 rounded-full" />
    <div className="h-10 w-10 rounded-full bg-gray-200 dark:bg-slate-700 border-2 border-gray-50 dark:border-slate-800" />
  </div>
);

const AppHeader = ({ onOpenSearch } = {}) => {
  const {
    signOut,
    session,
    loading: authLoading,
    isHydrating,
    family,
    familyLoading: agencyLoading,
  } = useAuth();

  const currentUserHook = useCurrentUser();
  const profileUser = currentUserHook?.user ?? null;
  const profileLoading = currentUserHook?.loading ?? false;

  const hookShowAdminBadge = currentUserHook?.showAdminBadge ?? false;
  const hookShowManagerBadge = currentUserHook?.showManagerBadge ?? false;

  const [headerProfile, setHeaderProfile] = useState(null);
  const [headerProfileLoading, setHeaderProfileLoading] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { totalUnread } = useUnread();

  const sessionUser = session?.user ?? null;
  const isAuthed = !!sessionUser;
  const { crushBadge } = useCrushUnread(sessionUser?.id);

  useEffect(() => {
    let mounted = true;

    const run = async () => {
      if (!sessionUser?.id) {
        setHeaderProfile(null);
        return;
      }

      setHeaderProfileLoading(true);
      try {
        const q1 = await supabase
          .from('v_user_profile_with_wallet')
          .select('*')
          .eq('id', sessionUser.id)
          .single();

        if (mounted && !q1.error && q1.data) {
          setHeaderProfile(q1.data);
          return;
        }

        console.warn('[AppHeader] header profile fetch failed:', q1.error);
        if (mounted) setHeaderProfile(null);
      } catch (e) {
        console.error('[AppHeader] header profile fetch exception:', e);
        if (mounted) setHeaderProfile(null);
      } finally {
        if (mounted) setHeaderProfileLoading(false);
      }
    };

    run();
    return () => {
      mounted = false;
    };
  }, [sessionUser?.id]);

  const displayName =
    headerProfile?.name ||
    profileUser?.name ||
    sessionUser?.user_metadata?.name ||
    sessionUser?.user_metadata?.full_name ||
    sessionUser?.email ||
    t('s1.header.default_user');

  const displayEmail =
    headerProfile?.email ||
    profileUser?.email ||
    sessionUser?.email ||
    '';

  const siteAvatar =
    headerProfile?.avatar_url ||
    headerProfile?.avatar ||
    headerProfile?.photo_url ||
    profileUser?.avatar_url ||
    profileUser?.avatar ||
    profileUser?.photo_url ||
    null;

  const initialAvatarSrc = siteAvatar || DEFAULT_AVATAR || FALLBACK_AVATAR_SVG;
  const [avatarSrc, setAvatarSrc] = useState(initialAvatarSrc);

  useEffect(() => {
    const next = siteAvatar || DEFAULT_AVATAR || FALLBACK_AVATAR_SVG;
    setAvatarSrc(next);
  }, [siteAvatar]);

  const roles = useMemo(() => {
    const role =
      headerProfile?.admin_role ||
      profileUser?.admin_role ||
      headerProfile?.role ||
      profileUser?.role ||
      null;

    const staffRole =
      headerProfile?.staff_role ||
      profileUser?.staff_role ||
      null;

    const isManager =
      role === 'manager' ||
      staffRole === 'manager' ||
      hookShowManagerBadge === true;

    const isSuperAdmin =
      role === 'admin' ||
      staffRole === 'super_admin';

    const isAdmin =
      headerProfile?.isadmin === true ||
      profileUser?.isadmin === true ||
      headerProfile?.is_admin === true ||
      profileUser?.is_admin === true ||
      isSuperAdmin ||
      isManager ||
      !!staffRole ||
      hookShowAdminBadge === true;

    return { isAdmin, isManager, staffRole };
  }, [headerProfile, profileUser, hookShowAdminBadge, hookShowManagerBadge]);

  const isAgencyAgent = family?.isLeader === true;

  const loading =
    authLoading ||
    isHydrating ||
    headerProfileLoading ||
    agencyLoading ||
    (isAuthed && profileLoading);

  useEffect(() => {
    if (!isAuthed && location.pathname !== '/auth' && location.pathname !== '/auth/callback') {
      sessionStorage.setItem('lastRoute', location.pathname + location.search);
    }
  }, [location, isAuthed]);

  const handleLogout = async () => {
    await signOut();
    navigate('/auth', { replace: true });
  };

  const handleOpenSearch = () => {
    if (typeof onOpenSearch === 'function') {
      onOpenSearch();
      return;
    }
    if (location.pathname === '/' || location.pathname === '/home') {
      window.dispatchEvent(new CustomEvent('famo-open-search'));
      return;
    }
    navigate('/?search=1');
  };

  const navLinks = [
    { name: t('s1.header.home'), href: '/', icon: Home },
    { name: t('s1.header.rooms'), href: '/rooms', icon: Mic },
    { name: t('s1.header.events', { defaultValue: 'Events' }), href: '/events', icon: CalendarDays },
    { name: t('s1.header.championships'), href: '/championships', icon: Trophy },
    { name: t('s1.header.crush'), href: '/crush', icon: Flame, badge: crushBadge },
    { name: t('s1.header.messages'), href: '/messages', icon: Mail, badge: totalUnread },
  ];

  const getBadge = () => {
    if (roles.isManager) {
      return (
        <span className="flex items-center justify-center h-5 min-w-[50px] bg-emerald-500 text-white text-[10px] px-1.5 py-0.5 rounded font-bold tracking-wide uppercase">
          {t('s1.header.manager_badge')}
        </span>
      );
    }
    if (roles.isAdmin) {
      return (
        <span className="flex items-center justify-center h-5 min-w-[50px] bg-rose-500 text-white text-[10px] px-1.5 py-0.5 rounded font-bold tracking-wide uppercase">
          {t('s1.header.admin_badge')}
        </span>
      );
    }
    return <span className="h-5 min-w-[50px] opacity-0 pointer-events-none" aria-hidden="true" />;
  };

  return (
    <header className="famo-app-header sticky top-0 z-50 bg-white/85 dark:bg-slate-900/90 backdrop-blur-md border-b border-pink-100 dark:border-slate-800 h-16">
      <div className="container mx-auto px-3 sm:px-4 h-full">
        <div className="flex items-center justify-between h-full gap-2">
          {/* LEFT */}
          <div className="min-w-0 flex-shrink-0">
            <Link to="/" className="hover:opacity-90 transition-opacity block">
              <Logo size="default" textClassName="text-base sm:text-xl" />
            </Link>
          </div>

          {/* MIDDLE */}
          {isAuthed && (
            <nav className="hidden md:flex items-center gap-5 lg:gap-6 flex-1 justify-center px-2">
              {navLinks.map((link) => (
                <NavLink
                  key={link.href}
                  to={link.href}
                  end={link.href === '/'}
                  className={({ isActive }) =>
                    `relative text-sm lg:text-base font-medium transition-colors flex items-center gap-1 whitespace-nowrap ${
                      isActive
                        ? 'text-[color:var(--famo-cyan-deep)] dark:text-cyan-300'
                        : 'text-gray-600 dark:text-slate-300 hover:text-[color:var(--famo-cyan-deep)] dark:hover:text-cyan-300'
                    }`
                  }
                >
                  {link.name}
                  {link.badge > 0 && (
                    <span className="ms-1 bg-rose-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center flex items-center justify-center h-5">
                      {link.badge > 99 ? '99+' : link.badge}
                    </span>
                  )}
                </NavLink>
              ))}
            </nav>
          )}

          {/* RIGHT */}
          <div className="flex items-center justify-end gap-1.5 sm:gap-2.5 min-w-0 flex-shrink-0">
            <button
              type="button"
              onClick={handleOpenSearch}
              aria-label={t('s1.header.search')}
              title={t('s1.header.search')}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-cyan-300 hover:bg-cyan-50 hover:text-cyan-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-cyan-500/60 dark:hover:bg-slate-700 dark:hover:text-cyan-300 sm:px-3.5"
            >
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{t('s1.header.search')}</span>
            </button>

            {loading ? (
              <UserHeaderSkeleton />
            ) : isAuthed ? (
              <>
                <NotificationBell />

                <div className="hidden sm:block">
                  <WalletBadge />
                </div>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" className="relative h-10 w-10 rounded-full p-0 overflow-hidden">
                      <Avatar className="h-10 w-10 border-2 border-rose-100 dark:border-slate-700">
                        <AvatarImage
                          src={avatarSrc}
                          alt={displayName}
                          className="object-cover"
                          onError={() => setAvatarSrc(FALLBACK_AVATAR_SVG)}
                        />
                        <AvatarFallback>
                          {displayName ? displayName.charAt(0).toUpperCase() : 'U'}
                        </AvatarFallback>
                      </Avatar>
                    </Button>
                  </DropdownMenuTrigger>

                  <DropdownMenuContent className="w-64" align="end" forceMount>
                    <DropdownMenuLabel className="font-normal p-3">
                      <div className="flex flex-col space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <p
                            className="text-sm font-medium leading-none truncate max-w-[120px]"
                            title={displayName}
                          >
                            {displayName}
                          </p>
                          {getBadge()}
                        </div>
                        <p className="text-xs leading-none text-muted-foreground truncate font-mono bg-gray-50 dark:bg-slate-800 dark:text-slate-300 p-1.5 rounded">
                          {displayEmail}
                        </p>
                      </div>
                    </DropdownMenuLabel>

                    <DropdownMenuSeparator />

                    <DropdownMenuItem
                      onClick={() => navigate('/create-moment')}
                      className="cursor-pointer font-medium text-teal-700 focus:text-teal-800 focus:bg-teal-50 dark:text-teal-300 dark:focus:text-teal-200 dark:focus:bg-teal-950/60"
                    >
                      <Clapperboard className="me-2 h-4 w-4" />
                      <span>{t('s1.header.create_moment')}</span>
                      <span className="ms-auto text-[10px] font-semibold uppercase tracking-wide text-teal-600 dark:text-teal-300">
                        {t('s1.header.moments')}
                      </span>
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => navigate('/new-post')} className="cursor-pointer">
                      <PlusSquare className="me-2 h-4 w-4" />
                      <span>{t('s1.header.new_post')}</span>
                    </DropdownMenuItem>

                    <DropdownMenuSeparator />

                    <div className="sm:hidden p-2">
                      <WalletBadge />
                    </div>
                    <DropdownMenuSeparator className="sm:hidden" />

                    <div className="sm:hidden px-3 py-2">
                      <NotificationBell />
                    </div>
                    <DropdownMenuSeparator className="sm:hidden" />

                    <DropdownMenuItem onClick={() => navigate('/rooms')} className="cursor-pointer">
                      <Mic className="me-2 h-4 w-4" />
                      <span>{t('s1.header.rooms')}</span>
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => navigate('/championships')} className="cursor-pointer">
                      <Trophy className="me-2 h-4 w-4 text-amber-500" />
                      <span>{t('s1.header.championships')}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => navigate('/events')} className="cursor-pointer">
                      <CalendarDays className="me-2 h-4 w-4 text-fuchsia-500" />
                      <span>{t('s1.header.events', { defaultValue: 'Events' })}</span>
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => navigate('/profile')} className="cursor-pointer">
                      <User className="me-2 h-4 w-4" />
                      <span>{t('s1.header.profile')}</span>
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => navigate('/crush')} className="cursor-pointer">
                      <Flame className="me-2 h-4 w-4 text-rose-500" />
                      <span>{t('s1.header.crush')}</span>
                      {crushBadge > 0 && (
                        <span className="ms-auto bg-rose-500 text-white text-[10px] px-1.5 rounded-full">
                          {crushBadge > 99 ? '99+' : crushBadge}
                        </span>
                      )}
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => navigate('/messages')} className="cursor-pointer">
                      <Mail className="me-2 h-4 w-4" />
                      <span>{t('s1.header.messages')}</span>
                      {totalUnread > 0 && (
                        <span className="ms-auto bg-rose-500 text-white text-[10px] px-1.5 rounded-full">
                          {totalUnread}
                        </span>
                      )}
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => navigate('/store')} className="cursor-pointer">
                      <ShoppingBag className="me-2 h-4 w-4" />
                      <span>{t('s1.header.store')}</span>
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => navigate('/settings')} className="cursor-pointer">
                      <Settings className="me-2 h-4 w-4" />
                      <span>{t('s1.header.settings')}</span>
                    </DropdownMenuItem>

                    {isAgencyAgent && (
                      <DropdownMenuItem
                        onClick={() => navigate(AGENCY_DASHBOARD_PATH)}
                        className="cursor-pointer bg-indigo-50 text-indigo-700 focus:bg-indigo-100 focus:text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                      >
                        <Users className="me-2 h-4 w-4" />
                        <span>{t('s1.header.family')}</span>
                      </DropdownMenuItem>
                    )}

                    {(roles.isAdmin || roles.isManager) && (
                      <DropdownMenuItem
                        onClick={() => navigate('/admin')}
                        className="cursor-pointer bg-sky-50 text-sky-800 focus:bg-sky-100 focus:text-sky-900 dark:bg-cyan-950/40 dark:text-cyan-300"
                      >
                        <LayoutGrid className="me-2 h-4 w-4" />
                        <span>{t('s1.header.admin_panel')}</span>
                      </DropdownMenuItem>
                    )}

                    <DropdownMenuSeparator />

                    <DropdownMenuItem
                      onClick={handleLogout}
                      className="cursor-pointer text-red-600 focus:text-red-700 focus:bg-red-50 dark:text-red-400 dark:focus:text-red-300 dark:focus:bg-red-950/40"
                    >
                      <LogOut className="me-2 h-4 w-4" />
                      <span>{t('s1.header.logout')}</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : (
              <Button onClick={() => navigate('/auth')} className="btn-gradient text-white min-w-[80px]">
                {t('s1.header.login')}
              </Button>
            )}

            <LanguageSwitcher variant="compact" />
          </div>
        </div>
      </div>
    </header>
  );
};

export default AppHeader;
