import React from 'react';
import FamilyHeadquarters from './FamilyHeadquarters';
import FamilyManagement from './FamilyManagement';
import AgencySection from '@/components/AgencySection';

// The existing Family components keep their data, actions and permission checks.
export default function FamilyHome({ family, profile, onProfileUpdate }) {
  return <FamilyHeadquarters family={family} profile={profile}>
    <div className="agency-layout">
      {family
        ? <FamilyManagement profile={profile} />
        : <AgencySection profile={profile} onProfileUpdate={onProfileUpdate} />}
    </div>
  </FamilyHeadquarters>;
}
