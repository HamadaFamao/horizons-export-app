import React,{useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import {ArrowUpRight,ArrowLeft,Lock,Coins,Crown,Gem,Car,Hash,BadgeCheck,X,Sparkles,Trophy} from 'lucide-react';
import AvatarFrame from '../accessories/AvatarFrame';
import {CHAMPIONSHIP_FRAMES,ACCESSORY_COLLECTION,accessoryOffer} from '../accessories/catalog';
import './store.css';
const categories=[
 ['accessories',Gem,'Accessories','الإكسسوارات','Make it yours','تفاصيل تشبهك'],
 ['premium-id',Hash,'Premium ID','Premium ID','A number to remember','رقم يميز حضورك'],
 ['vip',Crown,'VIP','VIP','A little more extraordinary','حضور استثنائي'],
 ['vehicles',Car,'Entrance vehicles','مركبات الدخول','Arrive in your own style','دخول بطريقتك'],
 ['badges',BadgeCheck,'Titles & badges','الألقاب والشارات','Wear your story','خلّي إنجازك ظاهر'],
];
export function AccessoryPrice({item,ar=false}){
 const offer=accessoryOffer(item);
 return <span className={'store-price store-price--'+offer.kind} data-offer={offer.kind}>
 {offer.kind==='reward'?<><Lock size={14}/>Rewards</>:offer.kind==='coins'?<><Coins size={15}/>{offer.price.toLocaleString(ar?'ar':'en')} Coins</>:<><Coins size={15}/>{ar?'السعر قريبًا':'Price coming soon'}</>}
 </span>;
}
export function Storefront({arabic:ar=false,items=ACCESSORY_COLLECTION,premiumIdAvailable=false}){
 const [params,setParams]=useSearchParams(),[selected,setSelected]=useState(null);
 const current=categories.find(c=>c[0]===params.get('category'))||categories[0],filter=params.get('collection')||'all';
 const filtered=items.filter(item=>filter==='all'||(filter==='rewards'?accessoryOffer(item).kind==='reward':item.acquisition==='coins'));
 return <main className="famo-store" dir={ar?'rtl':'ltr'}>
  <Link className="famo-store-back" to="/"><ArrowLeft size={16}/>{ar?'الصفحة الرئيسية':'Back to Home'}</Link>
  <header className="famo-store-hero"><div><span className="store-kicker">FAMO / STORE</span><h1>{ar?'حضورك، بتفاصيلك.':'A little more you.'}</h1><p>{ar?'تفاصيل تختارها. وإنجازات تستحقها.':'Details you choose. Distinctions you earn.'}</p></div><div className="famo-store-hero-art" aria-hidden="true"><AvatarFrame item={CHAMPIONSHIP_FRAMES[0]} animated/><Sparkles size={25}/></div></header>
  <nav className="store-categories" aria-label={ar?'أقسام المتجر':'Store categories'}>{categories.map(([id,Icon,en,arabic,copy,copyAr])=><button key={id} type="button" onClick={()=>setParams({category:id})} aria-current={current[0]===id?'page':undefined}><span className={'store-category-icon store-category-icon--'+id}><Icon size={25}/></span><strong>{ar?arabic:en}</strong><small>{ar?copyAr:copy}</small><ArrowUpRight className="store-category-arrow" size={16}/></button>)}</nav>
  <section className="store-collection" aria-labelledby="store-collection-title">
   <header><div><span className="store-kicker">{ar?'مجموعة فامو':'THE FAMO COLLECTION'}</span><h2 id="store-collection-title">{ar?current[3]:current[2]}</h2></div>{current[0]==='accessories'&&<span className="store-count">{items.length} {ar?'تصميمات':'designs'}</span>}</header>
   {current[0]==='accessories'?<>
    <p className="store-intro">{ar?'إطارات صغيرة بتفاصيل كبيرة. اختار تصميمًا وشوفه عن قرب.':'Small frames. Remarkable details. Pick a design for a closer look.'}</p>
    <div className="store-filters" aria-label={ar?'مجموعات الإكسسوارات':'Accessory collections'}>{[['all','All designs','كل التصميمات'],['rewards','Rewards','الجوائز'],['coins','Coins collection','مجموعة Coins']].map(([id,en,arabic])=><button key={id} type="button" aria-pressed={filter===id} onClick={()=>setParams({category:'accessories',collection:id})}>{ar?arabic:en}</button>)}</div>
    <div className="store-accessories">{filtered.map(item=><button type="button" key={item.id} className={'store-accessory store-accessory--'+item.tone} onClick={()=>setSelected(item)} aria-label={(ar?'معاينة ':'Preview ')+(ar?item.name_ar:item.name)}>
     <span className="store-accessory-stage"><span className="store-edition">{item.acquisition==='reward'?'CHAMPIONSHIP':'FAMO ORIGINAL'}</span><AvatarFrame item={item}/><span className="store-preview-hint">{ar?'معاينة الإطار':'Preview frame'} <ArrowUpRight size={13}/></span></span>
     <span className="store-accessory-meta"><strong>{ar?item.name_ar:item.name}</strong><small>{ar?'إطار البروفايل':'Profile frame'}</small><AccessoryPrice item={item} ar={ar}/></span>
    </button>)}</div>
    <aside className="store-release-note"><Lock size={16}/><p>{ar?'تصميمات قيد التجهيز. عناصر Rewards مخصصة للجوائز عند إعلانها؛ الشراء يبدأ بعد تحديد الأسعار. المعاينة لا تمنح أو تفعّل إطارًا.':'Design collection in preparation. Rewards items are reserved for announced rewards; purchases open once prices are set. Previewing does not grant or equip a frame.'}</p></aside>
   </>:<div className={'store-category-feature store-category-feature--'+current[0]}>
    <div className="store-feature-art" aria-hidden="true">{current[0]==='vip'?<Crown/>:current[0]==='premium-id'?<span className="store-id-sample"># FAMO</span>:current[0]==='vehicles'?<Car/>:<BadgeCheck/>}</div>
    <div><span className="store-kicker">{ar?'تفاصيل تصنع الفرق':'DISTINCTLY YOURS'}</span><h3>{ar?current[5]:current[4]}</h3><p>{current[0]==='vip'?(ar?'اكتشف مستويات VIP ومزاياها في الصفحة المخصصة.':'Explore VIP levels and their benefits on the dedicated page.'):current[0]==='premium-id'&&premiumIdAvailable?(ar?'اكتشف الأرقام المميزة في الصفحة المخصصة.':'Explore distinctive numbers on the dedicated page.'):(ar?'نعمل على تجهيز هذه المجموعة. التفاصيل والتوفر تُعلن هنا عند جاهزيتها.':'This collection is being prepared. Details and availability will appear here when ready.')}</p>
    {current[0]==='premium-id'&&premiumIdAvailable?<Link className="store-primary" to="/premium-id">{ar?'اكتشف الأرقام المميزة':'Explore Premium IDs'}<ArrowUpRight size={17}/></Link>:current[0]==='vip'?<Link className="store-primary" to="/plans">{ar?'اكتشف VIP':'Explore VIP'}<ArrowUpRight size={17}/></Link>:<span className="store-soon"><Lock size={15}/>{ar?'قريبًا':'Coming soon'}</span>}</div>
   </div>}
  </section>
  <Link className="store-championship-link" to="/championships"><Trophy size={24}/><span><strong>{ar?'مكان للأبطال':'Made for memorable moments'}</strong><small>{ar?'اكتشف البطولات والجوائز المعلنة لكل دورة.':'Explore championships and each round’s announced rewards.'}</small></span><ArrowUpRight size={22}/></Link>
  <Dialog.Root open={Boolean(selected)} onOpenChange={open=>{if(!open)setSelected(null);}}><Dialog.Portal><Dialog.Overlay className="store-dialog-overlay"/><Dialog.Content className="store-dialog" dir={ar?'rtl':'ltr'}>
   {selected&&<><Dialog.Close className="store-close" aria-label={ar?'إغلاق':'Close preview'}><X size={20}/></Dialog.Close><span className="store-kicker">FAMO / ACCESSORIES</span><AvatarFrame item={selected} animated/>
    <Dialog.Title>{ar?selected.name_ar:selected.name}</Dialog.Title><Dialog.Description>{ar?'معاينة التصميم؛ الإطار لا يُضاف إلى حسابك هنا.':'Design preview; this does not add the frame to your account.'}</Dialog.Description><AccessoryPrice item={selected} ar={ar}/>
    <p>{selected.acquisition==='reward'?(ar?'حصري للجوائز عند إدراجه رسميًا في جوائز دورة. تابع تفاصيل الجوائز المعلنة.':'Reserved for rewards when officially included in a round. Check its announced reward details.'):(ar?'السعر وموعد إتاحة الشراء لم يُحددا بعد.':'Price and purchase availability have not been set yet.')}</p>
    <Dialog.Close className="store-primary">{ar?'تم':'Done'}</Dialog.Close></>}
   </Dialog.Content></Dialog.Portal></Dialog.Root>
 </main>;
}
export default function StorePage({premiumIdAvailable=false}){const {i18n}=useTranslation();return <Storefront premiumIdAvailable={premiumIdAvailable} arabic={i18n.language?.startsWith('ar')}/>;}
