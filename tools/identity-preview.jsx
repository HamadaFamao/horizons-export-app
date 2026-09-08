import OwnerProfileStats from '@/components/profile/OwnerProfileStats';
import '@/components/profile/owner-profile.css';
// Local presentation fixtures only. No authenticated session or production writes.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import VipBadge from '@/components/VipBadge';
import LevelBadge from '@/components/LevelBadge';
import UserCard from '@/components/UserCard';
import UserCardModal from '@/components/room/UserCardModal';
import PeopleInRoomModal from '@/components/room/PeopleInRoomModal';
import '@/index.css';

const longName = new URLSearchParams(location.search).has('long');
const profile = { id: 'fixture', profile_id: 123456, name: longName ? 'NourHassanAbdelrahmanMohamedAlexandria' : 'Nour Hassan', avatar_url: '/branding/logo-primary.png', is_vip: true, vip_number: 5, vip_until: '2099-01-01', xp: 57000 };
function Preview() {
  const [card, setCard] = useState(false);
  const [people, setPeople] = useState(false);
  return <main className="max-w-3xl mx-auto p-5 space-y-8 bg-slate-50 min-h-screen">
    <h1 className="font-bold text-2xl">Famo identity · local fixtures</h1>
    <section className="flex flex-wrap gap-5 bg-white p-5 rounded-3xl" aria-label="VIP badge collection">
      {[1,2,3,4,5].map(tier => <div key={tier} className="flex flex-col items-center gap-3"><VipBadge tier={tier}/><VipBadge tier={tier} compact/><LevelBadge level={10 * tier} size="sm"/></div>)}
    </section>
    <section className="owner-profile" aria-label="Large wallet values"><OwnerProfileStats profile={{ coins: 49601364, gems: 39150, xp: 398586 }} levelStats={{level:21,progress:0.39,xpInLevel:23586,xpToNext:60000}} onCoins={() => {}} onConvert={() => {}}/></section>
    <div className="flex flex-wrap gap-3"><button className="bg-violet-100 p-3 rounded-xl" onClick={() => setCard(true)}>Room profile preview</button><button className="bg-violet-100 p-3 rounded-xl" onClick={() => setPeople(true)}>Room member list</button></div>
    <div className="max-w-xs"><UserCard profile={profile}/></div>
    <UserCardModal open={card} onClose={() => setCard(false)} selectedUserProfile={profile} selectedUserId="fixture" isSelfCard={true} moderatorsMap={new Map()} FALLBACK_AVATAR="/default-avatar.svg" goToProfilePage={() => setCard(false)} />
    <PeopleInRoomModal isOpen={people} onClose={() => setPeople(false)} people={[{user_id:'fixture', name:profile.name,avatar:profile.avatar_url,support_coins:123456,is_host:true,identity:profile}]} openUserCard={() => {setPeople(false);setCard(true);}}/>
  </main>;
}
createRoot(document.getElementById('root')).render(<BrowserRouter><Preview/></BrowserRouter>);
