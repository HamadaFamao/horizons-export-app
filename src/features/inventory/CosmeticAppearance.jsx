import React from 'react';import {STORE_COLLECTION} from '@/features/accessories/catalog';import './appearance.css';
// Only the pinned design library is renderable; no arbitrary CSS/HTML or external image from a message.
export function cosmeticDesign(item,subtype){return item&&STORE_COLLECTION.find(x=>x.catalog_id===item.item_id&&x.revision===item.revision&&x.subtype===subtype);}
export function CosmeticAvatar({appearance,children,compact=false}){
 const item=cosmeticDesign(appearance?.frame,'avatar_frame');
 return item?<span className={'cosmetic-avatar'+(compact?' cosmetic-avatar--compact':'')} data-cosmetic-frame={item.id}>{children}<img className="cosmetic-frame-art" src={item.image_url} alt="" aria-hidden="true"/></span>:children;
}
export function CosmeticBadge({appearance}){const item=cosmeticDesign(appearance?.badge,'badge');return item?<img className="cosmetic-badge" src={item.image_url} alt={item.name} title={item.name} data-cosmetic-badge={item.id}/>:null;}
export function bubbleStyle(appearance){const x=cosmeticDesign(appearance?.chat_bubble,'chat_bubble');return x?{'data-cosmetic-bubble':x.id}:{};}
