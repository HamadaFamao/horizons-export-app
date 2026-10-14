import React from 'react';
import {frameForRank} from './catalog';
import './accessories.css';
export default function AvatarFrame({rank=1,item=frameForRank(rank),children,animated=false,compact=false}){
 if(!item)return children;
 return <span className={'famo-avatar-frame famo-avatar-frame--'+item.tone+(animated?' famo-avatar-frame--animated':'')+(compact?' famo-avatar-frame--compact':'')} data-frame={item.id}>
  <span className="famo-avatar-frame__portrait">{children || <span className="famo-frame-silhouette" aria-hidden="true">f</span>}</span>
  <img className="famo-avatar-frame__art" src={item.image_url} alt="" aria-hidden="true" draggable="false"/>
 </span>;
}
