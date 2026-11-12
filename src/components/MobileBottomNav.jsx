import { useFamilyActivity } from '@/context/FamilyActivityContext.js';
import { unreadActivity } from '@/lib/familyActivity';
import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, Search, Plus, MessageCircle, User, Mic } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useUnreadMessages } from '@/hooks/useUnreadMessages';

export default function MobileBottomNav() {
  const familyUnread = unreadActivity(useFamilyActivity(), ['message','meeting']).length;
  const location = useLocation();
  const isRoomPage = location.pathname.startsWith("/rooms/");
  const { user } = useAuth();
  const { totalUnread } = useUnreadMessages(user?.id);
  console.log('[UNREAD_NAV] user:', user?.id, 'totalUnread:', totalUnread);
  console.log('[BOTTOM_NAV_COMPONENT] MobileBottomNav is rendering on path:', location.pathname);

  // ✅ helper: allow nested routes like /rooms/:id
  const isPathVisible = (pathname) => {
    const baseRoutes = [
      '/',
      '/home',
      '/discover',
      '/matches',
      '/messages',
      '/profile',
      '/search',
      '/rooms',
    ];

    if (baseRoutes.includes(pathname)) return true;

    // show on nested room pages too: /rooms/:roomId
    if (pathname.startsWith('/rooms/')) return true;

    return false;
  };

  const isVisible = isPathVisible(location.pathname);
  if (!isVisible) return null;

  const navItems = [
    {
      path: '/',
      icon: Home,
      label: 'Home',
      match: (path) => path === '/' || path === '/discover' || path === '/home',
    },
    {
      path: '/rooms',
      icon: Mic,
      label: 'Rooms',
      match: (path) => path === '/rooms' || path.startsWith('/rooms/'),
    },
    {
      path: '/search',
      icon: Search,
      label: 'Search',
      match: (path) => path === '/search',
    },
    {
      path: '/live?create=1',
      icon: Plus,
      label: 'Go Live',
      match: (path) => path === '/live',
    },
    {
      path: '/messages',
      icon: MessageCircle,
      label: 'Messages',
      match: (path) => path === '/messages',
      badge: totalUnread + familyUnread,
    },
    {
      path: '/profile',
      icon: User,
      label: 'Profile',
      match: (path) => path === '/profile',
    },
  ];

  const isMessagesPage = location.pathname.startsWith('/messages');
  if (isRoomPage || isMessagesPage) return null;

  return (
    <nav className="famo-mobile-nav fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 md:hidden z-50 pb-safe safe-area-bottom shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
      <div className="grid h-16 items-center" style={{gridTemplateColumns:'repeat(3,minmax(0,1fr)) 56px repeat(2,minmax(0,1.5fr))'}}>
        {navItems.map(({ path, icon: Icon, label, match, badge }) => {
          const isActive = match(location.pathname);

          if(label==='Go Live')return <Link key={path} to={path} aria-label="Go Live" title="Go Live" className="flex items-center justify-center justify-self-center h-11 w-11 rounded-2xl text-white shadow-md active:scale-95 transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" style={{background:'linear-gradient(135deg,#087e91,#1eb5b2 58%,#e5ad51)'}}><Plus size={28} strokeWidth={2.5}/></Link>;

          return (
            <Link
              key={path}
              to={path}
              className={`flex-1 flex flex-col items-center justify-center h-full transition-colors active:scale-95 duration-150 relative ${isActive ? 'text-[color:var(--famo-cyan-deep)]' : 'text-gray-400 hover:text-gray-600'
                }`}
            >
              <Icon size={24} className={isActive ? 'stroke-[2.5px]' : 'stroke-2'} />
              <span className="text-[10px] font-medium mt-1">{label}</span>

              {/* Unread badge for Messages */}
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
