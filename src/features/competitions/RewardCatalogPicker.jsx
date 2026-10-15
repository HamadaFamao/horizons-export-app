import React,{useState} from 'react';
import {safeArtwork} from './model';
import {STORE_COLLECTION} from '../accessories/catalog';
// Only enrich a server-authorized catalog row with matching immutable design metadata.
export function catalogPresentation(row){const design=STORE_COLLECTION.find(x=>x.catalog_id===row.id&&x.revision===row.revision&&x.kind===row.kind);return {...design,...row,image_url:row.image_url||design?.image_url};}
export default function RewardCatalogPicker({catalog,kind,value,onChange,label,ar,disabled}){
 const [filter,setFilter]=useState('all');const items=catalog.filter(x=>x.kind===kind).map(catalogPresentation);
 const selected=items.find(x=>x.id===value);
 return <div className="champ-catalog-picker"><label>{ar?'عنصر الكتالوج':'Catalog item'}<select disabled={disabled} aria-label={'Catalog item '+label} value={value||''} onChange={e=>onChange(items.find(x=>x.id===e.target.value))}><option value="">{ar?'اختر عنصرًا':'Choose an item'}</option>{items.map(item=><option key={item.id} value={item.id}>{ar?item.name_ar||item.name:item.name}</option>)}</select></label>
 <div className="champ-catalog-filters" aria-label="Reward collection">{[['all','All','الكل'],['reward','Rewards','الجوائز'],['vip','VIP exclusive','حصري VIP'],['coins','For sale','للبيع']].map(([id,en,arabic])=><button type="button" key={id} disabled={disabled} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{ar?arabic:en}</button>)}</div>
 <div className="champ-catalog-grid">{items.filter(x=>filter==='all'||x.acquisition===filter).map(item=><button type="button" disabled={disabled} key={item.id} aria-pressed={value===item.id} onClick={()=>onChange(item)}><img src={safeArtwork(item.image_url)||'/default-avatar.svg'} alt="" loading="lazy"/><strong>{ar?item.name_ar||item.name:item.name}</strong><small>{item.subtype==='chat_bubble'?'Chat bubble':item.subtype==='avatar_frame'?'Frame':item.kind==='title_badge'?'Badge':item.kind==='vehicle'?'Vehicle':'Accessory'}</small><small>{item.acquisition==='reward'?'Rewards':item.acquisition==='vip'?'VIP exclusive':item.acquisition==='coins'?(ar?'السعر لم يُحدد':'Price not set'):''}</small></button>)}</div>
 {selected&&<p className="champ-muted">{ar?'نسخة العنصر المحفوظة: ':'Pinned item revision: '}{selected.revision}</p>}</div>;
}
