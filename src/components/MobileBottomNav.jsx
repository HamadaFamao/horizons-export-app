import { useFamilyActivity } from '@/context/FamilyActivityContext.js';
import { unreadActivity } from '@/lib/familyActivity';
import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, Flame, Plus, MessageCircle, User, Mic } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { useUnreadMessages } from '@/hooks/useUnreadMessages';
import { useCrushUnread } from '@/hooks/useCrushUnread';
import { useVisualViewportKeyboard } from '@/hooks/useVisualViewportKeyboard';

export default function MobileBottomNav() {
  const familyUnread = unreadActivity(useFamilyActivity(), ['message', 'meeting']).length;
  const location = useLocation();
  const isRoomPage = location.pathname.startsWith('/rooms/');
  const { user } = useAuth();
  const { totalUnread } = useUnreadMessages(user?.id);
  const { crushBadge } = useCrushUnread(user?.id);
  const { isKeyboardOpen, isTextInputFocused } = useVisualViewportKeyboard();
  const { t } = useTranslation('common');

  const isPathVisible = (pathname) => {
    const baseRoutes = [
      '/',
      '/home',
      '/crush',
      '/messages',
      '/profile',
      '/rooms',
    ];

    if (baseRoutes.includes(pathname)) return true;

    if (pathname.startsWith('/rooms/')) return true;

    return false;
  };

  const isVisible = isPathVisible(location.pathname);
  if (!isVisible) return null;

  const navItems = [
    {
      path: '/',
      icon: Home,
      label: t('nav.home', 'Home'),
      match: (path) => path === '/' || path === '/discover' || path === '/home',
    },
    {
      path: '/rooms',
      icon: Mic,
      label: t('nav.rooms', 'Rooms'),
      match: (path) => path === '/rooms' || path.startsWith('/rooms/'),
    },
    {
      path: '/crush',
      icon: Flame,
      label: t('nav.crush', 'Crush'),
      match: (path) => path.startsWith('/crush'),
      badge: crushBadge,
    },
    {
      path: '/live?create=1',
      icon: Plus,
      label: t('nav.goLive', 'Go Live'),
      isCenterAction: true,
      match: (path) => path === '/live',
    },
    {
      path: '/messages',
      icon: MessageCircle,
      label: t('nav.messages', 'Messages'),
      match: (path) => path === '/messages',
      badge: totalUnread + familyUnread,
    },
    {
      path: '/profile',
      icon: User,
      label: t('nav.profile', 'Profile'),
      match: (path) => path === '/profile',
    },
  ];

  const isMessagesPage = location.pathname.startsWith('/messages');
  if (isRoomPage || isMessagesPage || (isKeyboardOpen && isTextInputFocused)) return null;

  return (
    <nav className="famo-mobile-nav fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 md:hidden z-50 pb-safe safe-area-bottom shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
      <div
        className="grid h-16 items-center"
        style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr)) 56px repeat(2,minmax(0,1.5fr))' }}
      >
        {navItems.map(({ path, icon: Icon, label, match, badge, isCenterAction }) => {
          const isActive = match(location.pathname);

          if (isCenterAction) {
            return (
              <Link
                key={path}
                to={path}
                aria-label={label}
                title={label}
                className="flex items-center justify-center justify-self-center h-11 w-11 rounded-2xl text-white shadow-md active:scale-95 transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                style={{ background: 'linear-gradient(135deg,#087e91,#1eb5b2 58%,#e5ad51)' }}
              >
                <Plus size={28} strokeWidth={2.5} />
              </Link>
            );
          }

          return (
            <Link
              key={path}
              to={path}
              className={`flex-1 flex flex-col items-center justify-center h-full transition-colors active:scale-95 duration-150 relative ${
                isActive
                  ? 'text-[color:var(--famo-cyan-deep)]'
                  : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              <Icon size={24} className={isActive ? 'stroke-[2.5px]' : 'stroke-2'} />
              <span className="text-[10px] font-medium mt-1 truncate max-w-full px-1">{label}</span>

              {badge > 0 && (
                <div className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-red-500 text-white text-[10px] font-black flex items-center justify-center px-1 shadow-sm animate-pulse">
                  {badge > 99 ? '99+' : badge}
                </div>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
