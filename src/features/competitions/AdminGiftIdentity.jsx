import React,{useState} from 'react';
import {Gift,Coins} from 'lucide-react';
import {useCompetition} from './CompetitionContext';
import {safeArtwork} from './model';
import './competition-admin-details.css';
export function giftPrice(gift,ar=false){
 return Number.isSafeInteger(gift?.cost)&&gift.cost>=0 ? gift.cost.toLocaleString(ar?'ar':'en')+' Coins' : (ar?'السعر غير متاح':'Price unavailable');
}
export function giftOption(gift,ar=false){return (ar?gift.name_ar||gift.name_en:gift.name_en)+' · '+giftPrice(gift,ar);}
export default function AdminGiftIdentity({gift}){
 const{arabic:ar}=useCompetition();const [failed,setFailed]=useState(null);if(!gift)return null;
 const src=safeArtwork(gift.icon_url),name=ar?gift.name_ar||gift.name_en:gift.name_en;
 return <span className="champ-gift-identity">
  <span className="champ-admin-gift-image">{src&&failed!==src?<img src={src} alt={name} loading="lazy" onError={()=>setFailed(src)}/>:<Gift size={29} aria-label={ar?'صورة الهدية غير متاحة':'Gift artwork unavailable'}/>}</span>
  <span className="champ-admin-gift-copy"><strong>{name}</strong><span className="champ-admin-gift-price"><Coins size={14} aria-hidden="true"/>{giftPrice(gift,ar)}</span>{!gift.is_active&&<small>{ar?'غير نشطة':'Inactive'}</small>}</span>
 </span>;
}
