import React from 'react';
import { Link } from 'react-router-dom';
import { Flame, Gamepad2, Mic, Radio, CalendarDays, Clapperboard, Trophy, Gift, HeartHandshake, ArrowUpRight, ChevronDown } from 'lucide-react';

const districts = [
  {id:'crush',icon:Flame,title:'Famo Crush',arTitle:'نبض فامو',category:'Private dating game',arCategory:'تعارف بهوية مستقلة',copy:'Playful matching with 100% privacy.',arCopy:'تعارف ممتع بهوية مستقلة وسرية تامة.',photo:'crush',accent:'#ffb8cc'},
  {id:'games',icon:Gamepad2,title:'Games',arTitle:'ألعاب',category:'Play together',arCategory:'نلعب سوا',copy:'A little friendly competition.',arCopy:'منافسة خفيفة تجمعكم.',photo:'gaming',accent:'#bbd4ff'},
  {id:'rooms',icon:Mic,title:'Voice Rooms',arTitle:'غرف صوتية',category:'Conversation',arCategory:'دردشة وونس',copy:'Find your kind of conversation.',arCopy:'كلام يشبهك وناس تسمعك.',photo:'funny',accent:'#e1c9ff'},
  {id:'live',icon:Radio,title:'Live',arTitle:'بث مباشر',category:'Live broadcasting',arCategory:'لحظة بلحظة',copy:'Share a moment as it unfolds.',arCopy:'عيشوا اللحظة مع بعض.',photo:'live',accent:'#ffc1dc'},
  {id:'events',icon:CalendarDays,title:'Events',arTitle:'فعاليات',category:'Community',arCategory:'لمة وحكايات',copy:'Something to look forward to, together.',arCopy:'حاجة حلوة تستنوها سوا.',photo:'music',accent:'#ffdeb7'},
  {id:'studio',icon:Clapperboard,title:'Creator Studio',arTitle:'Creator Studio',category:'Creative workspace',arCategory:'مساحتك الإبداعية',copy:'Your ideas, in every format. Create & share.',arCopy:'أفكارك، بأي شكل. اصنع وشارك محتواك.',photo:'podcast',accent:'#bfe9f3'},
  {id:'championships',icon:Trophy,title:'Championships',arTitle:'بطولات',category:'Competition',arCategory:'روح المنافسة',copy:'Make memories with your team.',arCopy:'لحظات تفتكرها مع فريقك.',photo:'competitions',accent:'#f8dfa2'},
  {id:'rewards',icon:Gift,title:'Rewards',arTitle:'مكافآت',category:'Celebrate',arCategory:'فرحة تستاهلها',copy:'Little reasons to celebrate.',arCopy:'أسباب صغيرة للفرحة.',photo:'showcase-rewards',accent:'#c8eddf'},
  {id:'families',icon:HeartHandshake,title:'Families',arTitle:'عائلات',category:'Belonging',arCategory:'ناسك ومكانك',copy:'A place to feel you belong.',arCopy:'مكان تحس إنه مكانك.',photo:'daily',accent:'#f2c9b6'},
];

// Keep existing destinations and preview disclosures; photography is illustrative.
const destinations = { crush:'/crush', live:'/live', rooms:'/rooms', games:'/rooms', families:'/profile?space=family-hq', studio:'/creator' };
function CardContent({district,arabic,available}) {
  const {icon:Icon,title,arTitle,category,arCategory,copy,arCopy,photo}=district;
  return <>
    <img className="home-showcase-photo" src={`/creator-photos/${photo}.webp`} alt="" width="640" height="480" loading="lazy" decoding="async"/>
    <span className="home-showcase-category"><Icon size={15} aria-hidden="true"/>{arabic?arCategory:category}</span>
    <span className="home-showcase-copy"><span className="home-district-title">{arabic?arTitle:title}</span><span className="home-showcase-subtitle">{arabic?arCopy:copy}</span></span>
    <span className="home-showcase-footer"><small>{available?(district.id==='games'?(arabic?'داخل الغرف':'Inside rooms'):(arabic?'استكشف':'Explore')):(arabic?'نظرة للمستقبل':'Preview')}</small>{available?<ArrowUpRight size={17} aria-hidden="true"/>:<ChevronDown size={17} aria-hidden="true"/>}</span>
  </>;
}
export default function ExploreFamoShowcase({arabic=false,live=false}) {
  return <section className={`home-explore-showcase${live?' home-explore-showcase--live':''}`} dir={arabic?'rtl':'ltr'} aria-label={live?'Explore Famo':'Explore Famo preview'}>
    <header>{!live&&<small>{arabic?'تصور للمستقبل':'Future experience preview'}</small>}<h2>{arabic?'اكتشف Famo':'Explore Famo'}</h2><p>{arabic?'كل طريق فيه حكاية.':'Every path has a story.'}</p></header>
    <div className="home-explore-districts">
      {districts.map(d=>{
        const available=live&&Boolean(destinations[d.id]);
        const props={className:`home-district home-district--${d.id} home-showcase-card`,style:{'--showcase-accent':d.accent}};
        const content=<CardContent district={d} arabic={arabic} available={available}/>;
        return available?<Link key={d.id} {...props} to={destinations[d.id]}><span className="home-showcase-face">{content}</span></Link>:<details key={d.id} {...props}><summary className="home-showcase-face">{content}</summary><p className="home-showcase-preview-note">{arabic?'تصور لتجربة مستقبلية، مش متاحة هنا حاليًا.':'A future experience, not available here yet.'}</p></details>;
      })}
    </div>
  </section>;
}
