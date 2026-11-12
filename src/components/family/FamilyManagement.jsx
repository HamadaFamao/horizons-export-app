import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ChevronDown, Info, Users, Wallet, Settings, Landmark } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import FamilyBadge, { FamilyLeaderBadge, FamilyModeratorBadge } from './FamilyBadge';
import AgencyMembersSection from '@/components/AgencyMembersSection';
import AgentDashboard from '@/components/AgentDashboard';
import useFamilyChatContext from '@/hooks/useFamilyChatContext';
import { supabase } from '@/lib/supabaseClient';
import './family-management.css';

export function FamilyChatMode({ context, refresh }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const change = async value => {
    setSaving(true); setError('');
    const { error } = await supabase.rpc('set_family_chat_mode', { p_family_id: context.family_id, p_moderators_only: value });
    if (error) setError('Could not change chat mode. Please retry.');
    await refresh(); setSaving(false);
  };
  if (!context) return null;
  return <div className="family-chat-mode">
    <p className="font-semibold">Who can chat?</p>
    {context.role === 'leader' && context.chat_id ? <div className="family-mode-options" role="group" aria-label="Who can chat?">
      {[false, true].map(value => <button type="button" key={String(value)} aria-pressed={context.moderators_only === value} disabled={saving} onClick={() => change(value)}>{value ? 'Moderators Only' : 'Everyone can chat'}</button>)}
    </div> : <p>{context.moderators_only ? 'Moderators Only' : 'Everyone can chat'}</p>}
    <p className="text-sm text-slate-500 mt-2">{context.moderators_only ? 'Everyone can read. The Family Leader and Moderators can send messages.' : 'Every Family member can join the conversation.'}</p>
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </div>;
}

export default function FamilyManagement({ profile }) {
  const { family } = useAuth();
  const { hash } = useLocation();
  const [open, setOpen] = useState(null);
  const requestedSection = hash.startsWith('#family-section-') ? hash.slice('#family-section-'.length) : null;
  useEffect(() => { setOpen(requestedSection); }, [requestedSection]);
  const context = useFamilyChatContext(family?.id);
  if (!family) return null;
  const sections = [
    ['information', 'Family Information', 'Your Family and your role', Info],
    ['members', 'Members', 'People, invitations and Family roles', Users],
    ...(family.isLeader ? [['earnings', 'Earnings', 'Progress, payout tiers and member reports', Wallet], ['withdrawals', 'Withdrawals', 'Your current cycle and withdrawal request', Landmark]] : []),
    ['settings', 'Settings', 'Family chat preferences', Settings],
  ];
  return <div className="family-management">
    <div className="family-management__sections">
      {sections.map(([id, title, description, Icon]) => <section key={id} className="family-management__section">
        <h3><button type="button" id={`family-section-${id}`} aria-expanded={open === id} aria-controls={`family-panel-${id}`} onClick={() => setOpen(open === id ? null : id)}>
          <Icon size={20} aria-hidden="true" /><span><strong>{title}</strong><small>{description}</small></span><ChevronDown size={18} aria-hidden="true" />
        </button></h3>
        <div id={`family-panel-${id}`} role="region" aria-labelledby={`family-section-${id}`} hidden={open !== id}>
          {open === id && <div className="family-management__body">
            {id === 'information' && <><FamilyBadge name={family.name} /><div className="mt-3">{family.isLeader ? <FamilyLeaderBadge /> : context.data?.role === 'moderator' ? <FamilyModeratorBadge /> : <p>Member of {family.name}</p>}</div><p className="mt-3 text-sm text-slate-500">Family code: <bdi>{profile?.family_code || profile?.agency_code || '—'}</bdi></p></>}
            {id === 'members' && <AgencyMembersSection profile={profile} agencyId={family.id} />}
            {(id === 'earnings' || id === 'withdrawals') && <AgentDashboard profile={profile} embedded section={id} />}
            {id === 'settings' && (context.error ? <div role="alert">{context.error}<button onClick={context.refresh}>Retry</button></div> : context.loading ? <p role="status">Loading Family settings…</p> : <FamilyChatMode context={context.data} refresh={context.refresh} />)}
          </div>}
        </div>
      </section>)}
    </div>
  </div>;
}
