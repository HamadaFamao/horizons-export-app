import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {useCompetition} from './CompetitionContext';
import {createIdentityOwnerAPI} from './identity-owner-api';
export default function CompetitionIdentitySettings(){
 const {session}=useAuth(),{arabic:ar,adapter}=useCompetition();
 const [open,setOpen]=useState(false);
 if(!session?.access_token||!adapter.liveIdentities)return null;
 return <details className="champ-info" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>{ar?'اسمي وصورتي في الترتيب':'My leaderboard name & photo'}<span aria-hidden="true">+</span></summary>
  {open&&<IdentitySession session={session} ar={ar}/>}
 </details>;
}
function IdentitySession({session,ar}){
 const token=session.access_token,userId=session.user.id,owner=useMemo(()=>({token,userId}),[token,userId]);
 const book=useRef({owner:null,session:null,draft:null,lease:null});
 if(book.current.owner!==owner){
  if(book.current.owner?.userId!==userId){book.current.session=null;book.current.draft=null;}
  book.current.owner=owner;book.current.lease=null;
 }
 const [state,setState]=useState(null),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  let alive=true;const controller=new AbortController();
  const denied=()=>{if(book.current.owner===owner){book.current.draft=null;book.current.lease=null;setState({owner,error:true});}};
  const api=createIdentityOwnerAPI({accessToken:token,viewerId:userId,onDenied:denied});
  api.read({signal:controller.signal}).then(status=>{
   if(!alive||book.current.owner!==owner)return;
   if(book.current.session!==status.session_id)book.current.draft=null;
   book.current.session=status.session_id;
   const lease={active:()=>book.current.owner===owner&&book.current.lease===lease,
    read:()=>book.current.draft,write:value=>{if(lease.active())book.current.draft=value;}};
   book.current.lease=lease;setState({owner,api,status,lease});
  }).catch(e=>{if(alive&&book.current.owner===owner&&e.name!=='AbortError')setState({owner,error:true});});
  return()=>{alive=false;controller.abort();};
 },[owner,token,userId,attempt]);
 if(state?.owner!==owner||!state.api)return <div className="champ-info-body" role="status">{state?.owner===owner&&state.error?<>{ar?'تعذّر التحقق من إعداداتك.':'Your settings could not be verified.'} <button className="underline min-h-11" onClick={()=>setAttempt(n=>n+1)}>{ar?'حاول تاني':'Try again'}</button></>:ar?'جاري التحقق…':'Verifying…'}</div>;
 return <IdentityForm key={token} {...state} ar={ar}/>;
}
function IdentityForm({api,status,lease,ar}){
 const saved=lease.read(),[draft,setDraft]=useState(()=>saved||{audience:status.settings.audience,display:status.settings.display,file:null,command:null});
 const [head,setHead]=useState(status.avatar),[preview,setPreview]=useState(''),[notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const operation=useRef(null),alive=useRef(true),valid=()=>alive.current&&lease.active();
 const write=next=>{if(valid()){lease.write(next);setDraft(next);setNotice('');}};
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;operation.current?.abort();};},[]);
 useEffect(()=>{
  const controller=new AbortController();let url;setPreview('');
  if(draft.file){url=URL.createObjectURL(draft.file);setPreview(url);}
  else if(head.asset_id)api.image(head.asset_id,{signal:controller.signal}).then(blob=>{if(valid()&&!controller.signal.aborted){url=URL.createObjectURL(blob);setPreview(url);}}).catch(()=>{});
  return()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
 },[draft.file,head.asset_id,api,lease]);
 async function run(kind){
  if(operation.current||!valid())return;
  const controller=new AbortController();operation.current=controller;setBusy(true);setError('');setNotice('');
  let next=draft;
  try{
   if(kind==='save'){await api.privacy({audience:draft.audience,display:draft.display},{signal:controller.signal});if(!valid())return;}
   if(kind==='delete'||draft.file){
    const mutation=kind==='delete'?'delete':'upload',command=draft.command?.kind===mutation?draft.command:{kind:mutation,file:mutation==='upload'?draft.file:null,key:crypto.randomUUID(),revision:head.revision};
    next={...draft,command};write(next);
    await api.mutate(command,{signal:controller.signal});if(!valid())return;
    next={...next,file:null,command:null};write(next);
   }
   const fresh=await api.read({signal:controller.signal});if(!valid())return;
   setHead(fresh.avatar);setNotice(ar?'اتحفظت إعدادات ظهورك. الترتيب هيتحدّث تلقائيًا.':'Your display settings are saved. The leaderboard refreshes automatically.');
  }catch(e){
   if(!valid()||controller.signal.aborted)return;
   if(e.status===409){write({...next,command:null});try{const fresh=await api.read({signal:controller.signal});if(valid())setHead(fresh.avatar);}catch{}}
   if(valid())setError(e.status===409?(ar?'طلب الصورة لم يعد صالحًا أو النسخة اتغيّرت. راجع اختيارك وحاول تاني.':'The photo request expired or its version changed. Review your selection and retry.'):(ar?'لم نقدر نؤكد الحفظ. حاول تاني بنفس الاختيار.':'We could not confirm the save. Retry with the same selection.'));
  }finally{if(valid()){operation.current=null;setBusy(false);}}
 }
 return <div className="champ-info-body"><p>{ar?'اسمك وصورتك يظهروا حسب اختيارك، مع احترام الحظر وخصوصية البروفايل. النقاط والترتيب لا يتغيروا.':'Your name and photo follow your choice, blocks and profile privacy. Scores and ranks stay the same.'}</p>
  <form onSubmit={e=>{e.preventDefault();run('save');}} className="grid gap-4 mt-4">
   <label className="grid gap-2">{ar?'مين يشوف اسمي وصورتي؟':'Who can see my name and photo?'}<select className="w-full min-h-12 rounded-xl border p-3 bg-white" disabled={busy} value={draft.audience} onChange={e=>write({...draft,audience:e.target.value})}>
    {['nobody','friends','mutual','everyone'].map((value,i)=><option key={value} value={value}>{(ar?['أنا فقط','الأصدقاء','الأصدقاء المشتركون','الكل']:['Only me','Friends','Mutual friends','Everyone'])[i]}</option>)}
   </select></label>
   <p className="text-sm text-slate-500">{ar?'الأصدقاء: متابعة متبادلة. المشتركون: شخص ثالث صديق للطرفين.':'Friends follow each other. Mutual friends have a third friend in common.'}</p>
   <label className="flex gap-3 items-center min-h-11"><input type="checkbox" disabled={busy} checked={draft.display==='full'} onChange={e=>write({...draft,display:e.target.checked?'full':'hidden'})}/>{ar?'إظهار اسمي وصورتي للجمهور المختار':'Show my name and photo to the selected audience'}</label>
   <label className="grid gap-3 p-4 border border-dashed rounded-2xl">{preview&&<img src={preview} alt={ar?'صورتك الخاصة':'Your private photo'} className="w-20 h-20 rounded-full object-cover"/>}
    <span>{ar?'الصورة الخاصة للترتيب':'Private leaderboard photo'}</span><input aria-label={ar?'اختيار صورة خاصة':'Choose private photo'} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} className="w-full min-w-0 text-sm" onChange={e=>{
     const file=e.target.files?.[0];e.target.value='';if(!file)return;
     if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2097152){setError(ar?'اختار PNG أو JPG أو WebP بحد أقصى 2 MB.':'Choose PNG, JPG or WebP up to 2 MB.');return;}
     setError('');write({...draft,file,command:null});
    }}/>
   </label>
   {draft.file&&<p role="status">{ar?'الصورة مختارة ولسه ما اتحفظتش.':'Selected photo is not saved yet.'}</p>}
   <div className="flex flex-wrap gap-3">{draft.file&&<button type="button" disabled={busy} onClick={()=>write({...draft,file:null,command:null})} className="underline min-h-11">{ar?'إلغاء الاختيار':'Cancel selection'}</button>}
    {head.asset_id&&<button type="button" disabled={busy} onClick={()=>run('delete')} className="underline text-rose-700 min-h-11">{ar?'حذف الصورة الخاصة':'Remove private photo'}</button>}</div>
   {error&&<p role="alert" className="text-rose-700">{error}</p>}{notice&&<p role="status" className="text-emerald-700">{notice}</p>}
   <button disabled={busy} className="min-h-12 rounded-xl bg-violet-700 px-4 py-3 text-white disabled:opacity-60">{busy?(ar?'جاري الحفظ…':'Saving…'):(ar?'حفظ اختياراتي':'Save my choices')}</button>
  </form></div>;
}
