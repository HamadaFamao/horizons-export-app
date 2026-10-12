import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useCompetition } from './CompetitionContext';
import { CompetitionAdminSessionProvider } from './CompetitionAdminSession';
// Local endpoint must be injected explicitly; the deployed composition remains closed.
export function CompetitionAdminSessionBridge({ children, endpoint = null }) {
  const { session } = useAuth();
  const { arabic } = useCompetition();
  return <CompetitionAdminSessionProvider session={session} endpoint={endpoint} locale={arabic ? 'ar' : 'en'}>{children}</CompetitionAdminSessionProvider>;
}
