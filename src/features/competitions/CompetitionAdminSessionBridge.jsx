import { useCompetition } from './CompetitionContext';
import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { CompetitionAdminSessionProvider } from './CompetitionAdminSession';
// Production exposes settings only through the existing Staff Rewards permission.
export function CompetitionAdminSessionBridge({ children, endpoint = 'supabase-settings', identitySourceFactory = null }) {
  const { session } = useAuth();
  const { i18n } = useTranslation();
  const context = useCompetition();
  const arabic = context.arabic || (i18n.language || 'en').startsWith('ar');
  return <CompetitionAdminSessionProvider session={session} endpoint={endpoint} identitySourceFactory={identitySourceFactory} locale={arabic ? 'ar' : 'en'}>{children}</CompetitionAdminSessionProvider>;
}
