import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import MobileBottomNav from '@/components/MobileBottomNav';
import DebugBanner from '@/components/DebugBanner';

const WebsiteLayout = () => {
  const location = useLocation();
  const space = new URLSearchParams(location.search).get('space');
  const isFamilyFullScreen =
    location.pathname === '/profile' &&
    (space === 'family-chat' || space === 'family-meeting');
  const isChatRoute =
    location.pathname.startsWith('/messages/') ||
    location.pathname.startsWith('/support') ||
    isFamilyFullScreen;
  const isCrushRoute = location.pathname.startsWith('/crush');
  const isGamesRoute = location.pathname.startsWith('/games');

  console.log('[BOTTOM_NAV_RENDERER] WebsiteLayout renders MobileBottomNav');

  return (
    <>
      <div className={`flex-1 overflow-visible ${isChatRoute || isCrushRoute || isGamesRoute ? '' : 'pb-12 md:pb-0'}`}>
        <Outlet />
      </div>
      {!isChatRoute && <MobileBottomNav />}
      {!isChatRoute && <DebugBanner />}
    </>
  );
};

export default WebsiteLayout;
