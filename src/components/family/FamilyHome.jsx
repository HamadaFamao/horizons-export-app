import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Crown } from 'lucide-react';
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
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');
  const [showCelebrityProgram, setShowCelebrityProgram] = useState(false);
  const [collabRefreshKey, setCollabRefreshKey] = useState(0);

  return <FamilyHeadquarters family={family} profile={profile}>
    <div className="agency-layout space-y-3">
      <AdTeamInvitesAndCollaborations
        hideCollaborationsList={Boolean(family)}
        onChanged={() => setCollabRefreshKey((k) => k + 1)}
      />

      {/* Collapsed-by-default Celebrity Nomination Program bar for BOTH leaders & members */}
      <div className="rounded-2xl border border-amber-200/80 bg-white shadow-sm overflow-hidden dark:border-amber-500/30 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setShowCelebrityProgram((prev) => !prev)}
          aria-expanded={showCelebrityProgram}
          className="w-full flex items-center justify-between gap-3 px-4 py-3 text-start hover:bg-amber-50/50 transition dark:hover:bg-amber-950/20"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0 dark:bg-amber-950/60 dark:text-amber-400">
              <Crown className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                {isAr
                  ? 'برنامج ترشيح المشاهير لوكالات الإعلان'
                  : 'Celebrity Ad Agency Nomination Program'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isAr
                  ? 'إحصائيات حسابك الشخصي كمبدع (اضغط للفتح)'
                  : 'Your personal creator stats (tap to expand)'}
              </div>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
              showCelebrityProgram ? 'rotate-180' : ''
            }`}
          />
        </button>
        {showCelebrityProgram && (
          <div className="p-3 sm:p-4 border-t border-amber-100 dark:border-amber-500/20">
            <CelebrityAdEligibilityPanel compact />
          </div>
        )}
      </div>

      {family
        ? (
          <FamilyManagement
            profile={profile}
            isRechargeAgent={isRechargeAgent}
            agentPendingPayoutsCount={agentPendingPayoutsCount}
            collabRefreshKey={collabRefreshKey}
            onCollaborationsChanged={() => setCollabRefreshKey((k) => k + 1)}
          />
        )
        : <AgencySection profile={profile} onProfileUpdate={onProfileUpdate} />}
    </div>
  </FamilyHeadquarters>;
}
