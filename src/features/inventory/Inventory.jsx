import React,{useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {Backpack,Check,Lock,RefreshCw} from 'lucide-react';
import AvatarFrame from '@/features/accessories/AvatarFrame';
import {STORE_COLLECTION} from '@/features/accessories/catalog';
import {createInventoryController} from './adapter';
import './inventory.css';
const labels={frame:['Frames','الإطارات'],badge:['Badges','الشارات'],chat_bubble:['Chat bubbles','فقاعات الدردشة']};
export function EquippedPreview({items=[],arabic=false}){
 const equipped=slot=>items.find(x=>x.slot===slot&&x.equipped&&x.available);
 const frame=equipped('frame'),badge=equipped('badge'),bubble=equipped('chat_bubble');
 const design=frame&&STORE_COLLECTION.find(x=>x.catalog_id===frame.item_id&&x.revision===frame.revision);
 return <section className="bag-preview" aria-label={arabic?'معاينة المظهر المفعّل':'Equipped appearance preview'}>
 <div className="bag-portrait"><AvatarFrame item={design||null}><span className="bag-monogram">f</span></AvatarFrame></div>
 <div><strong>{arabic?'مظهرك':'Your look'}</strong>{badge&&<img className="bag-badge" src={badge.image_url} alt={badge.name}/>}<p>{arabic?'معاينة خاصة — العناصر المفعّلة':'Private preview · Equipped items'}</p>
 <div className={'bag-message'+(bubble?' bag-message--art':'')}>{bubble&&<img src={bubble.image_url} alt=""/>}<span>{arabic?'أهلًا بعالم فامو ✨':'Hello, Famo ✨'}</span></div></div></section>;
}
export function InventoryView({state,onRefresh,onEquip,arabic=false,local=false}){
 const [tab,setTab]=useState('frame'),[now,setNow]=useState(Date.now());
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(id);},[]);
 // Client clock can only hide a stale appearance; server remains the equip authority.
 const items=(state.data?.items||[]).map(x=>({...x,available:x.available&&(!x.expires_at||Date.parse(x.expires_at)>now)}));
 return <main className="famo-bag" dir={arabic?'rtl':'ltr'}>
 <header><div><span className="bag-eyebrow">FAMO COLLECTION</span><h1><Backpack aria-hidden="true"/>{arabic?'حقيبتي':'My Bag'}</h1><p>{arabic?'جوائزك، ولمستك الخاصة.':'Your rewards. Your signature.'}</p></div><button type="button" className="bag-refresh" disabled={state.busy} onClick={onRefresh} aria-label={arabic?'تحديث الحقيبة':'Refresh Bag'}><RefreshCw size={19}/></button></header>
 {local&&<p className="bag-local">LOCAL · {arabic?'عناصر وحسابات تجريبية فقط':'Synthetic items and accounts only'}</p>}
 <p className="bag-notice"><Lock size={15}/>{arabic?'الشراء مغلق لحين اعتماد الأسعار.':'Purchases stay closed until prices are approved.'}</p>
 {state.error?<div role="alert" className="bag-notice">{arabic?'تعذر تأكيد الحقيبة. أعد المحاولة بجلسة صالحة.':'Could not verify your Bag. Retry with a valid session.'}<button type="button" onClick={onRefresh}>{arabic?'إعادة المحاولة':'Retry'}</button></div>:state.loading?<p role="status">{arabic?'جارٍ تحميل الحقيبة…':'Loading your Bag…'}</p>:<>
 <EquippedPreview items={items} arabic={arabic}/>
 <div role="tablist" aria-label={arabic?'أنواع الإكسسوارات':'Accessory types'}>{Object.entries(labels).map(([key,names])=><button key={key} id={'bag-tab-'+key} role="tab" aria-selected={tab===key} aria-controls="bag-panel" onClick={()=>setTab(key)}>{names[arabic?1:0]}</button>)}</div>
 <section id="bag-panel" role="tabpanel" aria-labelledby={'bag-tab-'+tab} className="bag-grid">
 {!items.some(x=>x.slot===tab)&&<p className="bag-empty">{arabic?'لا توجد جوائز من هذا النوع في حقيبتك بعد.':'No rewards of this type in your Bag yet.'}</p>}
 {items.filter(x=>x.slot===tab).map(x=><article key={x.award_id} className={'bag-item'+(x.equipped&&x.available?' bag-item--equipped':'')}>
 <div className="bag-art"><img src={x.image_url} alt="" loading="lazy"/></div><div className="bag-item-copy"><span className="bag-eyebrow">{arabic?'جائزة بطولة':'CHAMPIONSHIP REWARD'}</span><h2>{x.name}</h2>
 <p>{!x.available?(arabic?'منتهي أو غير متاح':'Expired or unavailable'):x.expires_at?(arabic?'حتى ':'Until ')+new Date(x.expires_at).toLocaleDateString(arabic?'ar':'en'):(arabic?'بدون انتهاء':'No expiry')}</p>
 <button type="button" disabled={state.busy||!x.available} onClick={()=>onEquip(x.slot,x.equipped?null:x.award_id)}>{x.equipped&&x.available?<><Check size={16}/>{arabic?'مفعّل · إزالة':'Equipped · Remove'}</>:arabic?'تفعيل':'Equip'}</button></div></article>)}
 </section></>}
 <footer><p>{arabic?'حقيبة الهدايا القابلة للإرسال موجودة داخل الغرف.':'Your sendable Gift Bag remains inside Rooms.'}</p><Link to="/rooms">{arabic?'فتح الغرف':'Open Rooms'}</Link></footer>
 </main>;
}
export default function Inventory({adapter,arabic=false,local=false}){
 const [snapshot,setSnapshot]=useState(null),controller=useRef(null);
 const state=snapshot?.adapter===adapter?snapshot.state:{loading:true,data:null,error:null,busy:false};
 useEffect(()=>{
  const active=createInventoryController(adapter,state=>setSnapshot({adapter,state}));controller.current=active;
  active.read();const refresh=()=>active.read();window.addEventListener('focus',refresh);
  return()=>{window.removeEventListener('focus',refresh);active.dispose();if(controller.current===active)controller.current=null;};
 },[adapter]);
 return <InventoryView state={state} onRefresh={()=>controller.current?.read()} onEquip={(slot,id)=>controller.current?.equip(slot,id)} arabic={arabic} local={local}/>;
}
