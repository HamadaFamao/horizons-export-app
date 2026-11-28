import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Award, ChevronDown, Info, Megaphone, Sparkles, Users, Wallet, Settings, Landmark, TrendingUp } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import FamilyBadge, { FamilyLeaderBadge, FamilyModeratorBadge } from './FamilyBadge';
import AgencyReferralPanel from './AgencyReferralPanel';
import AdAgencyStudioPanel from './AdAgencyStudioPanel';
import CreatorSponsorshipsPanel from './CreatorSponsorshipsPanel';
import AgencyMembersSection from '@/components/AgencyMembersSection';
import AgentDashboard from '@/components/AgentDashboard';
import useFamilyChatContext from '@/hooks/useFamilyChatContext';
import { AGENCY_TRACKS, getMyAgencyGrowthHub, hasAdAgencyTrack, hasCreatorTrack, normalizeAgencyTrack } from '@/lib/dualTrackAgency';
import { supabase } from '@/lib/supabaseClient';
import './family-management.css';

export function FamilyChatMode({ context, refresh }) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [hasError, setHasError] = useState(false);
  const change = async value => {
    setSaving(true);
    setHasError(false);
    const { error } = await supabase.rpc('set_family_chat_mode', { p_family_id: context.family_id, p_moderators_only: value });
    if (error) setHasError(true);
    await refresh();
    setSaving(false);
  };
  if (!context) return null;
  const modeLabel = value => (value ? t('s4.familyCore.management.moderatorsOnly') : t('s4.familyCore.management.everyoneCanChat'));
  return (
    <div className="family-chat-mode">
      <p className="font-semibold">{t('s4.familyCore.management.whoCanChat')}</p>
      {context.role === 'leader' && context.chat_id ? (
        <div className="family-mode-options" role="group" aria-label={t('s4.familyCore.management.whoCanChat')}>
          {[false, true].map(value => (
            <button
              type="button"
              key={String(value)}
              aria-pressed={context.moderators_only === value}
              disabled={saving}
              onClick={() => change(value)}
            >
              {modeLabel(value)}
            </button>
          ))}
        </div>
      ) : (
        <p>{modeLabel(context.moderators_only)}</p>
      )}
      <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
        {context.moderators_only
          ? t('s4.familyCore.management.moderatorsOnlyHint')
          : t('s4.familyCore.management.everyoneCanChatHint')}
      </p>
      {hasError && <p role="alert" className="text-red-700 dark:text-red-400">{t('s4.familyCore.management.chatModeError')}</p>}
    </div>
  );
}

export default function FamilyManagement({ profile }) {
  const { t, i18n } = useTranslation();
  const { family } = useAuth();
  const { hash } = useLocation();
  const [open, setOpen] = useState(null);
  const [hubData, setHubData] = useState(null);
  const requestedSection = hash.startsWith('#family-section-') ? hash.slice('#family-section-'.length) : null;
  useEffect(() => { setOpen(requestedSection); }, [requestedSection]);
  const context = useFamilyChatContext(family?.id);

  const refreshGrowthHub = useCallback(async () => {
    if (!family?.id) return null;
    try {
      const res = await getMyAgencyGrowthHub();
      setHubData(res);
      return res;
    } catch {
      return null;
    }
  }, [family?.id]);

  useEffect(() => {
    if ((open === 'growth' || open === 'ad_studio') && !hubData && family?.id) {
      refreshGrowthHub();
    }
  }, [open, hubData, family?.id, refreshGrowthHub]);

  if (!family) return null;
  const agencyType = normalizeAgencyTrack(family.agencyType || profile?.family_type || profile?.agency_type);
  const hasCreator = hasCreatorTrack(family) || hasCreatorTrack(agencyType);
  const hasAdAgency = hasAdAgencyTrack(family) || hasAdAgencyTrack(agencyType);
  const isHybrid = agencyType === AGENCY_TRACKS.HYBRID || (hasCreator && hasAdAgency);
  const isPureAdAgency = hasAdAgency && !hasCreator;

  const sections = [
    ['information', t('s4.familyCore.management.sections.information.title'), t('s4.familyCore.management.sections.information.description'), Info],
    [
      'members',
      isHybrid
        ? t('phase21.management.hybridMembersTitle', { defaultValue: 'Creators & Agency Team' })
        : isPureAdAgency
        ? t('s4.dualTrack.management.teamMembersTitle', { defaultValue: 'Team Members' })
        : t('s4.familyCore.management.sections.members.title'),
      isHybrid
        ? t('phase21.management.hybridMembersSubtitle', {
            defaultValue: 'Manage internal creators & team staff (external clients stay separate)',
          })
        : isPureAdAgency
        ? t('s4.dualTrack.management.teamMembersSubtitle', {
            defaultValue: 'Designers & campaign managers (distinct from Clients)',
          })
        : t('s4.familyCore.management.sections.members.description'),
      Users,
    ],
    ...(family.isLeader
      ? [
          [
            'growth',
            t('s4.dualTrack.management.growthTitle', { defaultValue: 'Growth & Referrals' }),
            t('s4.dualTrack.management.growthSubtitle', {
              defaultValue: 'Invite link, attribution window & Coin referral payouts',
            }),
            TrendingUp,
          ],
        ]
      : []),
    ...(hasAdAgency
      ? [
          [
            'ad_studio',
            t('s4.dualTrack.management.adStudioTitle', { defaultValue: 'Ad Agency Client Studio' }),
            t('s4.dualTrack.management.adStudioSubtitle', {
              defaultValue: 'Client delegations, Promo Cards, campaigns & FAMO commissions',
            }),
            Megaphone,
          ],
          [
            'sponsorships',
            t('phase21.management.sponsorshipsTitle', { defaultValue: 'Influencer Sponsorships' }),
            t('phase21.management.sponsorshipsSubtitle', {
              defaultValue: 'Variable-price creator deals, 15% FAMO fee & explicit escrow consent',
            }),
            Award,
          ],
        ]
      : []),
    ...(family.isLeader
      ? [
          ['earnings', t('s4.familyCore.management.sections.earnings.title'), t('s4.familyCore.management.sections.earnings.description'), Wallet],
          ['withdrawals', t('s4.familyCore.management.sections.withdrawals.title'), t('s4.familyCore.management.sections.withdrawals.description'), Landmark],
        ]
      : []),
    ['settings', t('s4.familyCore.management.sections.settings.title'), t('s4.familyCore.management.sections.settings.description'), Settings],
  ];
  return (
    <div className="family-management" dir={i18n.dir()}>
      <div className="family-management__sections">
        {sections.map(([id, title, description, Icon]) => (
          <section key={id} className="family-management__section">
            <h3>
              <button
                type="button"
                id={`family-section-${id}`}
                aria-expanded={open === id}
                aria-controls={`family-panel-${id}`}
                onClick={() => setOpen(open === id ? null : id)}
              >
                <Icon size={20} aria-hidden="true" />
                <span>
                  <strong>{title}</strong>
                  <small>{description}</small>
                </span>
                <ChevronDown size={18} aria-hidden="true" />
              </button>
            </h3>
            <div id={`family-panel-${id}`} role="region" aria-labelledby={`family-section-${id}`} hidden={open !== id}>
              {open === id && (
                <div className="family-management__body">
                  {id === 'information' && (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <FamilyBadge name={family.name} />
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            isHybrid
                              ? 'border-purple-300 bg-gradient-to-r from-purple-50 to-amber-50 text-purple-900 dark:border-purple-400/40 dark:from-purple-500/20 dark:to-amber-500/20 dark:text-amber-200'
                              : isPureAdAgency
                              ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'
                              : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-200'
                          }`}
                        >
                          {isHybrid ? (
                            <Sparkles size={12} aria-hidden="true" />
                          ) : isPureAdAgency ? (
                            <Megaphone size={12} aria-hidden="true" />
                          ) : (
                            <Users size={12} aria-hidden="true" />
                          )}
                          {isHybrid
                            ? t('phase21.tracks.hybridTitle', { defaultValue: 'Hybrid Agency' })
                            : isPureAdAgency
                            ? t('s4.dualTrack.tracks.adAgencyTitle', { defaultValue: 'Advertising Agency' })
                            : t('s4.dualTrack.tracks.creatorManagementTitle', { defaultValue: 'Creator Management' })}
                        </span>
                      </div>
                      <div className="mt-3">
                        {family.isLeader ? (
                          <FamilyLeaderBadge />
                        ) : context.data?.role === 'moderator' ? (
                          <FamilyModeratorBadge />
                        ) : (
                          <p>{t('s4.familyCore.management.memberOf', { name: family.name })}</p>
                        )}
                      </div>
                      <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                        {t('s4.familyCore.management.familyCodeLabel')}{' '}
                        <bdi>{profile?.family_code || profile?.agency_code || '—'}</bdi>
                      </p>
                    </>
                  )}
                  {id === 'members' && (
                    <AgencyMembersSection
                      profile={profile}
                      agencyId={family.id}
                      title={
                        isHybrid
                          ? t('phase21.management.hybridMembersTitle', { defaultValue: 'Creators & Agency Team' })
                          : isPureAdAgency
                          ? t('s4.dualTrack.management.teamMembersTitle', { defaultValue: 'Agency Team Members' })
                          : null
                      }
                    />
                  )}
                  {id === 'growth' && family.isLeader && (
                    <AgencyReferralPanel hubData={hubData} onRefresh={refreshGrowthHub} />
                  )}
                  {id === 'ad_studio' && hasAdAgency && (
                    <AdAgencyStudioPanel hubData={hubData} onRefresh={refreshGrowthHub} />
                  )}
                  {id === 'sponsorships' && hasAdAgency && (
                    <CreatorSponsorshipsPanel onCoinsChanged={refreshGrowthHub} />
                  )}
                  {(id === 'earnings' || id === 'withdrawals') && <AgentDashboard profile={profile} embedded section={id} />}
                  {id === 'settings' && (
                    context.error ? (
                      <div role="alert">
                        {context.error === 'Could not refresh Family roles. Please retry.'
                          ? t('s4.familyCore.management.refreshRolesError')
                          : context.error}
                        <button onClick={context.refresh}>{t('s4.familyCore.management.retry')}</button>
                      </div>
                    ) : context.loading ? (
                      <p role="status">{t('s4.familyCore.management.loadingSettings')}</p>
                    ) : (
                      <FamilyChatMode context={context.data} refresh={context.refresh} />
                    )
                  )}
                </div>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
