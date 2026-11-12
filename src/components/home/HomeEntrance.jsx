import React from 'react';
import {Search,PenSquare} from 'lucide-react';
import useDisplayLocation from '@/hooks/useDisplayLocation';
import {homeEntranceCopy,homeManagedMoments} from '@/lib/homeEntrance';
import {LiveRibbon} from './HomeDiscovery';
export default function HomeEntrance({arabic=false,moments,onSearch,onCreate}){
 const welcome=useDisplayLocation('home.entrance'),ribbon=useDisplayLocation('home.moments');
 return <HomeEntranceView items={welcome.items} ribbonItems={ribbon.items} moments={moments} arabic={arabic} onSearch={onSearch} onCreate={onCreate}/>;
}
export function HomeEntranceView({items=[],ribbonItems=[],moments,arabic=false,onSearch,onCreate,onSelect,preview=false}){
 const copy=homeEntranceCopy(items,arabic),managed=homeManagedMoments(ribbonItems,arabic);
 return <><div className="home-toolbar" onClick={preview&&onSelect?()=>copy.id&&onSelect(copy.id):undefined}>
 <div><p className="home-brand-kicker">{copy.kicker}</p><h1>{copy.title}</h1><p className="home-brand-copy">{copy.description}</p></div>
 <div className="home-toolbar__actions"><button className="home-icon" disabled={preview} onClick={onSearch} aria-label={arabic?'ابحث في Famo':'Search Famo'}><Search size={22}/></button><button className="home-create" disabled={preview} onClick={onCreate} aria-label={arabic?'بوست جديد':'New Post'}><PenSquare size={19} aria-hidden="true"/><span>{arabic?'بوست جديد':'New Post'}</span></button></div></div>
 <div className="home-ribbon-band"><LiveRibbon moments={moments} managedItems={managed} arabic={arabic} preview={preview} onSelect={onSelect}/></div></>;
}
