import React from 'react';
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

// Local design preparation only: no implied availability, routes or activity.
// Not mounted by HomePage until the corresponding destinations are approved.
export default function ExploreFamoShowcase({ arabic = false }) {
  return <section className="home-explore-showcase" dir={arabic ? 'rtl' : 'ltr'} aria-label="Explore Famo preview">
    <header><small>{arabic ? 'تصور للمستقبل' : 'Future experience preview'}</small>
      <h2>{arabic ? 'اكتشف عالم Famo' : 'Find your corner of Famo'}</h2>
      <p>{arabic ? 'ناس، حكايات، وحاجات تحب تعملها سوا.' : 'People, stories and things you will love doing together.'}</p>
    </header>
    <div className="home-explore-districts">
      {districts.map(([id, Icon, title, arTitle, copy, arCopy]) => <article key={id} className={`home-district home-district--${id}`}>
        <Icon size={27} aria-hidden="true" />
        <h3>{arabic ? arTitle : title}</h3><p>{arabic ? arCopy : copy}</p>
        <small>{arabic ? 'تصميم مبدئي' : 'Design preview'}</small>
      </article>)}
    </div>
  </section>;
}
