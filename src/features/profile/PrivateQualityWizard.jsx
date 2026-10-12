import React,{useEffect,useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Camera,Loader2} from 'lucide-react';
import {useAuth} from '@/contexts/AuthContext';
export default function PrivateQualityWizard({status,onComplete,onLater,profileAdapter:api}){
 const {i18n}=useTranslation(),ar=i18n.language.startsWith('ar'),{signOut}=useAuth();
 const saved=api.draft.read(),[draft,setDraft]=useState(()=>saved||{name:status.name||'',file:null,command:null});
 const [head,setHead]=useState(status.avatar),[busy,setBusy]=useState(false),[error,setError]=useState(''),[accepted,setAccepted]=useState(''),[preview,setPreview]=useState('');
 const active=useRef(true),operation=useRef(null);
 const valid=()=>active.current&&api.draft.active();
 const write=value=>{api.draft.write(value);setDraft(value);};
 useEffect(()=>{active.current=true;return()=>{active.current=false;operation.current?.abort();};},[]);
 useEffect(()=>{
  if(!draft.file){setPreview('');return;}
  const url=URL.createObjectURL(draft.file);setPreview(url);return()=>URL.revokeObjectURL(url);
 },[draft.file]);
 useEffect(()=>{
  setAccepted('');if(!head?.asset_id)return;
  const controller=new AbortController();let url;
  api.image(head.asset_id,{signal:controller.signal}).then(blob=>{
   if(!valid()||controller.signal.aborted)return;url=URL.createObjectURL(blob);setAccepted(url);
  }).catch(()=>{});return()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
  // API identity is fixed for this verified session lease.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[head?.asset_id,api]);
 async function run(kind){
  if(operation.current||!valid())return;
  if(kind==='save'&&!draft.name.trim()){setError(ar?'ضيف اسمك الأول.':'Add your display name.');return;}
  const controller=new AbortController();operation.current=controller;setBusy(true);setError('');
  let next=draft;
  try{
   if(kind==='save'){await api.saveName(draft.name,{signal:controller.signal});if(!valid())return;}
   if(kind==='delete'||draft.file){
    const mutation=kind==='delete'?'delete':'upload';
    const command=draft.command?.kind===mutation?draft.command:{kind:mutation,file:mutation==='upload'?draft.file:null,key:crypto.randomUUID(),revision:head?.revision};
    next={...draft,command};write(next);
    await api.mutate(command,{signal:controller.signal});if(!valid())return;
    next={...next,file:null,command:null};write(next);
   }
   const result=await api.readStatus({signal:controller.signal});if(!valid())return;setHead(result.avatar);
   if(kind==='save'){
    if(!result.complete)throw Error('incomplete');
    api.draft.discard();await onComplete();
   }
  }catch(e){
   if(!valid()||controller.signal.aborted)return;
   if(e.status===409){
    write({...next,command:null});
    try{const fresh=await api.readStatus({signal:controller.signal});if(valid())setHead(fresh.avatar);}catch{/* remain unavailable; retry is explicit */}
   }
   if(valid())setError(e.status===409?(ar?'الصورة اتغيّرت من مكان تاني. راجعها وحاول تاني.':'Your photo changed elsewhere. Review it and try again.'):
    e.message==='incomplete'?(ar?'ضيف صورة معتمدة علشان نكمّل.':'Add an accepted photo to continue.'):
    (ar?'ما قدرناش نأكد التغيير. حاول تاني للتحقق من النتيجة.':'We could not confirm the change. Try again to check its status.'));
  }finally{if(valid()){operation.current=null;setBusy(false);}}
 }
 const image=preview||accepted;
 return <main dir={ar?'rtl':'ltr'} className="min-h-[100dvh] bg-gradient-to-br from-rose-50 via-white to-sky-50 px-4 py-8 grid place-items-center">
  <section aria-labelledby="quality-title" className="w-full max-w-md rounded-3xl border bg-white p-5 sm:p-8 shadow-xl shadow-rose-100/40">
   <img src="/branding/logo-primary.png" alt="Famo" className="h-20 w-20 object-contain mx-auto"/>
   <h1 id="quality-title" className="mt-5 text-3xl font-bold text-slate-900">{ar?'أهلًا بيك في Famo':'Welcome to Famo'}</h1>
   <p className="mt-3 text-slate-600">{ar?'كمّل اسمك وصورتك. خصوصية صورتك هتفضل حسب إعداداتك.':'Complete your name and photo. Your photo keeps your privacy settings.'}</p>
   <form onSubmit={e=>{e.preventDefault();run('save');}} className="mt-6 space-y-5">
    <label className="flex items-center gap-4 min-h-28 rounded-2xl border border-dashed border-rose-200 bg-rose-50/50 p-4 cursor-pointer focus-within:ring-2 focus-within:ring-rose-500">
     {image?<img src={image} alt={ar?'صورتك':'Your photo'} className="h-20 w-20 shrink-0 rounded-2xl object-cover"/>:<Camera aria-hidden="true" className="h-12 w-12 shrink-0 text-rose-500"/>}
     <span className="text-rose-700">{head?.asset_id||draft.file?(ar?'غيّر الصورة':'Change photo'):(ar?'اختار صورتك':'Upload photo')}</span>
     <input aria-label={ar?'اختار الصورة':'Choose photo'} className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
      onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;
       if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2*1024*1024){setError(ar?'اختار JPG أو PNG أو WebP بحد أقصى 2 MB.':'Choose JPG, PNG or WebP up to 2 MB.');return;}
       write({...draft,file,command:null});setError('');}}/>
    </label>
    {draft.file&&<p role="status" className="text-sm text-slate-600">{ar?'صورة مختارة — لسه ما اتحفظتش':'Selected photo — not saved yet'}</p>}
    <div className="flex flex-wrap gap-3">
     {draft.file&&<button type="button" disabled={busy} onClick={()=>write({...draft,file:null,command:null})} className="min-h-11 underline">{ar?'إلغاء الاختيار':'Cancel selected photo'}</button>}
     {head?.asset_id&&<button type="button" disabled={busy} onClick={()=>run('delete')} className="min-h-11 text-rose-700 underline">{ar?'حذف الصورة الخاصة':'Remove private photo'}</button>}
    </div>
    <label className="block font-medium text-slate-700">{ar?'الاسم اللي أصحابك هيشوفوه':'Display name'}
     <input autoComplete="nickname" required maxLength={120} value={draft.name} disabled={busy} onChange={e=>write({...draft,name:e.target.value})} className="mt-2 w-full rounded-xl border px-4 py-3 text-base"/></label>
    <p aria-label="Profile quality" className="text-sm text-slate-500">{head?.profile_complete?(ar?'البروفايل المحفوظ مكتمل':'Saved profile complete'):(ar?'البروفايل المحفوظ غير مكتمل':'Saved profile incomplete')}</p>
    {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
    <button disabled={busy} className="flex w-full min-h-12 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-white disabled:opacity-60">{busy&&<Loader2 size={18} className="animate-spin"/>}{ar?'احفظ وكمّل':'Save and continue'}</button>
    {onLater&&<button type="button" disabled={busy} onClick={onLater} className="min-h-12 w-full underline">{ar?'لاحقًا':'Later — keep browsing'}</button>}
   </form><button onClick={signOut} className="mt-4 min-h-11 w-full text-sm underline text-slate-500">{ar?'تسجيل الخروج':'Sign out'}</button>
  </section>
 </main>;
}
