import {homeLiveDestination} from '@/lib/broadcastEntry';
import useClassicLiveEligibility from '@/hooks/useClassicLiveEligibility';
import {layoutClass,layoutItems} from '@/lib/visualLayout';
import '@/components/visual/visual-layout.css';
import React,{useEffect,useRef} from 'react';
import {Link} from 'react-router-dom';
import {Gamepad2,Mic,Radio,CalendarDays,Clapperboard,Trophy,Gift,HeartHandshake,ArrowUpRight,Compass} from 'lucide-react';
import useDisplayLocation from '@/hooks/useDisplayLocation';
import {visualDestination,visualText} from '@/lib/visualContent';
import './managed-showcase.css';
const icons={games:Gamepad2,rooms:Mic,live:Radio,events:CalendarDays,studio:Clapperboard,championships:Trophy,rewards:Gift,families:HeartHandshake};
export default function ManagedHomeShowcase({arabic=false}){
 const {classicEligible:qaLive}=useClassicLiveEligibility();
 const {items}=useDisplayLocation('home.explore');
 return <HomeShowcaseView items={items} arabic={arabic} qaLive={qaLive}/>;
}
export function HomeShowcaseView({items,arabic=false,onSelect,selectedId,preview=false,qaLive=false}){
 items=layoutItems(items);
 const row=useRef(null);
 useEffect(()=>{if(!selectedId||!row.current)return;const card=[...row.current.children].find(x=>x.dataset.visualId===selectedId);if(card){const r=row.current.getBoundingClientRect(),c=card.getBoundingClientRect();row.current.scrollLeft+=c.left-r.left-(r.width-c.width)/2;}},[selectedId]);
 if(!items.length)return null;
 return <section className="home-explore-showcase home-explore-showcase--live" dir={arabic?'rtl':'ltr'} aria-label="Explore Famo"><header><h2>{arabic?'اكتشف Famo':'Explore Famo'}</h2><p>{arabic?'كل طريق فيه حكاية.':'Every path has a story.'}</p></header><div className="home-explore-districts" ref={row}>
 {items.map(item=>{const Icon=icons[item.key]||Compass,href=item.key==='championships'?'/championships':homeLiveDestination(item,visualDestination(item.destination),qaLive),photo=Boolean(item.image_url),cta=item.key==='live'?(arabic?'شاهد البث':'Watch Live'):visualText(item,'cta',arabic);
 const props={'data-visual-id':item.id,className:`home-district home-district--${icons[item.key]?item.key:'studio'}${photo?' home-creator-destination managed-destination-photo':''}${layoutClass(item)}`,style:{'--visual-accent':item.accent},key:item.id};
 const identity=<>{photo&&<picture>{item.mobile_image_url&&<source media="(max-width:640px)" srcSet={item.mobile_image_url}/>}<img className="home-creator-destination__photo" src={item.image_url} alt={item.alt||''} width="960" height="720" loading="lazy" decoding="async"/></picture>}{photo?<><span className="home-creator-destination__eyebrow"><Icon size={15}/>{cta}</span><span className="home-creator-destination__copy"><span className="home-district-title">{visualText(item,'title',arabic)}</span><small>{visualText(item,'description',arabic)}</small></span><ArrowUpRight className="home-creator-destination__arrow" size={19}/></>:<><Icon size={27}/><span className="home-district-title">{visualText(item,'title',arabic)}</span><small>{cta}</small></>}</>;
 if(preview&&!onSelect)return <article {...props} key={item.id}>{identity}</article>;
 if(onSelect)return <button {...props} key={item.id} data-visual-id={item.id} type="button" aria-pressed={selectedId?item.id===selectedId:undefined} aria-label={`Edit ${visualText(item,'title',arabic)}`} onClick={()=>onSelect(item.id)}>{identity}</button>;
 if(href)return href.startsWith('/')?<Link {...props} to={href}>{identity}</Link>:<a {...props} href={href} target="_blank" rel="noopener noreferrer">{identity}</a>;
 return <details {...props} key={item.id}><summary>{identity}</summary><p>{visualText(item,'description',arabic)}</p><small>{arabic?'تصور لتجربة مستقبلية، مش متاحة هنا حاليًا.':'A future experience, not available here yet.'}</small></details>;
 })}</div></section>;
}
