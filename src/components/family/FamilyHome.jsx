import React from 'react';
import FamilyHeadquarters from './FamilyHeadquarters';
import FamilyManagement from './FamilyManagement';
import AdTeamInvitesAndCollaborations from './AdTeamInvitesAndCollaborations';
import CelebrityAdEligibilityPanel from './CelebrityAdEligibilityPanel';
import AgencySection from '@/components/AgencySection';

// The existing Family components keep their data, actions and permission checks.
export default function FamilyHome({
  family,
  profile,
  onProfileUpdate,
  isRechargeAgent = null,
  agentPendingPayoutsCount = 0,
}) {
  const isLeader = Boolean(family?.isLeader || profile?.is_family_leader);
  return <FamilyHeadquarters family={family} profile={profile}>
    <div className="agency-layout">
      <AdTeamInvitesAndCollaborations />
      {!isLeader && <CelebrityAdEligibilityPanel compact />}
      {family
        ? (
          <FamilyManagement
            profile={profile}
            isRechargeAgent={isRechargeAgent}
            agentPendingPayoutsCount={agentPendingPayoutsCount}
          />
        )
        : <AgencySection profile={profile} onProfileUpdate={onProfileUpdate} />}
    </div>
  </FamilyHeadquarters>;
}
