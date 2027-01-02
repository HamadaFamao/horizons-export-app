import React, { Suspense, lazy, useEffect, useRef } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate, useParams, matchPath } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { Toaster } from '@/components/ui/toaster';

import { createHostedIdentitySource } from '@/features/competitions/hosted-identity-source';
import CompetitionPublicBridge from '@/features/competitions/CompetitionPublicBridge';

import WebsiteLayout from '@/components/WebsiteLayout';
import { CollaborationInvitationProvider } from '@/hooks/useCollaborationInvitations';
import ProtectedRoute from '@/components/ProtectedRoute';
import { QualityGateProvider } from '@/contexts/QualityGateContext';

const CompetitionAdminSessionBridge = lazy(() =>
  import('@/features/competitions/CompetitionAdminSessionBridge').then((m) => ({
    default: m.CompetitionAdminSessionBridge,
  }))
);
const InvitationCenter = lazy(() => import('@/components/collaboration/InvitationCenter'));
const InvitationPopup = lazy(() =>
  import('@/components/collaboration/InvitationCenter').then((m) => ({
    default: m.InvitationPopup,
  }))
);
const AdminErrorBoundary = lazy(() => import('@/components/AdminErrorBoundary'));
const MiniRoomBar = lazy(() => import('@/components/MiniRoomBar'));
const PwaInstallButton = lazy(() => import('@/components/PwaInstallButton'));
const MandatoryAvatarGate = lazy(() => import('@/components/auth/MandatoryAvatarGate'));

import { supabase } from '@/lib/supabaseClient';

const AuthPage = lazy(() => import('@/pages/AuthPage'));
const AuthCallback = lazy(() => import('@/pages/AuthCallback'));
const HomePage = lazy(() => import('@/pages/HomePage'));
const ActiveBroadcastReturn = lazy(() => import('@/components/broadcast/ActiveBroadcastReturn'));
import { useAuth } from '@/contexts/AuthContext';
import { useMiniRoom } from '@/contexts/MiniRoomContext';
import { FamilyMeetingProvider } from '@/contexts/FamilyMeetingContext';
import PersistentFamilyMeetingHost from '@/components/family/PersistentFamilyMeetingHost';
import { CoinsProvider } from '@/contexts/CoinsContext';
import { RewardsProvider } from '@/contexts/RewardsContext';
import { UnreadProvider } from '@/context/UnreadContext';
import { UnsavedChangesProvider } from '@/contexts/UnsavedChangesContext';
import { AdminPermissionsProvider } from '@/contexts/AdminPermissionsContext';

import { useUpdateLastSeen } from '@/hooks/useUpdateLastSeen';
import { usePageVisibility } from '@/hooks/usePageVisibility';
import { fetchUserWallet } from '@/lib/walletUtils';

// Lazy-loaded non-landing routes (isolated under RouteLoadingFallback Suspense inside AppContent)
const StorePage = lazy(() => import('@/features/store/Storefront'));
const InventoryPage = lazy(() => import('@/features/inventory/ProfileInventory'));
const PremiumIdPage = lazy(() => import('@/pages/PremiumIdPage'));
const ChampionshipsHub = lazy(() => import('@/features/competitions/ChampionshipsHub'));
const WeeklyChampionship = lazy(() => import('@/features/competitions/WeeklyChampionship'));
const SeasonalCalendarsHub = lazy(() => import('@/features/seasonal/SeasonalCalendarsHub'));
const SeasonalCalendarPage = lazy(() => import('@/features/seasonal/SeasonalCalendarPage'));
const WeeklyVaultPage = lazy(() => import('@/features/vault/WeeklyVaultPage'));
const HashtagPage = lazy(() => import('@/pages/HashtagPage'));

const UserProfilePage = lazy(() => import('@/pages/UserProfilePage'));
const SocialConnectionsPage = lazy(() => import('@/pages/SocialConnectionsPage'));
const ProfilePage = lazy(() => import('@/pages/ProfilePage'));
const ProfileEditPage = lazy(() => import('@/pages/ProfileEditPage'));
const CreativeWorldsPage = lazy(() => import('@/pages/CreativeWorldsPage'));
const MessagesPage = lazy(() => import('@/pages/MessagesPage'));
const ChatPage = lazy(() => import('@/pages/ChatPage'));
const SystemChatPage = lazy(() => import('@/pages/SystemChatPage'));
const ImportantInvitationsPage = lazy(() => import('@/pages/ImportantInvitationsPage'));
const FamoCrushPage = lazy(() => import('@/pages/FamoCrushPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));
const PlansPage = lazy(() => import('@/pages/PlansPage'));
const WalletPage = lazy(() => import('@/pages/WalletPage'));
const WalletActivityPage = lazy(() => import('@/pages/WalletActivityPage'));
const PayPalReturnPage = lazy(() => import('@/pages/PayPalReturnPage'));
const StripeReturnPage = lazy(() => import('@/pages/StripeReturnPage'));
const VippsReturnPage = lazy(() => import('@/pages/VippsReturnPage'));

const AgencyEarningsPage = lazy(() => import('@/pages/AgencyEarningsPage'));
const AgencyMonthlyWithdrawal = lazy(() => import('@/pages/agency/AgencyMonthlyWithdrawal'));
const AgencyWithdrawal = lazy(() => import('@/pages/agency/AgencyWithdrawal'));
const RegionalDivisionPortal = lazy(() => import('@/pages/partner/RegionalDivisionPortal'));
const PartnerOfferPage = lazy(() => import('@/pages/PartnerOfferPage'));
const PartnerPresentationsHubPage = lazy(() => import('@/pages/PartnerPresentationsHubPage'));
const PartnerPresentationPage = lazy(() => import('@/pages/PartnerPresentationPage'));
const AdAgencyApplyPage = lazy(() => import('@/pages/AdAgencyApplyPage'));
const AdAgencyOffersPage = lazy(() => import('@/pages/AdAgencyOffersPage'));
const GlobalSearchPage = lazy(() => import('@/pages/GlobalSearchPage'));

const RechargeAgentPanel = lazy(() => import('@/pages/RechargeAgentPanel'));
const RechargeAgentPage = lazy(() => import('@/pages/recharge/RechargeAgentPage'));
const RechargeAgentActivityPage = lazy(() => import('@/pages/recharge-agent/RechargeAgentActivityPage'));
const AgentWithdrawals = lazy(() => import('@/pages/recharge-agent/AgentWithdrawals'));

const InboxPage = lazy(() => import('@/pages/InboxPage'));
const SavedPostsPage = lazy(() => import('@/pages/SavedPostsPage'));
const PostPage = lazy(() => import('@/pages/PostPage'));
const BlockedUsersPage = lazy(() => import('@/pages/BlockedUsersPage'));
const RoomsLobby = lazy(() => import('@/pages/RoomsLobby'));
const LiveRoomPage = lazy(() => import('@/pages/LiveRoomPage'));
const GamesArcadePage = lazy(() => import('@/pages/GamesArcadePage'));

const CreatorStudioPage = lazy(() => import('@/pages/CreatorStudioPage'));
const CreateMomentPage = lazy(() => import('@/pages/CreateMomentPage'));
const CollaborationSession = lazy(() => import('@/pages/CollaborationSession'));
const CollaborationDiscover = lazy(() => import('@/pages/CollaborationDiscover'));
const BroadcastDirectory = lazy(() => import('@/pages/BroadcastDirectory'));
const LiveRoute = lazy(() => import('@/pages/LiveRoute'));
const LiveChannelPage = lazy(() => import('@/pages/LiveChannelPage'));
const NewPostPage = lazy(() => import('@/pages/NewPostPage'));

const TermsOfService = lazy(() => import('@/pages/TermsOfService'));
const ContactUs = lazy(() => import('@/pages/ContactUs'));
const SupportCenterPage = lazy(() => import('@/pages/SupportCenterPage'));
const FamiliesDirectoryPage = lazy(() => import('@/pages/FamiliesDirectoryPage'));
const EventsPage = lazy(() => import('@/pages/EventsPage'));
const LiveLeaderboardPage = lazy(() => import('@/pages/LiveLeaderboardPage'));
const AdminCreatorEvents = lazy(() => import('@/pages/admin/AdminCreatorEvents'));
const PrivacyPolicy = lazy(() => import('@/pages/PrivacyPolicy'));
const DataDeletionPage = lazy(() => import('@/pages/DataDeletionPage'));
const AlphaPilotLabPage = lazy(() => import('@/pages/AlphaPilotLabPage'));

export function isLocalPilotRouteAllowed(hostnameOverride) {
  if (import.meta.env?.DEV) return true;
  const rawHost =
    hostnameOverride !== undefined
      ? hostnameOverride
      : typeof window !== 'undefined'
        ? window.location?.hostname
        : '';
  const host = String(rawHost || '').toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

// Lazy-loaded Admin routes
const AdminLayout = lazy(() => import('@/pages/admin/AdminLayout'));
const AdminOverview = lazy(() => import('@/pages/admin/AdminOverview'));
const AdminUsers = lazy(() => import('@/pages/admin/AdminUsers'));
const AdminVisualContent = lazy(() => import('@/pages/admin/AdminVisualContent'));
const AdminRooms = lazy(() => import('@/pages/admin/AdminRooms'));
const AdminAgencies = lazy(() => import('@/pages/admin/AdminAgencies'));
const AdminSeed = lazy(() => import('@/pages/admin/AdminSeed'));
const AdminDatingPage = lazy(() => import('@/pages/admin/AdminDatingPage'));
const ProfileIdTool = lazy(() => import('@/pages/admin/ProfileIdTool'));
const AdminWithdrawals = lazy(() => import('@/pages/admin/AdminWithdrawals'));
const AdminReports = lazy(() => import('@/pages/admin/AdminReports'));
const AccountMigrationPage = lazy(() => import('@/pages/admin/AccountMigrationPage'));
const MigrationHistoryPage = lazy(() => import('@/pages/admin/MigrationHistoryPage'));
const IdentityManagerPage = lazy(() => import('@/pages/admin/IdentityManagerPage'));
const AdminGiftsPage = lazy(() => import('@/pages/AdminGiftsPage'));
const AdminStaff = lazy(() => import('@/pages/admin/AdminStaff'));
const AdminSupportDesk = lazy(() => import('@/pages/admin/AdminSupportDesk'));
const AdminCoins = lazy(() => import('@/pages/admin/AdminCoins'));
const AdminPlans = lazy(() => import('@/pages/admin/AdminPlans'));
const AdminPremiumIds = lazy(() => import('@/pages/admin/AdminPremiumIds'));
const AdminCompetitions = lazy(() => import('@/features/competitions/AdminCompetitions'));
const AdminSeasonalEvents = lazy(() => import('@/features/seasonal/AdminSeasonalEvents'));
const AdminWeeklyVault = lazy(() => import('@/pages/admin/AdminWeeklyVault'));
const AdminMessages = lazy(() => import('@/pages/admin/AdminMessages'));
const BusinessPagesHub = lazy(() => import('@/pages/BusinessPagesHub'));
const AdsCenterPage = lazy(() => import('@/pages/AdsCenterPage'));
const AdminBusinessPages = lazy(() => import('@/pages/admin/AdminBusinessPages'));
const AdminAudioLibrary = lazy(() => import('@/pages/admin/AdminAudioLibrary'));
const AdminTemplatesPage = lazy(() => import('@/pages/admin/AdminTemplatesPage'));
const AdminArEffectsPage = lazy(() => import('@/pages/admin/AdminArEffectsPage'));
const AdminPhase6Hub = lazy(() => import('@/pages/admin/AdminPhase6Hub'));
const AdminSettings = lazy(() => import('@/pages/admin/AdminSettings'));
const AdminGamesPage = lazy(() => import('@/pages/admin/AdminGamesPage'));
const AdminProjectNotes = lazy(() => import('@/pages/admin/AdminProjectNotes'));
const AdminDeferredEnhancements = lazy(() => import('@/pages/admin/AdminDeferredEnhancements'));
import AdminSectionGuard from '@/components/admin/AdminSectionGuard';

const AdminCompetitionsGuarded = () => (
  <AdminSectionGuard permission="can_manage_rewards">
    <AdminCompetitions />
  </AdminSectionGuard>
);

const RouteLoadingFallback = () => (
  <div
    className="flex min-h-[50vh] w-full items-center justify-center p-6"
    role="status"
    aria-live="polite"
  >
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-[color:var(--famo-cyan)] border-t-transparent" />
  </div>
);

const isHorizonsPreview =
  typeof window !== 'undefined' &&
  (window.self !== window.top ||
    window.location.hostname.includes('horizons.hostinger.com'));

function HorizonsPreviewBlocked() {
  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6 overflow-visible">
      <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-xl p-6 text-center shadow-sm">
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Preview Disabled</h2>
        <p className="text-slate-600 dark:text-slate-300 mt-2 text-sm leading-relaxed">
          Hostinger Horizons preview runs inside an iframe, which can break Supabase auth
          and block publishing.
        </p>

        <div className="mt-4 text-sm">
          <div className="inline-flex items-center justify-center gap-1.5 text-slate-700 dark:text-slate-200 font-medium">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Test the app from:</span>
          </div>
          <div className="mt-1 font-mono text-xs bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded p-2">
            https://getfamo.com
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 mt-4">
          You can still publish safely — this page is only for Horizons preview.
        </p>
      </div>
    </div>
  );
}

function RedirectToHome({ forceSearch = false }) {
  const location = useLocation();
  const params = new URLSearchParams(location.search || '');
  if (forceSearch) {
    params.set('search', '1');
  }
  const nextSearch = params.toString();
  return <Navigate to={nextSearch ? `/?${nextSearch}` : '/'} replace />;
}

function normalizeMatchedRoomId(rawId) {
  const clean = String(rawId || '').trim();
  if (!clean || clean === 'null' || clean === 'undefined') return null;
  return clean;
}

function PersistentVoiceRoomHost() {
  const { session, loading: authLoading, isHydrating } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    activeRoomId,
    exitedRoomId,
    miniRoomActive,
    minimizeRoom,
    setMiniRoomActive,
    openRoomSession,
    closeAndExitRoom,
  } = useMiniRoom();

  const routeMatch = matchPath('/rooms/:roomId', location.pathname);
  const routeRoomId = normalizeMatchedRoomId(routeMatch?.params?.roomId);
  const hasSession = Boolean(session?.user?.id);
  const isAuthenticated = hasSession && (Boolean(activeRoomId) || (!authLoading && !isHydrating));
  const lastVisitKeyRef = useRef(null);
  const suppressedVisitKeyRef = useRef(null);
  const prevActiveRoomIdRef = useRef(null);

  const visitKey = routeRoomId
    ? `${routeRoomId}:${location.key || location.pathname}${location.search || ''}`
    : null;

  const hasExitedOnSameVisit =
    Boolean(routeRoomId) &&
    !activeRoomId &&
    ((Boolean(prevActiveRoomIdRef.current) && String(prevActiveRoomIdRef.current) === String(routeRoomId)) ||
      (Boolean(exitedRoomId) && String(exitedRoomId) === String(routeRoomId) && lastVisitKeyRef.current === visitKey));

  if (hasExitedOnSameVisit && visitKey) {
    suppressedVisitKeyRef.current = visitKey;
  }
  if (suppressedVisitKeyRef.current && suppressedVisitKeyRef.current !== visitKey) {
    suppressedVisitKeyRef.current = null;
  }
  prevActiveRoomIdRef.current = activeRoomId;

  const effectiveRouteRoomId =
    visitKey && suppressedVisitKeyRef.current === visitKey ? null : routeRoomId;

  useEffect(() => {
    if (!authLoading && !isHydrating && !session?.user?.id && activeRoomId) {
      void closeAndExitRoom();
    }
  }, [authLoading, isHydrating, session?.user?.id, activeRoomId, closeAndExitRoom]);

  useEffect(() => {
    if (visitKey && suppressedVisitKeyRef.current === visitKey && routeRoomId) {
      navigate('/rooms', { replace: true });
      return;
    }
    if (!isAuthenticated || !effectiveRouteRoomId || !visitKey) {
      if (!routeRoomId) {
        lastVisitKeyRef.current = null;
      }
      return;
    }
    if (lastVisitKeyRef.current === visitKey) return;
    lastVisitKeyRef.current = visitKey;
    void openRoomSession(effectiveRouteRoomId);
  }, [isAuthenticated, routeRoomId, effectiveRouteRoomId, visitKey, openRoomSession, navigate]);

  useEffect(() => {
    if (!isAuthenticated || !activeRoomId) return;
    const isExited = exitedRoomId && String(exitedRoomId) === String(activeRoomId);
    if (isExited) return;

    if (!effectiveRouteRoomId && !miniRoomActive) {
      minimizeRoom(activeRoomId);
    } else if (
      effectiveRouteRoomId &&
      String(effectiveRouteRoomId) === String(activeRoomId) &&
      miniRoomActive
    ) {
      setMiniRoomActive(false);
    }
  }, [
    isAuthenticated,
    activeRoomId,
    exitedRoomId,
    effectiveRouteRoomId,
    miniRoomActive,
    minimizeRoom,
    setMiniRoomActive,
  ]);

  const hostRoomId = isAuthenticated ? (activeRoomId || effectiveRouteRoomId) : null;
  if (!hostRoomId) return null;

  const isMinimized =
    Boolean(miniRoomActive) ||
    !effectiveRouteRoomId ||
    String(effectiveRouteRoomId) !== String(hostRoomId);

  return (
    <div
      aria-hidden={isMinimized ? 'true' : undefined}
      className={isMinimized ? 'hidden pointer-events-none' : 'contents'}
      data-persistent-voice-host={hostRoomId}
      data-minimized={isMinimized ? 'true' : 'false'}
    >
      <Suspense fallback={isMinimized ? null : <RouteLoadingFallback />}>
        <LiveRoomPage
          key={hostRoomId}
          persistentRoomId={hostRoomId}
          isMinimized={isMinimized}
        />
      </Suspense>
    </div>
  );
}

function CompetitionsRouteRedirect() {
  const { competitionId } = useParams();
  return <Navigate to={competitionId ? `/championships/${competitionId}` : '/championships'} replace />;
}

function AppContent() {
  useUpdateLastSeen();
  usePageVisibility();

  const { user } = useAuth();
  const { activeRoomId, miniRoomActive, roomData } = useMiniRoom();
  const hasMinimizedRoom = Boolean(miniRoomActive && (activeRoomId || roomData?.roomId));
  const location = useLocation();
  const navigate = useNavigate();
  const pendingSwReloadRef = useRef(false);
  const initialSearchRef = useRef(typeof window !== 'undefined' ? window.location.search : '');

  useEffect(() => {
    const handleOpenSearch = () => {
      if (
        location.pathname !== '/' &&
        location.pathname !== '/home' &&
        location.pathname !== '/search'
      ) {
        navigate('/?search=1');
      }
    };
    window.addEventListener('famo-open-search', handleOpenSearch);
    return () => window.removeEventListener('famo-open-search', handleOpenSearch);
  }, [location.pathname, navigate]);

  useEffect(() => {
    if (typeof window === 'undefined' || !import.meta.env.PROD || !('serviceWorker' in navigator)) {
      return undefined;
    }
    const handleControllerChange = () => {
      if (document.querySelector('[data-persistent-voice-host]')) {
        pendingSwReloadRef.current = true;
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !import.meta.env.PROD || !('serviceWorker' in navigator)) {
      return;
    }
    if (
      !activeRoomId &&
      !location.pathname.startsWith('/rooms/') &&
      !document.querySelector('[data-persistent-voice-host]')
    ) {
      if (pendingSwReloadRef.current) {
        pendingSwReloadRef.current = false;
        window.location.reload();
        return;
      }
      navigator.serviceWorker
        .getRegistration?.()
        .then((reg) => reg?.update?.().catch(() => {}))
        .catch(() => {});
    }
  }, [location.pathname, activeRoomId]);

  useEffect(() => {
    if (!user?.id) return;
    try {
      fetchUserWallet(user.id);
    } catch (err) {
      console.error('Data sync error:', err);
    }
  }, [user?.id]);

  // Preserve ?ref=<code> and ?delegate=<token> across auth/signup redirects
  useEffect(() => {
    const candidateSearches = [
      initialSearchRef.current,
      location.search,
      location.state?.from?.search,
    ].filter(Boolean);
    initialSearchRef.current = '';

    candidateSearches.forEach((searchStr) => {
      try {
        const urlParams = new URLSearchParams(searchStr);
        const refCode = urlParams.get('ref');
        if (refCode) {
          localStorage.setItem('pending_referral_code', refCode);
        }
        const delegateToken = urlParams.get('delegate');
        if (delegateToken) {
          localStorage.setItem('pending_delegation_token', delegateToken);
        }
      } catch {
        // ignore storage errors
      }
    });
  }, [location.search, location.state]);

  // Register agency referral after registration (broadened 60m window for email signup)
  useEffect(() => {
    const handleReferral = async () => {
      if (!user?.id) return;

      const refCode = localStorage.getItem('pending_referral_code');
      if (!refCode) return;

      const createdAt = new Date(user?.created_at);
      const diffMinutes = (new Date() - createdAt) / 1000 / 60;

      if (!Number.isFinite(diffMinutes) || diffMinutes > 60) {
        localStorage.removeItem('pending_referral_code');
        return;
      }

      try {
        const { data } = await supabase.rpc('register_agency_referral', {
          p_referred_user_id: user.id,
          p_referral_code: refCode,
        });

        if (data?.success) {
          console.log('Agency referral registered');
        } else {
          const { data: userRefData } = await supabase.rpc('register_user_referral', {
            p_referred_user_id: user.id,
            p_referral_code: refCode,
          });
          if (userRefData?.success) {
            console.log('User referral registered');
          }
        }
      } catch (e) {
        console.error('Referral error:', e);
      } finally {
        localStorage.removeItem('pending_referral_code');
      }
    };

    handleReferral();
  }, [user?.id, user?.created_at]);

  // Redirect once to Ads Center delegations modal when a pending delegation token exists
  useEffect(() => {
    if (!user?.id) return;
    if (location.pathname.startsWith('/auth')) return;

    const pendingDelegate = localStorage.getItem('pending_delegation_token');
    if (!pendingDelegate) return;

    const currentParams = new URLSearchParams(location.search || window.location.search);
    const alreadyHandling =
      location.pathname === '/ads' && currentParams.get('delegate') === pendingDelegate;

    localStorage.removeItem('pending_delegation_token');

    if (!alreadyHandling) {
      navigate(`/ads?tab=delegations&delegate=${encodeURIComponent(pendingDelegate)}`, {
        replace: true,
      });
    }
  }, [user?.id, location.pathname, location.search, navigate]);

  const isStandalonePresentationRoute =
    location.pathname.startsWith('/deck/') ||
    location.pathname.startsWith('/decks/') ||
    location.pathname.startsWith('/presentations');

  return (
    <div className="flex min-h-[100dvh] flex-col relative overflow-visible">
      {!isStandalonePresentationRoute && (
        <Suspense fallback={null}>
          <PwaInstallButton />
        </Suspense>
      )}
      {hasMinimizedRoom && (
        <Suspense fallback={null}>
          <MiniRoomBar />
        </Suspense>
      )}
      <CompetitionPublicBridge identitySourceFactory={createHostedIdentitySource}>
        <PersistentVoiceRoomHost />
        <PersistentFamilyMeetingHost />
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            {/* Standalone Partner Presentation Routes (no WebsiteLayout / bottom nav) */}
            <Route path="/deck/:token" element={<PartnerPresentationPage />} />
            <Route path="/decks/:hubToken" element={<PartnerPresentationsHubPage />} />
            <Route path="/presentations" element={<PartnerPresentationsHubPage />} />
            <Route path="/presentations/:slug" element={<PartnerPresentationPage />} />

            {/* Website Layout */}
            <Route element={<WebsiteLayout />}>
              {/* Public Routes */}
              <Route path="/" element={<HomePage />} />
              <Route path="/championships" element={<ChampionshipsHub />} />
              <Route path="/championships/:competitionId" element={<WeeklyChampionship />} />
              <Route path="/competitions" element={<Navigate to="/championships" replace />} />
              <Route path="/competitions/:competitionId" element={<CompetitionsRouteRedirect />} />
              <Route path="/seasonal" element={<SeasonalCalendarsHub />} />
              <Route path="/seasonal/:slug" element={<SeasonalCalendarPage />} />
              <Route path="/weekly-vault" element={<WeeklyVaultPage />} />
              <Route path="/create" element={<CreativeWorldsPage />} />
              <Route path="/creator" element={<CreatorStudioPage />} />
              <Route path="/business" element={<BusinessPagesHub />} />
              <Route path="/business/:slugOrId" element={<BusinessPagesHub />} />
              <Route
                path="/ads"
                element={
                  <ProtectedRoute>
                    <AdsCenterPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/create-moment"
                element={
                  <ProtectedRoute>
                    <CreateMomentPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/invitations"
                element={
                  <ProtectedRoute>
                    <Suspense fallback={null}>
                      <InvitationCenter />
                    </Suspense>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/creator/session/:sessionId"
                element={
                  <ProtectedRoute>
                    <CollaborationSession />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/discover/podcasts"
                element={
                  <ProtectedRoute>
                    <CollaborationDiscover />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/live"
                element={
                  <ProtectedRoute>
                    <BroadcastDirectory />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/live/channel/:channelId"
                element={
                  <ProtectedRoute>
                    <LiveChannelPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/live/:broadcastId"
                element={
                  <ProtectedRoute>
                    <LiveRoute />
                  </ProtectedRoute>
                }
              />
              <Route path="/new-post" element={<NewPostPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/auth/callback" element={<AuthCallback />} />
              <Route path="/terms" element={<TermsOfService />} />
              <Route path="/contact" element={<ContactUs />} />
              <Route path="/privacy" element={<PrivacyPolicy />} />
              <Route path="/data-deletion" element={<DataDeletionPage />} />
              <Route path="/partner-offer/:token" element={<PartnerOfferPage />} />
              <Route path="/ad-agency/offers/:agencyCode" element={<AdAgencyOffersPage />} />
              <Route
                path="/ad-agency/apply/:agencyCode"
                element={
                  <ProtectedRoute>
                    <AdAgencyApplyPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dev/alpha-pilot"
                element={
                  isLocalPilotRouteAllowed() ? (
                    <AlphaPilotLabPage />
                  ) : (
                    <Navigate to="/" replace />
                  )
                }
              />

              {/* Redirects */}
              <Route path="/discover" element={<RedirectToHome />} />
              <Route path="/login" element={<Navigate to="/auth" replace />} />
              <Route path="/signup" element={<Navigate to="/auth" replace />} />
              <Route path="/landing" element={<Navigate to="/" replace />} />
              <Route path="/dashboard" element={<Navigate to="/profile" replace />} />
              <Route path="/home" element={<RedirectToHome />} />

              {/* Semi-Protected / Public accessible */}
              <Route
                path="/store"
                element={
                  <ProtectedRoute>
                    <StorePage premiumIdAvailable />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/inventory"
                element={
                  <ProtectedRoute>
                    <InventoryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/premium-id"
                element={
                  <ProtectedRoute>
                    <PremiumIdPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/plans" element={<PlansPage />} />
              <Route path="/search" element={<GlobalSearchPage />} />
              <Route path="/hashtags/:tag" element={<HashtagPage />} />
              <Route path="/user/:profileId" element={<UserProfilePage />} />
              <Route path="/user/:profileId/connections/:kind" element={<SocialConnectionsPage />} />
              <Route path="/post/:postId" element={<PostPage />} />

              {/* Protected Routes */}
              <Route
                path="/games"
                element={
                  <ProtectedRoute>
                    <GamesArcadePage />
                  </ProtectedRoute>
                }
              />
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
                    <div className="sr-only" aria-hidden="true" data-persistent-room-route="true" />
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
              <Route
                path="/saved"
                element={
                  <ProtectedRoute>
                    <SavedPostsPage />
                  </ProtectedRoute>
                }
              />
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
                element={
                  <ProtectedRoute>
                    <SystemChatPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/messages/invitations"
                element={
                  <ProtectedRoute>
                    <ImportantInvitationsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/messages/:threadId"
                element={
                  <ProtectedRoute>
                    <ChatPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/matches" element={<Navigate to="/crush" replace />} />
              <Route
                path="/crush"
                element={
                  <ProtectedRoute>
                    <FamoCrushPage />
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
                path="/families"
                element={
                  <ProtectedRoute>
                    <FamiliesDirectoryPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/events" element={<EventsPage />} />
              <Route path="/live-leaderboard" element={<LiveLeaderboardPage />} />
              <Route
                path="/support"
                element={
                  <ProtectedRoute>
                    <SupportCenterPage />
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
                path="/paypal-return"
                element={
                  <ProtectedRoute>
                    <PayPalReturnPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/payment/stripe/return"
                element={
                  <ProtectedRoute>
                    <StripeReturnPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/payment/vipps/return"
                element={
                  <ProtectedRoute>
                    <VippsReturnPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/vipps-return"
                element={
                  <ProtectedRoute>
                    <VippsReturnPage />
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
                path="/partner/division"
                element={
                  <ProtectedRoute>
                    <RegionalDivisionPortal />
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
                  <Suspense fallback={null}>
                    <AdminErrorBoundary>
                      <CompetitionAdminSessionBridge identitySourceFactory={createHostedIdentitySource}>
                        <Suspense fallback={<RouteLoadingFallback />}>
                          <AdminLayout />
                        </Suspense>
                      </CompetitionAdminSessionBridge>
                    </AdminErrorBoundary>
                  </Suspense>
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" />} />
              <Route path="dashboard" element={<AdminOverview />} />
              <Route path="project-notes" element={<AdminSectionGuard permission="can_manage_project_notes"><AdminProjectNotes /></AdminSectionGuard>} />
              <Route path="deferred-enhancements" element={<AdminSectionGuard permission="can_manage_project_notes"><AdminDeferredEnhancements /></AdminSectionGuard>} />
              <Route path="users" element={<AdminSectionGuard permission="can_manage_users"><AdminUsers /></AdminSectionGuard>} />
              <Route path="users/migration" element={<AdminSectionGuard permission="can_manage_tools"><AccountMigrationPage /></AdminSectionGuard>} />
              <Route path="users/migration-history" element={<AdminSectionGuard permission="can_manage_tools"><MigrationHistoryPage /></AdminSectionGuard>} />
              <Route path="users/identity-manager" element={<AdminSectionGuard permission="can_manage_tools"><IdentityManagerPage /></AdminSectionGuard>} />
              <Route path="rooms" element={<AdminSectionGuard permission="can_manage_rooms"><AdminRooms /></AdminSectionGuard>} />
              <Route path="games" element={<AdminSectionGuard permission="can_manage_rewards"><AdminGamesPage /></AdminSectionGuard>} />
              <Route path="visual-content" element={<AdminSectionGuard permission="can_manage_banners"><AdminVisualContent /></AdminSectionGuard>} />
              <Route path="events" element={<AdminSectionGuard permission="can_manage_banners"><AdminCreatorEvents /></AdminSectionGuard>} />
              <Route path="/admin/agencies" element={<AdminSectionGuard permission="can_manage_agencies"><AdminAgencies /></AdminSectionGuard>} />
              <Route path="business-pages" element={<AdminSectionGuard permission="can_manage_business_pages"><AdminBusinessPages /></AdminSectionGuard>} />
              <Route path="ads-verification" element={<AdminSectionGuard permission="can_manage_ads_verification"><AdminPhase6Hub /></AdminSectionGuard>} />
              <Route path="business-ads" element={<Navigate to="/admin/ads-verification" replace />} />
              <Route path="reports" element={<AdminSectionGuard permission="can_manage_reports"><AdminReports /></AdminSectionGuard>} />
              <Route path="audio-library" element={<AdminSectionGuard permission="can_manage_audio_library"><AdminAudioLibrary /></AdminSectionGuard>} />
              <Route path="templates" element={<AdminSectionGuard permission="can_manage_reports"><AdminTemplatesPage /></AdminSectionGuard>} />
              <Route path="ar-effects" element={<AdminSectionGuard permission="can_manage_ar_effects"><AdminArEffectsPage /></AdminSectionGuard>} />
              <Route path="dating" element={<AdminSectionGuard permission="can_manage_seed"><AdminDatingPage /></AdminSectionGuard>} />
              <Route path="crush" element={<Navigate to="/admin/dating" replace />} />
              <Route path="seed" element={<AdminSectionGuard permission="can_manage_seed"><AdminSeed /></AdminSectionGuard>} />
              <Route path="tools/profile-id" element={<AdminSectionGuard permission="can_manage_tools"><ProfileIdTool /></AdminSectionGuard>} />
              <Route path="withdrawals" element={<AdminSectionGuard permission="can_manage_withdrawals"><AdminWithdrawals /></AdminSectionGuard>} />
              <Route path="staff" element={<AdminSectionGuard permission="can_manage_staff"><AdminStaff /></AdminSectionGuard>} />
              <Route path="support" element={<AdminSectionGuard permission="can_manage_support"><AdminSupportDesk /></AdminSectionGuard>} />
              <Route path="competitions" element={<AdminCompetitionsGuarded />} />
              <Route
                path="seasonal-events"
                element={
                  <AdminSectionGuard permission="can_manage_rewards">
                    <AdminSeasonalEvents />
                  </AdminSectionGuard>
                }
              />
              <Route
                path="weekly-vault"
                element={
                  <AdminSectionGuard permission="can_manage_rewards">
                    <AdminWeeklyVault />
                  </AdminSectionGuard>
                }
              />
              <Route path="rewards" element={<Navigate to="/admin/competitions" replace />} />
              <Route path="coins" element={<AdminSectionGuard permission="can_manage_coins"><AdminCoins /></AdminSectionGuard>} />
              <Route path="plans" element={<AdminSectionGuard permission="can_manage_plans"><AdminPlans /></AdminSectionGuard>} />
              <Route path="premium-ids" element={<AdminSectionGuard permission="can_manage_store"><AdminPremiumIds /></AdminSectionGuard>} />
              <Route path="gifts" element={<AdminSectionGuard permission="can_manage_gifts"><AdminGiftsPage /></AdminSectionGuard>} />
              <Route path="messages" element={<AdminSectionGuard permission="can_send_notifications"><AdminMessages /></AdminSectionGuard>} />
              <Route path="settings" element={<AdminSectionGuard permission="can_manage_settings"><AdminSettings /></AdminSectionGuard>} />
            </Route>
          </Routes>
        </Suspense>
      </CompetitionPublicBridge>
      {user?.id && (
        <Suspense fallback={null}>
          <ActiveBroadcastReturn />
        </Suspense>
      )}

      {user?.id && (
        <Suspense fallback={null}>
          <InvitationPopup />
        </Suspense>
      )}
      <Suspense fallback={null}>
        <MandatoryAvatarGate />
      </Suspense>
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
          <UnsavedChangesProvider>
            <AdminPermissionsProvider>
              <QualityGateProvider>
                <CollaborationInvitationProvider>
                  <FamilyMeetingProvider>
                    <AppContent />
                  </FamilyMeetingProvider>
                </CollaborationInvitationProvider>
              </QualityGateProvider>
            </AdminPermissionsProvider>
          </UnsavedChangesProvider>
        </UnreadProvider>
      </RewardsProvider>
    </CoinsProvider>
  );
}

export default App;
