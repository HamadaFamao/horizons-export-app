import {HomeEntranceView} from '@/components/home/HomeEntrance';
import {layoutItems} from '@/lib/visualLayout';
import React from 'react';
import {Compass,Mic,BookOpen,Gamepad2,Music,Radio,Utensils,Plane,Sun,Smile,Trophy} from 'lucide-react';
import {HomeShowcaseView} from '@/components/home/ManagedHomeShowcase';
import {CreatorHeroView} from './ManagedCreatorHero';
import {VisualLocationView} from './DisplayLocation';
import {creatorStudios} from '@/lib/creatorStudios';
import '@/pages/creator-studio.css';
import '@/pages/home-experience.css';
const studioIcons={podcast:Mic,story:BookOpen,gaming:Gamepad2,music:Music,live:Radio,cooking:Utensils,travel:Plane,daily:Sun,funny:Smile,competitions:Trophy};

// Render the actual application sections without mounting feeds, editors or navigation effects.
export default function VisualManagementPreview({location,items,arabic=false,onSelect,mobile=false,selectedId,exact=false}){
 items=layoutItems(items).map(item=>mobile?{...item,image_url:item.mobile_image_url||item.image_url,mobile_image_url:null}:item);
 if(!items.length)return <div className="vm-empty">Nothing is currently displayed here. Create a visual to prepare this space.</div>;
 if(location?.key==='home.entrance'||location?.key==='home.moments')return <div className="famo-home"><div className="home-brand-entrance"><HomeEntranceView items={location.key==='home.entrance'?items:[]} ribbonItems={location.key==='home.moments'?items:[]} arabic={arabic} preview onSelect={onSelect}/></div></div>;
 if(location?.key==='home.explore')return <div className={exact?undefined:"vm-real-layout"}><HomeShowcaseView items={items} arabic={arabic} selectedId={selectedId} onSelect={onSelect} preview/></div>;
 const studio=creatorStudios.find(s=>location?.key===`creator.hero.${s.id}`);
 if(studio)return <div className={exact?"creator-entry--studio":"vm-real-layout creator-entry--studio"} dir={arabic?'rtl':'ltr'} onClickCapture={event=>{if(event.target.closest('a'))event.preventDefault();if(onSelect)onSelect(items[0].id);}}><CreatorHeroView item={items[0]} studio={studio} arabic={arabic} Icon={studioIcons[studio.id]||Compass}/></div>;
 return <VisualLocationView items={items} layout={location?.layout} arabic={arabic} preview onSelect={onSelect}/>;
}
