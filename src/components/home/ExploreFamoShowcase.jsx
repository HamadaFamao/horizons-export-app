import React from 'react';
import { Link } from 'react-router-dom';
import { Gamepad2, Mic, Radio, CalendarDays, Clapperboard, Trophy, Gift, HeartHandshake, ArrowUpRight } from 'lucide-react';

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
const destinations = { championships: '/championships', rooms: '/rooms', games: '/rooms', families: '/profile?space=family-hq', studio: '/creator' };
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
        if (live && id === 'studio') return <Link key={id} className={`${className} home-creator-destination`} to={destinations[id]}>
          <img className="home-creator-destination__photo" src="/creator-photos/podcast.webp" alt="" width="960" height="720" loading="lazy" decoding="async"/>
          <span className="home-creator-destination__eyebrow"><Clapperboard size={15} aria-hidden="true"/>{arabic ? 'مساحتك لصناعة المحتوى' : 'YOUR CREATIVE WORKSPACE'}</span>
          <span className="home-creator-destination__copy"><span className="home-district-title">Creator Studio</span><small>{arabic ? 'أفكارك، بأي شكل. اصنع وشارك محتواك.' : 'Your ideas, in every format. Create & share.'}</small></span>
          <ArrowUpRight className="home-creator-destination__arrow" size={19} aria-hidden="true"/>
        </Link>;
        if (live && destinations[id]) return <Link key={id} className={className} to={destinations[id]}>
          {identity}<small>{id === 'championships' ? (arabic ? 'اكتشف البطولات' : 'Explore championships') : id === 'games' ? (arabic ? 'داخل الغرف' : 'Inside rooms') : id === 'families' ? (arabic ? 'أدوات عائلتك' : 'Your family tools') : (arabic ? 'ادخل واكتشف' : 'Find a conversation')}</small>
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
