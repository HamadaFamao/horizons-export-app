import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Info, Users, Wallet, Settings, Landmark } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import FamilyBadge, { FamilyLeaderBadge, FamilyModeratorBadge } from './FamilyBadge';
import AgencyMembersSection from '@/components/AgencyMembersSection';
import AgentDashboard from '@/components/AgentDashboard';
import useFamilyChatContext from '@/hooks/useFamilyChatContext';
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
      <p className="text-sm text-slate-500 mt-2">
        {context.moderators_only
          ? t('s4.familyCore.management.moderatorsOnlyHint')
          : t('s4.familyCore.management.everyoneCanChatHint')}
      </p>
      {hasError && <p role="alert" className="text-red-700">{t('s4.familyCore.management.chatModeError')}</p>}
    </div>
  );
}

export default function FamilyManagement({ profile }) {
  const { t, i18n } = useTranslation();
  const { family } = useAuth();
  const { hash } = useLocation();
  const [open, setOpen] = useState(null);
  const requestedSection = hash.startsWith('#family-section-') ? hash.slice('#family-section-'.length) : null;
  useEffect(() => { setOpen(requestedSection); }, [requestedSection]);
  const context = useFamilyChatContext(family?.id);
  if (!family) return null;
  const sections = [
    ['information', t('s4.familyCore.management.sections.information.title'), t('s4.familyCore.management.sections.information.description'), Info],
    ['members', t('s4.familyCore.management.sections.members.title'), t('s4.familyCore.management.sections.members.description'), Users],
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
                      <FamilyBadge name={family.name} />
                      <div className="mt-3">
                        {family.isLeader ? (
                          <FamilyLeaderBadge />
                        ) : context.data?.role === 'moderator' ? (
                          <FamilyModeratorBadge />
                        ) : (
                          <p>{t('s4.familyCore.management.memberOf', { name: family.name })}</p>
                        )}
                      </div>
                      <p className="mt-3 text-sm text-slate-500">
                        {t('s4.familyCore.management.familyCodeLabel')}{' '}
                        <bdi>{profile?.family_code || profile?.agency_code || '—'}</bdi>
                      </p>
                    </>
                  )}
                  {id === 'members' && <AgencyMembersSection profile={profile} agencyId={family.id} />}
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
