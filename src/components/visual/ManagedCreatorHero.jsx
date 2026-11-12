import {layoutClass,layoutItems} from '@/lib/visualLayout';
import '@/components/visual/visual-layout.css';
import React from 'react';
import {Link} from 'react-router-dom';
import {ArrowUpRight} from 'lucide-react';
import useDisplayLocation from '@/hooks/useDisplayLocation';
import {visualText,visualDestination} from '@/lib/visualContent';
import {VisualImage} from './DisplayLocation';
export default function ManagedCreatorHero({studio,active,arabic,Icon,onStart}){
 const {items}=useDisplayLocation(`creator.hero.${studio.id}`,active),item=layoutItems(items)[0];
 return <CreatorHeroView item={item} studio={studio} arabic={arabic} Icon={Icon} onStart={onStart}/>;
}
export function CreatorHeroView({item,studio,arabic,Icon,onStart=()=>{}}){
 if(!item)return null;
 if(!layoutItems([item]).length)return null;
 const href=visualDestination(item.destination),label=<>{visualText(item,'cta',arabic)}<ArrowUpRight size={17}/></>;
 return <div className={"creator-photo"+layoutClass(item)} style={{'--studio-accent':item.accent||studio.color}}><VisualImage item={item} width="960" height="720" loading="eager"/>
 <div className="creator-photo-copy"><span><Icon size={18} aria-hidden="true"/>{arabic?studio.ar:studio.en}</span><h2>{visualText(item,'title',arabic)}</h2><p>{visualText(item,'description',arabic)}</p>
 {href?href.startsWith('/')?<Link className="creator-start" to={href}>{label}</Link>:<a className="creator-start" href={href} target="_blank" rel="noopener noreferrer">{label}</a>:<button type="button" className="creator-start" aria-controls={`workspace-${studio.id}`} onClick={()=>onStart(studio.id)}>{label}</button>}
 </div></div>;
}
