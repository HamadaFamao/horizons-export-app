import React from 'react';
import { Link } from 'react-router-dom';
import { Gamepad2, Mic, Radio, CalendarDays, Clapperboard, Trophy, Gift, HeartHandshake } from 'lucide-react';

const districts = [
  ['games', Gamepad2, 'Games', 'ألعاب', 'A little friendly competition.', 'منافسة خفيفة تجمعكم.'],
  ['rooms', Mic, 'Voice Rooms', 'غرف صوتية', 'Find your kind of conversation.', 'كلام يشبهك وناس تسمعك.'],
  ['live', Radio, 'Live', 'بث مباشر', 'Share a moment as it unfolds.', 'عيشوا اللحظة مع بعض.'],
  ['events', CalendarDays, 'Events', 'فعاليات', 'Something to look forward to, together.', 'حاجة حلوة تستنوها سوا.'],
  ['studio', Clapperboard, 'Creator Studio', 'Creator Studio', 'A future space for your ideas.', 'مساحة جاية لأفكارك.'],
  ['championships', Trophy, 'Championships', 'بطولات', 'Make memories with your team.', 'لحظات تفتكرها مع فريقك.'],
  ['rewards', Gift, 'Rewards', 'مكافآت', 'Little reasons to celebrate.', 'أسباب صغيرة للفرحة.'],
  ['families', HeartHandshake, 'Families', 'عائلات', 'A place to feel you belong.', 'مكان تحس إنه مكانك.'],
];

// Only existing destinations are linked. Future experiences have explicit previews.
const destinations = { rooms: '/rooms', games: '/rooms', families: '/profile?space=family-hq', studio: '/creator' };
export default function ExploreFamoShowcase({ arabic = false, live = false }) {
  return <section className={`home-explore-showcase${live ? ' home-explore-showcase--live' : ''}`} dir={arabic ? 'rtl' : 'ltr'} aria-label={live ? 'Explore Famo' : 'Explore Famo preview'}>
    <header>{!live && <small>{arabic ? 'تصور للمستقبل' : 'Future experience preview'}</small>}
      <h2>{arabic ? 'اكتشف Famo' : 'Explore Famo'}</h2>
      <p>{arabic ? 'كل طريق فيه حكاية.' : 'Every path has a story.'}</p>
    </header>
    <div className="home-explore-districts">
      {districts.map(([id, Icon, title, arTitle, copy, arCopy]) => {
        const className = `home-district home-district--${id}`;
        const identity = <><Icon size={27} aria-hidden="true" /><span className="home-district-title">{arabic ? arTitle : title}</span></>;
        if (live && destinations[id]) return <Link key={id} className={className} to={destinations[id]}>
          {identity}<small>{id === 'studio' ? (arabic ? 'ابدأ فكرتك' : 'Start creating') : id === 'games' ? (arabic ? 'داخل الغرف' : 'Inside rooms') : id === 'families' ? (arabic ? 'أدوات عائلتك' : 'Your family tools') : (arabic ? 'ادخل واكتشف' : 'Find a conversation')}</small>
        </Link>;
        return <details key={id} className={className}>
          <summary>{identity}<small>{arabic ? 'نظرة للمستقبل' : 'Preview'}</small></summary>
          <p>{arabic ? arCopy : copy}</p>
          <small>{arabic ? 'تصور لتجربة مستقبلية، مش متاحة هنا حاليًا.' : 'A future experience, not available here yet.'}</small>
        </details>;
      })}
    </div>
  </section>;
}
