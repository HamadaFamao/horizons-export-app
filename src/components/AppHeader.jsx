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
  Heart,
  Search,
  Home,
  Users,
  Mic,
  ShoppingBag,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import WalletBadge from '@/components/WalletBadge';
import { DEFAULT_AVATAR } from '@/lib/constants';
import Logo from '@/components/Logo';
import NotificationBell from '@/components/NotificationBell';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { useUnread } from '@/context/UnreadContext';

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
    <div className="h-8 w-16 bg-gray-200 rounded-full" />
    <div className="h-10 w-10 rounded-full bg-gray-200 border-2 border-gray-50" />
  </div>
);

const AppHeader = () => {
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
  const { t } = useTranslation('common');
  const { totalUnread } = useUnread();

  const sessionUser = session?.user ?? null;
  const isAuthed = !!sessionUser;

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
    'User';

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

  const navLinks = [
    { name: t('home', 'Home'), href: '/', icon: Home },
    { name: t('nav.rooms', 'Rooms'), href: '/rooms', icon: Mic },
    { name: t('search', 'Search'), href: '/search', icon: Search },
    { name: t('matches', 'Matches'), href: '/matches', icon: Heart },
    { name: t('messages', 'Messages'), href: '/messages', icon: Mail, badge: totalUnread },
  ];

  const getBadge = () => {
    if (roles.isManager) {
      return (
        <span className="flex items-center justify-center h-5 min-w-[50px] bg-emerald-500 text-white text-[10px] px-1.5 py-0.5 rounded font-bold tracking-wide uppercase">
          {t('manager_badge', 'Manager')}
        </span>
      );
    }
    if (roles.isAdmin) {
      return (
        <span className="flex items-center justify-center h-5 min-w-[50px] bg-rose-500 text-white text-[10px] px-1.5 py-0.5 rounded font-bold tracking-wide uppercase">
          {t('admin_badge', 'Admin')}
        </span>
      );
    }
    return (
      <span className="h-5 min-w-[50px] opacity-0 pointer-events-none" aria-hidden="true">
        User
      </span>
    );
  };

  return (
    <header className="famo-app-header sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-pink-100 h-16">
      <div className="container mx-auto px-4 h-full">
        <div className="flex items-center justify-between h-full">
          {/* LEFT */}
          <div className="min-w-[120px] flex-shrink-0">
            <Link to="/" className="hover:opacity-90 transition-opacity block">
              <Logo size="default" textClassName="text-base sm:text-xl" />
            </Link>
          </div>

          {/* MIDDLE */}
          {isAuthed && (
            <nav className="hidden md:flex items-center gap-6 flex-1 justify-center px-4">
              {navLinks.map((link) => (
                <NavLink
                  key={link.href}
                  to={link.href}
                  end={link.href === '/'}
                  className={({ isActive }) =>
                    `relative text-base font-medium transition-colors flex items-center gap-1 whitespace-nowrap ${
                      isActive
                        ? 'text-[color:var(--famo-cyan-deep)]'
                        : 'text-gray-600 hover:text-[color:var(--famo-cyan-deep)]'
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
          <div className="flex items-center justify-end gap-2.5 sm:gap-3 min-w-[160px] flex-shrink-0">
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
                      <Avatar className="h-10 w-10 border-2 border-rose-100">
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
                        <p className="text-xs leading-none text-muted-foreground truncate font-mono bg-gray-50 p-1 rounded">
                          {displayEmail}
                        </p>
                      </div>
                    </DropdownMenuLabel>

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
                      <span>{t('nav.rooms', 'Rooms')}</span>
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => navigate('/profile')} className="cursor-pointer">
                      <User className="me-2 h-4 w-4" />
                      <span>{t('profile', 'Profile')}</span>
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => navigate('/matches')} className="cursor-pointer">
                      <Heart className="me-2 h-4 w-4" />
                      <span>{t('matches', 'Matches')}</span>
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => navigate('/messages')} className="cursor-pointer">
                      <Mail className="me-2 h-4 w-4" />
                      <span>{t('messages', 'Messages')}</span>
                      {totalUnread > 0 && (
                        <span className="ms-auto bg-rose-500 text-white text-[10px] px-1.5 rounded-full">
                          {totalUnread}
                        </span>
                      )}
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => navigate('/store')} className="cursor-pointer">
                      <ShoppingBag className="me-2 h-4 w-4" />
                      <span>{t('nav.store', 'Store')}</span>
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => navigate('/settings')} className="cursor-pointer">
                      <Settings className="me-2 h-4 w-4" />
                      <span>{t('common.settings', 'Settings')}</span>
                    </DropdownMenuItem>

                    {isAgencyAgent && (
                      <DropdownMenuItem
                        onClick={() => navigate(AGENCY_DASHBOARD_PATH)}
                        className="cursor-pointer bg-indigo-50 text-indigo-700 focus:bg-indigo-100 focus:text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                      >
                        <Users className="me-2 h-4 w-4" />
                        <span>{t('nav.family', 'Family')}</span>
                      </DropdownMenuItem>
                    )}

                    {(roles.isAdmin || roles.isManager) && (
                      <DropdownMenuItem
                        onClick={() => navigate('/admin')}
                        className="cursor-pointer bg-rose-50 text-rose-700 focus:bg-rose-100 focus:text-rose-800 dark:bg-cyan-950/40 dark:text-cyan-300"
                      >
                        <LayoutGrid className="me-2 h-4 w-4" />
                        <span>{t('admin_panel', 'Admin Panel')}</span>
                      </DropdownMenuItem>
                    )}

                    <DropdownMenuSeparator />

                    <DropdownMenuItem
                      onClick={handleLogout}
                      className="cursor-pointer text-red-600 focus:text-red-700 focus:bg-red-50 dark:focus:bg-red-950/40"
                    >
                      <LogOut className="me-2 h-4 w-4" />
                      <span>{t('logout', 'Log Out')}</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : (
              <Button onClick={() => navigate('/auth')} className="btn-gradient text-white min-w-[80px]">
                {t('login', 'Sign In')}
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
