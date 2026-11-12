import {createHostedIdentitySource} from '@/features/competitions/hosted-identity-source';
import StorePage from '@/features/store/Storefront';
import PremiumIdPage from '@/pages/PremiumIdPage';
import AdminPremiumIds from '@/pages/admin/AdminPremiumIds';
import ChampionshipsHub from '@/features/competitions/ChampionshipsHub';
import WeeklyChampionship from '@/features/competitions/WeeklyChampionship';
import CompetitionPublicBridge from '@/features/competitions/CompetitionPublicBridge';
import AdminCompetitions from '@/features/competitions/AdminCompetitions';
import { CompetitionAdminSessionBridge } from '@/features/competitions/CompetitionAdminSessionBridge';
import HashtagPage from '@/pages/HashtagPage';

import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from '@/components/ui/toaster';

import AuthPage from '@/pages/AuthPage';
import AuthCallback from '@/pages/AuthCallback';
import UserProfilePage from '@/pages/UserProfilePage';
import SocialConnectionsPage from '@/pages/SocialConnectionsPage';
import ProfilePage from '@/pages/ProfilePage';
import ProfileEditPage from '@/pages/ProfileEditPage';
import HomePage from '@/pages/HomePage';
import CreativeWorldsPage from '@/pages/CreativeWorldsPage';
import MessagesPage from '@/pages/MessagesPage';
import ChatPage from '@/pages/ChatPage';
import SystemChatPage from '@/pages/SystemChatPage';
import MatchesPage from '@/pages/MatchesPage';
import SettingsPage from '@/pages/SettingsPage';
import PlansPage from '@/pages/PlansPage';
import WalletPage from '@/pages/WalletPage';
import WalletActivityPage from '@/pages/WalletActivityPage';

import AgencyEarningsPage from '@/pages/AgencyEarningsPage';
import AgencyMonthlyWithdrawal from '@/pages/agency/AgencyMonthlyWithdrawal';
import AgencyWithdrawal from '@/pages/agency/AgencyWithdrawal';

import RechargeAgentPanel from '@/pages/RechargeAgentPanel';
import RechargeAgentPage from '@/pages/recharge/RechargeAgentPage';
import RechargeAgentActivityPage from '@/pages/recharge-agent/RechargeAgentActivityPage';
import AgentWithdrawals from '@/pages/recharge-agent/AgentWithdrawals';

import SearchPage from '@/pages/SearchPage';
import InboxPage from '@/pages/InboxPage';
import SavedPostsPage from '@/pages/SavedPostsPage';
import PostPage from '@/pages/PostPage';
import BlockedUsersPage from '@/pages/BlockedUsersPage';
import RoomsLobby from '@/pages/RoomsLobby';
import LiveRoomPage from '@/pages/LiveRoomPage'; 

import AdminLayout from '@/pages/admin/AdminLayout';
import AdminOverview from '@/pages/admin/AdminOverview';
import AdminUsers from '@/pages/admin/AdminUsers';
import AdminVisualContent from '@/pages/admin/AdminVisualContent';
import AdminRooms from '@/pages/admin/AdminRooms';
import AdminAgencies from '@/pages/admin/AdminAgencies';
import AdminSeed from '@/pages/admin/AdminSeed';
import ProfileIdTool from '@/pages/admin/ProfileIdTool';
import AdminWithdrawals from '@/pages/admin/AdminWithdrawals';
import AdminReports from '@/pages/admin/AdminReports';
import AccountMigrationPage from '@/pages/admin/AccountMigrationPage';
import MigrationHistoryPage from '@/pages/admin/MigrationHistoryPage';
import IdentityManagerPage from '@/pages/admin/IdentityManagerPage';
import AdminGiftsPage from '@/pages/AdminGiftsPage'; // ✅ ADDED
import AdminStaff from '@/pages/admin/AdminStaff';
import AdminCoins from '@/pages/admin/AdminCoins';
import AdminMessages from '@/pages/admin/AdminMessages';

import WebsiteLayout from '@/components/WebsiteLayout';
import CreatorStudioPage from '@/pages/CreatorStudioPage';
import CreateMomentPage from '@/pages/CreateMomentPage';
import CollaborationSession from '@/pages/CollaborationSession';
import InvitationCenter, {InvitationPopup} from '@/components/collaboration/InvitationCenter';
import {CollaborationInvitationProvider} from '@/hooks/useCollaborationInvitations';
import CollaborationDiscover from '@/pages/CollaborationDiscover';
import BroadcastDirectory from '@/pages/BroadcastDirectory';
import LiveRoute from '@/pages/LiveRoute';
import LiveChannelPage from '@/pages/LiveChannelPage';
import NewPostPage from '@/pages/NewPostPage';
import AdminErrorBoundary from '@/components/AdminErrorBoundary';
import ProtectedRoute from '@/components/ProtectedRoute';
import { QualityGateProvider } from '@/contexts/QualityGateContext';
import MiniRoomBar from '@/components/MiniRoomBar';
import PwaInstallButton from '@/components/PwaInstallButton';

import { supabase } from '@/lib/supabaseClient';
import ActiveBroadcastReturn from '@/components/broadcast/ActiveBroadcastReturn';
import { useAuth } from '@/contexts/AuthContext';
import { CoinsProvider } from '@/contexts/CoinsContext';
import { RewardsProvider } from '@/contexts/RewardsContext';
import { UnreadProvider } from '@/context/UnreadContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { UnsavedChangesProvider } from '@/contexts/UnsavedChangesContext';
import { AdminPermissionsProvider } from '@/contexts/AdminPermissionsContext';

import { useUpdateLastSeen } from '@/hooks/useUpdateLastSeen';
import { usePageVisibility } from '@/hooks/usePageVisibility';
import { updateLastSeen } from '@/lib/lastSeenUtils';
import { fetchUserWallet } from '@/lib/walletUtils';

const isHorizonsPreview =
  typeof window !== 'undefined' &&
  (window.self !== window.top ||
    window.location.hostname.includes('horizons.hostinger.com'));

function HorizonsPreviewBlocked() {
  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-slate-50 p-6 overflow-visible">
      <div className="max-w-md w-full bg-white border rounded-xl p-6 text-center shadow-sm">
        <h2 className="text-xl font-bold text-slate-900">Preview Disabled</h2>
        <p className="text-slate-600 mt-2 text-sm leading-relaxed">
          Hostinger Horizons preview runs inside an iframe, which can break Supabase auth
          and block publishing.
        </p>

        <div className="mt-4 text-sm">
          <div className="text-slate-700 font-medium">✅ Test the app from:</div>
          <div className="mt-1 font-mono text-xs bg-slate-100 rounded p-2">
            https://getfamo.com
          </div>
        </div>

        <p className="text-xs text-slate-500 mt-4">
          You can still publish safely — this page is only for Horizons preview.
        </p>
      </div>
    </div>
  );
}

function AppContent() {
  useUpdateLastSeen();
  usePageVisibility();

  const { user } = useAuth();
  const location = useLocation();
  const isChatRoute = location.pathname.startsWith('/messages/');

  useEffect(() => {
    const initUser = async () => {
      if (user?.id) {
        try {
          updateLastSeen(user.id);
          fetchUserWallet(user.id);
        } catch (err) {
          console.error('Data sync error:', err);
        }
      }
    };

    if (user?.id) initUser();

    const interval = setInterval(() => {
      if (user?.id) updateLastSeen(user.id);
    }, 5 * 60 * 1000);

    return () => clearInterval(interval);
  }, [user?.id]);

  // تسجيل الـ referral بعد التسجيل
  useEffect(() => {
    const handleReferral = async () => {
      if (!user?.id) return;

      const refCode = localStorage.getItem('pending_referral_code');
      if (!refCode) return;

      // تحقق إن المستخدم تسجل حديثاً (خلال آخر 10 دقايق)
      const createdAt = new Date(user?.created_at);
      const diffMinutes = (new Date() - createdAt) / 1000 / 60;

      if (diffMinutes > 10) {
        localStorage.removeItem('pending_referral_code');
        return;
      }

      try {
        const { data } = await supabase.rpc('register_agency_referral', {
          p_referred_user_id: user.id,
          p_referral_code: refCode,
        });

        if (data?.success) {
          console.log('✅ Referral registered');
        }
      } catch (e) {
        console.error('Referral error:', e);
      } finally {
        localStorage.removeItem('pending_referral_code');
      }
    };

    handleReferral();
  }, [user?.id]);

  // كمان احفظ الـ ref code لما يجي في الـ URL قبل التسجيل
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const refCode = urlParams.get('ref');
    if (refCode) {
      localStorage.setItem('pending_referral_code', refCode);
    }
  }, []);

  return (
    <div className="flex min-h-[100dvh] flex-col relative overflow-visible">
      <PwaInstallButton />
      {!isChatRoute && <MiniRoomBar />}
      <CompetitionPublicBridge identitySourceFactory={createHostedIdentitySource}><Routes>
        {/* Website Layout */}
        <Route element={<WebsiteLayout />}>
          {/* Public Routes */}
          <Route path="/" element={<HomePage />} />
          <Route path="/championships" element={<ChampionshipsHub />} />
          <Route path="/championships/:competitionId" element={<WeeklyChampionship />} />
          <Route path="/create" element={<CreativeWorldsPage />} />
          <Route path="/creator" element={<CreatorStudioPage />} />
          <Route path="/create-moment" element={<ProtectedRoute><CreateMomentPage /></ProtectedRoute>} />
          <Route path="/invitations" element={<ProtectedRoute><InvitationCenter /></ProtectedRoute>} />
          <Route path="/creator/session/:sessionId" element={<ProtectedRoute><CollaborationSession /></ProtectedRoute>} />
          <Route path="/discover/podcasts" element={<ProtectedRoute><CollaborationDiscover /></ProtectedRoute>} />
          <Route path="/live" element={<ProtectedRoute><BroadcastDirectory /></ProtectedRoute>} />
          <Route path="/live/channel/:channelId" element={<ProtectedRoute><LiveChannelPage /></ProtectedRoute>} />
<Route path="/live/:broadcastId" element={<ProtectedRoute><LiveRoute /></ProtectedRoute>} />
          <Route path="/new-post" element={<NewPostPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/auth/callback" element={<AuthCallback />} />

          {/* Redirects */}
          <Route path="/discover" element={<Navigate to="/" replace />} />
          <Route path="/login" element={<Navigate to="/auth" replace />} />
          <Route path="/signup" element={<Navigate to="/auth" replace />} />
          <Route path="/landing" element={<Navigate to="/" replace />} />
          <Route path="/dashboard" element={<Navigate to="/profile" replace />} />
          <Route path="/home" element={<Navigate to="/" replace />} />

          {/* Semi-Protected / Public accessible */}
          <Route path="/store" element={<ProtectedRoute><StorePage premiumIdAvailable /></ProtectedRoute>} />
          <Route path="/premium-id" element={<ProtectedRoute><PremiumIdPage /></ProtectedRoute>} />
          <Route path="/plans" element={<PlansPage />} />
          <Route path="/search" element={<SearchPage />} /><Route path="/hashtags/:tag" element={<HashtagPage />} />
          <Route path="/user/:profileId" element={<UserProfilePage />} />
          <Route path="/user/:profileId/connections/:kind" element={<SocialConnectionsPage />} />
          <Route path="/post/:postId" element={<PostPage />} />

          {/* Protected Routes */}
          <Route
            path="/rooms"
            element={
              <ProtectedRoute>
                <RoomsLobby />
              </ProtectedRoute>
            }
          />
          <Route
            path="/rooms/:roomId"
            element={
              <ProtectedRoute>
                <LiveRoomPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route path="/saved" element={<ProtectedRoute><SavedPostsPage /></ProtectedRoute>} />
          <Route
            path="/profile/edit"
            element={
              <ProtectedRoute>
                <ProfileEditPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/messages"
            element={
              <ProtectedRoute>
                <MessagesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/messages/system"
            element={<ProtectedRoute><SystemChatPage /></ProtectedRoute>}
          />
          <Route
            path="/messages/:threadId"
            element={
              <ProtectedRoute>
                <ChatPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/matches"
            element={
              <ProtectedRoute>
                <MatchesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/wallet"
            element={
              <ProtectedRoute>
                <WalletPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/wallet-activity"
            element={
              <ProtectedRoute>
                <WalletActivityPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/agency-earnings"
            element={
              <ProtectedRoute>
                <AgencyEarningsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/agency/dashboard"
            element={
              <ProtectedRoute>
                <Navigate to="/profile?space=family-hq#hq-family" replace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/agency/monthly-withdrawal"
            element={
              <ProtectedRoute>
                <AgencyMonthlyWithdrawal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/agency/withdrawal"
            element={
              <ProtectedRoute>
                <AgencyWithdrawal />
              </ProtectedRoute>
            }
          />

          <Route
            path="/agency/chat"
            element={
              <ProtectedRoute>
                <Navigate to="/profile?space=family-chat" replace />
              </ProtectedRoute>
            }
          />
          <Route path="/agency-chat" element={<Navigate to="/agency/chat" replace />} />

          <Route
            path="/agency-chat/:chatId"
            element={
              <ProtectedRoute>
                <Navigate to="/profile?space=family-chat" replace />
              </ProtectedRoute>
            }
          />

          <Route
            path="/recharge-agent"
            element={
              <ProtectedRoute>
                <RechargeAgentPanel />
              </ProtectedRoute>
            }
          />
          <Route
            path="/recharge-agent/buy"
            element={
              <ProtectedRoute>
                <RechargeAgentPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/recharge-agent/activity"
            element={
              <ProtectedRoute>
                <RechargeAgentActivityPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/recharge-agent/withdrawals"
            element={
              <ProtectedRoute>
                <AgentWithdrawals />
              </ProtectedRoute>
            }
          />
          <Route
            path="/recharge-agent/activity"
            element={
              <ProtectedRoute>
                <RechargeAgentActivityPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/inbox"
            element={
              <ProtectedRoute>
                <InboxPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/blocked"
            element={
              <ProtectedRoute>
                <BlockedUsersPage />
              </ProtectedRoute>
            }
          />
        </Route>

        {/* Admin Routes */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute adminOnly={true}>
              <AdminErrorBoundary>
                <CompetitionAdminSessionBridge identitySourceFactory={createHostedIdentitySource}><AdminLayout /></CompetitionAdminSessionBridge>
              </AdminErrorBoundary>
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" />} />
          <Route path="dashboard" element={<AdminOverview />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="users/migration" element={<AccountMigrationPage />} />
          <Route path="users/migration-history" element={<MigrationHistoryPage />} />
          <Route path="users/identity-manager" element={<IdentityManagerPage />} />
          <Route path="rooms" element={<AdminRooms />} />
          <Route path="visual-content" element={<AdminVisualContent />} />
          <Route path="/admin/agencies" element={<AdminAgencies />} />
          <Route path="reports" element={<AdminReports />} />
          <Route path="seed" element={<AdminSeed />} />
          <Route path="tools/profile-id" element={<ProfileIdTool />} />
          <Route path="withdrawals" element={<AdminWithdrawals />} />
          <Route path="staff" element={<AdminStaff />} />
          <Route path="competitions" element={<AdminCompetitions />} />
          <Route path="rewards" element={<Navigate to="/admin/competitions" replace />} />
          <Route path="coins" element={<AdminCoins />} />
          <Route path="premium-ids" element={<AdminPremiumIds />} />
          <Route path="gifts" element={<AdminGiftsPage />} />  {/* ✅ ADDED */}
          <Route path="messages" element={<AdminMessages />} />
        </Route>
      </Routes></CompetitionPublicBridge><ActiveBroadcastReturn/>

      <InvitationPopup />
      <Toaster />
    </div>
  );
}

function App() {
  if (isHorizonsPreview) {
    return <HorizonsPreviewBlocked />;
  }

  return (
    <CoinsProvider>
      <RewardsProvider>
        <UnreadProvider>
          <LanguageProvider>
            <UnsavedChangesProvider>
              <AdminPermissionsProvider>
                <QualityGateProvider><CollaborationInvitationProvider><AppContent /></CollaborationInvitationProvider></QualityGateProvider>
              </AdminPermissionsProvider>
            </UnsavedChangesProvider>
          </LanguageProvider>
        </UnreadProvider>
      </RewardsProvider>
    </CoinsProvider>
  );
}

export default App;
