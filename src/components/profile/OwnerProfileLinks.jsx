import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, User, Heart, MessageCircle, Crown, Mic } from 'lucide-react';

// Links to existing destinations; no new fetching, permissions or account actions.
export default function OwnerProfileLinks({ profileId }) {
  const links = [
    ...(profileId ? ['friends', 'followers', 'following'].map(kind => ({to: `/user/${profileId}/connections/${kind}`, label: kind.charAt(0).toUpperCase() + kind.slice(1), detail: 'Your social connections', icon: User})) : []),
    ...(profileId ? [{ to: `/user/${profileId}`, label: 'Public profile', detail: 'Your social overview', icon: User }] : []),
    { to: '/inbox', label: 'Inbox', detail: 'Your conversations', icon: MessageCircle },
    { to: '/matches', label: 'Matches', detail: 'Your connections', icon: Heart },
    { to: '/plans', label: 'VIP plans', detail: 'Explore membership', icon: Crown },
    { to: '/rooms', label: 'Rooms & gifts', detail: 'Gift Bag is available inside rooms', icon: Mic },
  ];
  return <details className="owner-profile__links">
    <summary>Explore your profile <ChevronRight aria-hidden="true" size={16}/></summary>
    <nav aria-label="Profile shortcuts">{links.map(({to,label,detail,icon:Icon}) => <Link key={to} to={to}>
      <Icon aria-hidden="true" size={18}/><span>{label}<small>{detail}</small></span><ChevronRight aria-hidden="true" size={14}/>
    </Link>)}</nav>
  </details>;
}
